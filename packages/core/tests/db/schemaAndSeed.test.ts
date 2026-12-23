import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { eq } from 'drizzle-orm';
import { drizzle as drizzleSqlite } from 'drizzle-orm/better-sqlite3';
import { describe, expect, it, vi } from 'vitest';
import {
  ALL_TABLE_NAMES,
  D1_MAX_BOUND_PARAMETERS,
  STOREFRONT_SETTING_DEFAULT_ID,
  WHOLESALE_SETTING_DEFAULT_ID,
  adminUsers,
  buildAtomicStockDeductionStatement,
  chunkBatch,
  chunkItemsForD1,
  chunkStatements,
  comboItems,
  createBetterSqlite3Executor,
  createD1SqlExecutor,
  createDb,
  executeAtomicStockBatch,
  infoPages,
  inventoryMovements,
  isSqliteCheckConstraintError,
  isSqliteConstraintError,
  isSqliteForeignKeyConstraintError,
  isSqliteUniqueConstraintError,
  orderItems,
  orderStatusHistory,
  orders,
  productImages,
  products,
  schema,
  shipments,
  storefrontSettings,
  toSqlExecutor,
  wholesaleProducts,
  wholesaleSampleOrders,
  wholesaleSettings,
  wholesaleTiers,
} from '../../src/db/index.ts';
import { DomainError } from '../../src/http/problemDetails.ts';
import type { StorefrontContentDocument } from '../../src/contracts/cmsAndWholesaleDtos.ts';
import {
  INITIAL_MIGRATION_SQL,
  REVIEWS_AND_SOLD_MIGRATION_SQL,
  SEED_INIT_REFERENCE_CODE,
  SEED_TIMESTAMP_UTC,
  createSeedSqlStatements,
  seedDatabase,
} from '../../seed/index.ts';

const CURRENT_DIR = dirname(fileURLToPath(import.meta.url));
const MIGRATION_FILE_PATH = resolve(CURRENT_DIR, '../../migrations/0001_initial.sql');
const MIGRATION_0002_FILE_PATH = resolve(
  CURRENT_DIR,
  '../../migrations/0002_product_reviews_and_sold.sql',
);

function createMigratedSqliteDb(): Database.Database {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  sqlite.exec(readFileSync(MIGRATION_FILE_PATH, 'utf8'));
  sqlite.exec(readFileSync(MIGRATION_0002_FILE_PATH, 'utf8'));
  return sqlite;
}

