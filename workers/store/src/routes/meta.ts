import type { Hono } from 'hono';
import {
  buildBrowserEventPayload,
  DomainError,
  extractMetaRequestContext,
  isMetaCapiEnabled,
  readJsonBody,
  sendMetaEvent,
  validateMetaBrowserInput,
  type MetaBrowserEventInput,
  type StoreAppEnv,
} from '@taman/core';
import { parseStoreRuntimeConfig } from '../config.ts';

export function registerMetaRoutes(app: Hono<StoreAppEnv>): void {
  app.post('/api/meta/events', async (c) => {
    const rawBody = await readJsonBody(c);
    if (
      !rawBody ||
      typeof rawBody !== 'object' ||
      Array.isArray(rawBody) ||
      !validateMetaBrowserInput(rawBody as MetaBrowserEventInput)
    ) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_META_EVENT',
        title: 'Dữ liệu sự kiện Meta không hợp lệ',
        detail: 'Sự kiện Meta gửi lên không hợp lệ.',
      });
    }

    const input = rawBody as MetaBrowserEventInput;
    const config = parseStoreRuntimeConfig(c.env);

    if (!isMetaCapiEnabled(config.meta)) {
      return c.body(null, 204);
    }

    const payload = buildBrowserEventPayload(input, extractMetaRequestContext(c.req.raw));
    const delivered = await sendMetaEvent(payload, config.meta);

    if (!delivered) {
      throw new DomainError({
        status: 502,
        errorCode: 'META_UPSTREAM_FAILED',
        title: 'Không thể gửi sự kiện tới Meta CAPI',
        detail: 'Meta Graph API trả về lỗi hoặc không phản hồi.',
      });
    }

    return c.body(null, 204);
  });
}
