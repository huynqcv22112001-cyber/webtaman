import type { Hono } from 'hono';
import type { HealthCheckResponse, StoreAppEnv } from '@taman/core';

const SERVICE_NAME = 'Store.Api';

export function registerHealthRoutes(app: Hono<StoreAppEnv>): void {
  app.get('/api/health/live', (c) => {
    const body: HealthCheckResponse = {
      status: 'Live',
      service: SERVICE_NAME,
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
        service: SERVICE_NAME,
        database: 'Connected',
        utcNow,
      };
      return c.json(body, 200);
    } catch (error) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          message: 'd1_readiness_check_failed',
          service: SERVICE_NAME,
          error: error instanceof Error ? error.message : String(error),
        }),
      );

      const body: HealthCheckResponse = {
        status: 'NotReady',
        service: SERVICE_NAME,
        database: 'Unavailable',
        utcNow,
      };
      return c.json(body, 503);
    }
  });
}
