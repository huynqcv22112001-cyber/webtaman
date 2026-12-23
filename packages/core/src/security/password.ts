import { base64ToBytes, bytesToBase64, randomBytes, timingSafeEqual } from './cryptoUtils.ts';

/**
 * Cloudflare Workers Web Crypto enforces a hard cap of 100,000 PBKDF2 iterations.
 * ASP.NET Core Identity v3 (.NET 8/9/10) also defaults to 100,000 PBKDF2-HMAC-SHA512
 * iterations, which executes natively in C++ in <5ms on Workers.
 */
export const MAX_WORKERS_PBKDF2_ITERATIONS = 100_000;
export const DEFAULT_PBKDF2_ITERATIONS = 100_000;

const DEFAULT_SALT_LENGTH = 16;
const DEFAULT_SUBKEY_LENGTH = 32;
const ASPNET_V2_ITERATIONS = 1_000;
const ASPNET_V2_SALT_LENGTH = 16;
const ASPNET_V2_SUBKEY_LENGTH = 32;
const MAX_VERIFY_ITERATIONS = 1_000_000;

const textEncoder = new TextEncoder();

export type PasswordHashFormat = 'v1' | 'aspnet-v3';

export interface HashPasswordOptions {
  iterations?: number;
  format?: PasswordHashFormat;
}

export interface PasswordVerifyDetail {
  valid: boolean;
  needsRehash: boolean;
  format: 'v1' | 'aspnet-v3' | 'aspnet-v2' | 'unknown';
}

type Pbkdf2HashAlgorithm = 'SHA-1' | 'SHA-256' | 'SHA-512';

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function derivePbkdf2(
  password: string,
  salt: Uint8Array,
  iterations: number,
  hash: Pbkdf2HashAlgorithm,
  keyLengthBytes: number,
): Promise<Uint8Array> {
  const passwordBytes = textEncoder.encode(password);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(passwordBytes),
    'PBKDF2',
    false,
    ['deriveBits'],
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash,
      salt: toArrayBuffer(salt),
      iterations,
    },
    keyMaterial,
    keyLengthBytes * 8,
  );

  return new Uint8Array(derivedBits);
}

function mapAspNetPrfToHash(prf: number): Pbkdf2HashAlgorithm | null {
  switch (prf) {
    case 0:
      return 'SHA-1';
    case 1:
      return 'SHA-256';
    case 2:
      return 'SHA-512';
    default:
      return null;
  }
}

/**
 * Hash a password using Web Crypto PBKDF2-HMAC-SHA512.
 * Defaults to Workers-native format `v1:pbkdf2-sha512:<iterations>:<saltB64>:<hashB64>`
 * with 100,000 iterations (native C++ on V8, <5ms CPU).
 * Also supports encoding in ASP.NET Core Identity v3 binary format when `format: 'aspnet-v3'`.
 */
export async function hashPassword(
  password: string,
  options?: HashPasswordOptions,
): Promise<string> {
  const iterations = options?.iterations ?? DEFAULT_PBKDF2_ITERATIONS;
  if (
    !Number.isInteger(iterations) ||
    iterations < 1 ||
    iterations > MAX_WORKERS_PBKDF2_ITERATIONS
  ) {
    throw new RangeError(
      `PBKDF2 iterations must be an integer between 1 and ${MAX_WORKERS_PBKDF2_ITERATIONS}.`,
    );
  }

  const format: PasswordHashFormat = options?.format ?? 'v1';
  const salt = randomBytes(DEFAULT_SALT_LENGTH);
  const subkey = await derivePbkdf2(password, salt, iterations, 'SHA-512', DEFAULT_SUBKEY_LENGTH);

  if (format === 'aspnet-v3') {
    const buffer = new Uint8Array(13 + salt.length + subkey.length);
    const view = new DataView(buffer.buffer);
    buffer[0] = 0x01; // ASP.NET Identity v3 format marker
    view.setUint32(1, 2, false); // PRF = HMACSHA512 (big-endian)
    view.setUint32(5, iterations, false); // iterCount (big-endian)
    view.setUint32(9, salt.length, false); // saltLength (big-endian)
    buffer.set(salt, 13);
    buffer.set(subkey, 13 + salt.length);
    return bytesToBase64(buffer);
  }

  return `v1:pbkdf2-sha512:${iterations}:${bytesToBase64(salt)}:${bytesToBase64(subkey)}`;
}

