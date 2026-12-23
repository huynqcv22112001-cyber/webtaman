import type { StorefrontContentDocument } from '../src/contracts/cmsAndWholesaleDtos.ts';
import {
  chunkStatements,
  toSqlExecutor,
  type SqlExecutor,
  type SqlStatement,
  type SupportedSqlDatabase,
} from '../src/db/client.ts';
import {
  ADMIN_DEFAULT_ROLE,
  STOREFRONT_SETTING_DEFAULT_ID,
  WHOLESALE_SETTING_DEFAULT_ID,
} from '../src/db/schema.ts';
import {
  SEED_INIT_CREATED_BY,
  SEED_INIT_NOTE,
  SEED_INIT_REFERENCE_CODE,
  buildSeedComboItems,
  buildSeedImages,
  buildSeedProducts,
} from './catalogSeedData.ts';
import {
  SEED_TIMESTAMP_UTC,
  createDefaultInfoPages,
  createDefaultStorefrontContent,
  getDefaultSuitableItemsForSku,
} from './storefrontDefaults.ts';
import {
  createDefaultWholesaleProducts,
  createDefaultWholesaleSetting,
  createDefaultWholesaleTiers,
} from './wholesaleSeedData.ts';
import {
  buildSeedProductReviews,
  getDefaultSoldCountOffsetForSku,
} from './reviewSeedData.ts';

const FALLBACK_ADMIN_DISPLAY_NAME = 'Quản trị viên Tâm An';

export type AdminSeedInput =
  | {
      username: string;
      displayName?: string;
      passwordHash: string;
      role?: string;
    }
  | {
      username: string;
      displayName?: string;
      password: string;
      hashPassword: (password: string) => Promise<string> | string;
      role?: string;
    };

export interface SeedDatabaseOptions {
  /**
   * Optional initial admin user to seed if `username` does not already exist.
   * Accepts either a precomputed `passwordHash` or `{ password, hashPassword }` callback
   * so DB seeding stays decoupled from password hashing implementations.
   */
  adminSeed?: AdminSeedInput | null;
  /**
   * Optional override for `now` ISO-8601 UTC timestamp (used for newly seeded admin users).
   */
  nowUtc?: string;
}

export interface SeedDatabaseReport {
  productsInserted: number;
  initialMovementsInserted: number;
  productImagesInserted: number;
  comboItemsInserted: number;
  suitableItemsBackfilled: number;
  storefrontSettingInserted: boolean;
  storefrontNavUpdated: boolean;
  infoPagesInserted: number;
  wholesaleSettingInserted: boolean;
  wholesaleTiersInserted: number;
  wholesaleProductsInserted: number;
  reviewsInserted: number;
  adminUserInserted: boolean;
}

function normalizeAdminUsername(username: string): string {
  return username.trim().toLowerCase();
}

function boolToInt(value: boolean | undefined): number {
  return value ? 1 : 0;
}

async function runBatched(executor: SqlExecutor, statements: readonly SqlStatement[]): Promise<void> {
  for (const batch of chunkStatements(statements, 50)) {
    await executor.batch(batch);
  }
}

