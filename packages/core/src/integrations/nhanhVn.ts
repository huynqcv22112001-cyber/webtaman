import type { NhanhVnConfig } from '../contracts/env.ts';
import type { ReconciliationSource } from '../contracts/enums.ts';
import { DomainError } from '../http/problemDetails.ts';
import { sha256Bytes, timingSafeEqualString } from '../security/cryptoUtils.ts';

export const NHANHVN_TIMEOUT_MS = 10_000;

const DEFAULT_NHANH_BASE_URL = 'https://open.nhanh.vn';
const DEFAULT_NHANH_API_VERSION = '2.0';

export type NhanhCarrierPrefix = 'GHTK' | 'JT' | 'VTP' | 'GHN';

export interface NhanhOrderItemPayload {
  sku: string;
  name: string;
  quantity: number;
  priceVnd: number;
}

export interface NhanhCreateWaybillCommand {
  externalOrderId: string;
  publicOrderCode: string;
  recipientName: string;
  recipientPhone: string;
  provinceName: string;
  districtName: string;
  wardName: string;
  streetAddress: string;
  carrierId?: number | null;
  carrierName: string;
  carrierServiceId?: number | null;
  carrierServiceName?: string | null;
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  codAmountVnd: number;
  orderTotalVnd: number;
  customerNote?: string | null;
  items: NhanhOrderItemPayload[];
}

export interface NhanhWaybillResult {
  nhanhOrderId: string;
  carrierCode: string;
  carrierName: string;
  carrierId: number | null;
  carrierServiceName: string | null;
  shippingFeeVnd: number;
  rawStatusCode: string | null;
  labelPrintUrl: string | null;
  isSimulated: boolean;
}

export interface NhanhWebhookDataDto {
  orderId?: string | null;
  shopOrderId?: string | null;
  carrierCode?: string | null;
  status?: string | null;
  statusName?: string | null;
  description?: string | null;
  codAmount?: number | null;
  moneyCollected?: number | null;
  shipFee?: number | null;
  codFee?: number | null;
  returnFee?: number | null;
  updatedAtUtc?: string | null;
}

export interface NhanhWebhookRequest {
  event?: string | null;
  webhooksVerifyToken?: string | null;
  data?: NhanhWebhookDataDto | null;
}

export interface NhanhVnClient {
  verifyWebhookToken(providedToken: string | null | undefined): boolean;
  lookupOrderByExternalId(externalOrderId: string): Promise<NhanhWaybillResult | null>;
  findOrderByExternalId(externalOrderId: string): Promise<NhanhWaybillResult | null>;
  createWaybill(command: NhanhCreateWaybillCommand): Promise<NhanhWaybillResult>;
}

export function isNhanhVnLiveConfigured(config: NhanhVnConfig): boolean {
  return (
    config.enabled &&
    config.appId.trim().length > 0 &&
    config.businessId.trim().length > 0 &&
    config.accessToken.trim().length > 0
  );
}

/**
 * Constant-time Nhanh.vn webhook token verification.
 * Mirrors `NhanhVnClient.cs`: when `secretKey` is empty/whitespace (local dev sandbox),
 * allows unsigned local testing webhooks; otherwise requires an exact constant-time match.
 */
export function verifyWebhookToken(
  providedToken: string | null | undefined,
  secretKey: string | null | undefined,
): boolean {
  const secret = (secretKey ?? '').trim();
  if (!secret) {
    return true;
  }

  const provided = (providedToken ?? '').trim();
  if (!provided) {
    return false;
  }

  return timingSafeEqualString(secret, provided);
}

export function resolveNhanhCarrierPrefix(
  carrierName: string,
  carrierId?: number | null,
): NhanhCarrierPrefix {
  const lower = carrierName.toLowerCase();
  if (lower.includes('ghtk') || lower.includes('tiết kiệm') || carrierId === 5) {
    return 'GHTK';
  }
  if (lower.includes('j&t') || lower.includes('jt') || carrierId === 18) {
    return 'JT';
  }
  if (lower.includes('viettel') || lower.includes('vtp') || carrierId === 8) {
    return 'VTP';
  }
  return 'GHN';
}

/**
 * Deterministic SHA-256 Sandbox Simulation matching `NhanhVnClient.cs`:
 * produces identical `carrierCode` (`GHN12345678VN`, `GHTK...`, `JT...`, `VTP...`)
 * and `nhanhOrderId` (`NH1234567`) across retries for the same `externalOrderId`.
 */
