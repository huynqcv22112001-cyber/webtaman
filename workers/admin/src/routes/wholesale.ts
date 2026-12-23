import type { Hono } from 'hono';
import { asc, desc, eq, sql } from 'drizzle-orm';
import {
  DomainError,
  WHOLESALE_SETTING_DEFAULT_ID,
  createDb,
  isSqliteUniqueConstraintError,
  parseWholesaleTierPrices,
  readJsonBody,
  wholesaleProducts,
  wholesaleSampleOrders,
  wholesaleSettings,
  wholesaleTiers,
  type AdminAppEnv,
  type AdminWholesaleOrderDto,
  type AdminWholesaleOrderListResponse,
  type AdminWholesaleOverviewDto,
  type AdminWholesaleProductDto,
  type AdminWholesaleSettingsDto,
  type AdminWholesaleTierDto,
  type NewWholesaleProductRow,
  type NewWholesaleSettingRow,
  type NewWholesaleTierRow,
  type UpdateWholesaleSettingsRequest,
  type UpsertWholesaleProductRequest,
  type UpsertWholesaleTierRequest,
  type WholesaleGroupData,
} from '@taman/core';
import {
  createDefaultWholesaleProducts,
  createDefaultWholesaleSetting,
  createDefaultWholesaleTiers,
} from '@taman/core/seed';
import { requireAdmin } from '../middleware/auth.ts';
import {
  cmsValidationError,
  normalizeSlugLike,
  requireCmsText,
  trimMax,
} from './storefrontCms.ts';

interface ValidatedWholesaleTier {
  tierKey: string;
  label: string;
  rangeLabel: string;
  description: string;
  minQuantity: number;
  shippingFeeVnd: number;
  isFreeShipping: boolean;
  noticeReached: string | null;
  sortOrder: number;
  isActive: boolean;
}

interface ValidatedWholesaleProduct {
  sku: string;
  groupId: string;
  name: string;
  unit: string;
  imageUrl: string;
  defaultPriceVnd: number;
  tierPrices: Record<string, number>;
  sortOrder: number;
  isActive: boolean;
}

function parseStringList(json: string | null | undefined): string[] {
  if (!json || !json.trim()) {
    return [];
  }
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

function parseWholesaleGroups(json: string | null | undefined): WholesaleGroupData[] {
  if (!json || !json.trim()) {
    return [];
  }
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as WholesaleGroupData[]) : [];
  } catch {
    return [];
  }
}

