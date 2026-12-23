import type { MetaCapiConfig } from '../contracts/env.ts';
import type { OrderItemLineType } from '../contracts/enums.ts';
import { sha256Hex } from '../security/cryptoUtils.ts';

export const META_ATTRIBUTION_KEYS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'fbclid',
] as const;

export const META_ALLOWED_BROWSER_EVENTS = [
  'PageView',
  'ViewContent',
  'AddToCart',
  'InitiateCheckout',
] as const;

export type MetaAllowedBrowserEvent = (typeof META_ALLOWED_BROWSER_EVENTS)[number];

export const DEFAULT_META_GRAPH_VERSION = 'v25.0';
export const META_TIMEOUT_MS = 8_000;

const ALLOWED_ATTRIBUTION_KEY_SET = new Set<string>(META_ATTRIBUTION_KEYS);
const ALLOWED_BROWSER_EVENT_SET = new Set<string>(META_ALLOWED_BROWSER_EVENTS);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMPTY_UUID = '00000000-0000-0000-0000-000000000000';

export interface MetaBrowserMatch {
  fbp?: string | null;
  fbc?: string | null;
  sourceUrl?: string | null;
}

export interface MetaRequestContext {
  userAgent?: string | null;
  clientIpAddress?: string | null;
  requestOrigin: string;
}

export interface MetaBrowserEventData {
  content_ids?: string[] | null;
  content_name?: string | null;
  content_type?: string | null;
  num_items?: number | null;
  value?: number | null;
  currency?: string | null;
}

export interface MetaBrowserEventInput {
  name: string;
  id: string;
  data: MetaBrowserEventData | null | undefined;
  fbp?: string | null;
  fbc?: string | null;
  sourceUrl?: string | null;
}

export interface MetaPurchaseOrderItem {
  productSku: string;
  quantity: number;
  lineType: OrderItemLineType;
}

export interface MetaPurchaseOrderInput {
  id: string;
  publicOrderCode: string;
  recipientName: string;
  recipientPhone: string;
  provinceName: string;
  totalVnd: number;
  items: MetaPurchaseOrderItem[];
}

export interface MetaPurchaseEventInput {
  order: MetaPurchaseOrderInput;
  browserMatch?: MetaBrowserMatch | null;
  requestContext: MetaRequestContext;
}

export interface MetaEventPayload {
  event_name: string;
  event_id: string;
  event_time: number;
  action_source: 'website';
  event_source_url: string;
  user_data: Record<string, string>;
  custom_data: Record<string, unknown>;
}

function shortValue(value: string | null | undefined, maxLength: number): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > maxLength) {
    return null;
  }
  return value;
}