function insertSampleOrder(
  sqlite: Database.Database,
  overrides: Partial<{
    id: string;
    publicOrderCode: string;
    idempotencyKey: string;
    payOsOrderCode: number | null;
    subtotalVnd: number;
    shippingFeeVnd: number;
    totalVnd: number;
    paidAmountVnd: number;
  }> = {},
): string {
  const id = overrides.id ?? crypto.randomUUID();
  const publicOrderCode = overrides.publicOrderCode ?? `TA-20261218-${id.slice(0, 6).toUpperCase()}`;
  const idempotencyKey = overrides.idempotencyKey ?? crypto.randomUUID();
  const now = '2026-12-18T10:00:00.000Z';

  sqlite
    .prepare(
      `INSERT INTO orders (
        id, public_order_code, idempotency_key, request_hash,
        recipient_name, recipient_phone,
        province_code, province_name, district_code, district_name, ward_code, ward_name, street_address,
        payment_method, subtotal_vnd, shipping_fee_vnd, total_vnd, paid_amount_vnd,
        payos_order_code, operational_status, payment_status, created_at_utc, updated_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      publicOrderCode,
      idempotencyKey,
      'hash-123',
      'Nguyễn Văn A',
      '0901234567',
      '01',
      'Hà Nội',
      '001',
      'Ba Đình',
      '00001',
      'Phúc Xá',
      '123 Đường Mẫu',
      'Cod',
      overrides.subtotalVnd ?? 119_000,
      overrides.shippingFeeVnd ?? 30_000,
      overrides.totalVnd ?? 149_000,
      overrides.paidAmountVnd ?? 0,
      overrides.payOsOrderCode ?? null,
      'New',
      'PendingCod',
      now,
      now,
    );

  return id;
}

describe('D1 SQL Migration (0001_initial.sql) & Schema Constraints', () => {
  it('matches INITIAL_MIGRATION_SQL & REVIEWS_AND_SOLD_MIGRATION_SQL verbatim and contains no explicit transaction keywords', () => {
    const diskSql = readFileSync(MIGRATION_FILE_PATH, 'utf8').replace(/\r\n/g, '\n').trim();
    expect(INITIAL_MIGRATION_SQL.replace(/\r\n/g, '\n').trim()).toBe(diskSql);
    expect(diskSql).not.toMatch(/\bBEGIN\s+TRANSACTION\b/i);
    expect(diskSql).not.toMatch(/\bCOMMIT\b/i);

    const diskSql2 = readFileSync(MIGRATION_0002_FILE_PATH, 'utf8').replace(/\r\n/g, '\n').trim();
    expect(REVIEWS_AND_SOLD_MIGRATION_SQL.replace(/\r\n/g, '\n').trim()).toBe(diskSql2);
    expect(diskSql2).not.toMatch(/\bBEGIN\s+TRANSACTION\b/i);
    expect(diskSql2).not.toMatch(/\bCOMMIT\b/i);
  });

  it('creates all 16 expected tables with clean foreign key integrity', () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const rows = sqlite
        .prepare(
          `SELECT name FROM sqlite_master
           WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
           ORDER BY name`,
        )
        .all() as Array<{ name: string }>;

      const tableNames = rows.map((r) => r.name);
      expect(tableNames).toEqual([...ALL_TABLE_NAMES].sort());
      expect(tableNames).toHaveLength(16);

      const fkErrors = sqlite.pragma('foreign_key_check') as unknown[];
      expect(fkErrors).toHaveLength(0);
    } finally {
      sqlite.close();
    }
  });

  it('enforces CHECK (stock_quantity >= 0) and rolls back atomic batch decrements', async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      await seedDatabase(sqlite);

      // Direct negative update fails CHECK constraint
      let caughtError: unknown;
      try {
        sqlite
          .prepare('UPDATE products SET stock_quantity = stock_quantity - ? WHERE sku = ?')
          .run(999, 'BAG-60X40');
      } catch (err) {
        caughtError = err;
      }

      expect(caughtError).toBeDefined();
      expect(isSqliteConstraintError(caughtError)).toBe(true);
      expect(isSqliteCheckConstraintError(caughtError, 'stock_quantity')).toBe(true);

      // Stock remains intact (120)
      const row = sqlite
        .prepare('SELECT stock_quantity FROM products WHERE sku = ?')
        .get('BAG-60X40') as { stock_quantity: number };
      expect(row.stock_quantity).toBe(120);

      // Atomic transaction rollback when second SKU goes negative
      const executor = createBetterSqlite3Executor(sqlite);
      await expect(
        executor.batch([
          {
            sql: 'UPDATE products SET stock_quantity = stock_quantity - ? WHERE sku = ?',
            params: [10, 'BAG-60X40'],
          },
          {
            sql: 'UPDATE products SET stock_quantity = stock_quantity - ? WHERE sku = ?',
            params: [999, 'PUMP-HAND'],
          },
        ]),
      ).rejects.toThrow(/CHECK constraint failed/i);

      const afterRollback = sqlite
        .prepare('SELECT stock_quantity FROM products WHERE sku = ?')
        .get('BAG-60X40') as { stock_quantity: number };
      expect(afterRollback.stock_quantity).toBe(120);
    } finally {
      sqlite.close();
    }
  });

  it('enforces CHECK (line_type <> Gift OR unit_price_vnd = 0) on order_items', () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const orderId = insertSampleOrder(sqlite);

      // Gift with unit_price_vnd = 0 succeeds
      sqlite
        .prepare(
          `INSERT INTO order_items (
            id, order_id, product_sku, product_name_snapshot,
            unit_price_vnd, quantity, line_type, line_total_vnd
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          crypto.randomUUID(),
          orderId,
          'PUMP-HAND',
          'Bơm tay hút chân không',
          0,
          1,
          'Gift',
          0,
        );

      // Gift with unit_price_vnd > 0 fails
      let giftError: unknown;
      try {
        sqlite
          .prepare(
            `INSERT INTO order_items (
              id, order_id, product_sku, product_name_snapshot,
              unit_price_vnd, quantity, line_type, line_total_vnd
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            crypto.randomUUID(),
            orderId,
            'PUMP-HAND',
            'Bơm tay hút chân không',
            29_000,
            1,
            'Gift',
            29_000,
          );
      } catch (err) {
        giftError = err;
      }

      expect(giftError).toBeDefined();
      expect(isSqliteCheckConstraintError(giftError, 'ck_order_items_gift_zero_price')).toBe(true);
    } finally {
      sqlite.close();
    }
  });

  it('enforces partial unique index ux_shipments_order_id_active (WHERE is_active = 1)', () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const orderId = insertSampleOrder(sqlite);
      const now = '2026-12-18T10:05:00.000Z';

      const insertShipment = sqlite.prepare(
        `INSERT INTO shipments (
          id, order_id, carrier_name, tracking_number, is_active, created_at_utc, updated_at_utc
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );

      // Multiple inactive shipments (is_active = 0) for same order are allowed
      insertShipment.run(crypto.randomUUID(), orderId, 'GHN', 'GHN-OLD-1', 0, now, now);
      insertShipment.run(crypto.randomUUID(), orderId, 'GHN', 'GHN-OLD-2', 0, now, now);

      // First active shipment (is_active = 1) succeeds
      insertShipment.run(crypto.randomUUID(), orderId, 'GHN', 'GHN-ACTIVE-1', 1, now, now);

      // Second active shipment for the same order fails
      let dupActiveErr: unknown;
      try {
        insertShipment.run(crypto.randomUUID(), orderId, 'GHTK', 'GHTK-ACTIVE-2', 1, now, now);
      } catch (err) {
        dupActiveErr = err;
      }

      expect(dupActiveErr).toBeDefined();
      expect(isSqliteUniqueConstraintError(dupActiveErr, 'shipments.order_id')).toBe(true);
    } finally {
      sqlite.close();
    }
  });

  it('enforces partial unique index ux_orders_payos_order_code (WHERE payos_order_code IS NOT NULL)', () => {
    const sqlite = createMigratedSqliteDb();
    try {
      // Multiple orders with payos_order_code = NULL succeed
      insertSampleOrder(sqlite, { payOsOrderCode: null });
      insertSampleOrder(sqlite, { payOsOrderCode: null });

      // First order with a non-null payos_order_code succeeds
      insertSampleOrder(sqlite, { payOsOrderCode: 123456789 });

      // Duplicate non-null payos_order_code fails
      let dupPayOsErr: unknown;
      try {
        insertSampleOrder(sqlite, { payOsOrderCode: 123456789 });
      } catch (err) {
        dupPayOsErr = err;
      }

      expect(dupPayOsErr).toBeDefined();
      expect(isSqliteUniqueConstraintError(dupPayOsErr, 'payos_order_code')).toBe(true);
    } finally {
      sqlite.close();
    }
  });

  it('enforces FK CASCADE on combo_sku and FK RESTRICT on component_sku', async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      await seedDatabase(sqlite);

      // Deleting a component SKU referenced by combo_items must FAIL (ON DELETE RESTRICT)
      let restrictErr: unknown;
      try {
        sqlite.prepare('DELETE FROM products WHERE sku = ?').run('BAG-60X40');
      } catch (err) {
        restrictErr = err;
      }
      expect(restrictErr).toBeDefined();
      expect(isSqliteForeignKeyConstraintError(restrictErr)).toBe(true);

      // Deleting a combo product CASCADES to its combo_items & product_images
      const beforeCount = (
        sqlite
          .prepare('SELECT COUNT(*) AS cnt FROM combo_items WHERE combo_sku = ?')
          .get('COMBO-DU-LICH') as { cnt: number }
      ).cnt;
      expect(beforeCount).toBe(3);

      sqlite.prepare('DELETE FROM products WHERE sku = ?').run('COMBO-DU-LICH');

      const afterCount = (
        sqlite
          .prepare('SELECT COUNT(*) AS cnt FROM combo_items WHERE combo_sku = ?')
          .get('COMBO-DU-LICH') as { cnt: number }
      ).cnt;
      expect(afterCount).toBe(0);
    } finally {
      sqlite.close();
    }
  });

  it('enforces wholesale and product non-negative / positive CHECK constraints', () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const now = '2026-12-18T10:00:00.000Z';

      // Wholesale tier min_quantity < 1 fails
      expect(() =>
        sqlite
          .prepare(
            `INSERT INTO wholesale_tiers (
              id, tier_key, label, range_label, description,
              min_quantity, shipping_fee_vnd, is_free_shipping, sort_order, is_active, updated_at_utc
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(crypto.randomUUID(), 'bad-tier', 'Bad', '0', 'Desc', 0, 10_000, 0, 1, 1, now),
      ).toThrow(/CHECK constraint failed/i);

      // Wholesale product default_price_vnd < 0 fails
      expect(() =>
        sqlite
          .prepare(
            `INSERT INTO wholesale_products (
              id, sku, group_id, name, unit, image_url, default_price_vnd, tier_prices_json, sort_order, is_active, updated_at_utc
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(crypto.randomUUID(), 'BAD-SKU', 'zip', 'Bad', 'túi', '/img.jpg', -100, '{}', 1, 1, now),
      ).toThrow(/CHECK constraint failed/i);
    } finally {
      sqlite.close();
    }
  });
});