function parseSnapshotObject(json: string | null | undefined): Record<string, unknown> {
  if (!json || !json.trim()) {
    return {};
  }
  try {
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function toAdminWholesaleSettingsDto(s: NewWholesaleSettingRow): AdminWholesaleSettingsDto {
  return {
    heroEyebrow: s.heroEyebrow,
    heroTitle: s.heroTitle,
    heroSubtitle: s.heroSubtitle,
    catalogHeading: s.catalogHeading,
    catalogSubtitle: s.catalogSubtitle,
    priceColumnLabel: s.priceColumnLabel,
    cartEyebrow: s.cartEyebrow,
    cartTitle: s.cartTitle,
    shippingFeeLabel: s.shippingFeeLabel,
    totalSubLabel: s.totalSubLabel,
    footnote: s.footnote,
    checkoutEyebrow: s.checkoutEyebrow,
    checkoutNotice: s.checkoutNotice,
    paymentBadges: parseStringList(s.paymentBadgesJson),
    groups: parseWholesaleGroups(s.groupsJson).sort((a, b) => a.sortOrder - b.sortOrder),
    updatedAtUtc: s.updatedAtUtc,
  };
}

function toAdminWholesaleTierDto(t: NewWholesaleTierRow): AdminWholesaleTierDto {
  const isFree = Boolean(t.isFreeShipping);
  return {
    id: t.id,
    tierKey: t.tierKey,
    label: t.label,
    rangeLabel: t.rangeLabel,
    description: t.description,
    minQuantity: t.minQuantity,
    shippingFeeVnd: isFree ? 0 : t.shippingFeeVnd,
    isFreeShipping: isFree,
    noticeReached: t.noticeReached ?? null,
    sortOrder: t.sortOrder ?? 0,
    isActive: t.isActive ?? true,
    updatedAtUtc: t.updatedAtUtc,
  };
}

function toAdminWholesaleProductDto(p: NewWholesaleProductRow): AdminWholesaleProductDto {
  return {
    id: p.id,
    sku: p.sku,
    groupId: p.groupId,
    name: p.name,
    unit: p.unit,
    imageUrl: p.imageUrl,
    defaultPriceVnd: p.defaultPriceVnd,
    tierPrices: parseWholesaleTierPrices(p.tierPricesJson),
    sortOrder: p.sortOrder ?? 0,
    isActive: p.isActive ?? true,
    updatedAtUtc: p.updatedAtUtc,
  };
}

function validateWholesaleTier(raw: unknown): ValidatedWholesaleTier {
  if (!raw || typeof raw !== 'object') {
    throw cmsValidationError('Dữ liệu mốc giỏ sỉ không hợp lệ.');
  }

  const req = raw as Partial<UpsertWholesaleTierRequest>;
  const tierKey = normalizeSlugLike(requireCmsText(req.tierKey, 64, 'Mã mốc (tierKey)'), 64);
  if (!tierKey) {
    throw cmsValidationError(
      'Mã mốc chỉ được chứa chữ thường, số và dấu gạch ngang (ví dụ: tier-1, tier-3).',
    );
  }

  const label = requireCmsText(req.label, 80, 'Tên mốc');

  if (
    typeof req.minQuantity !== 'number' ||
    !Number.isInteger(req.minQuantity) ||
    req.minQuantity < 1 ||
    req.minQuantity > 100_000
  ) {
    throw cmsValidationError('Số lượng tối thiểu của mốc phải từ 1 đến 100.000 sản phẩm.');
  }

  const shippingFeeVnd =
    req.shippingFeeVnd === undefined || req.shippingFeeVnd === null ? 0 : req.shippingFeeVnd;
  if (
    typeof shippingFeeVnd !== 'number' ||
    !Number.isInteger(shippingFeeVnd) ||
    shippingFeeVnd < 0
  ) {
    throw cmsValidationError('Phí giao hàng của mốc không được âm.');
  }

  const sortOrder =
    req.sortOrder === undefined || req.sortOrder === null ? 0 : req.sortOrder;
  if (typeof sortOrder !== 'number' || !Number.isInteger(sortOrder)) {
    throw cmsValidationError('Thứ tự hiển thị mốc sỉ (sortOrder) phải là số nguyên.');
  }

  return {
    tierKey,
    label,
    rangeLabel: trimMax(req.rangeLabel, 120),
    description: trimMax(req.description, 240),
    minQuantity: req.minQuantity,
    shippingFeeVnd,
    isFreeShipping: Boolean(req.isFreeShipping),
    noticeReached:
      typeof req.noticeReached === 'string' && req.noticeReached.trim()
        ? trimMax(req.noticeReached, 240)
        : null,
    sortOrder,
    isActive: typeof req.isActive === 'boolean' ? req.isActive : true,
  };
}

function validateWholesaleProduct(raw: unknown): ValidatedWholesaleProduct {
  if (!raw || typeof raw !== 'object') {
    throw cmsValidationError('Dữ liệu sản phẩm sỉ không hợp lệ.');
  }

  const req = raw as Partial<UpsertWholesaleProductRequest>;
  const sku = requireCmsText(req.sku, 64, 'Mã SKU sỉ').toUpperCase();
  const groupId = normalizeSlugLike(requireCmsText(req.groupId, 64, 'Nhóm sản phẩm sỉ'), 64);
  if (!groupId) {
    throw cmsValidationError('Nhóm sản phẩm sỉ không hợp lệ.');
  }
  const name = requireCmsText(req.name, 200, 'Tên sản phẩm sỉ');
  const unit = requireCmsText(req.unit, 80, 'Đơn vị tính');
  const imageUrl = trimMax(req.imageUrl, 512);

  if (
    typeof req.defaultPriceVnd !== 'number' ||
    !Number.isInteger(req.defaultPriceVnd) ||
    req.defaultPriceVnd < 0
  ) {
    throw cmsValidationError('Giá mặc định sản phẩm sỉ không được âm.');
  }

  const tierPrices: Record<string, number> = {};
  if (req.tierPrices && typeof req.tierPrices === 'object' && !Array.isArray(req.tierPrices)) {
    for (const [key, value] of Object.entries(req.tierPrices)) {
      if (!key.trim()) continue;
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
        throw cmsValidationError(`Đơn giá cho mốc '${key}' không được âm.`);
      }
      const normalizedKey = normalizeSlugLike(key, 64);
      if (normalizedKey) {
        tierPrices[normalizedKey] = value;
      }
    }
  }

  const sortOrder =
    req.sortOrder === undefined || req.sortOrder === null ? 0 : req.sortOrder;
  if (typeof sortOrder !== 'number' || !Number.isInteger(sortOrder)) {
    throw cmsValidationError('Thứ tự hiển thị sản phẩm sỉ (sortOrder) phải là số nguyên.');
  }

  return {
    sku,
    groupId,
    name,
    unit,
    imageUrl,
    defaultPriceVnd: req.defaultPriceVnd,
    tierPrices,
    sortOrder,
    isActive: typeof req.isActive === 'boolean' ? req.isActive : true,
  };
}

export function registerWholesaleRoutes(app: Hono<AdminAppEnv>): void {
  // 19. GET /api/admin/wholesale
  app.get('/api/admin/wholesale', requireAdmin, async (c) => {
    const db = createDb(c.env.DB);

    const [settingsRows, tierRows, productRows, countRow] = await Promise.all([
      db
        .select()
        .from(wholesaleSettings)
        .where(eq(wholesaleSettings.id, WHOLESALE_SETTING_DEFAULT_ID))
        .limit(1),
      db
        .select()
        .from(wholesaleTiers)
        .orderBy(asc(wholesaleTiers.minQuantity), asc(wholesaleTiers.sortOrder)),
      db
        .select()
        .from(wholesaleProducts)
        .orderBy(asc(wholesaleProducts.sortOrder), asc(wholesaleProducts.name)),
      c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM wholesale_sample_orders').first<{
        cnt: number;
      }>(),
    ]);

    const settingsRow: NewWholesaleSettingRow =
      settingsRows[0] ?? createDefaultWholesaleSetting();
    const effectiveTiers: NewWholesaleTierRow[] =
      tierRows.length > 0 ? tierRows : createDefaultWholesaleTiers();
    const effectiveProducts: NewWholesaleProductRow[] =
      productRows.length > 0 ? productRows : createDefaultWholesaleProducts();

    const overview: AdminWholesaleOverviewDto = {
      settings: toAdminWholesaleSettingsDto(settingsRow),
      tiers: effectiveTiers.map(toAdminWholesaleTierDto),
      products: effectiveProducts.map(toAdminWholesaleProductDto),
      ordersCount: Number(countRow?.cnt ?? 0),
    };

    return c.json(overview, 200);
  });

  // 20. PUT /api/admin/wholesale/settings
  app.put('/api/admin/wholesale/settings', requireAdmin, async (c) => {
    const raw = await readJsonBody<Partial<UpdateWholesaleSettingsRequest>>(c);
    if (!raw || typeof raw !== 'object') {
      throw cmsValidationError('Dữ liệu cấu hình mua sỉ không được để trống.');
    }

    const rawGroups = Array.isArray(raw.groups) ? raw.groups : [];
    const seenGroupIds = new Set<string>();
    const groups: WholesaleGroupData[] = [];

    for (let idx = 0; idx < rawGroups.length; idx++) {
      const g = rawGroups[idx];
      if (!g || typeof g !== 'object') continue;
      if (typeof g.id !== 'string' || !g.id.trim()) continue;
      if (typeof g.label !== 'string' || !g.label.trim()) continue;
      const normalizedId = normalizeSlugLike(g.id, 64);
      if (!normalizedId || seenGroupIds.has(normalizedId.toLowerCase())) continue;
      seenGroupIds.add(normalizedId.toLowerCase());

      groups.push({
        id: normalizedId,
        label: trimMax(g.label, 80),
        title: trimMax(g.title?.trim() ? g.title : g.label, 160),
        sortOrder:
          typeof g.sortOrder === 'number' && Number.isFinite(g.sortOrder) && g.sortOrder > 0
            ? Math.trunc(g.sortOrder)
            : idx + 1,
      });
    }

    groups.sort((a, b) => a.sortOrder - b.sortOrder);

    if (groups.length === 0) {
      throw cmsValidationError(
        'Cần ít nhất một nhóm sản phẩm sỉ (ví dụ: Túi khóa zip, Phụ kiện).',
      );
    }

    const rawBadges = Array.isArray(raw.paymentBadges) ? raw.paymentBadges : [];
    const seenBadges = new Set<string>();
    const badges: string[] = [];
    for (const b of rawBadges) {
      if (typeof b !== 'string' || !b.trim()) continue;
      const trimmed = trimMax(b, 40);
      const lower = trimmed.toLowerCase();
      if (!seenBadges.has(lower)) {
        seenBadges.add(lower);
        badges.push(trimmed);
      }
    }

    const heroEyebrow = trimMax(raw.heroEyebrow, 160);
    const heroTitle = requireCmsText(raw.heroTitle, 200, 'Tiêu đề trang mua sỉ');
    const heroSubtitle = trimMax(raw.heroSubtitle, 500);
    const catalogHeading = trimMax(raw.catalogHeading, 160);
    const catalogSubtitle = trimMax(raw.catalogSubtitle, 500);
    const priceColumnLabel = trimMax(raw.priceColumnLabel, 120);
    const cartEyebrow = trimMax(raw.cartEyebrow, 120);
    const cartTitle = requireCmsText(raw.cartTitle, 120, 'Tiêu đề giỏ sỉ');
    const shippingFeeLabel = trimMax(raw.shippingFeeLabel, 120);
    const totalSubLabel = trimMax(raw.totalSubLabel, 120);
    const footnote = trimMax(raw.footnote, 500);
    const checkoutEyebrow = trimMax(raw.checkoutEyebrow, 120);
    const checkoutNotice = trimMax(raw.checkoutNotice, 500);
    const finalBadges = badges.length > 0 ? badges : ['VietQR', 'COD'];
    const now = new Date().toISOString();

    await c.env.DB.prepare(
      `INSERT INTO wholesale_settings (
        id, hero_eyebrow, hero_title, hero_subtitle,
        catalog_heading, catalog_subtitle, price_column_label,
        cart_eyebrow, cart_title, shipping_fee_label, total_sub_label, footnote,
        checkout_eyebrow, checkout_notice, payment_badges_json, groups_json, updated_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        hero_eyebrow = excluded.hero_eyebrow,
        hero_title = excluded.hero_title,
        hero_subtitle = excluded.hero_subtitle,
        catalog_heading = excluded.catalog_heading,
        catalog_subtitle = excluded.catalog_subtitle,
        price_column_label = excluded.price_column_label,
        cart_eyebrow = excluded.cart_eyebrow,
        cart_title = excluded.cart_title,
        shipping_fee_label = excluded.shipping_fee_label,
        total_sub_label = excluded.total_sub_label,
        footnote = excluded.footnote,
        checkout_eyebrow = excluded.checkout_eyebrow,
        checkout_notice = excluded.checkout_notice,
        payment_badges_json = excluded.payment_badges_json,
        groups_json = excluded.groups_json,
        updated_at_utc = excluded.updated_at_utc`,
    )
      .bind(
        WHOLESALE_SETTING_DEFAULT_ID,
        heroEyebrow,
        heroTitle,
        heroSubtitle,
        catalogHeading,
        catalogSubtitle,
        priceColumnLabel,
        cartEyebrow,
        cartTitle,
        shippingFeeLabel,
        totalSubLabel,
        footnote,
        checkoutEyebrow,
        checkoutNotice,
        JSON.stringify(finalBadges),
        JSON.stringify(groups),
        now,
      )
      .run();

    const dto: AdminWholesaleSettingsDto = {
      heroEyebrow,
      heroTitle,
      heroSubtitle,
      catalogHeading,
      catalogSubtitle,
      priceColumnLabel,
      cartEyebrow,
      cartTitle,
      shippingFeeLabel,
      totalSubLabel,
      footnote,
      checkoutEyebrow,
      checkoutNotice,
      paymentBadges: finalBadges,
      groups,
      updatedAtUtc: now,
    };

    return c.json(dto, 200);
  });

  // 21. POST /api/admin/wholesale/tiers
  app.post('/api/admin/wholesale/tiers', requireAdmin, async (c) => {
    const raw = await readJsonBody(c);
    const validated = validateWholesaleTier(raw);
    const db = createDb(c.env.DB);

    const [keyConflict] = await db
      .select({ id: wholesaleTiers.id })
      .from(wholesaleTiers)
      .where(sql`lower(${wholesaleTiers.tierKey}) = ${validated.tierKey}`)
      .limit(1);

    if (keyConflict) {
      throw new DomainError({
        status: 409,
        errorCode: 'WHOLESALE_TIER_KEY_CONFLICT',
        title: 'Trùng mã mốc giỏ sỉ',
        detail: `Mã mốc '${validated.tierKey}' đã tồn tại.`,
      });
    }

    if (validated.isActive) {
      const [qtyConflict] = await db
        .select({ id: wholesaleTiers.id })
        .from(wholesaleTiers)
        .where(
          sql`${wholesaleTiers.isActive} = 1 AND ${wholesaleTiers.minQuantity} = ${validated.minQuantity}`,
        )
        .limit(1);

      if (qtyConflict) {
        throw new DomainError({
          status: 409,
          errorCode: 'WHOLESALE_TIER_QUANTITY_CONFLICT',
          title: 'Trùng số lượng tối thiểu của mốc đang bật',
          detail: `Đã có một mốc đang bật với ngưỡng ${validated.minQuantity} sản phẩm. Hãy chọn ngưỡng khác.`,
        });
      }
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const effectiveShippingFee = validated.isFreeShipping ? 0 : validated.shippingFeeVnd;

    try {
      await db.insert(wholesaleTiers).values({
        id,
        tierKey: validated.tierKey,
        label: validated.label,
        rangeLabel: validated.rangeLabel,
        description: validated.description,
        minQuantity: validated.minQuantity,
        shippingFeeVnd: effectiveShippingFee,
        isFreeShipping: validated.isFreeShipping,
        noticeReached: validated.noticeReached,
        sortOrder: validated.sortOrder,
        isActive: validated.isActive,
        updatedAtUtc: now,
      });
    } catch (err) {
      if (isSqliteUniqueConstraintError(err, 'tier_key')) {
        throw new DomainError({
          status: 409,
          errorCode: 'WHOLESALE_TIER_KEY_CONFLICT',
          title: 'Trùng mã mốc giỏ sỉ',
          detail: `Mã mốc '${validated.tierKey}' đã tồn tại.`,
        });
      }
      throw err;
    }

    const dto: AdminWholesaleTierDto = {
      id,
      tierKey: validated.tierKey,
      label: validated.label,
      rangeLabel: validated.rangeLabel,
      description: validated.description,
      minQuantity: validated.minQuantity,
      shippingFeeVnd: effectiveShippingFee,
      isFreeShipping: validated.isFreeShipping,
      noticeReached: validated.noticeReached,
      sortOrder: validated.sortOrder,
      isActive: validated.isActive,
      updatedAtUtc: now,
    };

    c.header('Location', `/api/admin/wholesale/tiers/${id}`);
    return c.json(dto, 201);
  });

  // 22. PUT /api/admin/wholesale/tiers/:id
  app.put('/api/admin/wholesale/tiers/:id', requireAdmin, async (c) => {
    const id = c.req.param('id').trim().toLowerCase();
    const db = createDb(c.env.DB);

    const [entity] = await db
      .select()
      .from(wholesaleTiers)
      .where(eq(wholesaleTiers.id, id))
      .limit(1);

    if (!entity) {
      throw new DomainError({
        status: 404,
        errorCode: 'WHOLESALE_TIER_NOT_FOUND',
        title: 'Không tìm thấy mốc giỏ sỉ',
        detail: `Không tìm thấy mốc giỏ sỉ '${id}'.`,
      });
    }

    const raw = await readJsonBody(c);
    const validated = validateWholesaleTier(raw);

    const [keyConflict] = await db
      .select({ id: wholesaleTiers.id })
      .from(wholesaleTiers)
      .where(
        sql`${wholesaleTiers.id} <> ${entity.id} AND lower(${wholesaleTiers.tierKey}) = ${validated.tierKey}`,
      )
      .limit(1);

    if (keyConflict) {
      throw new DomainError({
        status: 409,
        errorCode: 'WHOLESALE_TIER_KEY_CONFLICT',
        title: 'Trùng mã mốc giỏ sỉ',
        detail: `Mã mốc '${validated.tierKey}' đã được dùng bởi mốc khác.`,
      });
    }

    if (validated.isActive) {
      const [qtyConflict] = await db
        .select({ id: wholesaleTiers.id })
        .from(wholesaleTiers)
        .where(
          sql`${wholesaleTiers.id} <> ${entity.id} AND ${wholesaleTiers.isActive} = 1 AND ${wholesaleTiers.minQuantity} = ${validated.minQuantity}`,
        )
        .limit(1);

      if (qtyConflict) {
        throw new DomainError({
          status: 409,
          errorCode: 'WHOLESALE_TIER_QUANTITY_CONFLICT',
          title: 'Trùng số lượng tối thiểu của mốc đang bật',
          detail: `Đã có mốc khác đang bật với ngưỡng ${validated.minQuantity} sản phẩm.`,
        });
      }
    } else {
      const otherActiveRow = await c.env.DB.prepare(
        'SELECT COUNT(*) AS cnt FROM wholesale_tiers WHERE id <> ? AND is_active = 1',
      )
        .bind(entity.id)
        .first<{ cnt: number }>();

      if (Number(otherActiveRow?.cnt ?? 0) === 0) {
        throw new DomainError({
          status: 409,
          errorCode: 'WHOLESALE_LAST_ACTIVE_TIER',
          title: 'Cần ít nhất một mốc giỏ sỉ đang bật',
          detail:
            'Không thể tắt mốc cuối cùng vì giỏ sỉ cần ít nhất 1 mốc số lượng hoạt động.',
        });
      }
    }

    const oldTierKey = entity.tierKey;
    const now = new Date().toISOString();
    const effectiveShippingFee = validated.isFreeShipping ? 0 : validated.shippingFeeVnd;

    const statements: D1PreparedStatement[] = [
      c.env.DB.prepare(
        `UPDATE wholesale_tiers SET
          tier_key = ?,
          label = ?,
          range_label = ?,
          description = ?,
          min_quantity = ?,
          shipping_fee_vnd = ?,
          is_free_shipping = ?,
          notice_reached = ?,
          sort_order = ?,
          is_active = ?,
          updated_at_utc = ?
        WHERE id = ?`,
      ).bind(
        validated.tierKey,
        validated.label,
        validated.rangeLabel,
        validated.description,
        validated.minQuantity,
        effectiveShippingFee,
        validated.isFreeShipping ? 1 : 0,
        validated.noticeReached,
        validated.sortOrder,
        validated.isActive ? 1 : 0,
        now,
        entity.id,
      ),
    ];

    // If tierKey was renamed, migrate keys inside wholesale_products.tier_prices_json atomically.
    if (oldTierKey.trim().toLowerCase() !== validated.tierKey.toLowerCase()) {
      const oldKeyLower = oldTierKey.trim().toLowerCase();
      const allProducts = await db
        .select({ id: wholesaleProducts.id, tierPricesJson: wholesaleProducts.tierPricesJson })
        .from(wholesaleProducts);

      for (const prod of allProducts) {
        const prices = parseWholesaleTierPrices(prod.tierPricesJson);
        if (Object.prototype.hasOwnProperty.call(prices, oldKeyLower)) {
          const existingPrice = prices[oldKeyLower];
          delete prices[oldKeyLower];
          prices[validated.tierKey] = existingPrice;
          statements.push(
            c.env.DB.prepare(
              'UPDATE wholesale_products SET tier_prices_json = ?, updated_at_utc = ? WHERE id = ?',
            ).bind(JSON.stringify(prices), now, prod.id),
          );
        }
      }
    }

    try {
      await c.env.DB.batch(statements);
    } catch (err) {
      if (isSqliteUniqueConstraintError(err, 'tier_key')) {
        throw new DomainError({
          status: 409,
          errorCode: 'WHOLESALE_TIER_KEY_CONFLICT',
          title: 'Trùng mã mốc giỏ sỉ',
          detail: `Mã mốc '${validated.tierKey}' đã được dùng bởi mốc khác.`,
        });
      }
      throw err;
    }

    const dto: AdminWholesaleTierDto = {
      id: entity.id,
      tierKey: validated.tierKey,
      label: validated.label,
      rangeLabel: validated.rangeLabel,
      description: validated.description,
      minQuantity: validated.minQuantity,
      shippingFeeVnd: effectiveShippingFee,
      isFreeShipping: validated.isFreeShipping,
      noticeReached: validated.noticeReached,
      sortOrder: validated.sortOrder,
      isActive: validated.isActive,
      updatedAtUtc: now,
    };

    return c.json(dto, 200);
  });

  // 23. DELETE /api/admin/wholesale/tiers/:id
  app.delete('/api/admin/wholesale/tiers/:id', requireAdmin, async (c) => {
    const id = c.req.param('id').trim().toLowerCase();
    const db = createDb(c.env.DB);

    const [entity] = await db
      .select()
      .from(wholesaleTiers)
      .where(eq(wholesaleTiers.id, id))
      .limit(1);

    if (!entity) {
      throw new DomainError({
        status: 404,
        errorCode: 'WHOLESALE_TIER_NOT_FOUND',
        title: 'Không tìm thấy mốc giỏ sỉ',
        detail: `Không tìm thấy mốc giỏ sỉ '${id}'.`,
      });
    }

    if (entity.isActive) {
      const otherActiveRow = await c.env.DB.prepare(
        'SELECT COUNT(*) AS cnt FROM wholesale_tiers WHERE id <> ? AND is_active = 1',
      )
        .bind(entity.id)
        .first<{ cnt: number }>();

      if (Number(otherActiveRow?.cnt ?? 0) === 0) {
        throw new DomainError({
          status: 409,
          errorCode: 'WHOLESALE_LAST_ACTIVE_TIER',
          title: 'Không thể xóa mốc hoạt động cuối cùng',
          detail: 'Giỏ sỉ phải có ít nhất 1 mốc số lượng đang bật.',
        });
      }
    }

    await db.delete(wholesaleTiers).where(eq(wholesaleTiers.id, entity.id));
    return c.body(null, 204);
  });

  // 24. POST /api/admin/wholesale/products
  app.post('/api/admin/wholesale/products', requireAdmin, async (c) => {
    const raw = await readJsonBody(c);
    const validated = validateWholesaleProduct(raw);
    const db = createDb(c.env.DB);

    const [skuConflict] = await db
      .select({ id: wholesaleProducts.id })
      .from(wholesaleProducts)
      .where(sql`upper(${wholesaleProducts.sku}) = ${validated.sku}`)
      .limit(1);

    if (skuConflict) {
      throw new DomainError({
        status: 409,
        errorCode: 'WHOLESALE_PRODUCT_SKU_CONFLICT',
        title: 'Trùng mã SKU sản phẩm sỉ',
        detail: `Mã SKU '${validated.sku}' đã tồn tại trong bảng giá sỉ.`,
      });
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    try {
      await db.insert(wholesaleProducts).values({
        id,
        sku: validated.sku,
        groupId: validated.groupId,
        name: validated.name,
        unit: validated.unit,
        imageUrl: validated.imageUrl,
        defaultPriceVnd: validated.defaultPriceVnd,
        tierPricesJson: JSON.stringify(validated.tierPrices),
        sortOrder: validated.sortOrder,
        isActive: validated.isActive,
        updatedAtUtc: now,
      });
    } catch (err) {
      if (isSqliteUniqueConstraintError(err, 'sku')) {
        throw new DomainError({
          status: 409,
          errorCode: 'WHOLESALE_PRODUCT_SKU_CONFLICT',
          title: 'Trùng mã SKU sản phẩm sỉ',
          detail: `Mã SKU '${validated.sku}' đã tồn tại trong bảng giá sỉ.`,
        });
      }
      throw err;
    }

    const dto: AdminWholesaleProductDto = {
      id,
      sku: validated.sku,
      groupId: validated.groupId,
      name: validated.name,
      unit: validated.unit,
      imageUrl: validated.imageUrl,
      defaultPriceVnd: validated.defaultPriceVnd,
      tierPrices: validated.tierPrices,
      sortOrder: validated.sortOrder,
      isActive: validated.isActive,
      updatedAtUtc: now,
    };

    c.header('Location', `/api/admin/wholesale/products/${id}`);
    return c.json(dto, 201);
  });

  // 25. PUT /api/admin/wholesale/products/:id
  app.put('/api/admin/wholesale/products/:id', requireAdmin, async (c) => {
    const id = c.req.param('id').trim().toLowerCase();
    const db = createDb(c.env.DB);

    const [entity] = await db
      .select()
      .from(wholesaleProducts)
      .where(eq(wholesaleProducts.id, id))
      .limit(1);

    if (!entity) {
      throw new DomainError({
        status: 404,
        errorCode: 'WHOLESALE_PRODUCT_NOT_FOUND',
        title: 'Không tìm thấy sản phẩm sỉ',
        detail: `Không tìm thấy sản phẩm sỉ '${id}'.`,
      });
    }

    const raw = await readJsonBody(c);
    const validated = validateWholesaleProduct(raw);

    const [skuConflict] = await db
      .select({ id: wholesaleProducts.id })
      .from(wholesaleProducts)
      .where(
        sql`${wholesaleProducts.id} <> ${entity.id} AND upper(${wholesaleProducts.sku}) = ${validated.sku}`,
      )
      .limit(1);

    if (skuConflict) {
      throw new DomainError({
        status: 409,
        errorCode: 'WHOLESALE_PRODUCT_SKU_CONFLICT',
        title: 'Trùng mã SKU sản phẩm sỉ',
        detail: `Mã SKU '${validated.sku}' đã thuộc sản phẩm sỉ khác.`,
      });
    }

    const now = new Date().toISOString();

    try {
      await db
        .update(wholesaleProducts)
        .set({
          sku: validated.sku,
          groupId: validated.groupId,
          name: validated.name,
          unit: validated.unit,
          imageUrl: validated.imageUrl,
          defaultPriceVnd: validated.defaultPriceVnd,
          tierPricesJson: JSON.stringify(validated.tierPrices),
          sortOrder: validated.sortOrder,
          isActive: validated.isActive,
          updatedAtUtc: now,
        })
        .where(eq(wholesaleProducts.id, entity.id));
    } catch (err) {
      if (isSqliteUniqueConstraintError(err, 'sku')) {
        throw new DomainError({
          status: 409,
          errorCode: 'WHOLESALE_PRODUCT_SKU_CONFLICT',
          title: 'Trùng mã SKU sản phẩm sỉ',
          detail: `Mã SKU '${validated.sku}' đã thuộc sản phẩm sỉ khác.`,
        });
      }
      throw err;
    }

    const dto: AdminWholesaleProductDto = {
      id: entity.id,
      sku: validated.sku,
      groupId: validated.groupId,
      name: validated.name,
      unit: validated.unit,
      imageUrl: validated.imageUrl,
      defaultPriceVnd: validated.defaultPriceVnd,
      tierPrices: validated.tierPrices,
      sortOrder: validated.sortOrder,
      isActive: validated.isActive,
      updatedAtUtc: now,
    };

    return c.json(dto, 200);
  });

  // 26. DELETE /api/admin/wholesale/products/:id
  app.delete('/api/admin/wholesale/products/:id', requireAdmin, async (c) => {
    const id = c.req.param('id').trim().toLowerCase();
    const db = createDb(c.env.DB);

    const [entity] = await db
      .select({ id: wholesaleProducts.id })
      .from(wholesaleProducts)
      .where(eq(wholesaleProducts.id, id))
      .limit(1);

    if (!entity) {
      throw new DomainError({
        status: 404,
        errorCode: 'WHOLESALE_PRODUCT_NOT_FOUND',
        title: 'Không tìm thấy sản phẩm sỉ',
        detail: `Không tìm thấy sản phẩm sỉ '${id}'.`,
      });
    }

    await db.delete(wholesaleProducts).where(eq(wholesaleProducts.id, entity.id));
    return c.body(null, 204);
  });

  // 28. GET /api/admin/wholesale/orders
  app.get('/api/admin/wholesale/orders', requireAdmin, async (c) => {
    const db = createDb(c.env.DB);
    const rows = await db
      .select()
      .from(wholesaleSampleOrders)
      .orderBy(desc(wholesaleSampleOrders.createdAtUtc))
      .limit(100);

    const items: AdminWholesaleOrderDto[] = rows.map((o) => ({
      id: o.id,
      code: o.code,
      method: o.method,
      total: o.totalVnd,
      createdAtUtc: o.createdAtUtc,
      snapshot: parseSnapshotObject(o.snapshotJson),
    }));

    const response: AdminWholesaleOrderListResponse = {
      items,
      totalCount: items.length,
    };

    return c.json(response, 200);
  });
}
