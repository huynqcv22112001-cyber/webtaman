const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false });

type OptionalTimingSafeSubtle = {
  timingSafeEqual?: (a: ArrayBufferView | ArrayBuffer, b: ArrayBufferView | ArrayBuffer) => boolean;
};

/**
 * Copy a Uint8Array into a fresh ArrayBuffer-backed Uint8Array so it always
 * satisfies Web Crypto BufferSource typing across ES2022, Node, and Workers.
 */
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function toBytes(input: string | Uint8Array): Uint8Array {
  return typeof input === 'string' ? textEncoder.encode(input) : input;
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array | null {
  const trimmed = hex.trim();
  if (trimmed.length === 0 || trimmed.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(trimmed)) {
    return null;
  }
  const bytes = new Uint8Array(trimmed.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(trimmed.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = toBytes(input);
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlDecodeToBytes(input: string): Uint8Array | null {
  if (!input || !/^[A-Za-z0-9\-_]+$/.test(input)) {
    return null;
  }
  const mod = input.length % 4;
  if (mod === 1) {
    return null;
  }
  const padded =
    input.replace(/-/g, '+').replace(/_/g, '/') + (mod === 0 ? '' : '='.repeat(4 - mod));
  try {
    return base64ToBytes(padded);
  } catch {
    return null;
  }
}

export function base64UrlDecode(input: string): string | null {
  const bytes = base64UrlDecodeToBytes(input);
  if (!bytes) {
    return null;
  }
  try {
    return textDecoder.decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Constant-time byte-array equality comparison.
 * Uses Cloudflare Workers' native `crypto.subtle.timingSafeEqual` when available
 * and falls back to a constant-time XOR loop in standard Web Crypto / Node runtimes.
 */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  const subtle = crypto.subtle as OptionalTimingSafeSubtle;

  if (a.byteLength === b.byteLength) {
    if (a.byteLength === 0) {
      return true;
    }
    if (typeof subtle.timingSafeEqual === 'function') {
      return subtle.timingSafeEqual(a, b);
    }
    let diff = 0;
    for (let i = 0; i < a.byteLength; i++) {
      diff |= a[i] ^ b[i];
    }
    return diff === 0;
  }

  // Perform constant-time dummy work when lengths differ to avoid an immediate short-circuit.
  // Because a.byteLength ^ b.byteLength is non-zero and we only OR bits into `diff`,
  // `diff` is guaranteed non-zero when lengths differ.
  let diff = a.byteLength ^ b.byteLength;
  const maxLen = Math.max(a.byteLength, b.byteLength);
  for (let i = 0; i < maxLen; i++) {
    const av = a.byteLength > 0 ? a[i % a.byteLength] : 0;
    const bv = b.byteLength > 0 ? b[i % b.byteLength] : 0;
    diff |= av ^ bv;
  }
  return diff === 0;
}

export function timingSafeEqualString(a: string, b: string): boolean {
  return timingSafeEqual(textEncoder.encode(a), textEncoder.encode(b));
}

/**
 * Constant-time string comparison that hashes both inputs to fixed-size SHA-256 digests
 * first so secret lengths are never leaked through timing.
 */
export async function timingSafeEqualHashed(a: string, b: string): Promise<boolean> {
  const [hashA, hashB] = await Promise.all([sha256Bytes(a), sha256Bytes(b)]);
  return timingSafeEqual(hashA, hashB);
}

export async function sha256Bytes(message: string | Uint8Array): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest('SHA-256', toArrayBuffer(toBytes(message)));
  return new Uint8Array(digest);
}

export async function sha256Hex(message: string | Uint8Array): Promise<string> {
  return bytesToHex(await sha256Bytes(message));
}

export async function hmacSha256Bytes(
  secret: string | Uint8Array,
  message: string | Uint8Array,
): Promise<Uint8Array> {
  const keyBytes = toBytes(secret);
  const key = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(keyBytes),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, toArrayBuffer(toBytes(message)));
  return new Uint8Array(signature);
}

export async function hmacSha256Hex(
  secret: string | Uint8Array,
  message: string | Uint8Array,
): Promise<string> {
  return bytesToHex(await hmacSha256Bytes(secret, message));
}

export function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

export function randomUuidCompact(): string {
  return crypto.randomUUID().replaceAll('-', '');
}
