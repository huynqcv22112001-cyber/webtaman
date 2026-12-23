import type { Hono } from 'hono';
import type { AdminAppEnv } from '@taman/core';
import { registerProductRoutes } from './routes/products.ts';
import { registerProductImageRoutes } from './routes/productImages.ts';
import { registerAdminReviewRoutes } from './routes/reviews.ts';
import { registerStorefrontCmsRoutes } from './routes/storefrontCms.ts';
import { registerInfoPageRoutes } from './routes/infoPages.ts';
import { registerWholesaleRoutes } from './routes/wholesale.ts';
import { registerMediaRoutes } from './routes/media.ts';
import { registerUploadRoutes } from './routes/uploads.ts';

/**
 * Wave 2 / Track C3: Registers all 28 Admin Catalog, Product Images, Storefront CMS,
 * Info Pages, Wholesale & Media routes plus anonymous `GET /uploads/*`.
 */
export function registerCatalogCmsRoutes(app: Hono<AdminAppEnv>): void {
  registerProductRoutes(app);
  registerProductImageRoutes(app);
  registerAdminReviewRoutes(app);
  registerStorefrontCmsRoutes(app);
  registerInfoPageRoutes(app);
  registerWholesaleRoutes(app);
  registerMediaRoutes(app);
  registerUploadRoutes(app);
}
