import { pbkdf2Sync, randomBytes as nodeRandomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { MEDIA_MAX_FILE_SIZE_BYTES } from '../../src/contracts/storage.ts';
import { DomainError } from '../../src/http/problemDetails.ts';
import {
  base64UrlDecode,
  base64UrlEncode,
  buildClearSessionCookieHeader,
  buildSetSessionCookieHeader,
  createSessionToken,
  hashPassword,
  hmacSha256Hex,
  isHttpsRequest,
  parseSessionCookie,
  sessionPayloadToPrincipal,
  sha256Hex,
  shouldRenewSliding,
  timingSafeEqual,
  timingSafeEqualHashed,
  timingSafeEqualString,
  verifyPassword,
  verifyPasswordDetailed,
  verifySessionToken,
} from '../../src/security/index.ts';
import {
  KvMediaStorage,
  MEDIA_CACHE_CONTROL_HEADER,
  buildMediaUploadKey,
  buildProductUploadKey,
  extractStorageKeyFromUploadUrl,
  normalizeUploadFolder,
  serveUploadFromStorage,
  validateAndSanitizeProductUpload,
  validateAndSanitizeUpload,
} from '../../src/storage/index.ts';

function buildAspNetIdentityV3HashFromNode(
  password: string,
  prfCode: 0 | 1 | 2,
  iterations: number,
): string {
  const digestAlg = prfCode === 0 ? 'sha1' : prfCode === 1 ? 'sha256' : 'sha512';
  const salt = nodeRandomBytes(16);
  const subkey = pbkdf2Sync(password, salt, iterations, 32, digestAlg);

  const output = Buffer.alloc(13 + salt.length + subkey.length);
  output[0] = 0x01; // ASP.NET Identity v3 format marker
  output.writeUInt32BE(prfCode, 1);
  output.writeUInt32BE(iterations, 5);
  output.writeUInt32BE(salt.length, 9);
  salt.copy(output, 13);
  subkey.copy(output, 13 + salt.length);
  return output.toString('base64');
}

function createMockKvNamespace(): KVNamespace {
  const store = new Map<string, { value: ArrayBuffer; metadata: unknown }>();

  const mock = {
    async put(
      key: string,
      value: string | ArrayBuffer | ArrayBufferView,
      options?: { metadata?: unknown },
    ): Promise<void> {
      let buf: ArrayBuffer;
      if (typeof value === 'string') {
        const enc = new TextEncoder().encode(value);
        const copy = new Uint8Array(enc.byteLength);
        copy.set(enc);
        buf = copy.buffer;
      } else if (value instanceof ArrayBuffer) {
        buf = value.slice(0);
      } else {
        const view = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
        const copy = new Uint8Array(view.byteLength);
        copy.set(view);
        buf = copy.buffer;
      }
      store.set(key, { value: buf, metadata: options?.metadata ?? null });
    },
    async getWithMetadata<Metadata = unknown>(
      key: string,
      type?: string,
    ): Promise<{ value: ArrayBuffer | string | null; metadata: Metadata | null; cacheStatus: string | null }> {
      const entry = store.get(key);
      if (!entry) {
        return { value: null, metadata: null, cacheStatus: null };
      }
      if (type === 'arrayBuffer') {
        return {
          value: entry.value.slice(0),
          metadata: entry.metadata as Metadata,
          cacheStatus: null,
        };
      }
      return {
        value: new TextDecoder().decode(entry.value),
        metadata: entry.metadata as Metadata,
        cacheStatus: null,
      };
    },
    async delete(key: string): Promise<void> {
      store.delete(key);
    },
  };

  return mock as unknown as KVNamespace;
}

describe('Security: cryptoUtils', () => {
  it('performs constant-time comparisons safely across equal, mismatched, and different-length inputs', async () => {
    const a = new Uint8Array([1, 2, 3, 4]);
    const b = new Uint8Array([1, 2, 3, 4]);
    const c = new Uint8Array([1, 2, 3, 5]);
    const d = new Uint8Array([1, 2, 3]);

    expect(timingSafeEqual(a, b)).toBe(true);
    expect(timingSafeEqual(new Uint8Array(), new Uint8Array())).toBe(true);
    expect(timingSafeEqual(a, c)).toBe(false);
    expect(timingSafeEqual(a, d)).toBe(false);
    expect(timingSafeEqualString('secret-token', 'secret-token')).toBe(true);
    expect(timingSafeEqualString('secret-token', 'secret-tokeN')).toBe(false);
    expect(await timingSafeEqualHashed('secret-token', 'secret-token')).toBe(true);
    expect(await timingSafeEqualHashed('secret-token', 'different')).toBe(false);
  });

  it('computes RFC-compliant SHA-256, HMAC-SHA256, and base64url round-trips', async () => {
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(await hmacSha256Hex('key', 'The quick brown fox jumps over the lazy dog')).toBe(
      'f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8',
    );

    const encoded = base64UrlEncode('Quản trị viên Tâm An +/= test');
    expect(encoded).not.toMatch(/[+/=]/);
    expect(base64UrlDecode(encoded)).toBe('Quản trị viên Tâm An +/= test');
    expect(base64UrlDecode('***invalid***')).toBeNull();
  });
});

describe('Security: PBKDF2 password hashing & ASP.NET Core Identity v3 compatibility', () => {
  it('hashes and verifies passwords in Workers-safe v1 PBKDF2-HMAC-SHA512 format', async () => {
    const hash1 = await hashPassword('TamAn@Admin2026!');
    const hash2 = await hashPassword('TamAn@Admin2026!');

    expect(hash1).toMatch(/^v1:pbkdf2-sha512:100000:[A-Za-z0-9+/]+=*:[A-Za-z0-9+/]+=*$/);
    expect(hash1).not.toBe(hash2); // Random salt every time

    expect(await verifyPassword('TamAn@Admin2026!', hash1)).toBe(true);
    expect(await verifyPassword('WrongPassword!', hash1)).toBe(false);

    const detail = await verifyPasswordDetailed('TamAn@Admin2026!', hash1);
    expect(detail).toEqual({ valid: true, needsRehash: false, format: 'v1' });
  });

  it('enforces the Cloudflare Workers 100,000 PBKDF2 iteration ceiling when hashing', async () => {
    await expect(hashPassword('secret', { iterations: 100_001 })).rejects.toThrow(RangeError);
    await expect(hashPassword('secret', { iterations: 0 })).rejects.toThrow(RangeError);
  });

  it('verifies genuine ASP.NET Core Identity v3 PBKDF2 hashes (SHA-512 & SHA-256) and handles malformed inputs', async () => {
    // 1. Real ASP.NET Core .NET 8/9/10 Identity v3 hash (PRF=HMACSHA512, 100,000 iterations)
    const aspNetV3Sha512 = buildAspNetIdentityV3HashFromNode('Admin@TamAn2026', 2, 100_000);
    expect(aspNetV3Sha512.startsWith('AQAAAAIAAYagAAAAE')).toBe(true);
    expect(await verifyPassword('Admin@TamAn2026', aspNetV3Sha512)).toBe(true);
    expect(await verifyPassword('Admin@TamAn2025', aspNetV3Sha512)).toBe(false);
    expect(await verifyPasswordDetailed('Admin@TamAn2026', aspNetV3Sha512)).toEqual({
      valid: true,
      needsRehash: false,
      format: 'aspnet-v3',
    });

    // 2. Older ASP.NET Core Identity v3 hash (PRF=HMACSHA256, 10,000 iterations) -> valid & flagged for rehash
    const aspNetV3Sha256 = buildAspNetIdentityV3HashFromNode('LegacyPass#1', 1, 10_000);
    expect(await verifyPasswordDetailed('LegacyPass#1', aspNetV3Sha256)).toEqual({
      valid: true,
      needsRehash: true,
      format: 'aspnet-v3',
    });

    // 3. Encoding directly in aspnet-v3 format via hashPassword
    const generatedAspNet = await hashPassword('Generated@2026', { format: 'aspnet-v3' });
    expect(generatedAspNet.startsWith('AQAAAAIAAYagAAAAE')).toBe(true);
    expect(await verifyPassword('Generated@2026', generatedAspNet)).toBe(true);

    // 4. Malformed / empty stored hashes fail safely without throwing
    expect(await verifyPassword('abc', '')).toBe(false);
    expect(await verifyPassword('abc', null)).toBe(false);
    expect(await verifyPassword('abc', 'not-valid-base64!!!')).toBe(false);
    expect(await verifyPassword('abc', 'v1:pbkdf2-sha512:notanumber:a:b')).toBe(false);
  });
});

describe('Security: Signed Admin Session Cookie & Sliding Expiration', () => {
  const secret = 'super-secret-admin-session-signing-key-2026';
  const principal = {
    id: '22222222-3333-4444-5555-666666666666',
    username: 'admin',
    displayName: 'Quản trị viên Tâm An',
    role: 'Admin',
  };

  it('creates, verifies, and extracts principal from signed session tokens', async () => {
    const issuedAtMs = Date.UTC(2026, 11, 18, 8, 0, 0);
    const token = await createSessionToken(principal, secret, 12, issuedAtMs);

    expect(token.split('.')).toHaveLength(2);

    const verified = await verifySessionToken(token, secret, issuedAtMs + 60_000);
    expect(verified).toEqual({
      sub: principal.id,
      username: 'admin',
      displayName: 'Quản trị viên Tâm An',
      role: 'Admin',
      iat: Math.floor(issuedAtMs / 1000),
      exp: Math.floor(issuedAtMs / 1000) + 12 * 3600,
    });
    expect(sessionPayloadToPrincipal(verified!)).toEqual(principal);

    // Reject wrong secret
    expect(await verifySessionToken(token, 'wrong-secret', issuedAtMs + 60_000)).toBeNull();

    // Reject 1-char tampered signature
    const [payloadPart, sigPart] = token.split('.');
    const badSig = `${sigPart.slice(0, -1)}${sigPart.at(-1) === 'a' ? 'b' : 'a'}`;
    expect(await verifySessionToken(`${payloadPart}.${badSig}`, secret, issuedAtMs + 60_000)).toBeNull();

    // Reject tampered payload
    const forgedPayload = base64UrlEncode(JSON.stringify({ ...verified, role: 'SuperAdmin' }));
    expect(await verifySessionToken(`${forgedPayload}.${sigPart}`, secret, issuedAtMs + 60_000)).toBeNull();

    // Reject expired token (at exactly exp and beyond)
    expect(await verifySessionToken(token, secret, issuedAtMs + 12 * 3600 * 1000)).toBeNull();
    expect(await verifySessionToken(token, secret, issuedAtMs + 13 * 3600 * 1000)).toBeNull();
  });

  it('evaluates 50% sliding expiration window accurately', async () => {
    const issuedAtMs = Date.UTC(2026, 11, 18, 8, 0, 0);
    const token = await createSessionToken(principal, secret, 12, issuedAtMs);
    const payload = (await verifySessionToken(token, secret, issuedAtMs))!;

    // Before 6 hours elapsed -> do not renew
    expect(shouldRenewSliding(payload, 12, issuedAtMs + (6 * 3600 - 1) * 1000)).toBe(false);
    // At exactly 6 hours elapsed (50%) -> renew
    expect(shouldRenewSliding(payload, 12, issuedAtMs + 6 * 3600 * 1000)).toBe(true);
    // At 11h59m -> renew
    expect(shouldRenewSliding(payload, 12, issuedAtMs + (12 * 3600 - 60) * 1000)).toBe(true);
    // Expired -> do not renew
    expect(shouldRenewSliding(payload, 12, issuedAtMs + 12 * 3600 * 1000)).toBe(false);
  });

  it('parses cookies and builds Set-Cookie / Clear-Cookie headers matching ASP.NET Core policy', () => {
    const header = 'foo=bar; taman_admin_session=abc.def; other=1=2';
    expect(parseSessionCookie(header)).toBe('abc.def');
    expect(parseSessionCookie(header, 'other')).toBe('1=2');
    expect(parseSessionCookie(header, 'missing')).toBeNull();
    expect(parseSessionCookie(null)).toBeNull();

    const httpsCookie = buildSetSessionCookieHeader({
      token: 'abc.def',
      sessionHours: 12,
      secure: true,
    });
    expect(httpsCookie).toBe(
      'taman_admin_session=abc.def; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200; Secure',
    );

    const httpCookie = buildSetSessionCookieHeader({
      token: 'abc.def',
      sessionHours: 12,
      secure: false,
    });
    expect(httpCookie).toBe('taman_admin_session=abc.def; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200');
    expect(httpCookie).not.toContain('Secure');

    const clearCookie = buildClearSessionCookieHeader({ secure: true });
    expect(clearCookie).toBe(
      'taman_admin_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure',
    );

    expect(isHttpsRequest(new Request('https://admin.baobitaman.asia/api/admin/auth/me'))).toBe(true);
    expect(isHttpsRequest(new Request('http://localhost:8787/api/admin/auth/me'))).toBe(false);
    expect(
      isHttpsRequest(
        new Request('http://localhost:8787/api/admin/auth/me', {
          headers: { 'x-forwarded-proto': 'https' },
        }),
      ),
    ).toBe(true);
  });
});

describe('Storage: KvMediaStorage, Upload Validation & Edge-Cached Serving', () => {
  it('validates file size, extensions, MIME types, allowed folders, and blocks path traversal', () => {
    expect(normalizeUploadFolder('reviews')).toBe('reviews');
    expect(normalizeUploadFolder('PRODUCTS')).toBe('products');
    expect(normalizeUploadFolder('../../etc')).toBe('cms');
    expect(normalizeUploadFolder('')).toBe('cms');

    // Valid generic media upload with path traversal characters in filename
    const media = validateAndSanitizeUpload(
      {
        name: '../../evil\\Ảnh Hero Rất Dài 1234567890123456789012345678901234567890.WEBP',
        size: 1024,
        type: 'image/webp',
      },
      'showcase',
    );
    expect(media.folder).toBe('showcase');
    expect(media.extension).toBe('.webp');
    expect(media.contentType).toBe('image/webp');
    expect(media.storageKey).toMatch(/^uploads\/showcase\/[a-z0-9-]+-[0-9a-f]{32}\.webp$/);
    expect(media.imageUrl).toBe(`/${media.storageKey}`);
    expect(media.fileName).not.toContain('..');
    // safeBase portion before -<uuid32>.webp must be <= 40 chars
    const basePart = media.fileName.replace(/-[0-9a-f]{32}\.webp$/, '');
    expect(basePart.length).toBeLessThanOrEqual(40);

    // Infers MIME from extension when file.type is empty
    const inferred = validateAndSanitizeProductUpload(
      { name: 'photo.jpg', size: 512, type: '' },
      'CB-8_HAND',
    );
    expect(inferred.folder).toBe('products');
    expect(inferred.contentType).toBe('image/jpeg');
    expect(inferred.storageKey).toMatch(/^uploads\/products\/cb-8-hand-[0-9a-f]{32}\.jpg$/);

    // Direct key builders
    expect(buildProductUploadKey('BAG-M', '.png').storageKey).toMatch(
      /^uploads\/products\/bag-m-[0-9a-f]{32}\.png$/,
    );
    expect(buildMediaUploadKey('unknown-dir', 'banner.avif').storageKey).toMatch(
      /^uploads\/cms\/banner-[0-9a-f]{32}\.avif$/,
    );

    // Empty file -> 400 EMPTY_IMAGE_FILE
    expect(() =>
      validateAndSanitizeUpload({ name: 'a.png', size: 0, type: 'image/png' }, 'cms'),
    ).toThrowError(DomainError);
    try {
      validateAndSanitizeUpload({ name: 'a.png', size: 0, type: 'image/png' }, 'cms');
    } catch (err) {
      expect((err as DomainError).errorCode).toBe('EMPTY_IMAGE_FILE');
      expect((err as DomainError).status).toBe(400);
    }

    // Over 10 MB -> 400 IMAGE_TOO_LARGE
    try {
      validateAndSanitizeUpload(
        { name: 'huge.png', size: MEDIA_MAX_FILE_SIZE_BYTES + 1, type: 'image/png' },
        'cms',
      );
      expect.unreachable();
    } catch (err) {
      expect((err as DomainError).errorCode).toBe('IMAGE_TOO_LARGE');
      expect((err as DomainError).status).toBe(400);
    }

    // Disallowed extension -> 400 UNSUPPORTED_IMAGE_FORMAT
    try {
      validateAndSanitizeUpload({ name: 'xss.svg', size: 100, type: 'image/svg+xml' }, 'cms');
      expect.unreachable();
    } catch (err) {
      expect((err as DomainError).errorCode).toBe('UNSUPPORTED_IMAGE_FORMAT');
      expect((err as DomainError).status).toBe(400);
    }

    // Disallowed MIME type with valid extension -> 400 UNSUPPORTED_IMAGE_CONTENT_TYPE
    try {
      validateAndSanitizeUpload({ name: 'fake.png', size: 100, type: 'text/html' }, 'cms');
      expect.unreachable();
    } catch (err) {
      expect((err as DomainError).errorCode).toBe('UNSUPPORTED_IMAGE_CONTENT_TYPE');
      expect((err as DomainError).status).toBe(400);
    }
  });

  it('extracts storage keys safely and blocks traversal / non-upload URLs', () => {
    expect(extractStorageKeyFromUploadUrl('/uploads/products/bag-m-1234.webp')).toBe(
      'uploads/products/bag-m-1234.webp',
    );
    expect(extractStorageKeyFromUploadUrl('/uploads/cms/hero.jpg?v=1')).toBe('uploads/cms/hero.jpg');
    expect(extractStorageKeyFromUploadUrl('https://cdn.example.com/uploads/a.png')).toBeNull();
    expect(extractStorageKeyFromUploadUrl('/images/hero.jpg')).toBeNull();
    expect(extractStorageKeyFromUploadUrl('/uploads/../secret.png')).toBeNull();
    expect(extractStorageKeyFromUploadUrl('/uploads/%2e%2e/secret.png')).toBeNull();
    expect(extractStorageKeyFromUploadUrl('/uploads/products/..\\secret.png')).toBeNull();
  });

  it('stores, retrieves, deletes, and serves uploads via KvMediaStorage with Cache-Control, ETag, and Edge Cache', async () => {
    const kv = createMockKvNamespace();
    const storage = new KvMediaStorage(kv);
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const buffer = bytes.buffer.slice(0);

    // Reject path traversal on put and return null on get
    await expect(storage.put('uploads/../evil.png', buffer, 'image/png')).rejects.toMatchObject({
      errorCode: 'INVALID_STORAGE_KEY',
    });
    expect(await storage.get('uploads/../evil.png')).toBeNull();

    // Put -> Get -> Serve
    const key = 'uploads/products/bag-m-abcdef.png';
    await storage.put(key, buffer, 'image/png');

    const stored = await storage.get(key);
    expect(stored).not.toBeNull();
    expect(stored?.contentType).toBe('image/png');
    expect(stored?.size).toBe(8);
    expect(stored?.uploadedAtUtc).toBeTruthy();
    expect(new Uint8Array(stored!.body)).toEqual(bytes);

    // Serve GET without caches.default (Node runtime)
    const getRes = await serveUploadFromStorage(
      new Request(`https://baobitaman.asia/${key}`),
      storage,
    );
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get('content-type')).toBe('image/png');
    expect(getRes.headers.get('content-length')).toBe('8');
    expect(getRes.headers.get('cache-control')).toBe(MEDIA_CACHE_CONTROL_HEADER);
    expect(getRes.headers.get('x-content-type-options')).toBe('nosniff');
    const etag = getRes.headers.get('etag');
    expect(etag).toMatch(/^"[0-9a-f]{32}"$/);
    expect(new Uint8Array(await getRes.arrayBuffer())).toEqual(bytes);

    // Conditional If-None-Match -> 304 Not Modified
    const notModifiedRes = await serveUploadFromStorage(
      new Request(`https://baobitaman.asia/${key}`, {
        headers: { 'If-None-Match': etag! },
      }),
      storage,
    );
    expect(notModifiedRes.status).toBe(304);

    // HEAD request returns headers with empty body; POST returns 405
    const headRes = await serveUploadFromStorage(
      new Request(`https://baobitaman.asia/${key}`, { method: 'HEAD' }),
      storage,
    );
    expect(headRes.status).toBe(200);
    expect(headRes.headers.get('content-type')).toBe('image/png');
    expect((await headRes.arrayBuffer()).byteLength).toBe(0);

    const postRes = await serveUploadFromStorage(
      new Request(`https://baobitaman.asia/${key}`, { method: 'POST' }),
      storage,
    );
    expect(postRes.status).toBe(405);

    // Traversal & missing key -> 404
    expect(
      (await serveUploadFromStorage(new Request('https://baobitaman.asia/uploads/%2e%2e/x.png'), storage))
        .status,
    ).toBe(404);
    expect(
      (await serveUploadFromStorage(new Request('https://baobitaman.asia/uploads/cms/missing.png'), storage))
        .status,
    ).toBe(404);

    // Edge Cache integration (`caches.default`) + `ctx.waitUntil` preserving receiver `this`
    const cacheEntries = new Map<string, Response>();
    const mockEdgeCache = {
      match: vi.fn(async (req: Request) => cacheEntries.get(req.url)?.clone()),
      put: vi.fn(async (req: Request, res: Response) => {
        cacheEntries.set(req.url, res);
      }),
    };
    const prevCaches = (globalThis as unknown as { caches?: unknown }).caches;
    (globalThis as unknown as { caches: unknown }).caches = { default: mockEdgeCache };

    const waitUntilPromises: Promise<unknown>[] = [];
    const mockCtx = {
      marker: 'ctx-receiver-ok',
      waitUntil(this: { marker?: string }, p: Promise<unknown>) {
        if (this?.marker !== 'ctx-receiver-ok') {
          throw new TypeError('Illegal invocation');
        }
        waitUntilPromises.push(p);
      },
      passThroughOnException() {},
    } as unknown as ExecutionContext;

    try {
      const storageGetSpy = vi.spyOn(storage, 'get');
      const missRes = await serveUploadFromStorage(
        new Request(`https://baobitaman.asia/${key}`),
        storage,
        mockCtx,
      );
      expect(missRes.status).toBe(200);
      expect(storageGetSpy).toHaveBeenCalledTimes(1);
      await Promise.all(waitUntilPromises);
      expect(mockEdgeCache.put).toHaveBeenCalledTimes(1);

      // Second request should be served from Edge Cache without hitting KV storage again
      const hitRes = await serveUploadFromStorage(
        new Request(`https://baobitaman.asia/${key}`),
        storage,
        mockCtx,
      );
      expect(hitRes.status).toBe(200);
      expect(storageGetSpy).toHaveBeenCalledTimes(1);
      expect(new Uint8Array(await hitRes.arrayBuffer())).toEqual(bytes);
    } finally {
      if (prevCaches === undefined) {
        delete (globalThis as unknown as { caches?: unknown }).caches;
      } else {
        (globalThis as unknown as { caches: unknown }).caches = prevCaches;
      }
    }

    // Delete -> subsequent get returns null
    await storage.delete(key);
    expect(await storage.get(key)).toBeNull();
  });
});
