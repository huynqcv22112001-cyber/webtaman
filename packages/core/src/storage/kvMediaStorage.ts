import { ALLOWED_UPLOAD_FOLDERS, type UploadFolder } from '../contracts/enums.ts';
import {
  MEDIA_ALLOWED_EXTENSIONS,
  MEDIA_ALLOWED_MIME_TYPES,
  MEDIA_MAX_FILE_SIZE_BYTES,
  type MediaObject,
  type MediaStorage,
} from '../contracts/storage.ts';
import { DomainError } from '../http/problemDetails.ts';
import { randomUuidCompact, sha256Hex } from '../security/cryptoUtils.ts';

export const UPLOAD_REQUEST_PATH = '/uploads';
export const MEDIA_CACHE_CONTROL_HEADER = 'public, max-age=604800';

const ALLOWED_FOLDER_SET = new Set<string>(ALLOWED_UPLOAD_FOLDERS);
const ALLOWED_EXTENSION_SET = new Set<string>(MEDIA_ALLOWED_EXTENSIONS);
const ALLOWED_MIME_SET = new Set<string>(MEDIA_ALLOWED_MIME_TYPES);

const EXTENSION_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
};

export interface KvMediaMetadata {
  contentType: string;
  size: number;
  uploadedAtUtc: string;
}

export interface UploadFileLike {
  name: string;
  size: number;
  type?: string;
}

export interface UploadKeyResult {
  folder: UploadFolder;
  fileName: string;
  storageKey: string;
  imageUrl: string;
  extension: string;
}

export interface ValidatedUploadDescriptor extends UploadKeyResult {
  contentType: string;
  size: number;
}

/**
 * Temporary Workers KV implementation of `MediaStorage` (Cloudflare Free tier: 1 GB KV).
 *
 * R2 UPGRADE PATH:
 * When enabling Cloudflare R2 later, create `R2MediaStorage implements MediaStorage`
 * backed by an `R2Bucket` binding (`put`/`get`/`delete`) and swap the instantiation in
 * `workers/store` and `workers/admin` — no route contract or frontend changes required.
 */
export class KvMediaStorage implements MediaStorage {
  private readonly kv: KVNamespace;

  constructor(kv: KVNamespace) {
    this.kv = kv;
  }

  async put(key: string, data: ArrayBuffer, contentType: string): Promise<void> {
    const safeKey = sanitizeStorageKey(key);
    if (!safeKey) {
      throw new DomainError({
        errorCode: 'INVALID_STORAGE_KEY',
        title: 'Đường dẫn tệp lưu trữ không hợp lệ',
        detail: 'Khóa lưu trữ tệp chứa ký tự hoặc đường dẫn không được phép.',
        status: 400,
      });
    }

    const metadata: KvMediaMetadata = {
      contentType: contentType.trim() || 'application/octet-stream',
      size: data.byteLength,
      uploadedAtUtc: new Date().toISOString(),
    };

    await this.kv.put(safeKey, data, { metadata });
  }

  async get(key: string): Promise<MediaObject | null> {
    const safeKey = sanitizeStorageKey(key);
    if (!safeKey) {
      return null;
    }

    const result = await this.kv.getWithMetadata<KvMediaMetadata>(safeKey, 'arrayBuffer');
    if (!result || result.value === null) {
      return null;
    }

    return {
      body: result.value,
      contentType: result.metadata?.contentType || 'application/octet-stream',
      size: result.metadata?.size ?? result.value.byteLength,
      uploadedAtUtc: result.metadata?.uploadedAtUtc,
    };
  }

  async delete(key: string): Promise<void> {
    const safeKey = sanitizeStorageKey(key);
    if (!safeKey) {
      return;
    }
    await this.kv.delete(safeKey);
  }
}

/**
 * Normalize an upload folder to the exact whitelist (`cms|guides|reviews|wholesale|showcase|products`).
 * Unknown or blank folders fall back to `cms`, matching `AdminCmsAndWholesaleEndpoints.cs`.
 */
export function normalizeUploadFolder(folder?: string | null): UploadFolder {
  const normalized = (folder ?? '').trim().toLowerCase();
  if (ALLOWED_FOLDER_SET.has(normalized)) {
    return normalized as UploadFolder;
  }
  return 'cms';
}

/**
 * Validate and normalize a KV storage key while rejecting path traversal (`..`, `.`, `\`, null bytes).
 */
export function sanitizeStorageKey(key: string | null | undefined): string | null {
  if (!key) {
    return null;
  }

  const trimmed = key.trim().replace(/^\/+/, '');
  if (!trimmed || trimmed.includes('\\') || trimmed.includes('\0')) {
    return null;
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return null;
  }

  if (decoded.includes('\\') || decoded.includes('\0')) {
    return null;
  }

  // Check both raw and decoded segments to block `%2e%2e` and `%2f` traversal tricks.
  const rawSegments = trimmed.split('/');
  const decodedSegments = decoded.split('/');
  for (const seg of [...rawSegments, ...decodedSegments]) {
    if (
      seg.length === 0 ||
      seg === '.' ||
      seg === '..' ||
      seg.includes('..') ||
      /[\x00-\x1f\x7f]/.test(seg)
    ) {
      return null;
    }
  }

  return decodedSegments.join('/');
}

