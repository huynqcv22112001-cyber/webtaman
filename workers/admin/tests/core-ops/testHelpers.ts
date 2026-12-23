import { SELF, env } from 'cloudflare:test';
import { expect } from 'vitest';
import {
  ALL_TABLE_NAMES,
  hashPassword,
  type AdminProfileDto,
  type AdminWorkerEnv,
  type OrderItemLineType,
  type OrderOperationalStatus,
  type PaymentMethod,
  type PaymentStatus,
} from '@taman/core';
import {
  INITIAL_MIGRATION_SQL,
  REVIEWS_AND_SOLD_MIGRATION_SQL,
  seedDatabase,
} from '@taman/core/seed';

export function getTestEnv(): AdminWorkerEnv {
  return env as AdminWorkerEnv;
}

export function getTestDb(): D1Database {
  return getTestEnv().DB;
}

export const TEST_ADMIN_USERNAME = 'admin';
export const TEST_ADMIN_PASSWORD = 'TamAnAdmin@2026!';
export const TEST_ADMIN_DISPLAY_NAME = 'Quản trị viên Tâm An';

let cachedPasswordHash: string | null = null;

async function getTestAdminPasswordHash(): Promise<string> {
  if (!cachedPasswordHash) {
    // Low iteration count keeps tests fast while exercising real Web Crypto PBKDF2-SHA512 verification
    cachedPasswordHash = await hashPassword(TEST_ADMIN_PASSWORD, { iterations: 1000 });
  }
  return cachedPasswordHash;
}

function splitMigrationStatements(sqlScript: string): string[] {
  const withoutComments = sqlScript
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');

  return withoutComments
    .split(';')
    .map((stmt) => stmt.trim())
    .filter((stmt) => stmt.length > 0 && !stmt.toUpperCase().startsWith('PRAGMA '));
}

export async function applySchema(d1: D1Database = getTestDb()): Promise<void> {
  const statements = [
    ...splitMigrationStatements(INITIAL_MIGRATION_SQL),
    ...splitMigrationStatements(REVIEWS_AND_SOLD_MIGRATION_SQL),
  ];
  for (const stmt of statements) {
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

export async function clearAllTables(d1: D1Database = getTestDb()): Promise<void> {
  // Delete in reverse foreign-key dependency order
  const deleteOrder: readonly string[] = [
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
  ];

  // Sanity check we cover all 15 tables
  expect(deleteOrder.length).toBe(ALL_TABLE_NAMES.length);

  await d1.batch(deleteOrder.map((table) => d1.prepare(`DELETE FROM ${table}`)));
}

export async function setupFreshSeededDb(d1: D1Database = getTestDb()): Promise<void> {
  await applySchema(d1);
  await clearAllTables(d1);
  const passwordHash = await getTestAdminPasswordHash();
  await seedDatabase(d1, {
    adminSeed: {
      username: TEST_ADMIN_USERNAME,
      displayName: TEST_ADMIN_DISPLAY_NAME,
      passwordHash,
    },
  });
}

export async function adminFetch(
  path: string,
  init?: RequestInit & { origin?: string; cookie?: string },
): Promise<Response> {
  const origin = init?.origin ?? 'http://admin.localhost';
  const headers = new Headers(init?.headers);
  if (init?.cookie) {
    headers.set('Cookie', init.cookie);
  }
  return SELF.fetch(`${origin}${path}`, {
    ...init,
    headers,
  });
}

export async function adminJsonFetch(
  path: string,
  method: string,
  body?: unknown,
  options?: { cookie?: string; origin?: string },
): Promise<Response> {
  const headers = new Headers();
  if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (options?.cookie) {
    headers.set('Cookie', options.cookie);
  }
  return adminFetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    origin: options?.origin,
  });
}

export function extractCookiePair(setCookieHeader: string | null): string {
  if (!setCookieHeader) {
    throw new Error('Expected Set-Cookie header to be present');
  }
  const firstSegment = setCookieHeader.split(';')[0]?.trim();
  if (!firstSegment) {
    throw new Error(`Unable to parse Set-Cookie header: ${setCookieHeader}`);
  }
  return firstSegment;
}

export async function loginAsAdmin(
  username = TEST_ADMIN_USERNAME,
  password = TEST_ADMIN_PASSWORD,
  origin = 'http://admin.localhost',
): Promise<{
  cookie: string;
  setCookieHeader: string;
  profile: AdminProfileDto;
}> {
  const response = await adminJsonFetch(
    '/api/admin/auth/login',
    'POST',
    { username, password },
    { origin },
  );
  expect(response.status).toBe(200);
  const setCookieHeader = response.headers.get('set-cookie') ?? '';
  expect(setCookieHeader).toContain('taman_admin_session=');
  const profile = (await response.json()) as AdminProfileDto;
  return {
    cookie: extractCookiePair(setCookieHeader),
    setCookieHeader,
    profile,
  };
}