async function seedCatalog(executor: SqlExecutor): Promise<{
  productsInserted: number;
  initialMovementsInserted: number;
  productImagesInserted: number;
  comboItemsInserted: number;
  suitableItemsBackfilled: number;
}> {
  const seedProducts = buildSeedProducts();
  const existingProducts = await executor.all<{ id: string; sku: string }>(
    'SELECT id, sku FROM products',
  );

  const existingBySku = new Map<string, string>();
  for (const row of existingProducts) {
    existingBySku.set(row.sku.toUpperCase(), row.id);
  }

  const productsToInsert = seedProducts.filter((p) => !existingBySku.has(p.sku.toUpperCase()));
  let initialMovementsInserted = 0;

  if (productsToInsert.length > 0) {
    const productAndMovementStmts: SqlStatement[] = [];

    for (const product of productsToInsert) {
      productAndMovementStmts.push({
        sql: `INSERT OR IGNORE INTO products (
          id, sku, slug, name, type, usage_needs_json,
          dimensions_label, short_description, description, usage_guide, warranty_info,
          suitable_items_json, detail_tabs_json,
          price_vnd, is_sample_price, sale_status,
          stock_quantity, low_stock_threshold, sold_count_offset, display_order,
          created_at_utc, updated_at_utc
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          product.id,
          product.sku,
          product.slug,
          product.name,
          product.type,
          product.usageNeedsJson ?? '[]',
          product.dimensionsLabel ?? null,
          product.shortDescription ?? null,
          product.description ?? null,
          product.usageGuide ?? null,
          product.warrantyInfo ?? null,
          product.suitableItemsJson ?? '[]',
          product.detailTabsJson ?? '[]',
          product.priceVnd ?? null,
          boolToInt(product.isSamplePrice),
          product.saleStatus ?? 'Available',
          product.stockQuantity ?? 0,
          product.lowStockThreshold ?? 10,
          product.soldCountOffset ?? getDefaultSoldCountOffsetForSku(product.sku),
          product.displayOrder ?? 0,
          product.createdAtUtc,
          product.updatedAtUtc,
        ],
      });

      const stockQty = product.stockQuantity ?? 0;
      if (product.type !== 'Combo' && stockQty > 0) {
        productAndMovementStmts.push({
          sql: `INSERT INTO inventory_movements (
            id, product_id, product_sku, movement_type, quantity_delta,
            stock_before, stock_after, reference_code, note, created_by_source, created_at_utc
          )
          SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
          WHERE NOT EXISTS (
            SELECT 1 FROM inventory_movements
            WHERE product_id = ? AND movement_type = 'InitialSeed' AND reference_code = ?
          )`,
          params: [
            crypto.randomUUID(),
            product.id,
            product.sku,
            'InitialSeed',
            stockQty,
            0,
            stockQty,
            SEED_INIT_REFERENCE_CODE,
            SEED_INIT_NOTE,
            SEED_INIT_CREATED_BY,
            SEED_TIMESTAMP_UTC,
            product.id,
            SEED_INIT_REFERENCE_CODE,
          ],
        });
        initialMovementsInserted += 1;
      }

      existingBySku.set(product.sku.toUpperCase(), product.id);
    }

    await runBatched(executor, productAndMovementStmts);
  }

  // Product images
  const existingImages = await executor.all<{
    id: string;
    product_id: string;
    sort_order: number;
  }>('SELECT id, product_id, sort_order FROM product_images');

  const existingImageIds = new Set<string>();
  const existingImageSlots = new Set<string>();
  for (const row of existingImages) {
    existingImageIds.add(row.id.toLowerCase());
    existingImageSlots.add(`${row.product_id}:${row.sort_order}`);
  }

  const imageStmts: SqlStatement[] = [];
  for (const seedImage of buildSeedImages()) {
    const productId = existingBySku.get(seedImage.productSku.toUpperCase());
    if (!productId) {
      continue;
    }
    const idKey = seedImage.id.toLowerCase();
    const slotKey = `${productId}:${seedImage.sortOrder}`;
    if (existingImageIds.has(idKey) || existingImageSlots.has(slotKey)) {
      continue;
    }

    imageStmts.push({
      sql: `INSERT OR IGNORE INTO product_images (
        id, product_id, image_url, alt_text, sort_order, is_primary
      ) VALUES (?, ?, ?, ?, ?, ?)`,
      params: [
        seedImage.id,
        productId,
        seedImage.imageUrl,
        seedImage.altText,
        seedImage.sortOrder,
        boolToInt(seedImage.isPrimary),
      ],
    });
    existingImageIds.add(idKey);
    existingImageSlots.add(slotKey);
  }

  // Combo items
  const existingCombos = await executor.all<{ combo_sku: string; component_sku: string }>(
    'SELECT combo_sku, component_sku FROM combo_items',
  );
  const existingComboKeys = new Set<string>();
  for (const row of existingCombos) {
    existingComboKeys.add(`${row.combo_sku.toUpperCase()}:${row.component_sku.toUpperCase()}`);
  }

  const comboStmts: SqlStatement[] = [];
  for (const comboItem of buildSeedComboItems()) {
    if (
      !existingBySku.has(comboItem.comboSku.toUpperCase()) ||
      !existingBySku.has(comboItem.componentSku.toUpperCase())
    ) {
      continue;
    }
    const key = `${comboItem.comboSku.toUpperCase()}:${comboItem.componentSku.toUpperCase()}`;
    if (existingComboKeys.has(key)) {
      continue;
    }

    comboStmts.push({
      sql: `INSERT OR IGNORE INTO combo_items (
        combo_sku, component_sku, quantity, sort_order
      ) VALUES (?, ?, ?, ?)`,
      params: [comboItem.comboSku, comboItem.componentSku, comboItem.quantity, comboItem.sortOrder ?? 0],
    });
    existingComboKeys.add(key);
  }

  if (imageStmts.length > 0 || comboStmts.length > 0) {
    await runBatched(executor, [...imageStmts, ...comboStmts]);
  }

  // Backfill default suitable_items_json for existing seeded single bags that haven't been customized
  const singleBagsToBackfill = await executor.all<{ id: string; sku: string }>(
    `SELECT id, sku FROM products
     WHERE type = 'SingleBag' AND (suitable_items_json = '[]' OR suitable_items_json = '')`,
  );

  const backfillStmts: SqlStatement[] = [];
  for (const bag of singleBagsToBackfill) {
    const defaultItems = getDefaultSuitableItemsForSku(bag.sku);
    if (defaultItems && defaultItems.length > 0) {
      backfillStmts.push({
        sql: 'UPDATE products SET suitable_items_json = ? WHERE id = ?',
        params: [JSON.stringify(defaultItems), bag.id],
      });
    }
  }

  if (backfillStmts.length > 0) {
    await runBatched(executor, backfillStmts);
  }

  return {
    productsInserted: productsToInsert.length,
    initialMovementsInserted,
    productImagesInserted: imageStmts.length,
    comboItemsInserted: comboStmts.length,
    suitableItemsBackfilled: backfillStmts.length,
  };
}

async function seedStorefrontContent(executor: SqlExecutor): Promise<{
  storefrontSettingInserted: boolean;
  storefrontNavUpdated: boolean;
  infoPagesInserted: number;
}> {
  let storefrontSettingInserted = false;
  let storefrontNavUpdated = false;

  const existingSetting = await executor.first<{
    id: string;
    content_json: string;
    updated_at_utc: string;
  }>('SELECT id, content_json, updated_at_utc FROM storefront_settings WHERE id = ?', [
    STOREFRONT_SETTING_DEFAULT_ID,
  ]);

  if (!existingSetting) {
    await executor.run(
      'INSERT OR IGNORE INTO storefront_settings (id, content_json, updated_at_utc) VALUES (?, ?, ?)',
      [
        STOREFRONT_SETTING_DEFAULT_ID,
        JSON.stringify(createDefaultStorefrontContent()),
        SEED_TIMESTAMP_UTC,
      ],
    );
    storefrontSettingInserted = true;
  } else if (existingSetting.updated_at_utc === SEED_TIMESTAMP_UTC) {
    let parsed: StorefrontContentDocument;
    try {
      parsed = JSON.parse(existingSetting.content_json) as StorefrontContentDocument;
    } catch {
      parsed = createDefaultStorefrontContent();
    }

    const navLinks = parsed.siteMeta?.headerNavLinks ?? [];
    const hasTrackingLink = navLinks.some(
      (link) => (link.to ?? '').trim().toLowerCase() === '/tra-cuu-don',
    );

    if (!hasTrackingLink) {
      const updatedDoc: StorefrontContentDocument = {
        ...parsed,
        siteMeta: {
          ...parsed.siteMeta,
          headerNavLinks: [
            ...navLinks,
            {
              label: 'Tra cứu đơn hàng',
              to: '/tra-cuu-don',
              isHome: false,
              isHashAnchor: false,
            },
          ],
        },
      };

      await executor.run('UPDATE storefront_settings SET content_json = ? WHERE id = ?', [
        JSON.stringify(updatedDoc),
        STOREFRONT_SETTING_DEFAULT_ID,
      ]);
      storefrontNavUpdated = true;
    }
  }

  const existingSlugsRows = await executor.all<{ slug: string }>('SELECT slug FROM info_pages');
  const existingSlugs = new Set(existingSlugsRows.map((r) => r.slug.toLowerCase()));

  const pagesToInsert = createDefaultInfoPages().filter(
    (page) => !existingSlugs.has(page.slug.toLowerCase()),
  );

  if (pagesToInsert.length > 0) {
    const pageStmts: SqlStatement[] = pagesToInsert.map((page) => ({
      sql: `INSERT OR IGNORE INTO info_pages (
        id, slug, nav_label, title, eyebrow, lead, approval_notice,
        sections_json, sort_order, is_published, created_at_utc, updated_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        page.id,
        page.slug,
        page.navLabel,
        page.title,
        page.eyebrow,
        page.lead,
        page.approvalNotice ?? null,
        page.sectionsJson ?? '[]',
        page.sortOrder ?? 0,
        boolToInt(page.isPublished ?? true),
        page.createdAtUtc,
        page.updatedAtUtc,
      ],
    }));

    await runBatched(executor, pageStmts);
  }

  return {
    storefrontSettingInserted,
    storefrontNavUpdated,
    infoPagesInserted: pagesToInsert.length,
  };
}

