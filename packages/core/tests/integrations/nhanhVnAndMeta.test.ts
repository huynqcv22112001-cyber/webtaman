import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { MetaCapiConfig, NhanhVnConfig } from '../../src/contracts/env.ts';
import { DomainError } from '../../src/http/problemDetails.ts';
import {
  buildBrowserEventPayload,
  buildPurchasePayload,
  buildSimulatedWaybill,
  createNhanhVnClient,
  createWaybill,
  isMetaCapiEnabled,
  lookupOrderByExternalId,
  normalizeMetaVietnamPhone,
  resolveMetaEventSourceUrl,
  resolveNhanhCarrierPrefix,
  resolveNhanhReconciliationSource,
  sanitizeMetaAttribution,
  sendMetaEvent,
  splitVietnameseRecipientName,
  validateMetaBrowserInput,
  verifyWebhookToken,
  type NhanhCreateWaybillCommand,
} from '../../src/integrations/index.ts';

function nodeSha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

describe('Nhanh.vn integration', () => {
  const sandboxConfig: NhanhVnConfig = {
    enabled: true,
    appId: '',
    businessId: '',
    accessToken: '',
    secretKey: '',
    depotId: '',
    baseUrl: 'https://open.nhanh.vn',
    apiVersion: '2.0',
    useSandboxSimulation: true,
    defaultReconciliationSource: 'NhanhVn',
  };

  const liveConfig: NhanhVnConfig = {
    enabled: true,
    appId: 'app-100',
    businessId: 'biz-200',
    accessToken: 'tok-live-secret',
    secretKey: 'nhanh-webhook-secret',
    depotId: '55',
    baseUrl: 'https://open.nhanh.vn',
    apiVersion: '2.0',
    useSandboxSimulation: false,
    defaultReconciliationSource: 'NhanhVn',
  };

  const sampleCommand: NhanhCreateWaybillCommand = {
    externalOrderId: 'TA-20261215-TEST-P1',
    publicOrderCode: 'TA-20261215-TEST',
    recipientName: 'Nguyễn Minh Anh',
    recipientPhone: '0912345678',
    provinceName: 'Thành phố Hà Nội',
    districtName: 'Quận Cầu Giấy',
    wardName: 'Phường Dịch Vọng Hậu',
    streetAddress: 'Số 28 ngõ 85 Xuân Thủy',
    carrierId: 2,
    carrierName: 'Giao Hàng Nhanh (GHN)',
    carrierServiceId: 10,
    carrierServiceName: 'Chuẩn',
    weightGrams: 950,
    lengthCm: 32,
    widthCm: 24,
    heightCm: 14,
    codAmountVnd: 299_000,
    orderTotalVnd: 299_000,
    customerNote: 'Giao giờ hành chính',
    items: [
      { sku: 'CB-8-HAND', name: 'Combo 8 túi + bơm tay', quantity: 1, priceVnd: 269_000 },
    ],
  };

  it('verifies webhook tokens in constant time and allows empty secret in local sandbox', () => {
    expect(verifyWebhookToken(null, '')).toBe(true);
    expect(verifyWebhookToken('', '   ')).toBe(true);
    expect(verifyWebhookToken('anything', undefined)).toBe(true);

    expect(verifyWebhookToken('nhanh-webhook-secret', 'nhanh-webhook-secret')).toBe(true);
    expect(verifyWebhookToken('  nhanh-webhook-secret  ', 'nhanh-webhook-secret')).toBe(true);
    expect(verifyWebhookToken('nhanh-webhook-secreX', 'nhanh-webhook-secret')).toBe(false);
    expect(verifyWebhookToken('short', 'nhanh-webhook-secret')).toBe(false);
    expect(verifyWebhookToken('', 'nhanh-webhook-secret')).toBe(false);
    expect(verifyWebhookToken(null, 'nhanh-webhook-secret')).toBe(false);
  });

  it('resolves carrier prefixes and generates deterministic SHA-256 simulated waybills matching C#', async () => {
    expect(resolveNhanhCarrierPrefix('Giao Hàng Nhanh (GHN)', 2)).toBe('GHN');
    expect(resolveNhanhCarrierPrefix('Giao Hàng Tiết Kiệm', null)).toBe('GHTK');
    expect(resolveNhanhCarrierPrefix('Custom', 5)).toBe('GHTK');
    expect(resolveNhanhCarrierPrefix('J&T Express', null)).toBe('JT');
    expect(resolveNhanhCarrierPrefix('Custom', 18)).toBe('JT');
    expect(resolveNhanhCarrierPrefix('Viettel Post', null)).toBe('VTP');
    expect(resolveNhanhCarrierPrefix('Custom', 8)).toBe('VTP');

    const first = await createWaybill(sampleCommand, sandboxConfig);
    const second = await buildSimulatedWaybill(sampleCommand);
    expect(first).toEqual(second);

    // Cross-check deterministic SHA-256 little-endian byte extraction against Node crypto oracle
    const digest = createHash('sha256')
      .update(`GHN:${sampleCommand.externalOrderId}`, 'utf8')
      .digest();
    const expectedNumeric = Number(digest.readBigUInt64LE(0) % 100_000_000n);
    const expectedNhanh = digest.readUInt32LE(8) % 10_000_000;

    expect(first.carrierCode).toBe(`GHN${String(expectedNumeric).padStart(8, '0')}VN`);
    expect(first.nhanhOrderId).toBe(`NH${String(expectedNhanh).padStart(7, '0')}`);
    expect(first.shippingFeeVnd).toBe(30_000);
    expect(first.rawStatusCode).toBe('WaybillCreated');
    expect(first.isSimulated).toBe(true);

    // GHTK prefix produces a distinct deterministic code
    const ghtk = await createWaybill(
      { ...sampleCommand, carrierName: 'GHTK', carrierId: 5 },
      sandboxConfig,
    );
    expect(ghtk.carrierCode).toMatch(/^GHTK\d{8}VN$/);
  });

  it('throws 503 NHANHVN_NOT_CONFIGURED when live creds missing and sandbox simulation disabled', async () => {
    await expect(
      createWaybill(sampleCommand, { ...sandboxConfig, useSandboxSimulation: false }),
    ).rejects.toMatchObject({
      errorCode: 'NHANHVN_NOT_CONFIGURED',
      status: 503,
    } satisfies Partial<DomainError>);
  });

  it('sends form-encoded /api/order/add and /api/order/index requests in live mode and handles prepaid moneyTransfer', async () => {
    const calls: Array<{ url: string; params: URLSearchParams }> = [];
    const mockFetch: typeof fetch = vi.fn(async (input, init) => {
      const url = String(input);
      const params = new URLSearchParams(String(init?.body ?? ''));
      calls.push({ url, params });

      if (url.endsWith('/api/order/index')) {
        return new Response(
          JSON.stringify({
            code: 1,
            data: {
              orders: {
                '99001': {
                  id: '99001',
                  carrierCode: 'GHN88294012VN',
                  carrierName: 'Giao Hàng Nhanh (GHN)',
                  carrierId: 2,
                  serviceName: 'Chuẩn',
                  shipFee: 28_000,
                  statusCode: 'PickedUp',
                },
              },
            },
          }),
          { status: 200 },
        );
      }

      return new Response(
        JSON.stringify({
          code: 1,
          data: {
            orderId: 'NH-LIVE-77',
            carrierCode: 'GHTK55667788VN',
            carrierName: 'GHTK',
            carrierId: 5,
            shipFee: 26_000,
            printUrl: 'https://nhanh.vn/print/77',
          },
        }),
        { status: 200 },
      );
    });

    const client = createNhanhVnClient(liveConfig, mockFetch);
    expect(client.verifyWebhookToken('nhanh-webhook-secret')).toBe(true);

    // 1. Lookup order by external ID
    const lookedUp = await client.lookupOrderByExternalId('TA-20261215-TEST-P1');
    expect(lookedUp).toEqual({
      nhanhOrderId: '99001',
      carrierCode: 'GHN88294012VN',
      carrierName: 'Giao Hàng Nhanh (GHN)',
      carrierId: 2,
      carrierServiceName: 'Chuẩn',
      shippingFeeVnd: 28_000,
      rawStatusCode: 'PickedUp',
      labelPrintUrl: null,
      isSimulated: false,
    });
    expect(calls[0]?.url).toBe('https://open.nhanh.vn/api/order/index');
    expect(calls[0]?.params.get('appId')).toBe('app-100');
    expect(calls[0]?.params.get('data')).toBe(JSON.stringify({ id: 'TA-20261215-TEST-P1' }));

    // 2. Prepaid VietQR createWaybill -> moneyTransfer = orderTotalVnd, cod = 0
    const created = await client.createWaybill({
      ...sampleCommand,
      codAmountVnd: 0,
      orderTotalVnd: 295_400,
      carrierId: 5,
      carrierName: 'GHTK',
    });
    expect(created).toEqual({
      nhanhOrderId: 'NH-LIVE-77',
      carrierCode: 'GHTK55667788VN',
      carrierName: 'GHTK',
      carrierId: 5,
      carrierServiceName: 'Chuẩn',
      shippingFeeVnd: 26_000,
      rawStatusCode: 'New',
      labelPrintUrl: 'https://nhanh.vn/print/77',
      isSimulated: false,
    });
    const addPayload = JSON.parse(calls[1]?.params.get('data') ?? '{}') as Record<string, unknown>;
    expect(addPayload.moneyTransfer).toBe(295_400);
    expect(addPayload.cod).toBe(0);
    expect(addPayload.depotId).toBe(55);
    expect(addPayload.autoSend).toBe(1);
  });

  it('recovers carrierCode via lookup when /api/order/add omits carrierCode', async () => {
    const mockFetch: typeof fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/order/add')) {
        return new Response(
          JSON.stringify({ code: 1, data: { orderId: 'NH-PENDING-1' } }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          code: '1',
          data: {
            orders: {
              'NH-PENDING-1': {
                id: 'NH-PENDING-1',
                carrierCode: 'VTP11223344VN',
                carrierName: 'Viettel Post',
                carrierId: '8',
                shipFee: '25000',
              },
            },
          },
        }),
        { status: 200 },
      );
    });

    const recovered = await createWaybill(sampleCommand, liveConfig, mockFetch);
    expect(recovered.carrierCode).toBe('VTP11223344VN');
    expect(recovered.carrierId).toBe(8);
    expect(recovered.shippingFeeVnd).toBe(25_000);
    expect(await lookupOrderByExternalId('TA-20261215-TEST-P1', sandboxConfig)).toBeNull();
  });

  it('maps live Nhanh.vn failures to exact DomainError codes and resolves reconciliation source', async () => {
    const rejectFetch: typeof fetch = vi.fn(async () =>
      new Response(JSON.stringify({ code: 0, messages: ['Sai địa chỉ giao hàng'] }), {
        status: 200,
      }),
    );

    await expect(createWaybill(sampleCommand, liveConfig, rejectFetch)).rejects.toMatchObject({
      errorCode: 'NHANHVN_CREATE_WAYBILL_FAILED',
      status: 502,
      message: 'Sai địa chỉ giao hàng',
    });

    expect(resolveNhanhReconciliationSource(0, 'DirectCarrier', 'NhanhVn')).toBe('None');
    expect(resolveNhanhReconciliationSource(299_000, 'DirectCarrier', 'NhanhVn')).toBe(
      'DirectCarrier',
    );
    expect(resolveNhanhReconciliationSource(299_000, null, 'DirectCarrier')).toBe('DirectCarrier');
    expect(resolveNhanhReconciliationSource(299_000, 'None', 'NhanhVn')).toBe('NhanhVn');
  });
});

