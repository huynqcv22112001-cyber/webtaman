import type { AdminSessionPrincipal } from '../contracts/env.ts';
import {
  base64UrlDecode,
  base64UrlDecodeToBytes,
  base64UrlEncode,
  hmacSha256Bytes,
  timingSafeEqual,
} from './cryptoUtils.ts';

export const DEFAULT_ADMIN_COOKIE_NAME = 'taman_admin_session';
export const DEFAULT_ADMIN_SESSION_HOURS = 12;

const VALID_COOKIE_NAME_REGEX = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

export interface AdminSessionPayload {
  sub: string;
  username: string;
  displayName: string;
  role: string;
  iat: number;
  exp: number;
}

export interface SetSessionCookieOptions {
  token: string;
  cookieName?: string;
  sessionHours?: number;
  secure?: boolean;
  path?: string;
  sameSite?: 'Lax' | 'Strict' | 'None';
}

export interface ClearSessionCookieOptions {
  cookieName?: string;
  secure?: boolean;
  path?: string;
  sameSite?: 'Lax' | 'Strict' | 'None';
}

function resolveCookieName(cookieName?: string): string {
  const trimmed = cookieName?.trim() ?? '';
  if (trimmed && VALID_COOKIE_NAME_REGEX.test(trimmed)) {
    return trimmed;
  }
  return DEFAULT_ADMIN_COOKIE_NAME;
}

function resolveSessionHours(sessionHours?: number): number {
  return typeof sessionHours === 'number' && Number.isFinite(sessionHours) && sessionHours > 0
    ? sessionHours
    : DEFAULT_ADMIN_SESSION_HOURS;
}

/**
 * Parse a named cookie value from an HTTP `Cookie` request header.
 */
export function parseSessionCookie(
  cookieHeader: string | null | undefined,
  cookieName = DEFAULT_ADMIN_COOKIE_NAME,
): string | null {
  if (!cookieHeader) {
    return null;
  }

  const targetName = resolveCookieName(cookieName);
  const parts = cookieHeader.split(';');
  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (!part) {
      continue;
    }
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const name = part.slice(0, eqIndex).trim();
    if (name !== targetName) {
      continue;
    }
    let value = part.slice(eqIndex + 1).trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1);
    }
    if (!value) {
      return null;
    }
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }

  return null;
}

/**
 * Create an HMAC-SHA256 signed session cookie token in the form:
 * `base64url(payloadJson).base64url(hmacSha256(secret, encodedPayload))`
 */
export async function createSessionToken(
  principal: AdminSessionPrincipal,
  secret: string,
  sessionHours = DEFAULT_ADMIN_SESSION_HOURS,
  nowMs = Date.now(),
): Promise<string> {
  if (!secret || !secret.trim()) {
    throw new Error('Admin session secret must be configured.');
  }

  const hours = resolveSessionHours(sessionHours);
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + Math.floor(hours * 3600);

  const payload: AdminSessionPayload = {
    sub: principal.id,
    username: principal.username,
    displayName: principal.displayName,
    role: principal.role,
    iat,
    exp,
  };

  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signatureBytes = await hmacSha256Bytes(secret, encodedPayload);
  const encodedSignature = base64UrlEncode(signatureBytes);

  return `${encodedPayload}.${encodedSignature}`;
}

/**
 * Verify an HMAC-SHA256 signed session token and validate expiration.
 * Uses constant-time signature comparison. Returns `null` if invalid or expired.
 */
