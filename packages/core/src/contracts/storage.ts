export interface MediaObject {
  body: ArrayBuffer;
  contentType: string;
  size: number;
  uploadedAtUtc?: string;
}

export interface MediaStorage {
  put(key: string, data: ArrayBuffer, contentType: string): Promise<void>;
  get(key: string): Promise<MediaObject | null>;
  delete(key: string): Promise<void>;
}

export const MEDIA_MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const MEDIA_ALLOWED_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.avif',
] as const;

export const MEDIA_ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
] as const;