function extractBaseFileName(rawFileName: string): string {
  const cleaned = rawFileName.replace(/\0/g, '').trim();
  const segments = cleaned.split(/[/\\]+/).filter((seg) => seg.length > 0);
  return segments[segments.length - 1] ?? '';
}

function extractAndValidateExtension(rawFileNameOrExt: string): {
  baseNameWithoutExt: string;
  extension: string;
} {
  const baseFileName = extractBaseFileName(rawFileNameOrExt);
  const lastDot = baseFileName.lastIndexOf('.');
  let extension = '';
  let baseNameWithoutExt = baseFileName;

  if (lastDot >= 0) {
    extension = baseFileName.slice(lastDot).trim().toLowerCase();
    baseNameWithoutExt = baseFileName.slice(0, lastDot);
  }

  if (!extension || !ALLOWED_EXTENSION_SET.has(extension)) {
    throw new DomainError({
      errorCode: 'UNSUPPORTED_IMAGE_FORMAT',
      title: 'Định dạng ảnh không hỗ trợ',
      detail: 'Chỉ chấp nhận các định dạng ảnh JPG, JPEG, PNG, WEBP, GIF hoặc AVIF.',
      status: 400,
    });
  }

  return { baseNameWithoutExt, extension };
}

function sanitizeSlugSegment(raw: string, fallback: string, maxLength?: number): string {
  let safe = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!safe) {
    safe = fallback;
  }
  if (typeof maxLength === 'number' && maxLength > 0 && safe.length > maxLength) {
    safe = safe.slice(0, maxLength).replace(/-+$/g, '') || fallback;
  }
  return safe;
}

/**
 * Build a safe product upload key under `uploads/products/{safeSku}-{uuid32}{ext}`,
 * matching `AdminEndpoints.cs` (`HandleUploadProductImageAsync`).
 */
export function buildProductUploadKey(
  productSku: string,
  fileNameOrExtension: string,
): UploadKeyResult {
  const { extension } = extractAndValidateExtension(fileNameOrExtension);
  const safeSku = sanitizeSlugSegment(productSku, 'product');
  const fileName = `${safeSku}-${randomUuidCompact()}${extension}`;
  const storageKey = `uploads/products/${fileName}`;

  return {
    folder: 'products',
    fileName,
    storageKey,
    imageUrl: `${UPLOAD_REQUEST_PATH}/products/${fileName}`,
    extension,
  };
}

/**
 * Build a safe generic CMS media upload key under `uploads/{folder}/{safeBase<=40}-{uuid32}{ext}`,
 * matching `AdminCmsAndWholesaleEndpoints.cs` (`HandleUploadMediaAsync`).
 */
export function buildMediaUploadKey(
  folder: string | null | undefined,
  originalFileName: string,
): UploadKeyResult {
  const safeFolder = normalizeUploadFolder(folder);
  const { baseNameWithoutExt, extension } = extractAndValidateExtension(originalFileName);
  const safeBase = sanitizeSlugSegment(baseNameWithoutExt, safeFolder, 40);
  const fileName = `${safeBase}-${randomUuidCompact()}${extension}`;
  const storageKey = `uploads/${safeFolder}/${fileName}`;

  return {
    folder: safeFolder,
    fileName,
    storageKey,
    imageUrl: `${UPLOAD_REQUEST_PATH}/${safeFolder}/${fileName}`,
    extension,
  };
}

function validateFileConstraints(
  file: UploadFileLike | null | undefined,
  maxBytes: number,
): { extension: string; contentType: string; size: number } {
  if (!file || typeof file.size !== 'number' || file.size <= 0) {
    throw new DomainError({
      errorCode: 'EMPTY_IMAGE_FILE',
      title: 'Tệp ảnh trống',
      detail: 'Vui lòng chọn tệp hình ảnh hợp lệ để tải lên.',
      status: 400,
    });
  }

  const limit = maxBytes > 0 ? maxBytes : MEDIA_MAX_FILE_SIZE_BYTES;
  if (file.size > limit) {
    const maxMb = Math.round((limit / (1024 * 1024)) * 10) / 10;
    throw new DomainError({
      errorCode: 'IMAGE_TOO_LARGE',
      title: 'Dung lượng ảnh vượt giới hạn',
      detail: `Ảnh tải lên tối đa ${maxMb} MB.`,
      status: 400,
    });
  }

  const { extension } = extractAndValidateExtension(file.name ?? '');

  const rawContentType = (file.type ?? '').trim().toLowerCase();
  if (rawContentType && !ALLOWED_MIME_SET.has(rawContentType)) {
    throw new DomainError({
      errorCode: 'UNSUPPORTED_IMAGE_CONTENT_TYPE',
      title: 'Loại nội dung ảnh không hợp lệ',
      detail: `Content-Type '${file.type}' không được hỗ trợ.`,
      status: 400,
    });
  }

  const resolvedContentType =
    rawContentType || EXTENSION_TO_MIME[extension] || 'application/octet-stream';

  return {
    extension,
    contentType: resolvedContentType,
    size: file.size,
  };
}

