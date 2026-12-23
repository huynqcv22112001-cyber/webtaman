import type { Hono } from 'hono';
import type { AdminAppEnv, HealthCheckResponse } from '@taman/core';

const ADMIN_SERVICE_NAME = 'Store.Admin.Api';

export function registerHealthRoutes(app: Hono<AdminAppEnv>): void {
  app.get('/api/health/live', (c) => {
    const body: HealthCheckResponse = {
      status: 'Live',
      service: ADMIN_SERVICE_NAME,
      utcNow: new Date().toISOString(),
    };
    return c.json(body, 200);
  });

  app.get('/api/health/ready', async (c) => {
    const utcNow = new Date().toISOString();

    try {
      await c.env.DB.prepare('SELECT 1').first();

      const body: HealthCheckResponse = {
        status: 'Ready',
        service: ADMIN_SERVICE_NAME,
        database: 'Connected',
        utcNow,
      };
      return c.json(body, 200);
    } catch (err) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          message: 'admin_health_ready_db_unavailable',
          error: err instanceof Error ? err.message : String(err),
        }),
      );

      const body: HealthCheckResponse = {
        status: 'NotReady',
        service: ADMIN_SERVICE_NAME,
        database: 'Unavailable',
        utcNow,
      };
      return c.json(body, 503);
    }
  });
}