function stripNullishProperties(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== null && value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

export function isMetaCapiEnabled(config: MetaCapiConfig): boolean {
  return config.pixelId.trim().length > 0 && config.accessToken.trim().length > 0;
}

/**
 * Filter campaign query parameters to the Meta attribution whitelist (`utm_*`, `fbclid`),
 * matching `MetaEvents.Attribution` in `MetaEvents.cs`.
 */
export function filterMetaAttribution(
  campaign: Record<string, string | null | undefined> | null | undefined,
): Record<string, string> | null {
  if (!campaign) {
    return null;
  }

  const safe: Record<string, string> = {};
  let count = 0;
  for (const [key, rawValue] of Object.entries(campaign)) {
    if (!ALLOWED_ATTRIBUTION_KEY_SET.has(key)) {
      continue;
    }
    const valid = shortValue(rawValue, 500);
    if (valid !== null) {
      safe[key] = valid;
      count += 1;
    }
  }

  return count === 0 ? null : safe;
}

export function sanitizeMetaAttribution(
  campaign: Record<string, string | null | undefined> | null | undefined,
): string | null {
  const safe = filterMetaAttribution(campaign);
  return safe ? JSON.stringify(safe) : null;
}

export async function hashMetaValue(value: string): Promise<string> {
  return sha256Hex(value.trim().toLowerCase());
}

/**
 * Convert a Vietnamese phone number to Meta CAPI `ph` format (`84` + phone without leading `0`s).
 * Preserves 10-digit numbers starting with `084` (`0841234567` -> `84841234567`).
 */
export function normalizeMetaVietnamPhone(phone: string): string {
  const digitsOnly = phone.trim().replace(/\D/g, '');
  const withoutLeadingZeros = digitsOnly.replace(/^0+/, '');
  if (!withoutLeadingZeros) {
    return '';
  }
  if (withoutLeadingZeros.startsWith('84') && withoutLeadingZeros.length === 11) {
    return withoutLeadingZeros;
  }
  return `84${withoutLeadingZeros}`;
}

/**
 * Split a Vietnamese recipient full name into Meta `fn` (given name = last word)
 * and `ln` (family name = first word), matching `MetaEvents.cs`.
 */
export function splitVietnameseRecipientName(recipientName: string): {
  firstName: string | null;
  lastName: string | null;
} {
  const parts = recipientName
    .split(/\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  if (parts.length === 0) {
    return { firstName: null, lastName: null };
  }

  return {
    firstName: parts[parts.length - 1],
    lastName: parts[0],
  };
}

export function resolveMetaEventSourceUrl(
  sourceUrl: string | null | undefined,
  requestOrigin: string,
): string {
  if (sourceUrl) {
    try {
      const uri = new URL(sourceUrl);
      if (
        (uri.protocol === 'https:' || uri.protocol === 'http:') &&
        uri.username.length === 0 &&
        uri.password.length === 0
      ) {
        return `${uri.origin}${uri.pathname}`;
      }
    } catch {
      // Fall back to request origin below.
    }
  }

  return `${requestOrigin.replace(/\/+$/, '')}/`;
}

export function extractMetaRequestContext(request: Request): MetaRequestContext {
  const forwardedFor = request.headers.get('x-forwarded-for');
  const clientIpAddress =
    request.headers.get('cf-connecting-ip') ??
    forwardedFor?.split(',')[0]?.trim() ??
    null;

  let requestOrigin = 'https://baobitaman.asia';
  try {
    requestOrigin = new URL(request.url).origin;
  } catch {
    // Keep fallback origin.
  }

  return {
    userAgent: request.headers.get('user-agent'),
    clientIpAddress,
    requestOrigin,
  };
}

/**
 * Validate browser-relayed Meta event payload matching `MetaEndpoints.cs` (`POST /api/meta/events`).
 */
export function validateMetaBrowserInput(input: MetaBrowserEventInput): boolean {
  if (!input || !ALLOWED_BROWSER_EVENT_SET.has(input.name)) {
    return false;
  }
  if (!input.id || !UUID_REGEX.test(input.id) || input.id.toLowerCase() === EMPTY_UUID) {
    return false;
  }
  if (!input.data || typeof input.data !== 'object') {
    return false;
  }
  if (input.data.content_ids) {
    if (!Array.isArray(input.data.content_ids) || input.data.content_ids.length > 150) {
      return false;
    }
    if (input.data.content_ids.some((sku) => typeof sku !== 'string' || sku.length > 100)) {
      return false;
    }
  }
  if (typeof input.data.content_name === 'string' && input.data.content_name.length > 250) {
    return false;
  }
  if (typeof input.sourceUrl === 'string' && input.sourceUrl.length > 2000) {
    return false;
  }
  if (typeof input.data.value === 'number' && input.data.value < 0) {
    return false;
  }
  return true;
}

function buildBaseUserData(
  match: MetaBrowserMatch | null | undefined,
  requestContext: MetaRequestContext,
): Record<string, string> {
  const user: Record<string, string> = {};
  const add = (key: string, value: string | null | undefined) => {
    if (value && value.trim().length > 0) {
      user[key] = value;
    }
  };

  add('client_user_agent', shortValue(requestContext.userAgent, 1024));
  add('client_ip_address', requestContext.clientIpAddress);
  add('fbp', shortValue(match?.fbp, 255));
  add('fbc', shortValue(match?.fbc, 600));
  return user;
}

export function buildBrowserEventPayload(
  input: MetaBrowserEventInput,
  requestContext: MetaRequestContext,
  nowMs = Date.now(),
): MetaEventPayload {
  const match: MetaBrowserMatch = {
    fbp: input.fbp,
    fbc: input.fbc,
    sourceUrl: input.sourceUrl,
  };

  return {
    event_name: input.name,
    event_id: input.id,
    event_time: Math.floor(nowMs / 1000),
    action_source: 'website',
    event_source_url: resolveMetaEventSourceUrl(match.sourceUrl, requestContext.requestOrigin),
    user_data: buildBaseUserData(match, requestContext),
    custom_data: stripNullishProperties((input.data ?? {}) as Record<string, unknown>),
  };
}

/**
 * Build a Meta CAPI `Purchase` event payload with `event_id = order.id` for browser Pixel deduplication
 * and SHA-256 hashed customer PII (`ph`, `fn`, `ln`, `st`, `country = "vn"`).
 */
export async function buildPurchasePayload(
  input: MetaPurchaseEventInput,
  nowMs = Date.now(),
): Promise<MetaEventPayload> {
  const { order, browserMatch, requestContext } = input;
  const user = buildBaseUserData(browserMatch, requestContext);

  const normalizedPhone = normalizeMetaVietnamPhone(order.recipientPhone);
  const { firstName, lastName } = splitVietnameseRecipientName(order.recipientName);
  const compactProvince = order.provinceName.replaceAll(' ', '');

  const [phHash, fnHash, lnHash, stHash, countryHash] = await Promise.all([
    normalizedPhone ? hashMetaValue(normalizedPhone) : Promise.resolve(null),
    firstName ? hashMetaValue(firstName) : Promise.resolve(null),
    lastName ? hashMetaValue(lastName) : Promise.resolve(null),
    compactProvince.trim() ? hashMetaValue(compactProvince) : Promise.resolve(null),
    hashMetaValue('vn'),
  ]);

  if (phHash) user.ph = phHash;
  if (fnHash) user.fn = fnHash;
  if (lnHash) user.ln = lnHash;
  if (stHash) user.st = stHash;
  user.country = countryHash;

  const purchaseLines = order.items.filter((line) => line.lineType === 'Purchase');
  const numItems = purchaseLines.reduce((sum, line) => sum + line.quantity, 0);

  return {
    event_name: 'Purchase',
    event_id: order.id,
    event_time: Math.floor(nowMs / 1000),
    action_source: 'website',
    event_source_url: resolveMetaEventSourceUrl(
      browserMatch?.sourceUrl,
      requestContext.requestOrigin,
    ),
    user_data: user,
    custom_data: {
      order_id: order.publicOrderCode,
      content_ids: purchaseLines.map((line) => line.productSku),
      num_items: numItems,
      value: order.totalVnd,
      currency: 'VND',
    },
  };
}

/**
 * Send a single Meta Conversions API event to Facebook Graph API (`v25.0`, 8s timeout).
 */
export async function sendMetaEvent(
  payload: MetaEventPayload | string,
  config: MetaCapiConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  if (!isMetaCapiEnabled(config)) {
    return false;
  }

  let parsedPayload: unknown;
  try {
    parsedPayload = typeof payload === 'string' ? JSON.parse(payload) : payload;
  } catch {
    return false;
  }

  const version = config.graphVersion?.trim() || DEFAULT_META_GRAPH_VERSION;
  const testEventCode = shortValue(config.testEventCode?.trim(), 100);
  const body =
    testEventCode !== null
      ? { data: [parsedPayload], test_event_code: testEventCode }
      : { data: [parsedPayload] };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), META_TIMEOUT_MS);

  try {
    const response = await fetchImpl(
      `https://graph.facebook.com/${version}/${encodeURIComponent(config.pixelId.trim())}/events`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.accessToken.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      },
    );

    return response.ok;
  } catch (error) {
    console.warn(
      JSON.stringify({
        level: 'warn',
        message: 'meta_capi_send_exception',
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return false;
  } finally {
    clearTimeout(timeoutId);
  }
}
