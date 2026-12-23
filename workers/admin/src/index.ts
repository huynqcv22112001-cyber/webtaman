import { Hono } from 'hono';
import {
  DomainError,
  handleApiError,
  type AdminAppEnv,
  type AdminWorkerEnv,
} from '@taman/core';
import { registerCoreOpsRoutes } from './registerCoreOps.ts';
import { registerCatalogCmsRoutes } from './registerCatalogCms.ts';

export function createAdminApp(): Hono<AdminAppEnv> {
  const app = new Hono<AdminAppEnv>();

  app.onError(handleApiError);

  registerCoreOpsRoutes(app);
  registerCatalogCmsRoutes(app);

  app.all('/api/*', (c) => {
    throw new DomainError({
      status: 404,
      errorCode: 'ENDPOINT_NOT_FOUND',
      title: 'Không tìm thấy endpoint quản trị',
      detail: `Endpoint ${c.req.method} ${c.req.path} không tồn tại trên Admin API.`,
    });
  });

  app.notFound((c) => {
    if (c.env.ASSETS) {
      return c.env.ASSETS.fetch(c.req.raw);
    }
    return c.text('Not Found', 404);
  });

  return app;
}

export const app = createAdminApp();

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<AdminWorkerEnv>;
