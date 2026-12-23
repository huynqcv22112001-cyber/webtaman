import { Hono } from 'hono';
import {
  DomainError,
  handleApiError,
  type StoreAppEnv,
  type StoreWorkerEnv,
} from '@taman/core';
import { dispatchPendingMetaPurchases } from './jobs/purchaseDispatcher.ts';
import { registerCatalogRoutes } from './routes/catalog.ts';
import { registerCheckoutRoutes } from './routes/checkout.ts';
import { registerContentRoutes } from './routes/content.ts';
import { registerHealthRoutes } from './routes/health.ts';
import { registerMetaRoutes } from './routes/meta.ts';
import { registerOrderRoutes } from './routes/orders.ts';
import { registerReviewRoutes } from './routes/reviews.ts';
import { registerTrackingRoutes } from './routes/tracking.ts';
import { registerUploadRoutes } from './routes/uploads.ts';
import { registerWebhookRoutes } from './routes/webhooks.ts';
import { registerWholesaleRoutes } from './routes/wholesale.ts';

export const app = new Hono<StoreAppEnv>();

app.onError(handleApiError);

registerHealthRoutes(app);
registerCatalogRoutes(app);
registerReviewRoutes(app);
registerCheckoutRoutes(app);
registerOrderRoutes(app);
registerTrackingRoutes(app);
registerContentRoutes(app);
registerWholesaleRoutes(app);
registerMetaRoutes(app);
registerWebhookRoutes(app);
registerUploadRoutes(app);

// Strictly block any unmatched /api/* route (including /api/admin/*) with RFC 7807 404.
app.all('/api/*', (c) => {
  throw new DomainError({
    status: 404,
    errorCode: 'ENDPOINT_NOT_FOUND',
    title: 'Không tìm thấy endpoint',
    detail: `Endpoint ${c.req.method} ${c.req.path} không tồn tại trên Storefront API.`,
  });
});

app.notFound((c) => {
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.text('Not Found', 404);
});

export default {
  fetch(request, env, ctx) {
    return app.fetch(request, env, ctx);
  },
  async scheduled(_controller: ScheduledController, env: StoreWorkerEnv, _ctx: ExecutionContext) {
    try {
      await dispatchPendingMetaPurchases(env);
    } catch (error) {
      console.error(
        JSON.stringify({
          level: 'error',
          message: 'scheduled_meta_purchase_dispatch_failed',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  },
} satisfies ExportedHandler<StoreWorkerEnv>;
