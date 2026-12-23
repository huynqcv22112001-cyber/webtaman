import type { PayOsConfig } from '../contracts/env.ts';
import { hmacSha256Hex, sha256Bytes, timingSafeEqualString } from '../security/cryptoUtils.ts';

export const PAYOS_TIMEOUT_MS = 8_000;
export const PAYOS_ORDER_CODE_REGEX = /TA-\d{8}-[A-Z0-9]{4,}/i;

const DEFAULT_PAYOS_BASE_URL = 'https://api-merchant.payos.vn';
const DEFAULT_PAYOS_REDIRECT_BASE_URL = 'http://localhost:5173/tra-cuu-don';

export interface PayOsOrderInput {
  publicOrderCode: string;
  totalVnd: number;
  recipientName: string;
  recipientPhone: string;
  streetAddress: string;
  wardName: string;
  districtName: string;
  provinceName: string;
  createdAtUtc: string | Date;
  payOsOrderCode?: number | null;
}

export interface PayOsPaymentLinkResult {
  orderCode: number;
  paymentLinkId: string | null;
  checkoutUrl: string | null;
  qrCode: string | null;
  isLivePayOs: boolean;
}

export interface PayOsWebhookData {
  orderCode: number;
  amount: number;
  description?: string | null;
  accountNumber?: string | null;
  reference?: string | null;
  transactionDateTime?: string | null;
  currency?: string | null;
  paymentLinkId?: string | null;
  code?: string | null;
  desc?: string | null;
  counterAccountBankId?: string | null;
  counterAccountBankName?: string | null;
  counterAccountName?: string | null;
  counterAccountNumber?: string | null;
  virtualAccountName?: string | null;
  virtualAccountNumber?: string | null;
}

export interface PayOsWebhookPayload {
  code?: string | null;
  desc?: string | null;
  success: boolean;
  data?: PayOsWebhookData | null;
  signature?: string | null;
}

export function isPayOsConfigured(config: PayOsConfig): boolean {
  return (
    config.enabled &&
    config.clientId.trim().length > 0 &&
    config.apiKey.trim().length > 0 &&
    config.checksumKey.trim().length > 0
  );
}

/**
 * Generate a deterministic positive PayOS integer order code (<= JS MAX_SAFE_INTEGER).
 * Matches `PayOsService.cs`:
 * `epochSeconds * 100_000 + (uint32LE(SHA256(publicOrderCode)) % 100_000)`.
 */
export async function generatePayOsOrderCode(
  order: Pick<PayOsOrderInput, 'publicOrderCode' | 'createdAtUtc' | 'payOsOrderCode'>,
): Promise<number> {
  if (typeof order.payOsOrderCode === 'number' && order.payOsOrderCode > 0) {
    return order.payOsOrderCode;
  }

  const createdMs =
    order.createdAtUtc instanceof Date ? order.createdAtUtc.getTime() : Date.parse(order.createdAtUtc);
  const epochSeconds = Math.floor(createdMs / 1000);
  const hashBytes = await sha256Bytes(order.publicOrderCode);
  const view = new DataView(hashBytes.buffer, hashBytes.byteOffset, hashBytes.byteLength);
  const suffix = view.getUint32(0, true) % 100_000;

  return epochSeconds * 100_000 + suffix;
}

export function buildPayOsRedirectUrl(baseUrl: string, publicOrderCode: string): string {
  const trimmed = baseUrl?.trim() ?? '';
  if (!trimmed) {
    return `${DEFAULT_PAYOS_REDIRECT_BASE_URL}?code=${encodeURIComponent(publicOrderCode)}`;
  }

  const separator = trimmed.includes('?') ? '&' : '?';
  return `${trimmed}${separator}code=${encodeURIComponent(publicOrderCode)}`;
}

/**
 * Sort keys using ordinal code-unit comparison (matching C# `StringComparer.Ordinal`),
 * format as `key=value` joined by `&`, and sign with HMAC-SHA256 lowercase hex.
 */
export async function computePayOsHmacSha256(
  fields: Record<string, string | null | undefined>,
  checksumKey: string,
): Promise<string> {
  const sortedKeys = Object.keys(fields).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const raw = sortedKeys.map((key) => `${key}=${fields[key] ?? ''}`).join('&');
  return hmacSha256Hex(checksumKey, raw);
}

/**
 * Compute PayOS webhook signature over the exact 16 sorted fields from `PayOsService.cs`.
 */