export async function verifySessionToken(
  token: string | null | undefined,
  secret: string,
  nowMs = Date.now(),
): Promise<AdminSessionPayload | null> {
  if (!token || !secret || !secret.trim()) {
    return null;
  }

  const dotIndex = token.indexOf('.');
  if (dotIndex <= 0 || dotIndex !== token.lastIndexOf('.')) {
    return null;
  }

  const encodedPayload = token.slice(0, dotIndex);
  const encodedSignature = token.slice(dotIndex + 1);
  if (!encodedPayload || !encodedSignature) {
    return null;
  }

  const providedSigBytes = base64UrlDecodeToBytes(encodedSignature);
  if (!providedSigBytes) {
    return null;
  }

  const expectedSigBytes = await hmacSha256Bytes(secret, encodedPayload);
  if (!timingSafeEqual(expectedSigBytes, providedSigBytes)) {
    return null;
  }

  const payloadJson = base64UrlDecode(encodedPayload);
  if (!payloadJson) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(payloadJson);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object') {
    return null;
  }

  const candidate = parsed as Partial<AdminSessionPayload>;
  if (
    typeof candidate.sub !== 'string' ||
    !candidate.sub ||
    typeof candidate.username !== 'string' ||
    !candidate.username ||
    typeof candidate.displayName !== 'string' ||
    typeof candidate.role !== 'string' ||
    !candidate.role ||
    typeof candidate.iat !== 'number' ||
    !Number.isFinite(candidate.iat) ||
    typeof candidate.exp !== 'number' ||
    !Number.isFinite(candidate.exp) ||
    candidate.exp <= candidate.iat
  ) {
    return null;
  }

  const nowSec = Math.floor(nowMs / 1000);
  if (candidate.exp <= nowSec) {
    return null;
  }

  return {
    sub: candidate.sub,
    username: candidate.username,
    displayName: candidate.displayName,
    role: candidate.role,
    iat: candidate.iat,
    exp: candidate.exp,
  };
}

/**
 * Determine whether a valid session should be re-issued for sliding expiration.
 * Matches ASP.NET Core Cookie Authentication: renew once at least 50% of the
 * session window has elapsed while the token is still unexpired.
 */
export function shouldRenewSliding(
  payload: AdminSessionPayload,
  sessionHours = DEFAULT_ADMIN_SESSION_HOURS,
  nowMs = Date.now(),
): boolean {
  const nowSec = Math.floor(nowMs / 1000);
  const remainingSec = payload.exp - nowSec;
  if (remainingSec <= 0) {
    return false;
  }

  const configuredWindowSec = Math.floor(resolveSessionHours(sessionHours) * 3600);
  const tokenLifetimeSec = payload.exp - payload.iat;
  const effectiveWindowSec =
    tokenLifetimeSec > 0 ? Math.min(tokenLifetimeSec, configuredWindowSec) : configuredWindowSec;
  const elapsedSec = nowSec - payload.iat;

  return elapsedSec >= effectiveWindowSec / 2;
}

export function sessionPayloadToPrincipal(payload: AdminSessionPayload): AdminSessionPrincipal {
  return {
    id: payload.sub,
    username: payload.username,
    displayName: payload.displayName,
    role: payload.role,
  };
}

export function isHttpsRequest(request: Request): boolean {
  const forwardedProto = request.headers.get('x-forwarded-proto');
  if (forwardedProto) {
    const firstProto = forwardedProto.split(',')[0]?.trim().toLowerCase();
    if (firstProto === 'https') {
      return true;
    }
    if (firstProto === 'http') {
      return false;
    }
  }
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Build the `Set-Cookie` header for an authenticated admin session.
 * Matches ASP.NET Core cookie settings: `HttpOnly; Path=/; SameSite=Lax; Max-Age=...`
 * plus `Secure` on HTTPS requests.
 */
export function buildSetSessionCookieHeader(options: SetSessionCookieOptions): string {
  const cookieName = resolveCookieName(options.cookieName);
  const hours = resolveSessionHours(options.sessionHours);
  const maxAge = Math.floor(hours * 3600);
  const path = options.path?.trim() || '/';
  const sameSite = options.sameSite ?? 'Lax';
  const secure = options.secure ?? false;

  const directives = [
    `${cookieName}=${options.token}`,
    `Path=${path}`,
    'HttpOnly',
    `SameSite=${sameSite}`,
    `Max-Age=${maxAge}`,
  ];

  if (secure) {
    directives.push('Secure');
  }

  return directives.join('; ');
}

/**
 * Build the `Set-Cookie` header that expires and clears the admin session cookie.
 */
export function buildClearSessionCookieHeader(options?: ClearSessionCookieOptions): string {
  const cookieName = resolveCookieName(options?.cookieName);
  const path = options?.path?.trim() || '/';
  const sameSite = options?.sameSite ?? 'Lax';
  const secure = options?.secure ?? false;

  const directives = [
    `${cookieName}=`,
    `Path=${path}`,
    'HttpOnly',
    `SameSite=${sameSite}`,
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];

  if (secure) {
    directives.push('Secure');
  }

  return directives.join('; ');
}
