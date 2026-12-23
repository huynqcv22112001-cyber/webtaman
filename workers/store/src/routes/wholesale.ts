import { asc, eq } from 'drizzle-orm';
import type { Hono } from 'hono';
import {
  createDb,
  DomainError,
  generateWholesaleSampleOrderCode,
  isSqliteUniqueConstraintError,
  normalizeVietnamesePhone,
  orderActiveWholesaleTiers,
  parseWholesaleTierPrices,
  readJsonBody,
  resolveWholesaleRangeLabel,
  sha256Hex,
  validateWholesaleSampleOrderPricing,
  WHOLESALE_SETTING_DEFAULT_ID,
  wholesaleProducts,
  wholesaleSampleOrders,
  wholesaleSettings,
  wholesaleTiers,
  type CreateWholesaleSampleOrderRequest,
  type CreateWholesaleSampleOrderResponse,
  type DomainWholesaleProduct,
  type DomainWholesaleTier,
  type StoreAppEnv,
  type StoreDb,
} from '@taman/core';
import {
  createDefaultWholesaleProducts,
  createDefaultWholesaleSetting,
  createDefaultWholesaleTiers,
} from '@taman/core/seed';
import { parseStringArray, parseWholesaleGroups } from '../helpers.ts';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMPTY_UUID = '00000000-0000-0000-0000-000000000000';

interface NormalizedWholesaleSettings {
  id: string;
  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  catalogHeading: string;
  catalogSubtitle: string;
  priceColumnLabel: string;
  cartEyebrow: string;
  cartTitle: string;
  shippingFeeLabel: string;
  totalSubLabel: string;
  footnote: string;
  checkoutEyebrow: string;
  checkoutNotice: string;
  paymentBadgesJson: string;
  groupsJson: string;
  updatedAtUtc: string;
}

interface NormalizedWholesaleTier extends DomainWholesaleTier {
  id: string;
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
  updatedAtUtc: string;
}

interface NormalizedWholesaleProduct extends DomainWholesaleProduct {
  id: string;
  sku: string;
  groupId: string;
  name: string;
  unit: string;
  imageUrl: string;
  defaultPriceVnd: number;
  tierPricesJson: string;
  sortOrder: number;
  isActive: boolean;
  updatedAtUtc: string;
}

async function loadLiveWholesaleData(db: StoreDb): Promise<{
  settings: NormalizedWholesaleSettings;
  tiers: NormalizedWholesaleTier[];
  products: NormalizedWholesaleProduct[];
}> {
  const [settingRows, tierRows, productRows] = await Promise.all([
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
  ]);

  const rawSetting = settingRows[0] ?? createDefaultWholesaleSetting();
  const settings: NormalizedWholesaleSettings = {
    id: rawSetting.id,
    heroEyebrow: rawSetting.heroEyebrow,
    heroTitle: rawSetting.heroTitle,
    heroSubtitle: rawSetting.heroSubtitle,
    catalogHeading: rawSetting.catalogHeading,
    catalogSubtitle: rawSetting.catalogSubtitle,
    priceColumnLabel: rawSetting.priceColumnLabel,
    cartEyebrow: rawSetting.cartEyebrow,
    cartTitle: rawSetting.cartTitle,
    shippingFeeLabel: rawSetting.shippingFeeLabel,
    totalSubLabel: rawSetting.totalSubLabel,
    footnote: rawSetting.footnote,
    checkoutEyebrow: rawSetting.checkoutEyebrow,
    checkoutNotice: rawSetting.checkoutNotice,
    paymentBadgesJson: rawSetting.paymentBadgesJson ?? '["VietQR","COD"]',
    groupsJson: rawSetting.groupsJson ?? '[]',
    updatedAtUtc: rawSetting.updatedAtUtc,
  };

  const rawTiers = tierRows.length > 0 ? tierRows : createDefaultWholesaleTiers();
  const tiers: NormalizedWholesaleTier[] = rawTiers.map((t) => ({
    id: t.id,
    tierKey: t.tierKey,
    label: t.label,
    rangeLabel: t.rangeLabel,
    description: t.description,
    minQuantity: t.minQuantity,
    shippingFeeVnd: t.shippingFeeVnd,
    isFreeShipping: Boolean(t.isFreeShipping),
    noticeReached: t.noticeReached ?? null,
    sortOrder: t.sortOrder ?? 0,
    isActive: t.isActive !== undefined ? Boolean(t.isActive) : true,
    updatedAtUtc: t.updatedAtUtc,
  }));

  const rawProducts = productRows.length > 0 ? productRows : createDefaultWholesaleProducts();
  const products: NormalizedWholesaleProduct[] = rawProducts.map((p) => ({
    id: p.id,
    sku: p.sku,
    groupId: p.groupId,
    name: p.name,
    unit: p.unit,
    imageUrl: p.imageUrl,
    defaultPriceVnd: p.defaultPriceVnd,
    tierPricesJson: p.tierPricesJson ?? '{}',
    sortOrder: p.sortOrder ?? 0,
    isActive: p.isActive !== undefined ? Boolean(p.isActive) : true,
    updatedAtUtc: p.updatedAtUtc,
  }));

  return { settings, tiers, products };
}