/**
 * Validate an uploaded image file (size <= 10 MB, allowed extension & MIME type, safe folder)
 * and return sanitized storage key & public URL for `/api/admin/media/upload`.
 */
export function validateAndSanitizeUpload(
  file: UploadFileLike | null | undefined,
  folder?: string | null,
  maxBytes = MEDIA_MAX_FILE_SIZE_BYTES,
): ValidatedUploadDescriptor {
  const { contentType, size } = validateFileConstraints(file, maxBytes);
  const keyResult = buildMediaUploadKey(folder, file!.name ?? 'image');

  return {
    ...keyResult,
    contentType,
    size,
  };
}

/**
 * Validate a product image upload and generate `uploads/products/{safeSku}-{uuid32}{ext}`.
 */
export function validateAndSanitizeProductUpload(
  file: UploadFileLike | null | undefined,
  productSku: string,
  maxBytes = MEDIA_MAX_FILE_SIZE_BYTES,
): ValidatedUploadDescriptor {
  const { contentType, size } = validateFileConstraints(file, maxBytes);
  const keyResult = buildProductUploadKey(productSku, file!.name ?? 'image');

  return {
    ...keyResult,
    contentType,
    size,
  };
}

/**
 * Extract the canonical KV storage key (`uploads/{folder}/{fileName}`) from a public upload URL
 * (`/uploads/{folder}/{fileName}`). Returns `null` for external URLs, static `/images/*` paths,
 * or any path traversal attempt.
 */
export function extractStorageKeyFromUploadUrl(
  imageUrl: string | null | undefined,
  requestPath = UPLOAD_REQUEST_PATH,
): string | null {
  if (!imageUrl) {
    return null;
  }

  const normalizedPrefixBase =
    '/' +
    (requestPath.trim() || UPLOAD_REQUEST_PATH).replace(/^\/+/, '').replace(/\/+$/, '');
  const prefix = `${normalizedPrefixBase}/`;

  const trimmed = imageUrl.trim();
  if (!trimmed.toLowerCase().startsWith(prefix.toLowerCase())) {
    return null;
  }

  const withoutQuery = trimmed.split(/[?#]/, 1)[0] ?? '';
  const relativePath = withoutQuery.slice(prefix.length).replace(/^\/+/, '');
  if (!relativePath) {
    return null;
  }

  const safeRelative = sanitizeStorageKey(relativePath);
  if (!safeRelative) {
    return null;
  }

  const storagePrefix = normalizedPrefixBase.slice(1);
  return `${storagePrefix}/${safeRelative}`;
}

function getEdgeDefaultCache(): Cache | null {
  if (typeof caches !== 'undefined' && caches !== null && 'default' in caches) {
    const candidate = (caches as unknown as { default?: Cache }).default;
    if (candidate && typeof candidate.match === 'function' && typeof candidate.put === 'function') {
      return candidate;
    }
  }
  return null;
}

/**
 * Serve `/uploads/*` directly from `MediaStorage` (KV today, R2 later) with Cloudflare Edge Cache
 * (`caches.default`), `Cache-Control: public, max-age=604800`, and deterministic `ETag` support.
 */
export async function serveUploadFromStorage(
  request: Request,
  storage: MediaStorage,
  ctx?: ExecutionContext,
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: { Allow: 'GET, HEAD' },
    });
  }

  let pathname: string;
  try {
    pathname = new URL(request.url).pathname;
  } catch {
    return new Response('Not Found', { status: 404 });
  }

  const storageKey = extractStorageKeyFromUploadUrl(pathname);
  if (!storageKey) {
    return new Response('Not Found', { status: 404 });
  }

  const edgeCache = getEdgeDefaultCache();
  const cacheKey = new Request(request.url, { method: 'GET' });

  if (edgeCache && request.method === 'GET') {
    const cached = await edgeCache.match(cacheKey);
    if (cached) {
      return cached;
    }
  }

  const media = await storage.get(storageKey);
  if (!media) {
    return new Response('Not Found', { status: 404 });
  }

  const digest = await sha256Hex(new Uint8Array(media.body));
  const etag = `"${digest.slice(0, 32)}"`;

  const ifNoneMatch = request.headers.get('if-none-match');
  if (ifNoneMatch && ifNoneMatch.trim() === etag) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: etag,
        'Cache-Control': MEDIA_CACHE_CONTROL_HEADER,
      },
    });
  }

  const headers = new Headers({
    'Content-Type': media.contentType,
    'Content-Length': String(media.size),
    'Cache-Control': MEDIA_CACHE_CONTROL_HEADER,
    ETag: etag,
    'X-Content-Type-Options': 'nosniff',
  });

  if (request.method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }

  const response = new Response(media.body, { status: 200, headers });

  if (edgeCache) {
    const cachePutPromise = edgeCache.put(cacheKey, response.clone());
    if (ctx) {
      ctx.waitUntil(cachePutPromise);
    } else {
      await cachePutPromise;
    }
  }

  return response;
}