export async function buildSimulatedWaybill(
  command: NhanhCreateWaybillCommand,
): Promise<NhanhWaybillResult> {
  const prefix = resolveNhanhCarrierPrefix(command.carrierName, command.carrierId);
  const hashBytes = await sha256Bytes(`${prefix}:${command.externalOrderId}`);
  const view = new DataView(hashBytes.buffer, hashBytes.byteOffset, hashBytes.byteLength);

  const numericCode = Number(view.getBigUint64(0, true) % 100_000_000n);
  const carrierCode = `${prefix}${String(numericCode).padStart(8, '0')}VN`;
  const nhanhNumeric = view.getUint32(8, true) % 10_000_000;
  const nhanhOrderId = `NH${String(nhanhNumeric).padStart(7, '0')}`;

  return {
    nhanhOrderId,
    carrierCode,
    carrierName: command.carrierName,
    carrierId: command.carrierId ?? null,
    carrierServiceName: command.carrierServiceName ?? 'Chuẩn',
    shippingFeeVnd: 30_000,
    rawStatusCode: 'WaybillCreated',
    labelPrintUrl: null,
    isSimulated: true,
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNhanhSuccessCode(root: Record<string, unknown>): boolean {
  const code = root.code;
  return code === 1 || code === '1';
}

function extractNhanhErrors(root: Record<string, unknown>): string {
  const messages = root.messages;
  if (Array.isArray(messages)) {
    return messages
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .join('; ');
  }
  if (typeof messages === 'string') {
    return messages;
  }
  if (messages !== undefined && messages !== null) {
    return JSON.stringify(messages);
  }
  return '';
}

function tryGetString(obj: Record<string, unknown>, key: string): string | null {
  const value = obj[key];
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function tryGetNumber(obj: Record<string, unknown>, key: string): number | null {
  const value = obj[key];
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.trunc(value);
  }
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) {
    const parsed = Number.parseInt(value.trim(), 10);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

async function postNhanhForm(
  relativePath: string,
  dataJson: string,
  config: NhanhVnConfig,
  fetchImpl: typeof fetch,
): Promise<Record<string, unknown> | null> {
  const baseUrl = (config.baseUrl?.trim() || DEFAULT_NHANH_BASE_URL).replace(/\/+$/, '');
  const version = config.apiVersion?.trim() || DEFAULT_NHANH_API_VERSION;

  const formBody = new URLSearchParams({
    version,
    appId: config.appId,
    businessId: config.businessId,
    accessToken: config.accessToken,
    data: dataJson,
  });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), NHANHVN_TIMEOUT_MS);

  try {
    const response = await fetchImpl(`${baseUrl}/${relativePath.replace(/^\/+/, '')}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      },
      body: formBody.toString(),
      signal: controller.signal,
    });

    const rawBody = await response.text();
    if (!response.ok) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          message: 'nhanhvn_request_failed',
          path: relativePath,
          status: response.status,
        }),
      );
      return null;
    }

    const parsed: unknown = JSON.parse(rawBody);
    return isPlainRecord(parsed) ? parsed : null;
  } catch (error) {
    console.warn(
      JSON.stringify({
        level: 'warn',
        message: 'nhanhvn_request_exception',
        path: relativePath,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Look up an existing Nhanh.vn order by shop `externalOrderId` (`POST /api/order/index`).
 * Used for lost-response recovery before creating a new waybill.
 */
export async function lookupOrderByExternalId(
  externalOrderId: string,
  config: NhanhVnConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<NhanhWaybillResult | null> {
  if (!isNhanhVnLiveConfigured(config)) {
    return null;
  }

  const dataJson = JSON.stringify({ id: externalOrderId });
  const root = await postNhanhForm('api/order/index', dataJson, config, fetchImpl);
  if (!root || !isNhanhSuccessCode(root)) {
    return null;
  }

  const data = root.data;
  if (!isPlainRecord(data) || !isPlainRecord(data.orders)) {
    return null;
  }

  for (const [key, rawOrder] of Object.entries(data.orders)) {
    if (!isPlainRecord(rawOrder)) {
      continue;
    }
    const carrierCode = tryGetString(rawOrder, 'carrierCode');
    if (!carrierCode || !carrierCode.trim()) {
      continue;
    }

    return {
      nhanhOrderId: tryGetString(rawOrder, 'id') ?? key,
      carrierCode,
      carrierName: tryGetString(rawOrder, 'carrierName') ?? 'Hãng vận chuyển',
      carrierId: tryGetNumber(rawOrder, 'carrierId'),
      carrierServiceName: tryGetString(rawOrder, 'serviceName'),
      shippingFeeVnd: tryGetNumber(rawOrder, 'shipFee') ?? 0,
      rawStatusCode: tryGetString(rawOrder, 'statusCode'),
      labelPrintUrl: null,
      isSimulated: false,
    };
  }

  return null;
}

export const findOrderByExternalId = lookupOrderByExternalId;

/**
 * Create a shipping waybill via Nhanh.vn (`POST /api/order/add`), or run deterministic
 * Sandbox Simulation when live credentials are not configured and `useSandboxSimulation` is true.
 */
export async function createWaybill(
  command: NhanhCreateWaybillCommand,
  config: NhanhVnConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<NhanhWaybillResult> {
  if (!isNhanhVnLiveConfigured(config)) {
    if (!config.useSandboxSimulation) {
      throw new DomainError({
        errorCode: 'NHANHVN_NOT_CONFIGURED',
        title: 'Chưa cấu hình kết nối Nhanh.vn',
        detail:
          'Vui lòng cấu hình Store:NhanhVn (AppId, BusinessId, AccessToken) hoặc bật UseSandboxSimulation cho môi trường thử nghiệm.',
        status: 503,
      });
    }

    return buildSimulatedWaybill(command);
  }

  const trimmedDepotId = config.depotId?.trim() ?? '';
  const depotId = /^\d+$/.test(trimmedDepotId) ? Number.parseInt(trimmedDepotId, 10) : null;

  const payload = {
    id: command.externalOrderId,
    depotId,
    type: 'Shipping',
    customerName: command.recipientName,
    customerMobile: command.recipientPhone,
    customerAddress: command.streetAddress,
    customerCityName: command.provinceName,
    customerDistrictName: command.districtName,
    customerWardLocationName: command.wardName,
    // For prepaid VietQR (codAmountVnd === 0), send moneyTransfer = orderTotalVnd so carrier COD = 0đ.
    moneyTransfer: command.codAmountVnd === 0 ? command.orderTotalVnd : 0,
    cod: command.codAmountVnd,
    carrierId: command.carrierId ?? null,
    carrierServiceId: command.carrierServiceId ?? null,
    weight: command.weightGrams,
    length: command.lengthCm,
    width: command.widthCm,
    height: command.heightCm,
    autoSend: 1,
    description: command.customerNote ?? `Đơn Tâm An ${command.publicOrderCode}`,
    productList: command.items.map((item) => ({
      id: item.sku,
      code: item.sku,
      name: item.name,
      quantity: item.quantity,
      price: item.priceVnd,
    })),
  };

  const dataJson = JSON.stringify(payload);
  const root = await postNhanhForm('api/order/add', dataJson, config, fetchImpl);
  if (!root) {
    throw new DomainError({
      errorCode: 'NHANHVN_UPSTREAM_UNAVAILABLE',
      title: 'Không nhận được phản hồi từ Nhanh.vn',
      detail:
        'Kết nối tới Nhanh.vn bị gián đoạn. Vui lòng bấm tạo lại — hệ thống sẽ tự tra cứu mã đơn trên Nhanh.vn để tránh tạo trùng vận đơn.',
      status: 502,
    });
  }

  if (!isNhanhSuccessCode(root)) {
    const errMsg = extractNhanhErrors(root);
    throw new DomainError({
      errorCode: 'NHANHVN_CREATE_WAYBILL_FAILED',
      title: 'Nhanh.vn từ chối tạo vận đơn',
      detail: errMsg.trim()
        ? errMsg
        : 'Nhanh.vn không thể tạo vận đơn với hãng vận chuyển đã chọn.',
      status: 502,
    });
  }

  const data = isPlainRecord(root.data) ? root.data : {};
  const nhanhOrderId =
    tryGetString(data, 'orderId') ?? tryGetString(data, 'id') ?? command.externalOrderId;
  const carrierCode = tryGetString(data, 'carrierCode');

  if (!carrierCode || !carrierCode.trim()) {
    const lookedUp = await lookupOrderByExternalId(command.externalOrderId, config, fetchImpl);
    if (lookedUp) {
      return lookedUp;
    }

    throw new DomainError({
      errorCode: 'NHANHVN_MISSING_CARRIER_CODE',
      title: 'Nhanh.vn chưa trả mã vận đơn (carrierCode)',
      detail: `Nhanh.vn đã nhận đơn ${nhanhOrderId} nhưng chưa trả mã vận đơn từ hãng. Vui lòng thử lại để hệ thống tra cứu lại mã đơn.`,
      status: 502,
    });
  }

  return {
    nhanhOrderId,
    carrierCode,
    carrierName: tryGetString(data, 'carrierName') ?? command.carrierName,
    carrierId: tryGetNumber(data, 'carrierId') ?? command.carrierId ?? null,
    carrierServiceName: command.carrierServiceName ?? null,
    shippingFeeVnd: tryGetNumber(data, 'shipFee') ?? 0,
    rawStatusCode: 'New',
    labelPrintUrl: tryGetString(data, 'printUrl'),
    isSimulated: false,
  };
}

/**
 * Resolve the COD reconciliation source matching `NhanhWaybillOrchestrator.cs`.
 */
export function resolveNhanhReconciliationSource(
  codAmountVnd: number,
  requested: ReconciliationSource | null | undefined,
  defaultSource: NhanhVnConfig['defaultReconciliationSource'] = 'NhanhVn',
): ReconciliationSource {
  if (codAmountVnd <= 0) {
    return 'None';
  }
  if (requested && requested !== 'None') {
    return requested;
  }
  return defaultSource.toLowerCase() === 'directcarrier' ? 'DirectCarrier' : 'NhanhVn';
}

export function createNhanhVnClient(
  config: NhanhVnConfig,
  fetchImpl: typeof fetch = fetch,
): NhanhVnClient {
  return {
    verifyWebhookToken: (providedToken) => verifyWebhookToken(providedToken, config.secretKey),
    lookupOrderByExternalId: (externalOrderId) =>
      lookupOrderByExternalId(externalOrderId, config, fetchImpl),
    findOrderByExternalId: (externalOrderId) =>
      lookupOrderByExternalId(externalOrderId, config, fetchImpl),
    createWaybill: (command) => createWaybill(command, config, fetchImpl),
  };
}
