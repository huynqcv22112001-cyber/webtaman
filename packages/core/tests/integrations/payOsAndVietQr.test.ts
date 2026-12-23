import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { PayOsConfig, VietQrConfig } from '../../src/contracts/env.ts';
import {
  buildPayOsRedirectUrl,
  buildVietQrInstruction,
  computePayOsHmacSha256,
  computePayOsWebhookDataSignature,
  createPaymentLink,
  generatePayOsOrderCode,
  isPayOsConfigured,
  isVietQrConfigured,
  verifyWebhookSignature,
  type PayOsOrderInput,
  type PayOsWebhookData,
} from '../../src/integrations/index.ts';

describe('VietQR integration', () => {
  const baseConfig: VietQrConfig = {
    bankBin: '970407',
    bankName: 'Techcombank',
    accountNumber: '19038889999',
    accountName: 'NGUYEN VAN TAM AN',
    imageBaseUrl: 'https://img.vietqr.io/image/',
    template: 'compact2',
  };

  it('builds exact VietQR URL with encoded query parameters', () => {
    expect(isVietQrConfigured(baseConfig)).toBe(true);

    const dto = buildVietQrInstruction(baseConfig, 'TA-20261218-AB12', 295_400);
    expect(dto).toEqual({
      bankBin: '970407',
      bankName: 'Techcombank',
      accountNumber: '19038889999',
      accountName: 'NGUYEN VAN TAM AN',
      amountVnd: 295_400,
      transferContent: 'TA-20261218-AB12',
      qrImageUrl:
        'https://img.vietqr.io/image/970407-19038889999-compact2.png?amount=295400&addInfo=TA-20261218-AB12&accountName=NGUYEN%20VAN%20TAM%20AN',
      isConfigured: true,
    });
  });

  it('encodes special characters & Vietnamese diacritics and falls back to default base URL/template', () => {
    const dto = buildVietQrInstruction(
      {
        ...baseConfig,
        accountName: 'CÔNG TY TÂM AN',
        imageBaseUrl: '',
        template: '',
      },
      'TA 2026/01',
      150_000,
    );

    expect(dto.isConfigured).toBe(true);
    expect(dto.qrImageUrl).toBe(
      `https://img.vietqr.io/image/970407-19038889999-compact2.png?amount=150000&addInfo=${encodeURIComponent('TA 2026/01')}&accountName=${encodeURIComponent('CÔNG TY TÂM AN')}`,
    );
  });

  it('returns isConfigured=false and qrImageUrl=null when required bank fields are missing', () => {
    for (const patch of [
      { bankBin: '   ' },
      { accountNumber: '' },
      { accountName: '' },
    ] satisfies Array<Partial<VietQrConfig>>) {
      const cfg = { ...baseConfig, ...patch };
      expect(isVietQrConfigured(cfg)).toBe(false);
      const dto = buildVietQrInstruction(cfg, 'TA-20261218-AB12', 295_400);
      expect(dto.isConfigured).toBe(false);
      expect(dto.qrImageUrl).toBeNull();
      expect(dto.transferContent).toBe('TA-20261218-AB12');
    }
  });
});