async function seedWholesale(executor: SqlExecutor): Promise<{
  wholesaleSettingInserted: boolean;
  wholesaleTiersInserted: number;
  wholesaleProductsInserted: number;
}> {
  let wholesaleSettingInserted = false;
  let wholesaleTiersInserted = 0;
  let wholesaleProductsInserted = 0;

  const existingSetting = await executor.first<{ id: string }>(
    'SELECT id FROM wholesale_settings WHERE id = ?',
    [WHOLESALE_SETTING_DEFAULT_ID],
  );

  if (!existingSetting) {
    const setting = createDefaultWholesaleSetting();
    await executor.run(
      `INSERT OR IGNORE INTO wholesale_settings (
        id, hero_eyebrow, hero_title, hero_subtitle,
        catalog_heading, catalog_subtitle, price_column_label,
        cart_eyebrow, cart_title, shipping_fee_label, total_sub_label, footnote,
        checkout_eyebrow, checkout_notice, payment_badges_json, groups_json, updated_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        setting.id,
        setting.heroEyebrow,
        setting.heroTitle,
        setting.heroSubtitle,
        setting.catalogHeading,
        setting.catalogSubtitle,
        setting.priceColumnLabel,
        setting.cartEyebrow,
        setting.cartTitle,
        setting.shippingFeeLabel,
        setting.totalSubLabel,
        setting.footnote,
        setting.checkoutEyebrow,
        setting.checkoutNotice,
        setting.paymentBadgesJson ?? '["VietQR","COD"]',
        setting.groupsJson ?? '[]',
        setting.updatedAtUtc,
      ],
    );
    wholesaleSettingInserted = true;
  }

  const anyTier = await executor.first<{ id: string }>('SELECT id FROM wholesale_tiers LIMIT 1');
  if (!anyTier) {
    const defaultTiers = createDefaultWholesaleTiers();
    const tierStmts: SqlStatement[] = defaultTiers.map((tier) => ({
      sql: `INSERT OR IGNORE INTO wholesale_tiers (
        id, tier_key, label, range_label, description,
        min_quantity, shipping_fee_vnd, is_free_shipping,
        notice_reached, sort_order, is_active, updated_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        tier.id,
        tier.tierKey,
        tier.label,
        tier.rangeLabel,
        tier.description,
        tier.minQuantity,
        tier.shippingFeeVnd,
        boolToInt(tier.isFreeShipping),
        tier.noticeReached ?? null,
        tier.sortOrder ?? 0,
        boolToInt(tier.isActive ?? true),
        tier.updatedAtUtc,
      ],
    }));

    await runBatched(executor, tierStmts);
    wholesaleTiersInserted = defaultTiers.length;
  }

  const anyProduct = await executor.first<{ id: string }>(
    'SELECT id FROM wholesale_products LIMIT 1',
  );
  if (!anyProduct) {
    const defaultProducts = createDefaultWholesaleProducts();
    const productStmts: SqlStatement[] = defaultProducts.map((product) => ({
      sql: `INSERT OR IGNORE INTO wholesale_products (
        id, sku, group_id, name, unit, image_url,
        default_price_vnd, tier_prices_json, sort_order, is_active, updated_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        product.id,
        product.sku,
        product.groupId,
        product.name,
        product.unit,
        product.imageUrl,
        product.defaultPriceVnd,
        product.tierPricesJson ?? '{}',
        product.sortOrder ?? 0,
        boolToInt(product.isActive ?? true),
        product.updatedAtUtc,
      ],
    }));

    await runBatched(executor, productStmts);
    wholesaleProductsInserted = defaultProducts.length;
  }

  return {
    wholesaleSettingInserted,
    wholesaleTiersInserted,
    wholesaleProductsInserted,
  };
}

async function seedProductReviews(executor: SqlExecutor): Promise<number> {
  const existingAny = await executor.first<{ id: string }>(
    'SELECT id FROM product_reviews LIMIT 1',
  );
  if (existingAny) {
    return 0;
  }

  const productRows = await executor.all<{ id: string; sku: string }>('SELECT id, sku FROM products');
  const productIdBySku = new Map<string, string>();
  for (const row of productRows) {
    productIdBySku.set(row.sku.toUpperCase(), row.id);
  }

  const reviewStmts: SqlStatement[] = [];
  for (const review of buildSeedProductReviews()) {
    const productId = productIdBySku.get(review.productSku.toUpperCase());
    if (!productId) {
      continue;
    }
    reviewStmts.push({
      sql: `INSERT OR IGNORE INTO product_reviews (
        id, product_id, order_id, order_code_snapshot,
        reviewer_name, reviewer_phone, rating, variant_label, comment,
        images_json, is_verified_purchase, helpful_count, status,
        shop_reply, shop_replied_at_utc, created_at_utc, updated_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        review.id,
        productId,
        null,
        null,
        review.reviewerName,
        null,
        review.rating,
        review.variantLabel,
        review.comment,
        JSON.stringify(review.images),
        boolToInt(review.isVerifiedPurchase),
        review.helpfulCount,
        review.status,
        review.shopReply,
        review.shopRepliedAtUtc,
        review.createdAtUtc,
        review.createdAtUtc,
      ],
    });
  }

  if (reviewStmts.length > 0) {
    await runBatched(executor, reviewStmts);
  }
  return reviewStmts.length;
}

