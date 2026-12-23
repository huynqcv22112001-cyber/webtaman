import type { Hono } from 'hono';
import type { AdminAppEnv } from '@taman/core';
import { registerHealthRoutes } from './routes/health.ts';
import { registerAuthRoutes } from './routes/auth.ts';
import { registerDashboardRoutes } from './routes/dashboard.ts';
import { registerDailyOperationsRoutes } from './routes/dailyOperations.ts';
import { registerReportsRoutes } from './routes/reports.ts';
import { registerOrdersRoutes } from './routes/orders.ts';
import { registerOrderShippingRoutes } from './routes/orderShipping.ts';
import { registerInventoryRoutes } from './routes/inventory.ts';

/**
 * Registers all 21 Wave 2 / Track C2 Core Operations routes:
 * - Health (2): /api/health/live, /api/health/ready
 * - Auth (3): /api/admin/auth/login, /logout, /me
 * - Dashboard & Daily Ops (2): /api/admin/dashboard/summary, /daily-operations
 * - Reports (1): /api/admin/reports/overview
 * - Orders, Shipping & COD (9): /api/admin/orders*
 * - Inventory (4): /api/admin/inventory*
 */
export function registerCoreOpsRoutes(app: Hono<AdminAppEnv>): void {
  registerHealthRoutes(app);
  registerAuthRoutes(app);
  registerDashboardRoutes(app);
  registerDailyOperationsRoutes(app);
  registerReportsRoutes(app);
  registerOrdersRoutes(app);
  registerOrderShippingRoutes(app);
  registerInventoryRoutes(app);
}