describe('Meta CAPI integration', () => {
  const metaConfig: MetaCapiConfig = {
    pixelId: '123456789012345',
    accessToken: 'EAAG_test_token',
    testEventCode: 'TEST9988',
    graphVersion: 'v25.0',
  };

  it('filters attribution parameters strictly to the whitelist', () => {
    const raw = sanitizeMetaAttribution({
      utm_source: 'facebook',
      utm_medium: 'cpc',
      utm_campaign: 'tet_2026',
      utm_content: 'video_1',
      utm_term: 'tui_hut',
      fbclid: 'IwAR12345',
      gclid: 'should_drop',
      evil: 'x',
    });

    expect(JSON.parse(raw!)).toEqual({
      utm_source: 'facebook',
      utm_medium: 'cpc',
      utm_campaign: 'tet_2026',
      utm_content: 'video_1',
      utm_term: 'tui_hut',
      fbclid: 'IwAR12345',
    });

    // Rejects empty / >500-char values and returns null if nothing remains
    expect(
      sanitizeMetaAttribution({
        utm_source: '',
        utm_campaign: 'a'.repeat(501),
        unknown_key: 'abc',
      }),
    ).toBeNull();
    expect(sanitizeMetaAttribution(null)).toBeNull();
  });

  it('normalizes Vietnam phone numbers and splits Vietnamese recipient names accurately', () => {
    expect(normalizeMetaVietnamPhone('0912345678')).toBe('84912345678');
    expect(normalizeMetaVietnamPhone('00912345678')).toBe('84912345678');
    expect(normalizeMetaVietnamPhone('+84912345678')).toBe('84912345678');
    // 10-digit Vinaphone number starting with 084 MUST NOT drop its 84 prefix
    expect(normalizeMetaVietnamPhone('0841234567')).toBe('84841234567');

    expect(splitVietnameseRecipientName('Nguyễn Minh Anh')).toEqual({
      firstName: 'Anh',
      lastName: 'Nguyễn',
    });
    expect(splitVietnameseRecipientName('  Trần   Lan  ')).toEqual({
      firstName: 'Lan',
      lastName: 'Trần',
    });
    expect(splitVietnameseRecipientName('Minh')).toEqual({
      firstName: 'Minh',
      lastName: 'Minh',
    });
    expect(splitVietnameseRecipientName('   ')).toEqual({
      firstName: null,
      lastName: null,
    });
  });

  it('builds Purchase payload with exact SHA-256 user hashing, event_id dedup, and Purchase-only items', async () => {
    const nowMs = Date.UTC(2026, 11, 18, 12, 0, 0);
    const payload = await buildPurchasePayload(
      {
        order: {
          id: '11111111-2222-3333-4444-555555555555',
          publicOrderCode: 'TA-20261218-XYZ9',
          recipientName: 'Nguyễn Minh Anh',
          recipientPhone: '0912345678',
          provinceName: 'Thành phố Hà Nội',
          totalVnd: 295_400,
          items: [
            { productSku: 'BAG-M', quantity: 6, lineType: 'Purchase' },
            { productSku: 'PUMP-HAND', quantity: 1, lineType: 'Gift' },
          ],
        },
        browserMatch: {
          fbp: 'fb.1.1700000000.123456789',
          fbc: 'fb.1.1700000000.IwAR123',
          sourceUrl: 'https://baobitaman.asia/thanh-toan?utm_source=fb#checkout',
        },
        requestContext: {
          userAgent: 'Mozilla/5.0 TestAgent',
          clientIpAddress: '203.0.113.10',
          requestOrigin: 'https://baobitaman.asia',
        },
      },
      nowMs,
    );

    expect(payload.event_name).toBe('Purchase');
    expect(payload.event_id).toBe('11111111-2222-3333-4444-555555555555');
    expect(payload.event_time).toBe(Math.floor(nowMs / 1000));
    expect(payload.action_source).toBe('website');
    expect(payload.event_source_url).toBe('https://baobitaman.asia/thanh-toan');

    expect(payload.user_data).toEqual({
      client_user_agent: 'Mozilla/5.0 TestAgent',
      client_ip_address: '203.0.113.10',
      fbp: 'fb.1.1700000000.123456789',
      fbc: 'fb.1.1700000000.IwAR123',
      ph: nodeSha256Hex('84912345678'),
      fn: nodeSha256Hex('anh'),
      ln: nodeSha256Hex('nguyễn'),
      st: nodeSha256Hex('thànhphốhànội'),
      country: nodeSha256Hex('vn'),
    });

    // Gift item MUST be excluded from content_ids and num_items
    expect(payload.custom_data).toEqual({
      order_id: 'TA-20261218-XYZ9',
      content_ids: ['BAG-M'],
      num_items: 6,
      value: 295_400,
      currency: 'VND',
    });
  });

  it('sanitizes event_source_url and validates browser-relayed Meta events', () => {
    expect(
      resolveMetaEventSourceUrl('https://user:pass@baobitaman.asia/secret', 'https://baobitaman.asia'),
    ).toBe('https://baobitaman.asia/');
    expect(resolveMetaEventSourceUrl('javascript:alert(1)', 'https://baobitaman.asia')).toBe(
      'https://baobitaman.asia/',
    );

    const validInput = {
      name: 'AddToCart',
      id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      data: {
        content_ids: ['CB-8-HAND'],
        content_name: 'Combo 8 túi',
        value: 269_000,
        currency: 'VND',
        content_type: null,
      },
      fbp: 'fb.1.1.1',
      sourceUrl: 'https://baobitaman.asia/san-pham/cb-8-hand?ref=1',
    };
    expect(validateMetaBrowserInput(validInput)).toBe(true);
    expect(validateMetaBrowserInput({ ...validInput, name: 'Purchase' })).toBe(false);
    expect(
      validateMetaBrowserInput({ ...validInput, id: '00000000-0000-0000-0000-000000000000' }),
    ).toBe(false);
    expect(
      validateMetaBrowserInput({ ...validInput, data: { ...validInput.data, value: -1 } }),
    ).toBe(false);

    const browserPayload = buildBrowserEventPayload(validInput, {
      userAgent: 'TestUA',
      clientIpAddress: '198.51.100.5',
      requestOrigin: 'https://baobitaman.asia',
    });
    expect(browserPayload.event_source_url).toBe('https://baobitaman.asia/san-pham/cb-8-hand');
    expect(browserPayload.custom_data).not.toHaveProperty('content_type');
  });

  it('sends Meta CAPI events to Graph API v25.0 with Bearer token and optional test_event_code', async () => {
    expect(isMetaCapiEnabled(metaConfig)).toBe(true);

    let capturedUrl = '';
    let capturedHeaders: Record<string, string> = {};
    let capturedBody: Record<string, unknown> = {};

    const mockFetch: typeof fetch = vi.fn(async (input, init) => {
      capturedUrl = String(input);
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(JSON.stringify({ events_received: 1 }), { status: 200 });
    });

    const payload = buildBrowserEventPayload(
      {
        name: 'PageView',
        id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        data: {},
      },
      { requestOrigin: 'https://baobitaman.asia' },
    );

    const ok = await sendMetaEvent(payload, metaConfig, mockFetch);
    expect(ok).toBe(true);
    expect(capturedUrl).toBe('https://graph.facebook.com/v25.0/123456789012345/events');
    expect(capturedHeaders.Authorization).toBe('Bearer EAAG_test_token');
    expect(capturedBody.test_event_code).toBe('TEST9988');
    expect(Array.isArray(capturedBody.data)).toBe(true);

    // Omits test_event_code when blank
    await sendMetaEvent(JSON.stringify(payload), { ...metaConfig, testEventCode: '' }, mockFetch);
    expect(capturedBody).not.toHaveProperty('test_event_code');

    // Returns false when disabled
    expect(
      await sendMetaEvent(payload, { ...metaConfig, accessToken: '' }, mockFetch),
    ).toBe(false);
  });
});
