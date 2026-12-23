import type { Hono } from 'hono';
import { asc, eq } from 'drizzle-orm';
import {
  DomainError,
  INVENTORY_MOVEMENT_TYPES,
  PRODUCT_TYPES,
  assertSafeInteger,
  buildCatalogBySkuMap,
  chunkItemsForD1,
  comboItems,
  computeEffectiveStock,
  computeStockState,
  createDb,
  executeAtomicBatch,
  executeAtomicStockBatch,
  generateInventoryReceiptCode,
  isEffectivePurchasable,
  normalizeVietnameseSearch,
  productImages,
  products,
  readJsonBody,
  type AdminAppEnv,
  type AdminComboComponentStockDto,
  type AdminComboInventoryItemDto,
  type AdminInventoryItemDto,
  type AdminInventoryListResponse,
  type AdminInventoryMovementDto,
  type AdminInventoryMovementListResponse,
  type AdminInventoryReceiptResponse,
  type AdminInventorySummaryDto,
  type AdminSessionPrincipal,
  type DomainComboComponent,
  type DomainProduct,
  type InventoryMovementType,
  type ProductImageRow,
  type ProductRow,
  type ProductSaleStatus,
} from '@taman/core';
import { requireAdmin } from '../middleware/auth.ts';

const EMPTY_GUID = '00000000-0000-0000-0000-000000000000';

interface ProductWithMeta extends DomainProduct {
  id: string;
  dimensionsLabel: string | null;
  lowStockThreshold: number;
  updatedAtUtc: string;
  images: ProductImageRow[];
  comboComponents: DomainComboComponent[];
}

interface RawMovementJoinRow {
  id: string;
  product_id: string;
  product_sku: string;
  product_name: string;
  movement_type: InventoryMovementType;
  quantity_delta: number;
  stock_before: number;
  stock_after: number;
  reference_code: string | null;
  note: string | null;
  created_by_source: string;
  created_at_utc: string;
}

interface RawProductSqlRow {
  id: string;
  sku: string;
  slug: string;
  name: string;
  type: ProductRow['type'];
  dimensions_label: string | null;
  price_vnd: number | null;
  is_sample_price: number;
  sale_status: ProductSaleStatus;
  stock_quantity: number;
  low_stock_threshold: number;
  updated_at_utc: string;
}

interface RawProductImageSqlRow {
  id: string;
  product_id: string;
  image_url: string;
  alt_text: string;
  sort_order: number;
  is_primary: number;
}

function getActorSource(user: AdminSessionPrincipal): string {
  const username = user.username?.trim();
  const source = username ? `admin:${username}` : 'admin';
  return source.length <= 64 ? source : source.slice(0, 64);
}

function normalizeId(rawId: string): string {
  return rawId.trim().toLowerCase();
}

function productNotFoundError(id: string): DomainError {
  return new DomainError({
    status: 404,
    errorCode: 'PRODUCT_NOT_FOUND',
    title: 'Không tìm thấy sản phẩm',
    detail: `Không tìm thấy sản phẩm với mã định danh '${id}'.`,
  });
}

function normalizeOptionalText(
  value: unknown,
  maxLength: number,
  fieldLabel: string,
): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Dữ liệu không hợp lệ',
      detail: `${fieldLabel} phải là chuỗi ký tự.`,
    });
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length > maxLength) {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Dữ liệu vượt quá độ dài cho phép',
      detail: `${fieldLabel} tối đa ${maxLength} ký tự.`,
    });
  }
  return trimmed;
}

function parseOptionalEnum<T extends string>(
  raw: string | undefined,
  allowed: readonly T[],
  fieldName: string,
): T | null {
  if (raw === undefined || raw.trim() === '') {
    return null;
  }
  const needle = raw.trim().toLowerCase();
  const match = allowed.find((item) => item.toLowerCase() === needle);
  if (!match) {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Tham số truy vấn không hợp lệ',
      detail: `Giá trị '${raw}' không hợp lệ cho tham số ${fieldName}.`,
    });
  }
  return match;
}

function parseOptionalQueryInt(
  raw: string | undefined,
  fallback: number,
  fieldName: string,
): number {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  if (!/^-?\d+$/.test(raw.trim())) {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Tham số truy vấn không hợp lệ',
      detail: `Tham số ${fieldName} phải là số nguyên.`,
    });
  }
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isSafeInteger(parsed) ? parsed : fallback;
}