describe('PayOS integration', () => {
  const sampleOrder: PayOsOrderInput = {
    publicOrderCode: 'TA-20261215-ABCD',
    totalVnd: 295_400,
    recipientName: 'Nguyễn Minh Anh',
    recipientPhone: '0912345678',
    streetAddress: 'Số 28 ngõ 85 Xuân Thủy',
    wardName: 'Phường Dịch Vọng Hậu',
    districtName: 'Quận Cầu Giấy',
    provinceName: 'Thành phố Hà Nội',
    createdAtUtc: '2026-12-15T07:20:00.000Z',
  };

  const liveConfig: PayOsConfig = {
    enabled: true,
    clientId: 'payos-client-id',
    apiKey: 'payos-api-key',
    checksumKey: 'test_payos_checksum_key_2026',
    baseUrl: 'https://api-merchant.payos.vn',
    returnUrl: 'https://baobitaman.asia/tra-cuu-don',
    cancelUrl: 'https://baobitaman.asia/tra-cuu-don?cancelled=1',
  };

  it('generates deterministic PayOS order code matching C# BitConverter.ToUInt32(SHA256) formula', async () => {
    const code = await generatePayOsOrderCode(sampleOrder);
    const epochSeconds = Math.floor(Date.parse(sampleOrder.createdAtUtc as string) / 1000);
    const nodeHash = createHash('sha256').update(sampleOrder.publicOrderCode, 'utf8').digest();
    const expectedSuffix = nodeHash.readUInt32LE(0) % 100_000;
    const expected = epochSeconds * 100_000 + expectedSuffix;

    expect(code).toBe(expected);
    expect(Number.isSafeInteger(code)).toBe(true);
    expect(code).toBeGreaterThan(0);

    // Reuses existing positive payOsOrderCode when already assigned
    const existing = await generatePayOsOrderCode({
      ...sampleOrder,
      payOsOrderCode: 173426123400001,
    });
    expect(existing).toBe(173426123400001);
  });

  it('verifies PayOS webhook signature over all 16 sorted fields matching PayOsService.cs verbatim', async () => {
    const checksumKey = 'test_payos_checksum_key_2026';
    const data: PayOsWebhookData = {
      orderCode: 173426123400001,
      amount: 295_400,
      description: 'TA-20261215-ABCD',
      accountNumber: '19038889999',
      reference: 'FT26349000123',
      transactionDateTime: '2026-12-15 14:20:00',
      currency: 'VND',
      paymentLinkId: 'plink_001',
      code: '00',
      desc: 'success',
      counterAccountBankId: null,
      counterAccountBankName: null,
      counterAccountName: null,
      counterAccountNumber: null,
      virtualAccountName: null,
      virtualAccountNumber: null,
    };

    // Independent Node HMAC-SHA256 oracle of the exact 16 alphabetically sorted fields
    const canonicalRaw = [
      'accountNumber=19038889999',
      'amount=295400',
      'code=00',
      'counterAccountBankId=',
      'counterAccountBankName=',
      'counterAccountName=',
      'counterAccountNumber=',
      'currency=VND',
      'desc=success',
      'description=TA-20261215-ABCD',
      'orderCode=173426123400001',
      'paymentLinkId=plink_001',
      'reference=FT26349000123',
      'transactionDateTime=2026-12-15 14:20:00',
      'virtualAccountName=',
      'virtualAccountNumber=',
    ].join('&');
    const oracleSignature = createHmac('sha256', checksumKey)
      .update(canonicalRaw, 'utf8')
      .digest('hex');

    const computed = await computePayOsWebhookDataSignature(data, checksumKey);
    expect(computed).toBe(oracleSignature);

    // Valid signature (both lowercase and uppercase with surrounding spaces)
    expect(
      await verifyWebhookSignature(
        { code: '00', desc: 'success', success: true, data, signature: oracleSignature },
        checksumKey,
      ),
    ).toBe(true);
    expect(
      await verifyWebhookSignature(
        {
          code: '00',
          desc: 'success',
          success: true,
          data,
          signature: `  ${oracleSignature.toUpperCase()}  `,
        },
        checksumKey,
      ),
    ).toBe(true);

    // Flip 1 byte/character in signature -> must return false
    const lastChar = oracleSignature.at(-1) === '0' ? '1' : '0';
    const flippedSignature = `${oracleSignature.slice(0, -1)}${lastChar}`;
    expect(
      await verifyWebhookSignature(
        { code: '00', desc: 'success', success: true, data, signature: flippedSignature },
        checksumKey,
      ),
    ).toBe(false);

    // Tamper amount -> must return false
    expect(
      await verifyWebhookSignature(
        {
          code: '00',
          desc: 'success',
          success: true,
          data: { ...data, amount: 999_999 },
          signature: oracleSignature,
        },
        checksumKey,
      ),
    ).toBe(false);

    // Missing fields -> must return false
    expect(
      await verifyWebhookSignature(
        { code: '00', desc: 'success', success: true, data: null, signature: oracleSignature },
        checksumKey,
      ),
    ).toBe(false);
    expect(
      await verifyWebhookSignature(
        { code: '00', desc: 'success', success: true, data, signature: '' },
        checksumKey,
      ),
    ).toBe(false);
    expect(
      await verifyWebhookSignature(
        { code: '00', desc: 'success', success: true, data, signature: oracleSignature },
        '',
      ),
    ).toBe(false);
  });

  it('builds redirect URLs with proper ? or & separator', () => {
    expect(buildPayOsRedirectUrl('', 'TA-20261215-ABCD')).toBe(
      'http://localhost:5173/tra-cuu-don?code=TA-20261215-ABCD',
    );
    expect(buildPayOsRedirectUrl('https://baobitaman.asia/tra-cuu-don', 'TA-20261215-ABCD')).toBe(
      'https://baobitaman.asia/tra-cuu-don?code=TA-20261215-ABCD',
    );
    expect(
      buildPayOsRedirectUrl('https://baobitaman.asia/tra-cuu-don?cancelled=1', 'TA-20261215-ABCD'),
    ).toBe('https://baobitaman.asia/tra-cuu-don?cancelled=1&code=TA-20261215-ABCD');
  });

  it('creates live PayOS payment link with sorted HMAC-SHA256 request signature', async () => {
    expect(isPayOsConfigured(liveConfig)).toBe(true);

    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;
    const mockFetch: typeof fetch = vi.fn(async (input, init) => {
      capturedUrl = String(input);
      capturedInit = init;
      return new Response(
        JSON.stringify({
          code: '00',
          desc: 'success',
          data: {
            paymentLinkId: 'plink_live_123',
            checkoutUrl: 'https://pay.payos.vn/web/plink_live_123',
            qrCode: '00020101021238570010A000000727...',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const result = await createPaymentLink(sampleOrder, liveConfig, mockFetch);

    expect(capturedUrl).toBe('https://api-merchant.payos.vn/v2/payment-requests');
    expect(capturedInit?.method).toBe('POST');
    const headers = capturedInit?.headers as Record<string, string>;
    expect(headers['x-client-id']).toBe('payos-client-id');
    expect(headers['x-api-key']).toBe('payos-api-key');

    const sentBody = JSON.parse(String(capturedInit?.body)) as Record<string, unknown>;
    const expectedSig = await computePayOsHmacSha256(
      {
        amount: String(sampleOrder.totalVnd),
        cancelUrl: 'https://baobitaman.asia/tra-cuu-don?cancelled=1&code=TA-20261215-ABCD',
        description: 'TA-20261215-ABCD',
        orderCode: String(result.orderCode),
        returnUrl: 'https://baobitaman.asia/tra-cuu-don?code=TA-20261215-ABCD',
      },
      liveConfig.checksumKey,
    );
    expect(sentBody.signature).toBe(expectedSig);
    expect(sentBody.buyerAddress).toBe(
      'Số 28 ngõ 85 Xuân Thủy, Phường Dịch Vọng Hậu, Quận Cầu Giấy, Thành phố Hà Nội',
    );

    expect(result).toEqual({
      orderCode: result.orderCode,
      paymentLinkId: 'plink_live_123',
      checkoutUrl: 'https://pay.payos.vn/web/plink_live_123',
      qrCode: '00020101021238570010A000000727...',
      isLivePayOs: true,
    });
  });

  it('gracefully falls back to static VietQR when PayOS is disabled or upstream fails', async () => {
    const disabledFetch = vi.fn();
    const disabledResult = await createPaymentLink(
      sampleOrder,
      { ...liveConfig, enabled: false },
      disabledFetch as unknown as typeof fetch,
    );
    expect(disabledFetch).not.toHaveBeenCalled();
    expect(disabledResult.isLivePayOs).toBe(false);
    expect(disabledResult.checkoutUrl).toBeNull();
    expect(disabledResult.orderCode).toBeGreaterThan(0);

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const errorFetch: typeof fetch = vi.fn(async () => new Response('upstream error', { status: 502 }));
      const httpFail = await createPaymentLink(sampleOrder, liveConfig, errorFetch);
      expect(httpFail.isLivePayOs).toBe(false);
      expect(httpFail.checkoutUrl).toBeNull();

      const networkFailFetch: typeof fetch = vi.fn(async () => {
        throw new Error('network timeout');
      });
      const networkFail = await createPaymentLink(sampleOrder, liveConfig, networkFailFetch);
      expect(networkFail.isLivePayOs).toBe(false);
      expect(networkFail.qrCode).toBeNull();
    } finally {
      warnSpy.mockRestore();
    }
  });
});