describe('Idempotent Database Seeding (seedDatabase & createSeedSqlStatements)', () => {
  it('seeds exact C# parity counts and is completely idempotent when run twice', async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const hashPassword = vi.fn(async (pw: string) => `pbkdf2:v1:salt:${pw}`);

      const firstRun = await seedDatabase(sqlite, {
        adminSeed: {
          username: '  Admin@Taman.VN  ',
          password: 'super-secret-password',
          hashPassword,
        },
        nowUtc: '2026-12-18T00:00:00.000Z',
      });

      expect(firstRun).toEqual({
        productsInserted: 16,
        initialMovementsInserted: 7,
        productImagesInserted: 17,
        comboItemsInserted: 19,
        suitableItemsBackfilled: 0,
        storefrontSettingInserted: true,
        storefrontNavUpdated: false,
        infoPagesInserted: 7,
        wholesaleSettingInserted: true,
        wholesaleTiersInserted: 2,
        wholesaleProductsInserted: 11,
        reviewsInserted: 12,
        adminUserInserted: true,
      });
      expect(hashPassword).toHaveBeenCalledTimes(1);

      // Run a SECOND time — must insert zero new rows and never re-hash password
      const secondRun = await seedDatabase(sqlite, {
        adminSeed: {
          username: 'admin@taman.vn',
          password: 'super-secret-password',
          hashPassword,
        },
        nowUtc: '2026-12-18T01:00:00.000Z',
      });

      expect(secondRun).toEqual({
        productsInserted: 0,
        initialMovementsInserted: 0,
        productImagesInserted: 0,
        comboItemsInserted: 0,
        suitableItemsBackfilled: 0,
        storefrontSettingInserted: false,
        storefrontNavUpdated: false,
        infoPagesInserted: 0,
        wholesaleSettingInserted: false,
        wholesaleTiersInserted: 0,
        wholesaleProductsInserted: 0,
        reviewsInserted: 0,
        adminUserInserted: false,
      });
      expect(hashPassword).toHaveBeenCalledTimes(1);

      const countOf = (table: string) =>
        (sqlite.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get() as { cnt: number }).cnt;

      expect(countOf('products')).toBe(16);
      expect(countOf('product_images')).toBe(17);
      expect(countOf('combo_items')).toBe(19);
      expect(countOf('inventory_movements')).toBe(7);
      expect(countOf('storefront_settings')).toBe(1);
      expect(countOf('info_pages')).toBe(7);
      expect(countOf('wholesale_settings')).toBe(1);
      expect(countOf('wholesale_tiers')).toBe(2);
      expect(countOf('wholesale_products')).toBe(11);
      expect(countOf('product_reviews')).toBe(12);
      expect(countOf('admin_users')).toBe(1);

      // Verify exact fixed UUIDs and data fidelity for key records
      const bag60x40 = sqlite
        .prepare('SELECT * FROM products WHERE sku = ?')
        .get('BAG-60X40') as Record<string, unknown>;
      expect(bag60x40.id).toBe('10000000-0000-0000-0000-000000000001');
      expect(bag60x40.slug).toBe('tui-hut-chan-khong-60x40');
      expect(bag60x40.price_vnd).toBe(19_000);
      expect(bag60x40.stock_quantity).toBe(120);
      expect(bag60x40.is_sample_price).toBe(1);
      expect(JSON.parse(String(bag60x40.usage_needs_json))).toEqual(['travel', 'wardrobe']);
      expect(JSON.parse(String(bag60x40.suitable_items_json))).toHaveLength(4);

      const bag100x120 = sqlite
        .prepare('SELECT * FROM products WHERE sku = ?')
        .get('BAG-100X120') as Record<string, unknown>;
      expect(bag100x120.price_vnd).toBeNull();
      expect(bag100x120.sale_status).toBe('PendingPrice');
      expect(bag100x120.stock_quantity).toBe(25);

      const comboDuLichImages = sqlite
        .prepare(
          `SELECT pi.image_url, pi.sort_order, pi.is_primary
           FROM product_images pi
           JOIN products p ON p.id = pi.product_id
           WHERE p.sku = 'COMBO-DU-LICH'
           ORDER BY pi.sort_order`,
        )
        .all() as Array<{ image_url: string; sort_order: number; is_primary: number }>;
      expect(comboDuLichImages).toHaveLength(2);
      expect(comboDuLichImages[0].is_primary).toBe(1);
      expect(comboDuLichImages[1].is_primary).toBe(0);

      // Verify SEED-INIT movements
      const initialMovements = sqlite
        .prepare(
          `SELECT product_sku, movement_type, quantity_delta, stock_before, stock_after, reference_code
           FROM inventory_movements
           WHERE movement_type = 'InitialSeed'
           ORDER BY product_sku`,
        )
        .all() as Array<{
        product_sku: string;
        movement_type: string;
        quantity_delta: number;
        stock_before: number;
        stock_after: number;
        reference_code: string;
      }>;
      expect(initialMovements).toHaveLength(7);
      expect(initialMovements.every((m) => m.reference_code === SEED_INIT_REFERENCE_CODE)).toBe(
        true,
      );
      expect(initialMovements.every((m) => m.stock_before === 0 && m.stock_after === m.quantity_delta)).toBe(
        true,
      );

      // Verify storefront_settings JSON structure
      const storefrontRow = sqlite
        .prepare('SELECT id, content_json, updated_at_utc FROM storefront_settings WHERE id = ?')
        .get(STOREFRONT_SETTING_DEFAULT_ID) as {
        id: string;
        content_json: string;
        updated_at_utc: string;
      };
      expect(storefrontRow.updated_at_utc).toBe(SEED_TIMESTAMP_UTC);
      const storefrontDoc = JSON.parse(storefrontRow.content_json) as StorefrontContentDocument;
      expect(storefrontDoc.siteMeta.brandName).toBe('Tâm An');
      expect(storefrontDoc.siteMeta.headerNavLinks).toHaveLength(5);
      expect(storefrontDoc.siteMeta.footerLinks).toHaveLength(7);
      expect(storefrontDoc.home.usageGuideSection.steps).toHaveLength(4);
      expect(storefrontDoc.showcase.featuredItems).toHaveLength(6);

      // Verify all 7 info_pages slugs and ordering
      const infoPageSlugs = (
        sqlite.prepare('SELECT slug FROM info_pages ORDER BY sort_order ASC').all() as Array<{
          slug: string;
        }>
      ).map((r) => r.slug);
      expect(infoPageSlugs).toEqual([
        'danh-gia',
        'gioi-thieu',
        'lien-he',
        'giao-hang',
        'doi-tra',
        'bao-mat',
        'dieu-khoan',
      ]);

      // Verify wholesale settings, tiers, products
      const wholesaleSettingRow = sqlite
        .prepare('SELECT id, payment_badges_json, groups_json FROM wholesale_settings WHERE id = ?')
        .get(WHOLESALE_SETTING_DEFAULT_ID) as {
        id: string;
        payment_badges_json: string;
        groups_json: string;
      };
      expect(JSON.parse(wholesaleSettingRow.payment_badges_json)).toEqual(['VietQR', 'COD']);
      expect(JSON.parse(wholesaleSettingRow.groups_json)).toHaveLength(3);

      const tiers = sqlite
        .prepare('SELECT tier_key, min_quantity, shipping_fee_vnd, is_free_shipping FROM wholesale_tiers ORDER BY sort_order')
        .all() as Array<{
        tier_key: string;
        min_quantity: number;
        shipping_fee_vnd: number;
        is_free_shipping: number;
      }>;
      expect(tiers).toEqual([
        { tier_key: 'tier-1', min_quantity: 10, shipping_fee_vnd: 25_000, is_free_shipping: 0 },
        { tier_key: 'tier-2', min_quantity: 30, shipping_fee_vnd: 0, is_free_shipping: 1 },
      ]);

      // Verify admin user normalization & default display name
      const admin = sqlite
        .prepare('SELECT username, display_name, password_hash, role, is_active FROM admin_users')
        .get() as {
        username: string;
        display_name: string;
        password_hash: string;
        role: string;
        is_active: number;
      };
      expect(admin).toEqual({
        username: 'admin@taman.vn',
        display_name: 'Quản trị viên Tâm An',
        password_hash: 'pbkdf2:v1:salt:super-secret-password',
        role: 'Admin',
        is_active: 1,
      });

      const fkErrors = sqlite.pragma('foreign_key_check') as unknown[];
      expect(fkErrors).toHaveLength(0);
    } finally {
      sqlite.close();
    }
  });

  it('supports precomputed passwordHash in adminSeed without requiring a hasher callback', async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const report = await seedDatabase(sqlite, {
        adminSeed: {
          username: 'owner',
          displayName: 'Chủ shop Tâm An',
          passwordHash: 'precomputed-hash-value',
        },
      });
      expect(report.adminUserInserted).toBe(true);

      const admin = sqlite
        .prepare('SELECT username, display_name, password_hash FROM admin_users WHERE username = ?')
        .get('owner') as { username: string; display_name: string; password_hash: string };
      expect(admin).toEqual({
        username: 'owner',
        display_name: 'Chủ shop Tâm An',
        password_hash: 'precomputed-hash-value',
      });
    } finally {
      sqlite.close();
    }
  });

  it('backfills suitable_items_json and upgrades default storefront nav link when missing', async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      await seedDatabase(sqlite);

      // Simulate legacy seeded single bag without suitable_items_json
      sqlite
        .prepare("UPDATE products SET suitable_items_json = '[]' WHERE sku = 'BAG-60X40'")
        .run();

      // Simulate legacy seeded storefront_settings missing /tra-cuu-don
      const row = sqlite
        .prepare('SELECT content_json FROM storefront_settings WHERE id = ?')
        .get(STOREFRONT_SETTING_DEFAULT_ID) as { content_json: string };
      const doc = JSON.parse(row.content_json) as StorefrontContentDocument;
      doc.siteMeta.headerNavLinks = doc.siteMeta.headerNavLinks.filter(
        (l) => l.to !== '/tra-cuu-don',
      );
      sqlite
        .prepare('UPDATE storefront_settings SET content_json = ? WHERE id = ?')
        .run(JSON.stringify(doc), STOREFRONT_SETTING_DEFAULT_ID);

      const rerun = await seedDatabase(sqlite);
      expect(rerun.suitableItemsBackfilled).toBe(1);
      expect(rerun.storefrontNavUpdated).toBe(true);

      const updatedBag = sqlite
        .prepare("SELECT suitable_items_json FROM products WHERE sku = 'BAG-60X40'")
        .get() as { suitable_items_json: string };
      expect(JSON.parse(updatedBag.suitable_items_json)).toHaveLength(4);

      const updatedStorefront = sqlite
        .prepare('SELECT content_json FROM storefront_settings WHERE id = ?')
        .get(STOREFRONT_SETTING_DEFAULT_ID) as { content_json: string };
      const updatedDoc = JSON.parse(updatedStorefront.content_json) as StorefrontContentDocument;
      expect(updatedDoc.siteMeta.headerNavLinks.some((l) => l.to === '/tra-cuu-don')).toBe(true);
    } finally {
      sqlite.close();
    }
  });

  it('executes createSeedSqlStatements idempotently twice in a row', async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const executor = toSqlExecutor(sqlite);
      const statements = createSeedSqlStatements({
        adminSeed: { username: 'cli-admin', passwordHash: 'hash-cli' },
      });

      // Every single SQL statement respects D1's 100 bound-parameter limit
      for (const stmt of statements) {
        expect((stmt.params ?? []).length).toBeLessThanOrEqual(D1_MAX_BOUND_PARAMETERS);
      }

      await executor.batch(statements);
      await executor.batch(statements);

      const countOf = (table: string) =>
        (sqlite.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get() as { cnt: number }).cnt;

      expect(countOf('products')).toBe(16);
      expect(countOf('product_images')).toBe(17);
      expect(countOf('combo_items')).toBe(19);
      expect(countOf('inventory_movements')).toBe(7);
      expect(countOf('info_pages')).toBe(7);
      expect(countOf('wholesale_tiers')).toBe(2);
      expect(countOf('wholesale_products')).toBe(11);
      expect(countOf('product_reviews')).toBe(12);
      expect(countOf('admin_users')).toBe(1);
    } finally {
      sqlite.close();
    }
  });
});

