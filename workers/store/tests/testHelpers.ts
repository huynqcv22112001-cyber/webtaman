import {
  createExecutionContext,
  env,
  waitOnExecutionContext,
} from 'cloudflare:test';
import { expect } from 'vitest';
import type { StoreWorkerEnv } from '@taman/core';
import {
  INITIAL_MIGRATION_SQL,
  REVIEWS_AND_SOLD_MIGRATION_SQL,
  seedDatabase,
} from '@taman/core/seed';
import { app } from '../src/index.ts';

function splitSqlStatements(sqlText: string): string[] {
  const withoutComments = sqlText
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');

  return withoutComments
    .split(';')
    .map((stmt) => stmt.trim())
    .filter((stmt) => stmt.length > 0 && !stmt.toUpperCase().startsWith('PRAGMA '));
}

export async function applyInitialSchema(db: D1Database): Promise<void> {
  const statements = [
    ...splitSqlStatements(INITIAL_MIGRATION_SQL),
    ...splitSqlStatements(REVIEWS_AND_SOLD_MIGRATION_SQL),
  ];
  for (const sql of statements) {
    try {
      await db.prepare(sql).run();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (sql.toUpperCase().startsWith('ALTER TABLE') && msg.toLowerCase().includes('duplicate column')) {
        continue;
      }
      throw err;
    }
  }
}

const CLEAR_TABLES_ORDER = [
  'product_reviews',
  'shipments',
  'order_status_history',
  'order_items',
  'orders',
  'inventory_movements',
  'combo_items',
  'product_images',
  'products',
  'admin_users',
  'storefront_settings',
  'info_pages',
  'wholesale_sample_orders',
  'wholesale_products',
  'wholesale_tiers',
  'wholesale_settings',
] as const;

export async function resetAndSeedDatabase(db: D1Database = env.DB): Promise<void> {
  await applyInitialSchema(db);
  for (const table of CLEAR_TABLES_ORDER) {
    await db.prepare(`DELETE FROM ${table}`).run();
  }
  await seedDatabase(db);
}

export function buildWorkerEnv(overrides?: Partial<StoreWorkerEnv>): StoreWorkerEnv {
  return {
    ...(env as unknown as StoreWorkerEnv),
    ...overrides,
  };
}

export async function fetchStoreWorker(
  path: string,
  init?: RequestInit,
  envOverrides?: Partial<StoreWorkerEnv>,
): Promise<Response> {
  const url = path.startsWith('http') ? path : `https://baobitaman.asia${path}`;
  const request = new Request(url, init);
  const ctx = createExecutionContext();
  const mergedEnv = buildWorkerEnv(envOverrides);
  const response = await app.fetch(request, mergedEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

export async function postJson(
  path: string,
  body: unknown,
  envOverrides?: Partial<StoreWorkerEnv>,
): Promise<Response> {
  return fetchStoreWorker(
    path,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
    envOverrides,
  );
}

export async function assertProblemDetails(
  response: Response,
  expectedStatus: number,
  expectedErrorCode: string,
): Promise<Record<string, unknown>> {
  expect(response.status).toBe(expectedStatus);
  const contentType = response.headers.get('content-type') ?? '';
  expect(contentType.toLowerCase()).toContain('application/problem+json');

  const body = (await response.json()) as Record<string, unknown>;
  expect(body.status).toBe(expectedStatus);
  expect(body.errorCode).toBe(expectedErrorCode);
  expect(typeof body.title).toBe('string');
  expect((body.title as string).length).toBeGreaterThan(0);
  expect(typeof body.traceId).toBe('string');
  return body;
}