async function verifyV1Format(
  password: string,
  storedHash: string,
): Promise<PasswordVerifyDetail> {
  const parts = storedHash.split(':');
  if (parts.length !== 5 || parts[0] !== 'v1') {
    return { valid: false, needsRehash: false, format: 'unknown' };
  }

  const algPart = parts[1];
  let hashAlg: Pbkdf2HashAlgorithm;
  if (algPart === 'pbkdf2-sha512') {
    hashAlg = 'SHA-512';
  } else if (algPart === 'pbkdf2-sha256') {
    hashAlg = 'SHA-256';
  } else {
    return { valid: false, needsRehash: false, format: 'unknown' };
  }

  const iterStr = parts[2];
  if (!/^\d+$/.test(iterStr)) {
    return { valid: false, needsRehash: false, format: 'unknown' };
  }
  const iterations = Number.parseInt(iterStr, 10);
  if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > MAX_VERIFY_ITERATIONS) {
    return { valid: false, needsRehash: false, format: 'unknown' };
  }

  let salt: Uint8Array;
  let expectedSubkey: Uint8Array;
  try {
    salt = base64ToBytes(parts[3]);
    expectedSubkey = base64ToBytes(parts[4]);
  } catch {
    return { valid: false, needsRehash: false, format: 'unknown' };
  }

  if (salt.length < 8 || expectedSubkey.length < 16) {
    return { valid: false, needsRehash: false, format: 'unknown' };
  }

  try {
    const actualSubkey = await derivePbkdf2(
      password,
      salt,
      iterations,
      hashAlg,
      expectedSubkey.length,
    );
    const valid = timingSafeEqual(actualSubkey, expectedSubkey);
    const needsRehash =
      valid && (hashAlg !== 'SHA-512' || iterations < DEFAULT_PBKDF2_ITERATIONS);
    return { valid, needsRehash, format: 'v1' };
  } catch {
    return { valid: false, needsRehash: false, format: 'v1' };
  }
}

async function verifyAspNetIdentityFormat(
  password: string,
  storedHash: string,
): Promise<PasswordVerifyDetail> {
  let decoded: Uint8Array;
  try {
    decoded = base64ToBytes(storedHash);
  } catch {
    return { valid: false, needsRehash: false, format: 'unknown' };
  }

  if (decoded.length === 0) {
    return { valid: false, needsRehash: false, format: 'unknown' };
  }

  const marker = decoded[0];

  // ASP.NET Core Identity v3: 0x01 + PRF(4B BE) + iterCount(4B BE) + saltLen(4B BE) + salt + subkey
  if (marker === 0x01) {
    if (decoded.length < 13 + 16 + 16) {
      return { valid: false, needsRehash: false, format: 'aspnet-v3' };
    }

    const view = new DataView(decoded.buffer, decoded.byteOffset, decoded.byteLength);
    const prfCode = view.getUint32(1, false);
    const iterations = view.getUint32(5, false);
    const saltLength = view.getUint32(9, false);
    const hashAlg = mapAspNetPrfToHash(prfCode);

    if (
      !hashAlg ||
      iterations < 1 ||
      iterations > MAX_VERIFY_ITERATIONS ||
      saltLength < 16 ||
      13 + saltLength >= decoded.length
    ) {
      return { valid: false, needsRehash: false, format: 'aspnet-v3' };
    }

    const subkeyLength = decoded.length - 13 - saltLength;
    if (subkeyLength < 16) {
      return { valid: false, needsRehash: false, format: 'aspnet-v3' };
    }

    const salt = decoded.subarray(13, 13 + saltLength);
    const expectedSubkey = decoded.subarray(13 + saltLength);

    try {
      const actualSubkey = await derivePbkdf2(password, salt, iterations, hashAlg, subkeyLength);
      const valid = timingSafeEqual(actualSubkey, expectedSubkey);
      const needsRehash =
        valid && (hashAlg !== 'SHA-512' || iterations < DEFAULT_PBKDF2_ITERATIONS);
      return { valid, needsRehash, format: 'aspnet-v3' };
    } catch {
      return { valid: false, needsRehash: false, format: 'aspnet-v3' };
    }
  }

  // ASP.NET Identity v2 legacy: 0x00 + 16-byte salt + 32-byte PBKDF2-HMAC-SHA1(1000) subkey
  if (marker === 0x00 && decoded.length === 1 + ASPNET_V2_SALT_LENGTH + ASPNET_V2_SUBKEY_LENGTH) {
    const salt = decoded.subarray(1, 1 + ASPNET_V2_SALT_LENGTH);
    const expectedSubkey = decoded.subarray(1 + ASPNET_V2_SALT_LENGTH);
    try {
      const actualSubkey = await derivePbkdf2(
        password,
        salt,
        ASPNET_V2_ITERATIONS,
        'SHA-1',
        ASPNET_V2_SUBKEY_LENGTH,
      );
      const valid = timingSafeEqual(actualSubkey, expectedSubkey);
      return { valid, needsRehash: valid, format: 'aspnet-v2' };
    } catch {
      return { valid: false, needsRehash: false, format: 'aspnet-v2' };
    }
  }

  return { valid: false, needsRehash: false, format: 'unknown' };
}

/**
 * Verify a password against either our Workers-native `v1:pbkdf2-sha512:...` format
 * or an imported ASP.NET Core Identity v3 (or v2) Base64 password hash.
 */
export async function verifyPasswordDetailed(
  password: string,
  storedHash: string | null | undefined,
): Promise<PasswordVerifyDetail> {
  if (!password || !storedHash || !storedHash.trim()) {
    return { valid: false, needsRehash: false, format: 'unknown' };
  }

  const trimmed = storedHash.trim();
  if (trimmed.startsWith('v1:')) {
    return verifyV1Format(password, trimmed);
  }

  return verifyAspNetIdentityFormat(password, trimmed);
}

export async function verifyPassword(
  password: string,
  storedHash: string | null | undefined,
): Promise<boolean> {
  const result = await verifyPasswordDetailed(password, storedHash);
  return result.valid;
}
