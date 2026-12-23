import type { Hono } from 'hono';
import {
  DomainError,
  KvMediaStorage,
  validateAndSanitizeUpload,
  type AdminAppEnv,
  type AdminMediaUploadResponse,
} from '@taman/core';
import { requireAdmin } from '../middleware/auth.ts';

function isUploadedFile(value: unknown): value is File {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as File).arrayBuffer === 'function' &&
    typeof (value as File).size === 'number'
  );
}

export function registerMediaRoutes(app: Hono<AdminAppEnv>): void {
  // 27. POST /api/admin/media/upload
  app.post('/api/admin/media/upload', requireAdmin, async (c) => {
    let formData: FormData;
    try {
      formData = await c.req.formData();
    } catch {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_REQUEST',
        title: 'Dữ liệu tải lên không hợp lệ',
        detail: 'Yêu cầu tải media phải ở định dạng multipart/form-data.',
      });
    }

    const fileEntry = formData.get('file');
    const file = isUploadedFile(fileEntry) ? fileEntry : null;
    const folderEntry = formData.get('folder');
    const folder = typeof folderEntry === 'string' ? folderEntry : null;

    const descriptor = validateAndSanitizeUpload(file, folder);

    const storage = new KvMediaStorage(c.env.MEDIA_KV);
    const buffer = await file!.arrayBuffer();
    await storage.put(descriptor.storageKey, buffer, descriptor.contentType);

    const response: AdminMediaUploadResponse = {
      imageUrl: descriptor.imageUrl,
      fileName: descriptor.fileName,
      folder: descriptor.folder,
    };

    c.header('Location', descriptor.imageUrl);
    return c.json(response, 201);
  });
}