describe('D1 Client Helpers (chunking, error detection, atomic stock batch)', () => {
  it('chunks statements and bulk rows respecting D1 100-parameter limit', () => {
    expect(chunkStatements([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunkBatch([1, 2, 3], 2)).toEqual([[1, 2], [3]]);

    // 12 params per row => max 8 rows per query (8 * 12 = 96 <= 100)
    const items = Array.from({ length: 20 }, (_, i) => i);
    const chunks = chunkItemsForD1(items, 12);
    expect(chunks.map((c) => c.length)).toEqual([8, 8, 4]);
  });

  it('detects SQLite constraint errors even when wrapped inside Error.cause', () => {
    const inner = new Error('SQLITE_CONSTRAINT_CHECK: CHECK constraint failed: stock_quantity >= 0');
    const wrapped = new Error('Failed query: UPDATE products ...', { cause: inner });

    expect(isSqliteConstraintError(wrapped)).toBe(true);
    expect(isSqliteCheckConstraintError(wrapped, 'stock_quantity')).toBe(true);
    expect(isSqliteUniqueConstraintError(wrapped)).toBe(false);
    expect(isSqliteForeignKeyConstraintError(wrapped)).toBe(false);
  });

  it('maps D1 stock CHECK constraint failure and zero-change update in executeAtomicStockBatch to 409 INSUFFICIENT_STOCK DomainError', async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      await seedDatabase(sqlite);

      // Lightweight D1-compatible test harness backed by better-sqlite3
      const createTestD1 = (db: Database.Database): D1Database => {
        const makeMeta = (changes = 0): D1Meta & Record<string, unknown> => ({
          duration: 0,
          size_after: 0,
          rows_read: 0,
          rows_written: changes,
          last_row_id: 0,
          changed_db: changes > 0,
          changes,
        });

        const makeStatement = (sqlQuery: string, boundParams: unknown[] = []): D1PreparedStatement => {
          async function raw<T = unknown[]>(options: { columnNames: true }): Promise<[string[], ...T[]]>;
          async function raw<T = unknown[]>(options?: { columnNames?: false }): Promise<T[]>;
          async function raw<T = unknown[]>(
            options?: { columnNames?: boolean },
          ): Promise<T[] | [string[], ...T[]]> {
            const stmt = db.prepare(sqlQuery);
            const rows = stmt.raw(true).all(...boundParams) as T[];
            if (options?.columnNames) {
              const cols = stmt.columns().map((c) => c.name);
              return [cols, ...rows];
            }
            return rows;
          }

          const stmtObj: D1PreparedStatement = {
            bind(...values: unknown[]) {
              return makeStatement(sqlQuery, values);
            },
            async first<T = unknown>(colName?: string): Promise<T | null> {
              const row = db.prepare(sqlQuery).get(...boundParams) as Record<string, unknown> | undefined;
              if (!row) return null;
              if (colName !== undefined) return (row[colName] as T) ?? null;
              return row as T;
            },
            async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
              const info = db.prepare(sqlQuery).run(...boundParams);
              return { results: [], success: true, meta: makeMeta(Number(info.changes)) };
            },
            async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
              const rows = db.prepare(sqlQuery).all(...boundParams) as T[];
              return { results: rows, success: true, meta: makeMeta(0) };
            },
            raw,
          };
          return stmtObj;
        };

        return {
          prepare(query: string) {
            return makeStatement(query);
          },
          async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
            db.exec('SAVEPOINT d1_batch');
            try {
              const out: D1Result<T>[] = [];
              for (const stmt of statements) {
                out.push(await stmt.run<T>());
              }
              db.exec('RELEASE SAVEPOINT d1_batch');
              return out;
            } catch (err) {
              db.exec('ROLLBACK TO SAVEPOINT d1_batch');
              db.exec('RELEASE SAVEPOINT d1_batch');
              throw err;
            }
          },
          async exec(query: string): Promise<D1ExecResult> {
            db.exec(query);
            return { count: 1, duration: 0 };
          },
          async dump(): Promise<ArrayBuffer> {
            return new ArrayBuffer(0);
          },
          withSession(): D1DatabaseSession {
            throw new Error('Not implemented in unit test shim');
          },
        };
      };

      const testD1 = createTestD1(sqlite);

      // 1. Successful atomic stock deduction
      const okStmt = buildAtomicStockDeductionStatement(
        testD1,
        '10000000-0000-0000-0000-000000000001',
        5,
        '2026-12-18T12:00:00.000Z',
      );
      const okRes = await executeAtomicStockBatch(testD1, [okStmt], { stockUpdateIndices: [0] });
      expect(okRes[0].meta.changes).toBe(1);

      const afterOk = sqlite
        .prepare('SELECT stock_quantity FROM products WHERE id = ?')
        .get('10000000-0000-0000-0000-000000000001') as { stock_quantity: number };
      expect(afterOk.stock_quantity).toBe(115);

      // 2. Overselling triggers CHECK constraint and rolls back the whole batch -> 409 INSUFFICIENT_STOCK
      const partialDeduct = buildAtomicStockDeductionStatement(
        testD1,
        '10000000-0000-0000-0000-000000000001',
        10,
        '2026-12-18T12:01:00.000Z',
      );
      const overDeduct = buildAtomicStockDeductionStatement(
        testD1,
        '20000000-0000-0000-0000-000000000001',
        999,
        '2026-12-18T12:01:00.000Z',
      );

      let thrown: unknown;
      try {
        await executeAtomicStockBatch(testD1, [partialDeduct, overDeduct], {
          stockUpdateIndices: [0, 1],
        });
      } catch (err) {
        thrown = err;
      }

      expect(thrown).toBeInstanceOf(DomainError);
      const domainErr = thrown as DomainError;
      expect(domainErr.status).toBe(409);
      expect(domainErr.errorCode).toBe('INSUFFICIENT_STOCK');

      // First product stock rolled back to 115
      const afterRollback = sqlite
        .prepare('SELECT stock_quantity FROM products WHERE id = ?')
        .get('10000000-0000-0000-0000-000000000001') as { stock_quantity: number };
      expect(afterRollback.stock_quantity).toBe(115);

      // 3. Non-existent product (changes === 0) throws 409 INSUFFICIENT_STOCK
      const missingStmt = buildAtomicStockDeductionStatement(
        testD1,
        '99999999-9999-9999-9999-999999999999',
        1,
        '2026-12-18T12:02:00.000Z',
      );
      await expect(
        executeAtomicStockBatch(testD1, [missingStmt], { stockUpdateIndices: [0] }),
      ).rejects.toMatchObject({ status: 409, errorCode: 'INSUFFICIENT_STOCK' });

      // 4. Verify createD1SqlExecutor and createDb(d1) work seamlessly against D1
      const d1Exec = createD1SqlExecutor(testD1);
      const firstRow = await d1Exec.first<{ sku: string }>('SELECT sku FROM products WHERE id = ?', [
        '10000000-0000-0000-0000-000000000001',
      ]);
      expect(firstRow?.sku).toBe('BAG-60X40');

      const drizzleD1 = createDb(testD1);
      const d1Products = await drizzleD1.select().from(products);
      expect(d1Products).toHaveLength(16);
    } finally {
      sqlite.close();
    }
  });
});