async function seedAdminUser(
  executor: SqlExecutor,
  adminSeed: AdminSeedInput | null | undefined,
  nowUtc: string,
): Promise<boolean> {
  if (!adminSeed || !adminSeed.username.trim()) {
    return false;
  }

  const normalizedUsername = normalizeAdminUsername(adminSeed.username);
  if (normalizedUsername.length > 64) {
    throw new Error('Admin seed username must be 64 characters or fewer after normalization.');
  }

  if ('passwordHash' in adminSeed) {
    if (!adminSeed.passwordHash.trim()) {
      return false;
    }
  } else if (!adminSeed.password.trim()) {
    return false;
  }

  const existing = await executor.first<{ id: string }>(
    'SELECT id FROM admin_users WHERE username = ?',
    [normalizedUsername],
  );
  if (existing) {
    return false;
  }

  const passwordHash =
    'passwordHash' in adminSeed
      ? adminSeed.passwordHash
      : await adminSeed.hashPassword(adminSeed.password);

  if (!passwordHash.trim()) {
    return false;
  }

  const displayName =
    adminSeed.displayName && adminSeed.displayName.trim().length > 0
      ? adminSeed.displayName.trim()
      : FALLBACK_ADMIN_DISPLAY_NAME;

  const role =
    adminSeed.role && adminSeed.role.trim().length > 0 ? adminSeed.role.trim() : ADMIN_DEFAULT_ROLE;

  const res = await executor.run(
    `INSERT OR IGNORE INTO admin_users (
      id, username, display_name, password_hash, role, is_active,
      created_at_utc, updated_at_utc, last_login_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      normalizedUsername,
      displayName,
      passwordHash,
      role,
      1,
      nowUtc,
      nowUtc,
      null,
    ],
  );

  return res.changes > 0;
}

/**
 * Generates a standalone list of idempotent SQL statements covering Catalog, Storefront CMS,
 * Wholesale defaults, and (optionally) a pre-hashed admin user.
 * Useful for CLI scripts, inspection, or direct D1 batching.
 */
export function createSeedSqlStatements(options?: {
  adminSeed?: { username: string; displayName?: string; passwordHash: string; role?: string } | null;
  nowUtc?: string;
}): SqlStatement[] {
  const statements: SqlStatement[] = [];
  const products = buildSeedProducts();
  const productIdBySku = new Map<string, string>();

  for (const product of products) {
    productIdBySku.set(product.sku.toUpperCase(), product.id);
    statements.push({
      sql: `INSERT OR IGNORE INTO products (
        id, sku, slug, name, type, usage_needs_json,
        dimensions_label, short_description, description, usage_guide, warranty_info,
        suitable_items_json, detail_tabs_json,
        price_vnd, is_sample_price, sale_status,
        stock_quantity, low_stock_threshold, sold_count_offset, display_order,
        created_at_utc, updated_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        product.id,
        product.sku,
        product.slug,
        product.name,
        product.type,
        product.usageNeedsJson ?? '[]',
        product.dimensionsLabel ?? null,
        product.shortDescription ?? null,
        product.description ?? null,
        product.usageGuide ?? null,
        product.warrantyInfo ?? null,
        product.suitableItemsJson ?? '[]',
        product.detailTabsJson ?? '[]',
        product.priceVnd ?? null,
        boolToInt(product.isSamplePrice),
        product.saleStatus ?? 'Available',
        product.stockQuantity ?? 0,
        product.lowStockThreshold ?? 10,
        product.soldCountOffset ?? getDefaultSoldCountOffsetForSku(product.sku),
        product.displayOrder ?? 0,
        product.createdAtUtc,
        product.updatedAtUtc,
      ],
    });

    const stockQty = product.stockQuantity ?? 0;
    if (product.type !== 'Combo' && stockQty > 0) {
      statements.push({
        sql: `INSERT INTO inventory_movements (
          id, product_id, product_sku, movement_type, quantity_delta,
          stock_before, stock_after, reference_code, note, created_by_source, created_at_utc
        )
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE NOT EXISTS (
          SELECT 1 FROM inventory_movements
          WHERE product_id = ? AND movement_type = 'InitialSeed' AND reference_code = ?
        )`,
        params: [
          crypto.randomUUID(),
          product.id,
          product.sku,
          'InitialSeed',
          stockQty,
          0,
          stockQty,
          SEED_INIT_REFERENCE_CODE,
          SEED_INIT_NOTE,
          SEED_INIT_CREATED_BY,
          SEED_TIMESTAMP_UTC,
          product.id,
          SEED_INIT_REFERENCE_CODE,
        ],
      });
    }
  }

  for (const image of buildSeedImages()) {
    const productId = productIdBySku.get(image.productSku.toUpperCase());
    if (!productId) {
      continue;
    }
    statements.push({
      sql: `INSERT OR IGNORE INTO product_images (
        id, product_id, image_url, alt_text, sort_order, is_primary
      ) VALUES (?, ?, ?, ?, ?, ?)`,
      params: [
        image.id,
        productId,
        image.imageUrl,
        image.altText,
        image.sortOrder,
        boolToInt(image.isPrimary),
      ],
    });
  }

  for (const comboItem of buildSeedComboItems()) {
    statements.push({
      sql: `INSERT OR IGNORE INTO combo_items (
        combo_sku, component_sku, quantity, sort_order
      ) VALUES (?, ?, ?, ?)`,
      params: [
        comboItem.comboSku,
        comboItem.componentSku,
        comboItem.quantity,
        comboItem.sortOrder ?? 0,
      ],
    });
  }

  // Storefront settings & info pages
  statements.push({
    sql: 'INSERT OR IGNORE INTO storefront_settings (id, content_json, updated_at_utc) VALUES (?, ?, ?)',
    params: [
      STOREFRONT_SETTING_DEFAULT_ID,
      JSON.stringify(createDefaultStorefrontContent()),
      SEED_TIMESTAMP_UTC,
    ],
  });

  for (const page of createDefaultInfoPages()) {
    statements.push({
      sql: `INSERT OR IGNORE INTO info_pages (
        id, slug, nav_label, title, eyebrow, lead, approval_notice,
        sections_json, sort_order, is_published, created_at_utc, updated_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        page.id,
        page.slug,
        page.navLabel,
        page.title,
        page.eyebrow,
        page.lead,
        page.approvalNotice ?? null,
        page.sectionsJson ?? '[]',
        page.sortOrder ?? 0,
        boolToInt(page.isPublished ?? true),
        page.createdAtUtc,
        page.updatedAtUtc,
      ],
    });
  }

  // Wholesale settings, tiers, products
  const ws = createDefaultWholesaleSetting();
  statements.push({
    sql: `INSERT OR IGNORE INTO wholesale_settings (
      id, hero_eyebrow, hero_title, hero_subtitle,
      catalog_heading, catalog_subtitle, price_column_label,
      cart_eyebrow, cart_title, shipping_fee_label, total_sub_label, footnote,
      checkout_eyebrow, checkout_notice, payment_badges_json, groups_json, updated_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      ws.id,
      ws.heroEyebrow,
      ws.heroTitle,
      ws.heroSubtitle,
      ws.catalogHeading,
      ws.catalogSubtitle,
      ws.priceColumnLabel,
      ws.cartEyebrow,
      ws.cartTitle,
      ws.shippingFeeLabel,
      ws.totalSubLabel,
      ws.footnote,
      ws.checkoutEyebrow,
      ws.checkoutNotice,
      ws.paymentBadgesJson ?? '["VietQR","COD"]',
      ws.groupsJson ?? '[]',
      ws.updatedAtUtc,
    ],
  });

  for (const tier of createDefaultWholesaleTiers()) {
    statements.push({
      sql: `INSERT OR IGNORE INTO wholesale_tiers (
        id, tier_key, label, range_label, description,
        min_quantity, shipping_fee_vnd, is_free_shipping,
        notice_reached, sort_order, is_active, updated_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        tier.id,
        tier.tierKey,
        tier.label,
        tier.rangeLabel,
        tier.description,
        tier.minQuantity,
        tier.shippingFeeVnd,
        boolToInt(tier.isFreeShipping),
        tier.noticeReached ?? null,
        tier.sortOrder ?? 0,
        boolToInt(tier.isActive ?? true),
        tier.updatedAtUtc,
      ],
    });
  }

  for (const product of createDefaultWholesaleProducts()) {
    statements.push({
      sql: `INSERT OR IGNORE INTO wholesale_products (
        id, sku, group_id, name, unit, image_url,
        default_price_vnd, tier_prices_json, sort_order, is_active, updated_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        product.id,
        product.sku,
        product.groupId,
        product.name,
        product.unit,
        product.imageUrl,
        product.defaultPriceVnd,
        product.tierPricesJson ?? '{}',
        product.sortOrder ?? 0,
        boolToInt(product.isActive ?? true),
        product.updatedAtUtc,
      ],
    });
  }

  for (const review of buildSeedProductReviews()) {
    const productId = productIdBySku.get(review.productSku.toUpperCase());
    if (!productId) {
      continue;
    }
    statements.push({
      sql: `INSERT OR IGNORE INTO product_reviews (
        id, product_id, order_id, order_code_snapshot,
        reviewer_name, reviewer_phone, rating, variant_label, comment,
        images_json, is_verified_purchase, helpful_count, status,
        shop_reply, shop_replied_at_utc, created_at_utc, updated_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        review.id,
        productId,
        null,
        null,
        review.reviewerName,
        null,
        review.rating,
        review.variantLabel,
        review.comment,
        JSON.stringify(review.images),
        boolToInt(review.isVerifiedPurchase),
        review.helpfulCount,
        review.status,
        review.shopReply,
        review.shopRepliedAtUtc,
        review.createdAtUtc,
        review.createdAtUtc,
      ],
    });
  }

  if (options?.adminSeed && options.adminSeed.username.trim() && options.adminSeed.passwordHash.trim()) {
    const normalizedUsername = normalizeAdminUsername(options.adminSeed.username);
    if (normalizedUsername.length > 64) {
      throw new Error('Admin seed username must be 64 characters or fewer after normalization.');
    }
    const nowUtc = options.nowUtc ?? new Date().toISOString();
    const displayName =
      options.adminSeed.displayName && options.adminSeed.displayName.trim().length > 0
        ? options.adminSeed.displayName.trim()
        : FALLBACK_ADMIN_DISPLAY_NAME;
    const role =
      options.adminSeed.role && options.adminSeed.role.trim().length > 0
        ? options.adminSeed.role.trim()
        : ADMIN_DEFAULT_ROLE;

    statements.push({
      sql: `INSERT OR IGNORE INTO admin_users (
        id, username, display_name, password_hash, role, is_active,
        created_at_utc, updated_at_utc, last_login_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        crypto.randomUUID(),
        normalizedUsername,
        displayName,
        options.adminSeed.passwordHash,
        role,
        1,
        nowUtc,
        nowUtc,
        null,
      ],
    });
  }

  return statements;
}

/**
 * Runs all 4 Tâm An database seeders (Catalog, Storefront CMS, Wholesale, optional AdminUser)
 * idempotently against either a Cloudflare D1Database, a `better-sqlite3` instance, or a `SqlExecutor`.
 */
export async function seedDatabase(
  db: SupportedSqlDatabase,
  options?: SeedDatabaseOptions,
): Promise<SeedDatabaseReport> {
  const executor = toSqlExecutor(db);
  const nowUtc = options?.nowUtc ?? new Date().toISOString();

  const catalog = await seedCatalog(executor);
  const storefront = await seedStorefrontContent(executor);
  const wholesale = await seedWholesale(executor);
  const reviewsInserted = await seedProductReviews(executor);
  const adminUserInserted = await seedAdminUser(executor, options?.adminSeed, nowUtc);

  return {
    ...catalog,
    ...storefront,
    ...wholesale,
    reviewsInserted,
    adminUserInserted,
  };
}
