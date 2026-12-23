import type { Hono } from 'hono';
import { KvMediaStorage, serveUploadFromStorage, type StoreAppEnv } from '@taman/core';
import { getExecutionContextOrUndefined } from '../helpers.ts';

export function registerUploadRoutes(app: Hono<StoreAppEnv>): void {
  app.all('/uploads/*', async (c) => {
    const storage = new KvMediaStorage(c.env.MEDIA_KV);
    const executionCtx = getExecutionContextOrUndefined(c);
    return serveUploadFromStorage(c.req.raw, storage, executionCtx);
  });
}