function invalidWholesaleRequestError(): DomainError {
  return new DomainError({
    status: 400,
    errorCode: 'INVALID_WHOLESALE_ORDER',
    title: 'Dữ liệu đơn sỉ không hợp lệ',
    detail: 'Vui lòng kiểm tra thông tin tiệm và giỏ sỉ.',
  });
}

function wholesaleIdempotencyConflictError(): DomainError {
  return new DomainError({
    status: 409,
    errorCode: 'WHOLESALE_IDEMPOTENCY_CONFLICT',
    title: 'Xung đột đơn sỉ mẫu',
    detail: 'Nội dung đơn đã thay đổi. Vui lòng rà lại đơn sỉ.',
  });
}

export function registerWholesaleRoutes(app: Hono<StoreAppEnv>): void {
  app.get('/api/wholesale/config', async (c) => {
    const db = createDb(c.env.DB);
    const { settings, tiers, products } = await loadLiveWholesaleData(db);

    const orderedActiveTiers = orderActiveWholesaleTiers(tiers);
    const tierDtos = orderedActiveTiers.map((tier, index) => {
      const nextTier = index + 1 < orderedActiveTiers.length ? orderedActiveTiers[index + 1] : null;
      return {
        id: tier.id,
        tierKey: tier.tierKey,
        label: tier.label,
        rangeLabel: resolveWholesaleRangeLabel(tier, nextTier),
        description: tier.description,
        minQuantity: tier.minQuantity,
        shippingFeeVnd: tier.isFreeShipping ? 0 : tier.shippingFeeVnd,
        isFreeShipping: tier.isFreeShipping,
        noticeReached: tier.noticeReached,
        sortOrder: tier.sortOrder,
      };
    });

    const groups = parseWholesaleGroups(settings.groupsJson).sort(
      (a, b) => a.sortOrder - b.sortOrder,
    );

    const productDtos = products
      .filter((p) => p.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
      .map((p) => ({
        id: p.id,
        sku: p.sku,
        groupId: p.groupId,
        name: p.name,
        unit: p.unit,
        imageUrl: p.imageUrl,
        defaultPriceVnd: p.defaultPriceVnd,
        tierPrices: parseWholesaleTierPrices(p.tierPricesJson),
        sortOrder: p.sortOrder,
      }));

    const timestamps = [
      settings.updatedAtUtc,
      ...tiers.map((t) => t.updatedAtUtc),
      ...products.map((p) => p.updatedAtUtc),
    ].filter((ts) => typeof ts === 'string' && ts.length > 0);

    const updatedAtUtc =
      timestamps.length > 0
        ? timestamps.reduce((max, cur) => (cur > max ? cur : max), timestamps[0])
        : settings.updatedAtUtc;

    return c.json(
      {
        settings: {
          heroEyebrow: settings.heroEyebrow,
          heroTitle: settings.heroTitle,
          heroSubtitle: settings.heroSubtitle,
          catalogHeading: settings.catalogHeading,
          catalogSubtitle: settings.catalogSubtitle,
          priceColumnLabel: settings.priceColumnLabel,
          cartEyebrow: settings.cartEyebrow,
          cartTitle: settings.cartTitle,
          shippingFeeLabel: settings.shippingFeeLabel,
          totalSubLabel: settings.totalSubLabel,
          footnote: settings.footnote,
          checkoutEyebrow: settings.checkoutEyebrow,
          checkoutNotice: settings.checkoutNotice,
          paymentBadges: parseStringArray(settings.paymentBadgesJson),
          groups,
        },
        tiers: tierDtos,
        products: productDtos,
        updatedAtUtc,
      },
      200,
    );
  });

  app.post('/api/wholesale/sample-orders', async (c) => {
    const rawBody = await readJsonBody(c);
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      throw invalidWholesaleRequestError();
    }

    const request = rawBody as Partial<CreateWholesaleSampleOrderRequest>;
    const rawKey = typeof request.key === 'string' ? request.key.trim() : '';
    const shop = typeof request.shop === 'string' ? request.shop : '';
    const address = typeof request.address === 'string' ? request.address : '';
    const note = request.note === undefined || request.note === null ? null : String(request.note);
    const method = request.method;
    const total = request.total;
    const items = request.items;

    if (
      !rawKey ||
      !UUID_REGEX.test(rawKey) ||
      rawKey.toLowerCase() === EMPTY_UUID ||
      shop.trim().length === 0 ||
      shop.length > 150 ||
      address.trim().length === 0 ||
      address.length > 400 ||
      (note !== null && note.length > 1000) ||
      (method !== 'COD' && method !== 'VietQR') ||
      typeof total !== 'number' ||
      !Number.isSafeInteger(total) ||
      !Array.isArray(items) ||
      items.length === 0 ||
      items.length > 200
    ) {
      throw invalidWholesaleRequestError();
    }

    const normalizedKey = rawKey.toLowerCase();
    const rawPhone = typeof request.phone === 'string' ? request.phone : '';
    normalizeVietnamesePhone(rawPhone);

    const normalizedItems = items.map((item) => {
      if (
        !item ||
        typeof item !== 'object' ||
        typeof item.sku !== 'string' ||
        typeof item.quantity !== 'number' ||
        typeof item.price !== 'number'
      ) {
        throw new DomainError({
          status: 400,
          errorCode: 'INVALID_WHOLESALE_ITEMS',
          title: 'Danh sách mặt hàng sỉ không hợp lệ',
          detail: 'Mặt hàng hoặc số lượng sỉ không hợp lệ.',
        });
      }
      return {
        sku: item.sku,
        quantity: item.quantity,
        price: item.price,
      };
    });

    const canonicalPayload = {
      key: normalizedKey,
      shop,
      phone: rawPhone,
      address,
      note,
      method,
      total,
      items: normalizedItems,
    };
    const requestHash = (await sha256Hex(JSON.stringify(canonicalPayload))).toUpperCase();

    const db = createDb(c.env.DB);

    const existingRows = await db
      .select()
      .from(wholesaleSampleOrders)
      .where(eq(wholesaleSampleOrders.id, normalizedKey))
      .limit(1);

    const existing = existingRows[0];
    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw wholesaleIdempotencyConflictError();
      }
      const replay: CreateWholesaleSampleOrderResponse = {
        code: existing.code,
        total: existing.totalVnd,
        method: existing.method,
      };
      return c.json(replay, 200);
    }

    const { tiers, products } = await loadLiveWholesaleData(db);
    const validated = validateWholesaleSampleOrderPricing(normalizedItems, total, tiers, products);

    const code = generateWholesaleSampleOrderCode();
    const utcNowIso = new Date().toISOString();
    const snapshotJson = JSON.stringify({
      shop,
      phone: rawPhone,
      address,
      note,
      lines: validated.lines,
      tier: validated.tierNumber,
      tierKey: validated.tierKey,
      tierLabel: validated.tierLabel,
      subtotal: validated.subtotalVnd,
      shipping: validated.shippingFeeVnd,
      paymentStatus: method === 'COD' ? 'PendingCod' : 'PendingTransfer',
    });

    try {
      await c.env.DB.prepare(
        `INSERT INTO wholesale_sample_orders (
          id, code, request_hash, snapshot_json, method, total_vnd, created_at_utc
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(normalizedKey, code, requestHash, snapshotJson, method, validated.totalVnd, utcNowIso)
        .run();
    } catch (err) {
      if (isSqliteUniqueConstraintError(err)) {
        const replayRows = await db
          .select()
          .from(wholesaleSampleOrders)
          .where(eq(wholesaleSampleOrders.id, normalizedKey))
          .limit(1);
        const replayRow = replayRows[0];
        if (replayRow) {
          if (replayRow.requestHash !== requestHash) {
            throw wholesaleIdempotencyConflictError();
          }
          const replay: CreateWholesaleSampleOrderResponse = {
            code: replayRow.code,
            total: replayRow.totalVnd,
            method: replayRow.method,
          };
          return c.json(replay, 200);
        }
      }
      throw err;
    }

    const response: CreateWholesaleSampleOrderResponse = {
      code,
      total: validated.totalVnd,
      method,
    };
    return c.json(response, 200);
  });
}