export async function assertProblemResponse(
  response: Response,
  expectedStatus: number,
  expectedErrorCode: string,
): Promise<Record<string, unknown>> {
  expect(response.status).toBe(expectedStatus);
  expect(response.headers.get('location')).toBeNull();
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

export interface InsertTestOrderOptions {
  id?: string;
  publicOrderCode?: string;
  recipientName?: string;
  recipientPhone?: string;
  provinceCode?: string;
  provinceName?: string;
  districtCode?: string;
  districtName?: string;
  wardCode?: string;
  wardName?: string;
  streetAddress?: string;
  note?: string | null;
  paymentMethod?: PaymentMethod;
  operationalStatus?: OrderOperationalStatus;
  paymentStatus?: PaymentStatus;
  subtotalVnd?: number;
  shippingFeeVnd?: number;
  totalVnd?: number;
  paidAmountVnd?: number;
  createdAtUtc?: string;
  updatedAtUtc?: string;
  items?: Array<{
    productSku: string;
    productNameSnapshot: string;
    unitPriceVnd: number;
    quantity: number;
    lineType?: OrderItemLineType;
    lineTotalVnd?: number;
  }>;
  deductions?: Array<{
    productId: string;
    productSku: string;
    quantityDeducted: number;
    stockBefore: number;
    stockAfter: number;
  }>;
}

export async function insertTestOrder(
  d1: D1Database,
  opts: InsertTestOrderOptions = {},
): Promise<{ id: string; publicOrderCode: string }> {
  const id = opts.id ?? crypto.randomUUID();
  const publicOrderCode =
    opts.publicOrderCode ?? `TA-20261218-${id.replaceAll('-', '').slice(0, 4).toUpperCase()}`;
  const createdAtUtc = opts.createdAtUtc ?? new Date().toISOString();
  const updatedAtUtc = opts.updatedAtUtc ?? createdAtUtc;
  const paymentMethod = opts.paymentMethod ?? 'Cod';
  const operationalStatus = opts.operationalStatus ?? 'New';
  const paymentStatus =
    opts.paymentStatus ?? (paymentMethod === 'VietQr' ? 'PendingTransferConfirmation' : 'PendingCod');

  const items = opts.items ?? [
    {
      productSku: 'BAG-70X50',
      productNameSnapshot: 'Túi hút chân không 70×50 cm',
      unitPriceVnd: 24_400,
      quantity: 2,
      lineType: 'Purchase' as const,
      lineTotalVnd: 48_800,
    },
  ];

  const computedSubtotal = items
    .filter((i) => (i.lineType ?? 'Purchase') === 'Purchase')
    .reduce((acc, i) => acc + (i.lineTotalVnd ?? i.unitPriceVnd * i.quantity), 0);
  const subtotalVnd = opts.subtotalVnd ?? computedSubtotal;
  const shippingFeeVnd = opts.shippingFeeVnd ?? 30_000;
  const totalVnd = opts.totalVnd ?? subtotalVnd + shippingFeeVnd;
  const paidAmountVnd = opts.paidAmountVnd ?? (paymentStatus === 'Paid' ? totalVnd : 0);

  const stmts: D1PreparedStatement[] = [
    d1
      .prepare(
        `INSERT INTO orders (
          id, public_order_code, idempotency_key, request_hash,
          recipient_name, recipient_phone,
          province_code, province_name, district_code, district_name,
          ward_code, ward_name, street_address, note,
          payment_method, subtotal_vnd, shipping_fee_vnd, total_vnd, paid_amount_vnd,
          operational_status, payment_status, created_at_utc, updated_at_utc
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        publicOrderCode,
        crypto.randomUUID(),
        'test-hash',
        opts.recipientName ?? 'Nguyễn Minh Anh',
        opts.recipientPhone ?? '0912345678',
        opts.provinceCode ?? '79',
        opts.provinceName ?? 'TP. Hồ Chí Minh',
        opts.districtCode ?? '760',
        opts.districtName ?? 'Quận 1',
        opts.wardCode ?? '26734',
        opts.wardName ?? 'Phường Bến Nghé',
        opts.streetAddress ?? '12 Nguyễn Huệ',
        opts.note ?? null,
        paymentMethod,
        subtotalVnd,
        shippingFeeVnd,
        totalVnd,
        paidAmountVnd,
        operationalStatus,
        paymentStatus,
        createdAtUtc,
        updatedAtUtc,
      ),
    d1
      .prepare(
        `INSERT INTO order_status_history (
          id, order_id, status, recorded_at_utc, updated_by_source, note
        ) VALUES (?, ?, ?, ?, 'storefront', 'Khách đặt đơn mới')`,
      )
      .bind(crypto.randomUUID(), id, operationalStatus, createdAtUtc),
  ];

  for (const item of items) {
    const lineType = item.lineType ?? 'Purchase';
    const unitPrice = lineType === 'Gift' ? 0 : item.unitPriceVnd;
    const lineTotal = lineType === 'Gift' ? 0 : (item.lineTotalVnd ?? unitPrice * item.quantity);
    stmts.push(
      d1
        .prepare(
          `INSERT INTO order_items (
            id, order_id, product_sku, product_name_snapshot,
            unit_price_vnd, quantity, line_type, line_total_vnd
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          id,
          item.productSku,
          item.productNameSnapshot,
          unitPrice,
          item.quantity,
          lineType,
          lineTotal,
        ),
    );
  }

  for (const ded of opts.deductions ?? []) {
    stmts.push(
      d1
        .prepare(
          `INSERT INTO inventory_movements (
            id, product_id, product_sku, movement_type, quantity_delta,
            stock_before, stock_after, reference_code, note, created_by_source, created_at_utc
          ) VALUES (?, ?, ?, 'OrderDeduction', ?, ?, ?, ?, ?, 'storefront', ?)`,
        )
        .bind(
          crypto.randomUUID(),
          ded.productId,
          ded.productSku,
          -Math.abs(ded.quantityDeducted),
          ded.stockBefore,
          ded.stockAfter,
          publicOrderCode,
          `Trừ kho cho đơn ${publicOrderCode}`,
          createdAtUtc,
        ),
    );
  }

  await d1.batch(stmts);
  return { id, publicOrderCode };
}
