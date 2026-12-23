/// <reference types="@cloudflare/vitest-pool-workers" />
import { SELF, env } from 'cloudflare:test';
import {
  DEFAULT_ADMIN_COOKIE_NAME,
  createSessionToken,
  type AdminSessionPrincipal,
  type AdminWorkerEnv,
} from '@taman/core';
import {
  INITIAL_MIGRATION_SQL,
  REVIEWS_AND_SOLD_MIGRATION_SQL,
  seedDatabase,
} from '@taman/core/seed';

declare module 'cloudflare:test' {
  interface ProvidedEnv extends AdminWorkerEnv {}
}

export function getTestEnv(): AdminWorkerEnv {
  return env;
}

function splitMigrationStatements(sqlScript: string): string[] {
  const withoutComments = sqlScript
    .split(/\r?\n/)
    .map((line) => (line.trimStart().startsWith('--') ? '' : line))
    .join('\n');

  return withoutComments
    .split(';')
    .map((stmt) => stmt.trim())
    .filter((stmt) => stmt.length > 0 && !stmt.toUpperCase().startsWith('PRAGMA '));
}

const MIGRATION_STATEMENTS = [
  ...splitMigrationStatements(INITIAL_MIGRATION_SQL),
  ...splitMigrationStatements(REVIEWS_AND_SOLD_MIGRATION_SQL),
];

export async function ensureSchema(d1: D1Database): Promise<void> {
  for (const stmt of MIGRATION_STATEMENTS) {
    try {
      await d1.prepare(stmt).run();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (stmt.toUpperCase().startsWith('ALTER TABLE') && msg.toLowerCase().includes('duplicate column')) {
        continue;
      }
      throw err;
    }
  }
}

const CLEAR_TABLES_IN_FK_ORDER = [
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

export async function resetAndSeedDatabase(): Promise<void> {
  const { DB } = getTestEnv();
  await ensureSchema(DB);

  const deleteStmts = CLEAR_TABLES_IN_FK_ORDER.map((table) =>
    DB.prepare(`DELETE FROM ${table}`),
  );
  await DB.batch(deleteStmts);
  await seedDatabase(DB);
}

export async function createAdminCookieHeader(
  overrides?: Partial<AdminSessionPrincipal>,
): Promise<string> {
  const testEnv = getTestEnv();
  const secret = testEnv.ADMIN_SESSION_SECRET ?? '';
  const cookieName = testEnv.ADMIN_COOKIE_NAME ?? DEFAULT_ADMIN_COOKIE_NAME;

  const principal: AdminSessionPrincipal = {
    id: overrides?.id ?? '90000000-0000-0000-0000-000000000001',
    username: overrides?.username ?? 'tester',
    displayName: overrides?.displayName ?? 'Admin Tester',
    role: overrides?.role ?? 'Admin',
  };

  const token = await createSessionToken(principal, secret, 12);
  return `${cookieName}=${token}`;
}

export async function fetchAdmin(
  path: string,
  options?: {
    method?: string;
    cookie?: string | null;
    json?: unknown;
    body?: BodyInit;
    headers?: Record<string, string>;
  },
): Promise<Response> {
  const headers = new Headers(options?.headers);
  if (options?.cookie) {
    headers.set('Cookie', options.cookie);
  }

  let body: BodyInit | undefined = options?.body;
  if (options?.json !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(options.json);
  }

  return SELF.fetch(`https://admin.baobitaman.asia${path}`, {
    method: options?.method ?? 'GET',
    headers,
    body,
  });
}

export function createSamplePngBytes(): Uint8Array {
  // Minimal valid 1x1 PNG header + bytes for testing binary fidelity
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
    0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f,
    0x15, 0xc4, 0x89,
  ]);
}