describe('Drizzle ORM Schema Parity with 0001_initial.sql (All 15 Tables)', () => {
  it('queries all 15 Drizzle table definitions cleanly against the migrated SQLite schema', async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      await seedDatabase(sqlite, {
        adminSeed: { username: 'drizzle-test', passwordHash: 'hash-1' },
      });

      const db = drizzleSqlite(sqlite, { schema });

      const allProducts = await db.select().from(products);
      expect(allProducts).toHaveLength(16);
      expect(allProducts[0].isSamplePrice).toBe(true);

      const allImages = await db.select().from(productImages);
      expect(allImages).toHaveLength(17);
      expect(typeof allImages[0].isPrimary).toBe('boolean');

      const allCombos = await db.select().from(comboItems);
      expect(allCombos).toHaveLength(19);

      const allMovements = await db.select().from(inventoryMovements);
      expect(allMovements).toHaveLength(7);

      const allAdmins = await db.select().from(adminUsers);
      expect(allAdmins).toHaveLength(1);
      expect(allAdmins[0].isActive).toBe(true);

      const allStorefront = await db.select().from(storefrontSettings);
      expect(allStorefront).toHaveLength(1);

      const allInfoPages = await db.select().from(infoPages);
      expect(allInfoPages).toHaveLength(7);
      expect(allInfoPages[0].isPublished).toBe(true);

      const allWholesaleSettings = await db.select().from(wholesaleSettings);
      expect(allWholesaleSettings).toHaveLength(1);

      const allWholesaleTiers = await db.select().from(wholesaleTiers);
      expect(allWholesaleTiers).toHaveLength(2);
      expect(allWholesaleTiers.find((t) => t.tierKey === 'tier-2')?.isFreeShipping).toBe(true);

      const allWholesaleProducts = await db.select().from(wholesaleProducts);
      expect(allWholesaleProducts).toHaveLength(11);

      // Insert + select through Drizzle for orders, order_items, order_status_history, shipments, wholesale_sample_orders
      const orderId = crypto.randomUUID();
      const now = '2026-12-18T13:00:00.000Z';

      await db.insert(orders).values({
        id: orderId,
        publicOrderCode: 'TA-20261218-DRIZ',
        idempotencyKey: crypto.randomUUID(),
        requestHash: 'req-hash',
        recipientName: 'Trần Thị B',
        recipientPhone: '0912345678',
        provinceCode: '79',
        provinceName: 'TP.HCM',
        districtCode: '760',
        districtName: 'Quận 1',
        wardCode: '26734',
        wardName: 'Bến Nghé',
        streetAddress: '45 Lê Lợi',
        paymentMethod: 'VietQr',
        subtotalVnd: 119_000,
        shippingFeeVnd: 30_000,
        totalVnd: 149_000,
        paidAmountVnd: 0,
        operationalStatus: 'New',
        paymentStatus: 'PendingTransferConfirmation',
        createdAtUtc: now,
        updatedAtUtc: now,
      });

      await db.insert(orderItems).values({
        id: crypto.randomUUID(),
        orderId,
        productSku: 'COMBO-DU-LICH',
        productNameSnapshot: 'Combo Du Lịch Gọn Nhẹ',
        unitPriceVnd: 119_000,
        quantity: 1,
        lineType: 'Purchase',
        lineTotalVnd: 119_000,
      });

      await db.insert(orderStatusHistory).values({
        id: crypto.randomUUID(),
        orderId,
        status: 'New',
        recordedAtUtc: now,
        updatedBySource: 'storefront',
        note: 'Khách đặt đơn mới',
      });

      await db.insert(shipments).values({
        id: crypto.randomUUID(),
        orderId,
        carrierName: 'GHN',
        trackingNumber: 'GHN-DRIZ-001',
        isActive: true,
        createdAtUtc: now,
        updatedAtUtc: now,
      });

      await db.insert(wholesaleSampleOrders).values({
        id: crypto.randomUUID(),
        code: 'WS-20261218-001',
        requestHash: 'ws-hash',
        snapshotJson: JSON.stringify({ shop: 'Tiệm Giặt Mẫu' }),
        method: 'VietQR',
        totalVnd: 205_000,
        createdAtUtc: now,
      });

      expect(await db.select().from(orders).where(eq(orders.id, orderId))).toHaveLength(1);
      expect(await db.select().from(orderItems).where(eq(orderItems.orderId, orderId))).toHaveLength(1);
      expect(
        await db.select().from(orderStatusHistory).where(eq(orderStatusHistory.orderId, orderId)),
      ).toHaveLength(1);
      const shipmentRows = await db.select().from(shipments).where(eq(shipments.orderId, orderId));
      expect(shipmentRows).toHaveLength(1);
      expect(shipmentRows[0].isActive).toBe(true);
      expect(await db.select().from(wholesaleSampleOrders)).toHaveLength(1);
    } finally {
      sqlite.close();
    }
  });
});