function resolvePrimaryImageUrl(images: readonly Pick<ProductImageRow, 'imageUrl' | 'isPrimary' | 'sortOrder'>[]): string | null {
  if (images.length === 0) {
    return null;
  }
  const sorted = [...images].sort(
    (a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.sortOrder - b.sortOrder,
  );
  return sorted[0]?.imageUrl ?? null;
}

function toInventoryItemDto(
  product: Pick<
    ProductRow,
    | 'id'
    | 'sku'
    | 'slug'
    | 'name'
    | 'type'
    | 'dimensionsLabel'
    | 'priceVnd'
    | 'saleStatus'
    | 'stockQuantity'
    | 'lowStockThreshold'
    | 'updatedAtUtc'
  >,
  images: readonly Pick<ProductImageRow, 'imageUrl' | 'isPrimary' | 'sortOrder'>[],
): AdminInventoryItemDto {
  const isPurchasable =
    product.saleStatus === 'Available' &&
    product.priceVnd !== null &&
    product.priceVnd > 0 &&
    product.stockQuantity > 0;

  return {
    productId: product.id,
    sku: product.sku,
    slug: product.slug,
    name: product.name,
    type: product.type,
    dimensionsLabel: product.dimensionsLabel ?? null,
    priceVnd: product.priceVnd ?? null,
    saleStatus: product.saleStatus,
    isPurchasable,
    stockQuantity: product.stockQuantity,
    lowStockThreshold: product.lowStockThreshold,
    stockState: computeStockState(product.stockQuantity, product.lowStockThreshold),
    primaryImageUrl: resolvePrimaryImageUrl(images),
    updatedAtUtc: product.updatedAtUtc,
  };
}

function toComboInventoryItemDto(
  combo: ProductWithMeta,
  catalogBySku: ReadonlyMap<string, ProductWithMeta>,
): AdminComboInventoryItemDto {
  const effective = computeEffectiveStock(combo, catalogBySku);
  const isPurchasable = isEffectivePurchasable(combo, effective.availableStock);

  const components: AdminComboComponentStockDto[] = effective.componentBreakdown.map((b) => {
    const compProduct = catalogBySku.get(b.componentSku.trim().toUpperCase());
    return {
      componentProductId: compProduct?.id ?? b.componentProductId ?? null,
      componentSku: b.componentSku,
      componentName: b.componentName,
      componentSlug: b.componentSlug,
      componentType: b.componentType,
      dimensionsLabel: b.dimensionsLabel,
      requiredPerCombo: b.requiredPerCombo,
      componentStockQuantity: b.componentStockQuantity,
      maxCombosFromComponent: b.maxCombosFromComponent,
      isBottleneck: b.isBottleneck,
    };
  });

  const limitingProd = effective.limitingComponentSku
    ? catalogBySku.get(effective.limitingComponentSku.trim().toUpperCase())
    : undefined;

  return {
    productId: combo.id,
    sku: combo.sku,
    slug: combo.slug,
    name: combo.name,
    dimensionsLabel: combo.dimensionsLabel ?? null,
    priceVnd: combo.priceVnd ?? null,
    saleStatus: combo.saleStatus,
    isPurchasable,
    availableStock: effective.availableStock,
    lowStockThreshold: combo.lowStockThreshold,
    stockState: computeStockState(effective.availableStock, combo.lowStockThreshold),
    limitingComponentSku: effective.limitingComponentSku,
    limitingComponentName: effective.limitingComponentName,
    limitingComponentProductId: limitingProd?.id ?? effective.limitingComponentProductId ?? null,
    primaryImageUrl: resolvePrimaryImageUrl(combo.images),
    components,
    updatedAtUtc: combo.updatedAtUtc,
  };
}

function mapMovementRow(row: RawMovementJoinRow): AdminInventoryMovementDto {
  return {
    id: row.id,
    productId: row.product_id,
    productSku: row.product_sku,
    productName: row.product_name,
    movementType: row.movement_type,
    quantityDelta: Number(row.quantity_delta),
    stockBefore: Number(row.stock_before),
    stockAfter: Number(row.stock_after),
    referenceCode: row.reference_code ?? null,
    note: row.note ?? null,
    createdBySource: row.created_by_source,
    createdAtUtc: row.created_at_utc,
  };
}

export function registerInventoryRoutes(app: Hono<AdminAppEnv>): void {
  // 1. GET /api/admin/inventory
  app.get('/api/admin/inventory', requireAdmin, async (c) => {
    const typeFilter = parseOptionalEnum(c.req.query('type'), PRODUCT_TYPES, 'type');
    const rawStockState = c.req.query('stockState')?.trim() ?? '';
    const rawSearch = c.req.query('search')?.trim() ?? '';

    const db = createDb(c.env.DB);
    const [allProductRows, allImageRows, allComboRows] = await Promise.all([
      db.select().from(products).orderBy(asc(products.displayOrder), asc(products.name)),
      db.select().from(productImages),
      db.select().from(comboItems),
    ]);

    const imagesByProductId = new Map<string, ProductImageRow[]>();
    for (const img of allImageRows) {
      let list = imagesByProductId.get(img.productId);
      if (!list) {
        list = [];
        imagesByProductId.set(img.productId, list);
      }
      list.push(img);
    }

    const comboItemsByComboSku = new Map<string, DomainComboComponent[]>();
    for (const ci of allComboRows) {
      const key = ci.comboSku.trim().toUpperCase();
      let list = comboItemsByComboSku.get(key);
      if (!list) {
        list = [];
        comboItemsByComboSku.set(key, list);
      }
      list.push({
        comboSku: ci.comboSku,
        componentSku: ci.componentSku,
        quantity: ci.quantity,
        sortOrder: ci.sortOrder,
      });
    }

    const enrichedProducts: ProductWithMeta[] = allProductRows.map((p) => ({
      id: p.id,
      sku: p.sku,
      slug: p.slug,
      name: p.name,
      type: p.type,
      dimensionsLabel: p.dimensionsLabel,
      priceVnd: p.priceVnd,
      isSamplePrice: p.isSamplePrice,
      saleStatus: p.saleStatus,
      stockQuantity: p.stockQuantity,
      lowStockThreshold: p.lowStockThreshold,
      updatedAtUtc: p.updatedAtUtc,
      images: imagesByProductId.get(p.id) ?? [],
      comboComponents: comboItemsByComboSku.get(p.sku.trim().toUpperCase()) ?? [],
    }));

    const catalogBySku = buildCatalogBySkuMap(enrichedProducts);
    const physicalProducts = enrichedProducts.filter((p) => p.type !== 'Combo');
    const comboProducts = enrichedProducts.filter((p) => p.type === 'Combo');

    let totalUnits = 0;
    let inStockCount = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let estimatedValueVnd = 0;

    for (const p of physicalProducts) {
      totalUnits += p.stockQuantity;
      if (p.priceVnd !== null && p.priceVnd > 0 && p.stockQuantity > 0) {
        estimatedValueVnd += p.priceVnd * p.stockQuantity;
      }

      const state = computeStockState(p.stockQuantity, p.lowStockThreshold);
      if (state === 'OutOfStock') outOfStockCount += 1;
      else if (state === 'LowStock') lowStockCount += 1;
      else inStockCount += 1;
    }

    const comboItemsAll = comboProducts.map((combo) =>
      toComboInventoryItemDto(combo, catalogBySku),
    );
    const availableCombosCount = comboItemsAll.filter((cb) => cb.availableStock > 0).length;
    const outOfStockCombosCount = comboItemsAll.filter((cb) => cb.availableStock <= 0).length;

    const summary: AdminInventorySummaryDto = {
      totalSkus: physicalProducts.length,
      totalUnitsInStock: totalUnits,
      inStockSkusCount: inStockCount,
      lowStockSkusCount: lowStockCount,
      outOfStockSkusCount: outOfStockCount,
      estimatedStockValueVnd: estimatedValueVnd,
      totalCombosCount: comboItemsAll.length,
      availableCombosCount,
      outOfStockCombosCount,
    };

    let filteredPhysical = physicalProducts;
    if (typeFilter && typeFilter !== 'Combo') {
      filteredPhysical = filteredPhysical.filter((p) => p.type === typeFilter);
    }

    if (rawStockState) {
      const targetState = rawStockState.toLowerCase();
      filteredPhysical = filteredPhysical.filter(
        (p) =>
          computeStockState(p.stockQuantity, p.lowStockThreshold).toLowerCase() === targetState,
      );
    }

    const searchNeedle = rawSearch ? normalizeVietnameseSearch(rawSearch) : '';
    if (searchNeedle) {
      filteredPhysical = filteredPhysical.filter(
        (p) =>
          normalizeVietnameseSearch(p.sku).includes(searchNeedle) ||
          normalizeVietnameseSearch(p.name).includes(searchNeedle) ||
          normalizeVietnameseSearch(p.slug).includes(searchNeedle) ||
          (p.dimensionsLabel !== null &&
            normalizeVietnameseSearch(p.dimensionsLabel).includes(searchNeedle)),
      );
    }

    const items = filteredPhysical.map((p) => toInventoryItemDto(p, p.images));

    let filteredCombos = comboItemsAll;
    if (rawStockState) {
      const targetState = rawStockState.toLowerCase();
      filteredCombos = filteredCombos.filter(
        (cb) => cb.stockState.toLowerCase() === targetState,
      );
    }
    if (searchNeedle) {
      filteredCombos = filteredCombos.filter(
        (cb) =>
          normalizeVietnameseSearch(cb.sku).includes(searchNeedle) ||
          normalizeVietnameseSearch(cb.name).includes(searchNeedle) ||
          cb.components.some(
            (comp) =>
              normalizeVietnameseSearch(comp.componentSku).includes(searchNeedle) ||
              normalizeVietnameseSearch(comp.componentName).includes(searchNeedle),
          ),
      );
    }

    const response: AdminInventoryListResponse = {
      summary,
      items,
      totalCount: items.length,
      combos: filteredCombos,
    };

    return c.json(response, 200);
  });

  // 2. GET /api/admin/inventory/movements
  app.get('/api/admin/inventory/movements', requireAdmin, async (c) => {
    const rawProductId = c.req.query('productId')?.trim() ?? '';
    const productIdFilter = rawProductId ? normalizeId(rawProductId) : null;
    const movementTypeFilter = parseOptionalEnum(
      c.req.query('movementType'),
      INVENTORY_MOVEMENT_TYPES,
      'movementType',
    );
    const rawSearch = c.req.query('search')?.trim() ?? '';
    const safePage = Math.max(1, parseOptionalQueryInt(c.req.query('page'), 1, 'page'));
    const safePageSize = Math.min(
      100,
      Math.max(1, parseOptionalQueryInt(c.req.query('pageSize'), 25, 'pageSize')),
    );

    const whereParts: string[] = [];
    const bindParams: unknown[] = [];

    if (productIdFilter) {
      whereParts.push('m.product_id = ?');
      bindParams.push(productIdFilter);
    }
    if (movementTypeFilter) {
      whereParts.push('m.movement_type = ?');
      bindParams.push(movementTypeFilter);
    }

    const whereSql = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';

    if (!rawSearch) {
      const countStmt = c.env.DB.prepare(
        `SELECT COUNT(*) AS total_count FROM inventory_movements m ${whereSql}`,
      );
      const boundCount = bindParams.length > 0 ? countStmt.bind(...bindParams) : countStmt;

      const rowsStmt = c.env.DB.prepare(
        `SELECT
          m.id, m.product_id, m.product_sku, p.name AS product_name,
          m.movement_type, m.quantity_delta, m.stock_before, m.stock_after,
          m.reference_code, m.note, m.created_by_source, m.created_at_utc
        FROM inventory_movements m
        INNER JOIN products p ON p.id = m.product_id
        ${whereSql}
        ORDER BY m.created_at_utc DESC, m.rowid DESC
        LIMIT ? OFFSET ?`,
      ).bind(...bindParams, safePageSize, (safePage - 1) * safePageSize);

      const [countRow, rowsResult] = await Promise.all([
        boundCount.first<{ total_count: number | null }>(),
        rowsStmt.all<RawMovementJoinRow>(),
      ]);

      const response: AdminInventoryMovementListResponse = {
        items: (rowsResult.results ?? []).map(mapMovementRow),
        totalCount: Number(countRow?.total_count ?? 0),
        page: safePage,
        pageSize: safePageSize,
      };
      return c.json(response, 200);
    }

    const allStmt = c.env.DB.prepare(
      `SELECT
        m.id, m.product_id, m.product_sku, p.name AS product_name,
        m.movement_type, m.quantity_delta, m.stock_before, m.stock_after,
        m.reference_code, m.note, m.created_by_source, m.created_at_utc
      FROM inventory_movements m
      INNER JOIN products p ON p.id = m.product_id
      ${whereSql}
      ORDER BY m.created_at_utc DESC, m.rowid DESC`,
    );
    const boundAll = bindParams.length > 0 ? allStmt.bind(...bindParams) : allStmt;
    const allResult = await boundAll.all<RawMovementJoinRow>();

    const needle = normalizeVietnameseSearch(rawSearch);
    const matched = (allResult.results ?? []).filter(
      (row) =>
        normalizeVietnameseSearch(row.product_sku).includes(needle) ||
        normalizeVietnameseSearch(row.product_name).includes(needle) ||
        (row.reference_code !== null &&
          normalizeVietnameseSearch(row.reference_code).includes(needle)) ||
        (row.note !== null && normalizeVietnameseSearch(row.note).includes(needle)),
    );

    const totalCount = matched.length;
    const startIndex = (safePage - 1) * safePageSize;
    const paged = matched.slice(startIndex, startIndex + safePageSize);

    const response: AdminInventoryMovementListResponse = {
      items: paged.map(mapMovementRow),
      totalCount,
      page: safePage,
      pageSize: safePageSize,
    };
    return c.json(response, 200);
  });

  // 3. POST /api/admin/inventory/receipts
  app.post('/api/admin/inventory/receipts', requireAdmin, async (c) => {
    const raw = await readJsonBody<{
      lines?: unknown;
      referenceCode?: unknown;
      note?: unknown;
      autoSyncSaleStatus?: unknown;
    }>(c);

    if (!Array.isArray(raw?.lines) || raw.lines.length === 0) {
      throw new DomainError({
        status: 400,
        errorCode: 'EMPTY_INVENTORY_RECEIPT',
        title: 'Phiếu nhập kho chưa có dòng sản phẩm',
        detail:
          'Vui lòng chọn ít nhất một sản phẩm vật lý (túi lẻ hoặc bơm) và nhập số lượng.',
      });
    }

    const mergedLines: Array<{
      productId: string;
      quantity: number;
      lowStockThreshold: number | null;
    }> = [];
    const indexByProductId = new Map<string, number>();

    for (const rawLine of raw.lines) {
      const line = rawLine as {
        productId?: unknown;
        quantity?: unknown;
        lowStockThreshold?: unknown;
      };
      const rawPid = typeof line?.productId === 'string' ? line.productId.trim() : '';
      const productId = normalizeId(rawPid);

      if (!productId || productId === EMPTY_GUID) {
        throw new DomainError({
          status: 400,
          errorCode: 'INVALID_PRODUCT_ID',
          title: 'Thiếu sản phẩm trong phiếu nhập',
          detail: 'Mỗi dòng trong phiếu nhập kho phải chọn một sản phẩm hợp lệ.',
        });
      }

      const quantity = line?.quantity;
      if (
        typeof quantity !== 'number' ||
        !Number.isInteger(quantity) ||
        quantity <= 0 ||
        quantity > 1_000_000
      ) {
        throw new DomainError({
          status: 400,
          errorCode: 'INVALID_INVENTORY_QUANTITY',
          title: 'Số lượng nhập kho không hợp lệ',
          detail: 'Số lượng nhập trên mỗi dòng phải là số nguyên từ 1 đến 1.000.000.',
        });
      }

      let lowStockThreshold: number | null = null;
      if (line?.lowStockThreshold !== undefined && line?.lowStockThreshold !== null) {
        if (
          typeof line.lowStockThreshold !== 'number' ||
          !Number.isInteger(line.lowStockThreshold) ||
          line.lowStockThreshold < 0 ||
          line.lowStockThreshold > 1_000_000
        ) {
          throw new DomainError({
            status: 400,
            errorCode: 'INVALID_LOW_STOCK_THRESHOLD',
            title: 'Ngưỡng cảnh báo không hợp lệ',
            detail: 'Ngưỡng cảnh báo sắp hết hàng phải nằm trong khoảng từ 0 đến 1.000.000.',
          });
        }
        lowStockThreshold = line.lowStockThreshold;
      }

      const existingIdx = indexByProductId.get(productId);
      if (existingIdx !== undefined) {
        const current = mergedLines[existingIdx];
        mergedLines[existingIdx] = {
          productId: current.productId,
          quantity: assertSafeInteger(current.quantity + quantity, 'Số lượng nhập kho'),
          lowStockThreshold: lowStockThreshold ?? current.lowStockThreshold,
        };
      } else {
        indexByProductId.set(productId, mergedLines.length);
        mergedLines.push({ productId, quantity, lowStockThreshold });
      }
    }

    const now = new Date();
    const utcNow = now.toISOString();
    const defaultRef = generateInventoryReceiptCode(now);
    const referenceCode =
      normalizeOptionalText(raw?.referenceCode, 64, 'Mã phiếu nhập') ?? defaultRef;
    const note = normalizeOptionalText(raw?.note, 500, 'Ghi chú phiếu nhập');
    const autoSyncSaleStatus =
      typeof raw?.autoSyncSaleStatus === 'boolean' ? raw.autoSyncSaleStatus : true;
    const actor = getActorSource(c.get('adminUser'));

    const targetIds = mergedLines.map((l) => l.productId);
    const productsById = new Map<string, ProductRow>();
    const imagesByProductId = new Map<string, ProductImageRow[]>();

    for (const chunk of chunkItemsForD1(targetIds, 1, 80)) {
      const placeholders = chunk.map(() => '?').join(', ');
      const [prodResult, imgResult] = await Promise.all([
        c.env.DB.prepare(
          `SELECT
            id, sku, slug, name, type, dimensions_label, price_vnd, is_sample_price,
            sale_status, stock_quantity, low_stock_threshold, updated_at_utc
          FROM products
          WHERE id IN (${placeholders})`,
        )
          .bind(...chunk)
          .all<RawProductSqlRow>(),
        c.env.DB.prepare(
          `SELECT id, product_id, image_url, alt_text, sort_order, is_primary
          FROM product_images
          WHERE product_id IN (${placeholders})`,
        )
          .bind(...chunk)
          .all<RawProductImageSqlRow>(),
      ]);

      for (const row of prodResult.results ?? []) {
        productsById.set(row.id.toLowerCase(), {
          id: row.id,
          sku: row.sku,
          slug: row.slug,
          name: row.name,
          type: row.type,
          usageNeedsJson: '[]',
          dimensionsLabel: row.dimensions_label,
          shortDescription: null,
          description: null,
          usageGuide: null,
          warrantyInfo: null,
          suitableItemsJson: '[]',
          detailTabsJson: '[]',
          priceVnd: row.price_vnd === null ? null : Number(row.price_vnd),
          isSamplePrice: Boolean(row.is_sample_price),
          saleStatus: row.sale_status,
          stockQuantity: Number(row.stock_quantity),
          lowStockThreshold: Number(row.low_stock_threshold),
          soldCountOffset: 0,
          displayOrder: 0,
          createdAtUtc: row.updated_at_utc,
          updatedAtUtc: row.updated_at_utc,
        });
      }

      for (const img of imgResult.results ?? []) {
        const mapped: ProductImageRow = {
          id: img.id,
          productId: img.product_id,
          imageUrl: img.image_url,
          altText: img.alt_text,
          sortOrder: Number(img.sort_order),
          isPrimary: Boolean(img.is_primary),
        };
        const key = img.product_id.toLowerCase();
        let list = imagesByProductId.get(key);
        if (!list) {
          list = [];
          imagesByProductId.set(key, list);
        }
        list.push(mapped);
      }
    }

    // Validate all lines up front before committing any writes
    for (const line of mergedLines) {
      const prod = productsById.get(line.productId);
      if (!prod) {
        throw productNotFoundError(line.productId);
      }
      if (prod.type === 'Combo') {
        throw new DomainError({
          status: 409,
          errorCode: 'COMBO_STOCK_IS_DERIVED',
          title: 'Không nhập kho trực tiếp cho Combo',
          detail: `SKU '${prod.sku}' là Combo (tồn kho tự tính từ túi lẻ & bơm). Vui lòng chọn các SKU túi lẻ hoặc bơm trong phiếu nhập kho.`,
        });
      }
    }

    const statements: D1PreparedStatement[] = [];
    const selectIndices: Array<{ lineProductId: string; index: number }> = [];
    const autoSyncFlag = autoSyncSaleStatus ? 1 : 0;
    let totalUnitsImported = 0;

    for (const line of mergedLines) {
      const product = productsById.get(line.productId)!;
      assertSafeInteger(product.stockQuantity + line.quantity, 'Tồn kho sau nhập');
      const nextThreshold = line.lowStockThreshold ?? product.lowStockThreshold;

      totalUnitsImported = assertSafeInteger(
        totalUnitsImported + line.quantity,
        'Tổng số lượng nhập kho',
      );

      statements.push(
        c.env.DB.prepare(
          `UPDATE products
          SET stock_quantity = stock_quantity + ?,
              low_stock_threshold = ?,
              sale_status = CASE
                WHEN ? = 1
                  AND stock_quantity + ? > 0
                  AND sale_status = 'OutOfStock'
                  AND price_vnd IS NOT NULL
                  AND price_vnd > 0
                THEN 'Available'
                ELSE sale_status
              END,
              updated_at_utc = ?
          WHERE id = ?`,
        ).bind(line.quantity, nextThreshold, autoSyncFlag, line.quantity, utcNow, product.id),
      );

      // Compute stock_before / stock_after from live post-update stock in the same atomic transaction
      statements.push(
        c.env.DB.prepare(
          `INSERT INTO inventory_movements (
            id, product_id, product_sku, movement_type, quantity_delta,
            stock_before, stock_after, reference_code, note, created_by_source, created_at_utc
          )
          SELECT
            ?, p.id, p.sku, 'Import', ?,
            p.stock_quantity - ?, p.stock_quantity, ?, ?, ?, ?
          FROM products p
          WHERE p.id = ?`,
        ).bind(
          crypto.randomUUID(),
          line.quantity,
          line.quantity,
          referenceCode,
          note ?? `Nhập kho theo phiếu ${referenceCode} (+${line.quantity})`,
          actor,
          utcNow,
          product.id,
        ),
      );

      selectIndices.push({ lineProductId: line.productId, index: statements.length });
      statements.push(
        c.env.DB.prepare(
          `SELECT
            id, sku, slug, name, type, dimensions_label, price_vnd, is_sample_price,
            sale_status, stock_quantity, low_stock_threshold, updated_at_utc
          FROM products
          WHERE id = ?`,
        ).bind(product.id),
      );
    }

    const batchResults = await executeAtomicBatch(c.env.DB, statements);
    const updatedItems: AdminInventoryItemDto[] = selectIndices.map(({ lineProductId, index }) => {
      const fallbackProduct = productsById.get(lineProductId)!;
      const committedRow = (batchResults[index]?.results?.[0] ?? null) as RawProductSqlRow | null;
      const updatedProduct: ProductRow = committedRow
        ? {
            ...fallbackProduct,
            stockQuantity: Number(committedRow.stock_quantity),
            lowStockThreshold: Number(committedRow.low_stock_threshold),
            saleStatus: committedRow.sale_status,
            updatedAtUtc: committedRow.updated_at_utc,
          }
        : fallbackProduct;
      return toInventoryItemDto(updatedProduct, imagesByProductId.get(lineProductId) ?? []);
    });

    c.header(
      'Location',
      `/api/admin/inventory/movements?search=${encodeURIComponent(referenceCode)}`,
    );

    const response: AdminInventoryReceiptResponse = {
      referenceCode,
      totalLines: updatedItems.length,
      totalUnitsImported,
      updatedItems,
      createdAtUtc: utcNow,
    };

    return c.json(response, 201);
  });

  // 4. POST /api/admin/inventory/:productId/adjust
  app.post('/api/admin/inventory/:productId/adjust', requireAdmin, async (c) => {
    const rawProductId = c.req.param('productId');
    const productId = normalizeId(rawProductId);
    const raw = await readJsonBody<{
      mode?: unknown;
      quantity?: unknown;
      lowStockThreshold?: unknown;
      autoSyncSaleStatus?: unknown;
      referenceCode?: unknown;
      note?: unknown;
    }>(c);

    const rawMode = typeof raw?.mode === 'string' ? raw.mode.trim() : '';
    let mode: 'Import' | 'Export' | 'Adjustment';
    if (rawMode.toLowerCase() === 'import') {
      mode = 'Import';
    } else if (rawMode.toLowerCase() === 'export') {
      mode = 'Export';
    } else if (rawMode.toLowerCase() === 'adjustment') {
      mode = 'Adjustment';
    } else {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_INVENTORY_MODE',
        title: 'Loại thao tác kho không hợp lệ',
        detail:
          'Chỉ hỗ trợ Nhập kho (Import), Xuất kho (Export) hoặc Kiểm kê điều chỉnh (Adjustment).',
      });
    }

    let lowStockThreshold: number | null = null;
    if (raw?.lowStockThreshold !== undefined && raw?.lowStockThreshold !== null) {
      if (
        typeof raw.lowStockThreshold !== 'number' ||
        !Number.isInteger(raw.lowStockThreshold) ||
        raw.lowStockThreshold < 0 ||
        raw.lowStockThreshold > 1_000_000
      ) {
        throw new DomainError({
          status: 400,
          errorCode: 'INVALID_LOW_STOCK_THRESHOLD',
          title: 'Ngưỡng cảnh báo không hợp lệ',
          detail: 'Ngưỡng cảnh báo sắp hết hàng phải nằm trong khoảng từ 0 đến 1.000.000.',
        });
      }
      lowStockThreshold = raw.lowStockThreshold;
    }

    const referenceCode = normalizeOptionalText(raw?.referenceCode, 64, 'Mã phiếu / chứng từ');
    const note = normalizeOptionalText(raw?.note, 500, 'Ghi chú xuất nhập kho');
    const autoSyncSaleStatus =
      typeof raw?.autoSyncSaleStatus === 'boolean' ? raw.autoSyncSaleStatus : true;

    const db = createDb(c.env.DB);
    const product = await db.query.products.findFirst({
      where: eq(products.id, productId),
    });

    if (!product) {
      throw productNotFoundError(rawProductId);
    }

    if (product.type === 'Combo') {
      throw new DomainError({
        status: 409,
        errorCode: 'COMBO_STOCK_IS_DERIVED',
        title: 'Tồn kho Combo được tính tự động theo linh kiện',
        detail: `SKU '${product.sku}' là Combo nên không nhập tồn trực tiếp. Vui lòng nhập/điều chỉnh tồn kho trên các mã túi lẻ và bơm thành phần.`,
      });
    }

    const quantity = raw?.quantity;
    let validatedQuantity: number;

    if (mode === 'Import') {
      if (
        typeof quantity !== 'number' ||
        !Number.isInteger(quantity) ||
        quantity <= 0 ||
        quantity > 1_000_000
      ) {
        throw new DomainError({
          status: 400,
          errorCode: 'INVALID_INVENTORY_QUANTITY',
          title: 'Số lượng nhập kho không hợp lệ',
          detail: 'Số lượng nhập kho phải là số nguyên từ 1 đến 1.000.000.',
        });
      }
      assertSafeInteger(product.stockQuantity + quantity, 'Tồn kho sau nhập');
      validatedQuantity = quantity;
    } else if (mode === 'Export') {
      if (
        typeof quantity !== 'number' ||
        !Number.isInteger(quantity) ||
        quantity <= 0 ||
        quantity > 1_000_000
      ) {
        throw new DomainError({
          status: 400,
          errorCode: 'INVALID_INVENTORY_QUANTITY',
          title: 'Số lượng xuất kho không hợp lệ',
          detail: 'Số lượng xuất kho phải là số nguyên từ 1 đến 1.000.000.',
        });
      }
      if (quantity > product.stockQuantity) {
        throw new DomainError({
          status: 409,
          errorCode: 'INSUFFICIENT_STOCK',
          title: 'Không đủ tồn kho để xuất',
          detail: `SKU '${product.sku}' hiện chỉ còn ${product.stockQuantity} sản phẩm, không thể xuất ${quantity}.`,
        });
      }
      validatedQuantity = quantity;
    } else {
      if (
        typeof quantity !== 'number' ||
        !Number.isInteger(quantity) ||
        quantity < 0 ||
        quantity > 1_000_000
      ) {
        throw new DomainError({
          status: 400,
          errorCode: 'INVALID_INVENTORY_QUANTITY',
          title: 'Số lượng tồn kho không hợp lệ',
          detail: 'Số tồn kho sau kiểm kê phải là số nguyên từ 0 đến 1.000.000.',
        });
      }
      validatedQuantity = quantity;
    }

    const utcNow = new Date().toISOString();
    const actor = getActorSource(c.get('adminUser'));
    const nextLowStockThreshold = lowStockThreshold ?? product.lowStockThreshold;
    const autoSyncFlag = autoSyncSaleStatus ? 1 : 0;

    // Compute stock_before, stock_after, quantity_delta, and auto-synced sale_status
    // directly from live row state inside the same atomic D1 transaction.
    const statements: D1PreparedStatement[] = [];
    if (mode === 'Export') {
      statements.push(
        c.env.DB.prepare(
          `UPDATE products
          SET stock_quantity = stock_quantity - ?,
              low_stock_threshold = ?,
              sale_status = CASE
                WHEN ? = 1 AND stock_quantity - ? = 0 AND sale_status = 'Available' THEN 'OutOfStock'
                ELSE sale_status
              END,
              updated_at_utc = ?
          WHERE id = ?`,
        ).bind(
          validatedQuantity,
          nextLowStockThreshold,
          autoSyncFlag,
          validatedQuantity,
          utcNow,
          product.id,
        ),
      );
      statements.push(
        c.env.DB.prepare(
          `INSERT INTO inventory_movements (
            id, product_id, product_sku, movement_type, quantity_delta,
            stock_before, stock_after, reference_code, note, created_by_source, created_at_utc
          )
          SELECT
            ?, p.id, p.sku, 'Export', ?,
            p.stock_quantity + ?, p.stock_quantity, ?, ?, ?, ?
          FROM products p
          WHERE p.id = ?`,
        ).bind(
          crypto.randomUUID(),
          -validatedQuantity,
          validatedQuantity,
          referenceCode,
          note ?? `Xuất kho ${validatedQuantity} sản phẩm`,
          actor,
          utcNow,
          product.id,
        ),
      );
    } else if (mode === 'Import') {
      statements.push(
        c.env.DB.prepare(
          `UPDATE products
          SET stock_quantity = stock_quantity + ?,
              low_stock_threshold = ?,
              sale_status = CASE
                WHEN ? = 1
                  AND stock_quantity + ? > 0
                  AND sale_status = 'OutOfStock'
                  AND price_vnd IS NOT NULL
                  AND price_vnd > 0
                THEN 'Available'
                ELSE sale_status
              END,
              updated_at_utc = ?
          WHERE id = ?`,
        ).bind(
          validatedQuantity,
          nextLowStockThreshold,
          autoSyncFlag,
          validatedQuantity,
          utcNow,
          product.id,
        ),
      );
      statements.push(
        c.env.DB.prepare(
          `INSERT INTO inventory_movements (
            id, product_id, product_sku, movement_type, quantity_delta,
            stock_before, stock_after, reference_code, note, created_by_source, created_at_utc
          )
          SELECT
            ?, p.id, p.sku, 'Import', ?,
            p.stock_quantity - ?, p.stock_quantity, ?, ?, ?, ?
          FROM products p
          WHERE p.id = ?`,
        ).bind(
          crypto.randomUUID(),
          validatedQuantity,
          validatedQuantity,
          referenceCode,
          note ?? `Nhập kho thêm ${validatedQuantity} sản phẩm`,
          actor,
          utcNow,
          product.id,
        ),
      );
    } else {
      // Adjustment: insert movement BEFORE UPDATE so p.stock_quantity holds the true live stock_before
      statements.push(
        c.env.DB.prepare(
          `INSERT INTO inventory_movements (
            id, product_id, product_sku, movement_type, quantity_delta,
            stock_before, stock_after, reference_code, note, created_by_source, created_at_utc
          )
          SELECT
            ?, p.id, p.sku, 'Adjustment', ? - p.stock_quantity,
            p.stock_quantity, ?, ?,
            COALESCE(?, 'Kiểm kê điều chỉnh tồn kho (' || p.stock_quantity || ' → ' || ? || ')'),
            ?, ?
          FROM products p
          WHERE p.id = ?
            AND ((? - p.stock_quantity) <> 0 OR ? IS NOT NULL OR ? IS NOT NULL)`,
        ).bind(
          crypto.randomUUID(),
          validatedQuantity,
          validatedQuantity,
          referenceCode,
          note,
          String(validatedQuantity),
          actor,
          utcNow,
          product.id,
          validatedQuantity,
          note,
          referenceCode,
        ),
      );
      statements.push(
        c.env.DB.prepare(
          `UPDATE products
          SET stock_quantity = ?,
              low_stock_threshold = ?,
              sale_status = CASE
                WHEN ? = 1 AND ? = 0 AND sale_status = 'Available' THEN 'OutOfStock'
                WHEN ? = 1
                  AND ? > 0
                  AND sale_status = 'OutOfStock'
                  AND price_vnd IS NOT NULL
                  AND price_vnd > 0
                THEN 'Available'
                ELSE sale_status
              END,
              updated_at_utc = ?
          WHERE id = ?`,
        ).bind(
          validatedQuantity,
          nextLowStockThreshold,
          autoSyncFlag,
          validatedQuantity,
          autoSyncFlag,
          validatedQuantity,
          utcNow,
          product.id,
        ),
      );
    }

    const selectUpdatedIdx = statements.length;
    statements.push(
      c.env.DB.prepare(
        `SELECT
          id, sku, slug, name, type, dimensions_label, price_vnd, is_sample_price,
          sale_status, stock_quantity, low_stock_threshold, updated_at_utc
        FROM products
        WHERE id = ?`,
      ).bind(product.id),
    );

    const batchResults =
      mode === 'Export'
        ? await executeAtomicStockBatch(c.env.DB, statements, {
            stockUpdateIndices: [0],
            insufficientStockDetail: `SKU '${product.sku}' không đủ tồn kho để xuất ${validatedQuantity} sản phẩm.`,
          })
        : await executeAtomicBatch(c.env.DB, statements);

    const images = await db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, product.id));

    const committedRow = (batchResults[selectUpdatedIdx]?.results?.[0] ??
      null) as RawProductSqlRow | null;
    const updatedProduct: ProductRow = committedRow
      ? {
          ...product,
          stockQuantity: Number(committedRow.stock_quantity),
          lowStockThreshold: Number(committedRow.low_stock_threshold),
          saleStatus: committedRow.sale_status,
          updatedAtUtc: committedRow.updated_at_utc,
        }
      : {
          ...product,
          lowStockThreshold: nextLowStockThreshold,
          updatedAtUtc: utcNow,
        };

    return c.json(toInventoryItemDto(updatedProduct, images), 200);
  });
}