export async function computePayOsWebhookDataSignature(
  data: PayOsWebhookData,
  checksumKey: string,
): Promise<string> {
  return computePayOsHmacSha256(
    {
      accountNumber: data.accountNumber ?? '',
      amount: String(data.amount),
      code: data.code ?? '',
      counterAccountBankId: data.counterAccountBankId ?? '',
      counterAccountBankName: data.counterAccountBankName ?? '',
      counterAccountName: data.counterAccountName ?? '',
      counterAccountNumber: data.counterAccountNumber ?? '',
      currency: data.currency ?? '',
      desc: data.desc ?? '',
      description: data.description ?? '',
      orderCode: String(data.orderCode),
      paymentLinkId: data.paymentLinkId ?? '',
      reference: data.reference ?? '',
      transactionDateTime: data.transactionDateTime ?? '',
      virtualAccountName: data.virtualAccountName ?? '',
      virtualAccountNumber: data.virtualAccountNumber ?? '',
    },
    checksumKey,
  );
}

/**
 * Verify a PayOS webhook payload's HMAC-SHA256 signature in constant time.
 */
export async function verifyWebhookSignature(
  payload: PayOsWebhookPayload,
  checksumKey: string,
): Promise<boolean> {
  if (!payload || !payload.data || !payload.signature || !payload.signature.trim()) {
    return false;
  }

  if (!checksumKey || !checksumKey.trim()) {
    return false;
  }

  const expected = await computePayOsWebhookDataSignature(payload.data, checksumKey);
  return timingSafeEqualString(expected.toLowerCase(), payload.signature.trim().toLowerCase());
}

export const verifyPayOsWebhookSignature = verifyWebhookSignature;

/**
 * Create a live PayOS payment link (`POST {baseUrl}/v2/payment-requests`) with an 8s timeout.
 * Falls back gracefully (`isLivePayOs: false`) to static VietQR if disabled, misconfigured, or upstream fails.
 */
export async function createPaymentLink(
  order: PayOsOrderInput,
  config: PayOsConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<PayOsPaymentLinkResult> {
  const orderCode = await generatePayOsOrderCode(order);

  if (!isPayOsConfigured(config)) {
    return {
      orderCode,
      paymentLinkId: null,
      checkoutUrl: null,
      qrCode: null,
      isLivePayOs: false,
    };
  }

  const description =
    order.publicOrderCode.length <= 25
      ? order.publicOrderCode
      : order.publicOrderCode.slice(0, 25);

  const returnUrl = buildPayOsRedirectUrl(config.returnUrl, order.publicOrderCode);
  const cancelUrl = buildPayOsRedirectUrl(config.cancelUrl, order.publicOrderCode);

  const signature = await computePayOsHmacSha256(
    {
      amount: String(order.totalVnd),
      cancelUrl,
      description,
      orderCode: String(orderCode),
      returnUrl,
    },
    config.checksumKey,
  );

  const requestBody = {
    orderCode,
    amount: order.totalVnd,
    description,
    buyerName: order.recipientName,
    buyerPhone: order.recipientPhone,
    buyerAddress: `${order.streetAddress}, ${order.wardName}, ${order.districtName}, ${order.provinceName}`,
    returnUrl,
    cancelUrl,
    signature,
  };

  const baseUrl = (config.baseUrl?.trim() || DEFAULT_PAYOS_BASE_URL).replace(/\/+$/, '');
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), PAYOS_TIMEOUT_MS);

  try {
    const response = await fetchImpl(`${baseUrl}/v2/payment-requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': config.clientId,
        'x-api-key': config.apiKey,
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    const rawText = await response.text();
    if (!response.ok) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          message: 'payos_create_payment_link_failed',
          publicOrderCode: order.publicOrderCode,
          status: response.status,
        }),
      );
      return {
        orderCode,
        paymentLinkId: null,
        checkoutUrl: null,
        qrCode: null,
        isLivePayOs: false,
      };
    }

    const parsed = JSON.parse(rawText) as {
      data?: {
        paymentLinkId?: unknown;
        checkoutUrl?: unknown;
        qrCode?: unknown;
      } | null;
    };

    const data = parsed?.data;
    if (!data || typeof data !== 'object') {
      return {
        orderCode,
        paymentLinkId: null,
        checkoutUrl: null,
        qrCode: null,
        isLivePayOs: false,
      };
    }

    return {
      orderCode,
      paymentLinkId: typeof data.paymentLinkId === 'string' ? data.paymentLinkId : null,
      checkoutUrl: typeof data.checkoutUrl === 'string' ? data.checkoutUrl : null,
      qrCode: typeof data.qrCode === 'string' ? data.qrCode : null,
      isLivePayOs: true,
    };
  } catch (error) {
    console.warn(
      JSON.stringify({
        level: 'warn',
        message: 'payos_create_payment_link_exception',
        publicOrderCode: order.publicOrderCode,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return {
      orderCode,
      paymentLinkId: null,
      checkoutUrl: null,
      qrCode: null,
      isLivePayOs: false,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export const createPayOsPaymentLink = createPaymentLink;
