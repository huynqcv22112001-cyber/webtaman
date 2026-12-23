import type { Hono } from 'hono';
import {
  KvMediaStorage,
  MEDIA_CACHE_CONTROL_HEADER,
  serveUploadFromStorage,
  type AdminAppEnv,
} from '@taman/core';

/**
 * Anonymous static-like serving route for uploaded images stored in `MEDIA_KV`
 * (temporary media backend before R2), enabling `<img src="/uploads/...">` previews in Admin Console.
 */
export function registerUploadRoutes(app: Hono<AdminAppEnv>): void {
  app.on(['GET', 'HEAD'], '/uploads/*', async (c) => {
    const storage = new KvMediaStorage(c.env.MEDIA_KV);
    const res = await serveUploadFromStorage(c.req.raw, storage);

    const ifNoneMatch = c.req.header('if-none-match')?.trim();
    const etag = res.headers.get('etag');
    if (
      c.req.method === 'GET' &&
      res.status === 200 &&
      ifNoneMatch &&
      etag &&
      ifNoneMatch === etag
    ) {
      await res.body?.cancel();
      return new Response(null, {
        status: 304,
        headers: {
          ETag: etag,
          'Cache-Control': res.headers.get('cache-control') ?? MEDIA_CACHE_CONTROL_HEADER,
        },
      });
    }

    return res;
  });
}
