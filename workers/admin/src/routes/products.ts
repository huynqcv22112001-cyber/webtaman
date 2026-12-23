import type { Context, Hono } from 'hono';
import { and, asc, eq, inArray, notInArray, sql } from 'drizzle-orm';
import {
  DomainError,
  KvMediaStorage,
  NON_SOLD_ORDER_STATUSES,
  PRODUCT_SALE_STATUSES,
  PRODUCT_TYPES,
  buildCatalogBySkuMap,
  chunkItemsForD1,
  chunkStatements,
  comboItems,
  computeEffectiveStock,
  computeTotalSoldCount,
  createDb,
  extractStorageKeyFromUploadUrl,
  isEffectivePurchasable,
  isSqliteForeignKeyConstraintError,
  isSqliteUniqueConstraintError,
  orderItems,
  orders,
  productImages,
  productReviews,
  products,
  readJsonBody,
  roundRatingAverage,
  type AdminAppEnv,
  type AdminComboComponentDto,
  type AdminProductDetailDto,
  type AdminProductImageDto,
  type AdminProductListResponse,
  type AdminProductSummaryDto,
  type ComboItemRow,
  type DomainProduct,
  type ProductDetailTabDto,
  type ProductImageRow,
  type ProductRow,
  type ProductSaleStatus,
  type ProductSuitableItemDto,
  type ProductType,
  type QuickUpdateProductPricingStatusRequest,
  type ReorderProductsRequest,
  type UpsertAdminProductRequest,
  type UpsertComboComponentRequest,
} from '@taman/core';
import { requireAdmin } from '../middleware/auth.ts';

const PRODUCT_TYPE_SET = new Set<string>(PRODUCT_TYPES);
const PRODUCT_SALE_STATUS_SET = new Set<string>(PRODUCT_SALE_STATUSES);

interface ValidatedProductInput {
  sku: string;
  slug: string;
  name: string;
  type: ProductType;
  usageNeeds: string[];
  dimensionsLabel: string | null;
  shortDescription: string | null;
  description: string | null;
  usageGuide: string | null;
  warrantyInfo: string | null;
  priceVnd: number | null;
  isSamplePrice: boolean;
  saleStatus: ProductSaleStatus;
  displayOrder: number;
  stockQuantity: number | null;
  lowStockThreshold: number | null;
  soldCountOffset: number | null;
  suitableItems: ProductSuitableItemDto[];
  detailTabs: ProductDetailTabDto[];
}

export function productNotFoundError(id: string): DomainError {
  return new DomainError({
    status: 404,
    errorCode: 'PRODUCT_NOT_FOUND',
    title: 'Không tìm thấy sản phẩm',
    detail: `Không tìm thấy sản phẩm với mã định danh '${id}'.`,
  });
}

export function normalizeRequiredText(
  value: unknown,
  maxLength: number,
  fieldLabel: string,
): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Thiếu trường bắt buộc',
      detail: `${fieldLabel} không được để trống.`,
    });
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

export function normalizeOptionalText(
  value: unknown,
  maxLength: number,
  fieldLabel: string,
): string | null {
  if (value === null || value === undefined) {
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

export async function deleteUploadBestEffort(
  c: Context<AdminAppEnv>,
  imageUrl: string | null | undefined,
): Promise<void> {
  const storageKey = extractStorageKeyFromUploadUrl(imageUrl);
  if (!storageKey) {
    return;
  }

  try {
    const storage = new KvMediaStorage(c.env.MEDIA_KV);
    await storage.delete(storageKey);
  } catch {
    // Ignore best-effort KV cleanup errors after DB delete succeeded.
  }

  try {
    if (typeof caches !== 'undefined' && caches !== null && 'default' in caches) {
      const edgeCache = (caches as unknown as { default?: Cache }).default;
      if (edgeCache && typeof edgeCache.delete === 'function' && imageUrl) {
        const cacheUrl = new URL(imageUrl, c.req.url).toString();
        await edgeCache.delete(new Request(cacheUrl, { method: 'GET' }));
      }
    }
  } catch {
    // Ignore best-effort Edge Cache purge errors after DB delete succeeded.
  }
}

function getActorSource(c: Context<AdminAppEnv>): string {
  const username = c.get('adminUser')?.username?.trim() ?? '';
  const source = username ? `admin:${username}` : 'admin';
  return source.length <= 64 ? source : source.slice(0, 64);
}

function parseJsonArray<T>(raw: string | null | undefined): T[] {
  if (!raw || !raw.trim()) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function parseUsageNeeds(raw: string | null | undefined): string[] {
  return parseJsonArray<unknown>(raw).filter((item): item is string => typeof item === 'string');
}

function parseSuitableItems(raw: string | null | undefined): ProductSuitableItemDto[] {
  return parseJsonArray<ProductSuitableItemDto>(raw);
}

function parseDetailTabs(raw: string | null | undefined): ProductDetailTabDto[] {
  return parseJsonArray<ProductDetailTabDto>(raw);
}

function parseOptionalProductTypeQuery(raw: string | undefined): ProductType | null {
  if (!raw || !raw.trim()) {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  const matched = PRODUCT_TYPES.find((t) => t.toLowerCase() === normalized);
  if (!matched) {
    throw new DomainError({
      status: 400,
      errorCode: 'INVALID_PRODUCT_TYPE',
      title: 'Nhóm sản phẩm không hợp lệ',
      detail: 'Nhóm sản phẩm phải thuộc Combo, SingleBag, Pump hoặc Accessory.',
    });
  }
  return matched;
}

function parseOptionalSaleStatusQuery(raw: string | undefined): ProductSaleStatus | null {
  if (!raw || !raw.trim()) {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  const matched = PRODUCT_SALE_STATUSES.find((s) => s.toLowerCase() === normalized);
  if (!matched) {
    throw new DomainError({
      status: 400,
      errorCode: 'INVALID_PRODUCT_SALE_STATUS',
      title: 'Trạng thái bán không hợp lệ',
      detail: 'Trạng thái bán phải thuộc Available, OutOfStock, PendingPrice hoặc Discontinued.',
    });
  }
  return matched;
}

function toDomainProduct(
  row: ProductRow,
  rowComboItems: readonly ComboItemRow[] = [],
  componentBySku?: ReadonlyMap<string, ProductRow>,
): DomainProduct {
  return {
    id: row.id,
    sku: row.sku,
    slug: row.slug,
    name: row.name,
    type: row.type,
    dimensionsLabel: row.dimensionsLabel,
    priceVnd: row.priceVnd,
    isSamplePrice: row.isSamplePrice,
    saleStatus: row.saleStatus,
    stockQuantity: row.stockQuantity,
    lowStockThreshold: row.lowStockThreshold,
    comboComponents: rowComboItems.map((c) => {
      const comp = componentBySku?.get(c.componentSku.toUpperCase());
      return {
        comboSku: c.comboSku,
        componentSku: c.componentSku,
        quantity: c.quantity,
        sortOrder: c.sortOrder,
        componentProduct: comp ? toDomainProduct(comp) : null,
      };
    }),
  };
}

function resolvePrimaryImageUrl(images: readonly ProductImageRow[]): string | null {
  if (images.length === 0) {
    return null;
  }
  const sorted = [...images].sort(
    (a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.sortOrder - b.sortOrder,
  );
  return sorted[0]?.imageUrl ?? null;
}

function mapComboComponentsDto(
  rowComboItems: readonly ComboItemRow[],
  catalogBySku?: ReadonlyMap<string, DomainProduct>,
): AdminComboComponentDto[] {
  return [...rowComboItems]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((c) => {
      const comp = catalogBySku?.get(c.componentSku.toUpperCase());
      return {
        sku: c.componentSku,
        slug: comp?.slug ?? '',
        name: comp?.name ?? c.componentSku,
        type: comp?.type ?? 'SingleBag',
        dimensionsLabel: comp?.dimensionsLabel ?? null,
        quantity: c.quantity,
        sortOrder: c.sortOrder,
      };
    });
}

interface ProductSocialStats {
  soldCountReal: number;
  ratingAverage: number;
  reviewCount: number;
}

function toProductSummaryDto(
  row: ProductRow,
  rowImages: readonly ProductImageRow[],
  rowComboItems: readonly ComboItemRow[],
  catalogBySku?: ReadonlyMap<string, DomainProduct>,
  socialStats?: ProductSocialStats,
): AdminProductSummaryDto {
  const domainProduct = toDomainProduct(row, rowComboItems);
  const effectiveStock = catalogBySku
    ? computeEffectiveStock(domainProduct, catalogBySku).availableStock
    : row.stockQuantity;
  const isPurchasable = isEffectivePurchasable(domainProduct, effectiveStock);

  const comboComponents =
    row.type === 'Combo' && rowComboItems.length > 0
      ? mapComboComponentsDto(rowComboItems, catalogBySku)
      : null;

  const soldCountOffset = Number(row.soldCountOffset ?? 0);
  const soldCountReal = socialStats?.soldCountReal ?? 0;

  return {
    id: row.id,
    sku: row.sku,
    slug: row.slug,
    name: row.name,
    type: row.type,
    dimensionsLabel: row.dimensionsLabel,
    priceVnd: row.priceVnd,
    isSamplePrice: row.isSamplePrice,
    saleStatus: row.saleStatus,
    isPurchasable,
    displayOrder: row.displayOrder,
    updatedAtUtc: row.updatedAtUtc,
    primaryImageUrl: resolvePrimaryImageUrl(rowImages),
    stockQuantity: effectiveStock,
    lowStockThreshold: row.lowStockThreshold,
    soldCountOffset,
    soldCountReal,
    soldCount: computeTotalSoldCount(soldCountOffset, soldCountReal),
    ratingAverage: socialStats?.ratingAverage ?? 0,
    reviewCount: socialStats?.reviewCount ?? 0,
    shortDescription: row.shortDescription,
    usageNeeds: parseUsageNeeds(row.usageNeedsJson),
    comboComponents,
  };
}

function toProductDetailDto(
  row: ProductRow,
  rowImages: readonly ProductImageRow[],
  rowComboItems: readonly ComboItemRow[],
  catalogBySku?: ReadonlyMap<string, DomainProduct>,
  socialStats?: ProductSocialStats,
): AdminProductDetailDto & { createdAtUtc: string } {
  const domainProduct = toDomainProduct(row, rowComboItems);
  const effectiveStock = catalogBySku
    ? computeEffectiveStock(domainProduct, catalogBySku).availableStock
    : row.stockQuantity;
  const isPurchasable = isEffectivePurchasable(domainProduct, effectiveStock);

  const sortedImages: AdminProductImageDto[] = [...rowImages]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((img) => ({
      id: img.id,
      imageUrl: img.imageUrl,
      altText: img.altText,
      sortOrder: img.sortOrder,
      isPrimary: img.isPrimary,
    }));

  const soldCountOffset = Number(row.soldCountOffset ?? 0);
  const soldCountReal = socialStats?.soldCountReal ?? 0;

  return {
    id: row.id,
    sku: row.sku,
    slug: row.slug,
    name: row.name,
    type: row.type,
    usageNeeds: parseUsageNeeds(row.usageNeedsJson),
    dimensionsLabel: row.dimensionsLabel,
    shortDescription: row.shortDescription,
    description: row.description,
    usageGuide: row.usageGuide,
    warrantyInfo: row.warrantyInfo,
    priceVnd: row.priceVnd,
    isSamplePrice: row.isSamplePrice,
    saleStatus: row.saleStatus,
    isPurchasable,
    displayOrder: row.displayOrder,
    createdAtUtc: row.createdAtUtc,
    updatedAtUtc: row.updatedAtUtc,
    primaryImageUrl: resolvePrimaryImageUrl(rowImages),
    images: sortedImages,
    comboComponents: mapComboComponentsDto(rowComboItems, catalogBySku),
    stockQuantity: effectiveStock,
    lowStockThreshold: row.lowStockThreshold,
    soldCountOffset,
    soldCountReal,
    soldCount: computeTotalSoldCount(soldCountOffset, soldCountReal),
    ratingAverage: socialStats?.ratingAverage ?? 0,
    reviewCount: socialStats?.reviewCount ?? 0,
    suitableItems: parseSuitableItems(row.suitableItemsJson),
    detailTabs: parseDetailTabs(row.detailTabsJson),
  };
}

function validateAndNormalizeProduct(raw: unknown): ValidatedProductInput {
  if (!raw || typeof raw !== 'object') {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Dữ liệu sản phẩm không hợp lệ',
      detail: 'Nội dung yêu cầu phải là đối tượng JSON hợp lệ.',
    });
  }

  const req = raw as Partial<UpsertAdminProductRequest>;

  const sku = normalizeRequiredText(req.sku, 64, 'Mã SKU').toUpperCase();
  const slug = normalizeRequiredText(req.slug, 128, 'Slug URL').toLowerCase();
  const name = normalizeRequiredText(req.name, 200, 'Tên sản phẩm');

  if (typeof req.type !== 'string' || !PRODUCT_TYPE_SET.has(req.type)) {
    throw new DomainError({
      status: 400,
      errorCode: 'INVALID_PRODUCT_TYPE',
      title: 'Nhóm sản phẩm không hợp lệ',
      detail: 'Nhóm sản phẩm phải thuộc Combo, SingleBag, Pump hoặc Accessory.',
    });
  }
  const type = req.type as ProductType;

  if (typeof req.saleStatus !== 'string' || !PRODUCT_SALE_STATUS_SET.has(req.saleStatus)) {
    throw new DomainError({
      status: 400,
      errorCode: 'INVALID_PRODUCT_SALE_STATUS',
      title: 'Trạng thái bán không hợp lệ',
      detail: 'Trạng thái bán phải thuộc Available, OutOfStock, PendingPrice hoặc Discontinued.',
    });
  }
  const saleStatus = req.saleStatus as ProductSaleStatus;

  let priceVnd: number | null = null;
  if (req.priceVnd !== null && req.priceVnd !== undefined) {
    if (typeof req.priceVnd !== 'number' || !Number.isInteger(req.priceVnd) || req.priceVnd < 0) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_PRODUCT_PRICE',
        title: 'Giá bán không hợp lệ',
        detail: 'Giá bán (VND) phải là số nguyên không âm hoặc để trống khi chờ duyệt giá.',
      });
    }
    priceVnd = req.priceVnd;
  }

  if (saleStatus === 'Available' && (priceVnd === null || priceVnd <= 0)) {
    throw new DomainError({
      status: 400,
      errorCode: 'AVAILABLE_PRODUCT_REQUIRES_PRICE',
      title: 'Thiếu giá bán để mở bán',
      detail: 'Sản phẩm ở trạng thái Đang mở bán (Available) cần có giá bán lớn hơn 0 VND.',
    });
  }

  let stockQuantity: number | null = null;
  if (req.stockQuantity !== null && req.stockQuantity !== undefined) {
    if (
      typeof req.stockQuantity !== 'number' ||
      !Number.isInteger(req.stockQuantity) ||
      req.stockQuantity < 0 ||
      req.stockQuantity > 1_000_000
    ) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_INVENTORY_QUANTITY',
        title: 'Số lượng tồn kho không hợp lệ',
        detail: 'Số lượng tồn kho phải là số nguyên từ 0 đến 1.000.000.',
      });
    }
    stockQuantity = req.stockQuantity;
  }

  let lowStockThreshold: number | null = null;
  if (req.lowStockThreshold !== null && req.lowStockThreshold !== undefined) {
    if (
      typeof req.lowStockThreshold !== 'number' ||
      !Number.isInteger(req.lowStockThreshold) ||
      req.lowStockThreshold < 0 ||
      req.lowStockThreshold > 1_000_000
    ) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_LOW_STOCK_THRESHOLD',
        title: 'Ngưỡng cảnh báo không hợp lệ',
        detail: 'Ngưỡng cảnh báo sắp hết hàng phải là số nguyên từ 0 đến 1.000.000.',
      });
    }
    lowStockThreshold = req.lowStockThreshold;
  }

  let soldCountOffset: number | null = null;
  if (req.soldCountOffset !== null && req.soldCountOffset !== undefined) {
    if (
      typeof req.soldCountOffset !== 'number' ||
      !Number.isInteger(req.soldCountOffset) ||
      req.soldCountOffset < 0 ||
      req.soldCountOffset > 10_000_000
    ) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_SOLD_COUNT_OFFSET',
        title: 'Số lượng đã bán nền không hợp lệ',
        detail: 'Số lượng đã bán nền phải là số nguyên từ 0 đến 10.000.000.',
      });
    }
    soldCountOffset = req.soldCountOffset;
  }

  const displayOrder =
    req.displayOrder === undefined || req.displayOrder === null ? 0 : req.displayOrder;
  if (typeof displayOrder !== 'number' || !Number.isInteger(displayOrder)) {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Thứ tự hiển thị không hợp lệ',
      detail: 'Thứ tự hiển thị (displayOrder) phải là số nguyên.',
    });
  }

  const seenNeeds = new Set<string>();
  const usageNeeds: string[] = [];
  if (Array.isArray(req.usageNeeds)) {
    for (const rawNeed of req.usageNeeds) {
      if (typeof rawNeed !== 'string') continue;
      const cleaned = rawNeed.trim().toLowerCase();
      if (cleaned && !seenNeeds.has(cleaned)) {
        seenNeeds.add(cleaned);
        usageNeeds.push(cleaned);
      }
    }
  }

  const suitableItems: ProductSuitableItemDto[] = [];
  if (Array.isArray(req.suitableItems)) {
    for (const item of req.suitableItems) {
      if (!item || typeof item !== 'object') continue;
      if (typeof item.label !== 'string' || !item.label.trim()) continue;
      if (suitableItems.length >= 12) break;
      suitableItems.push({
        icon: normalizeOptionalText(item.icon, 64, 'Biểu tượng đồ đựng') ?? 'thick-clothes',
        label: normalizeRequiredText(item.label, 80, 'Nhãn mục phù hợp đựng'),
      });
    }
  }

  const detailTabs: ProductDetailTabDto[] = [];
  if (Array.isArray(req.detailTabs)) {
    for (const tab of req.detailTabs) {
      if (!tab || typeof tab !== 'object') continue;
      if (typeof tab.title !== 'string' || !tab.title.trim()) continue;
      if (detailTabs.length >= 8) break;
      const idx = detailTabs.length;
      detailTabs.push({
        id: normalizeOptionalText(tab.id, 64, 'Mã thẻ chi tiết') ?? `tab-${idx + 1}`,
        title: normalizeRequiredText(tab.title, 80, 'Tiêu đề thẻ chi tiết'),
        content: normalizeOptionalText(tab.content, 10_000, 'Nội dung thẻ chi tiết') ?? '',
      });
    }
  }

  return {
    sku,
    slug,
    name,
    type,
    usageNeeds,
    dimensionsLabel: normalizeOptionalText(req.dimensionsLabel, 64, 'Kích thước / Quy cách'),
    shortDescription: normalizeOptionalText(req.shortDescription, 500, 'Mô tả ngắn'),
    description: normalizeOptionalText(req.description, 10_000, 'Mô tả chi tiết'),
    usageGuide: normalizeOptionalText(req.usageGuide, 10_000, 'Hướng dẫn sử dụng'),
    warrantyInfo: normalizeOptionalText(req.warrantyInfo, 10_000, 'Thông tin bảo hành'),
    priceVnd,
    isSamplePrice: Boolean(req.isSamplePrice),
    saleStatus,
    displayOrder,
    stockQuantity,
    lowStockThreshold,
    soldCountOffset,
    suitableItems,
    detailTabs,
  };
}

async function resolveValidatedComboComponents(
  comboSku: string,
  rawComponents: readonly UpsertComboComponentRequest[],
  d1: D1Database,
): Promise<Array<{ componentSku: string; quantity: number }>> {
  const merged: Array<{ componentSku: string; quantity: number }> = [];
  const indexBySku = new Map<string, number>();

  for (const item of rawComponents) {
    if (!item || typeof item !== 'object') {
      continue;
    }

    const componentSku = normalizeRequiredText(
      item.componentSku,
      64,
      'Mã SKU thành phần',
    ).toUpperCase();

    if (
      typeof item.quantity !== 'number' ||
      !Number.isInteger(item.quantity) ||
      item.quantity <= 0 ||
      item.quantity > 999
    ) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_COMBO_COMPONENT_QUANTITY',
        title: 'Số lượng thành phần combo không hợp lệ',
        detail: `Số lượng cho thành phần '${componentSku}' phải từ 1 đến 999.`,
      });
    }

    if (componentSku === comboSku.toUpperCase()) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_COMBO_COMPONENT',
        title: 'Thành phần combo không hợp lệ',
        detail: 'Combo không thể chứa chính mã SKU của nó làm thành phần.',
      });
    }

    const existingIdx = indexBySku.get(componentSku);
    if (existingIdx !== undefined) {
      merged[existingIdx] = {
        componentSku: merged[existingIdx].componentSku,
        quantity: merged[existingIdx].quantity + item.quantity,
      };
    } else {
      indexBySku.set(componentSku, merged.length);
      merged.push({ componentSku, quantity: item.quantity });
    }
  }

  if (merged.length === 0) {
    return merged;
  }

  const db = createDb(d1);
  const requestedSkus = merged.map((m) => m.componentSku);
  const matchingProducts: Array<{ sku: string; type: ProductType }> = [];

  for (const skuChunk of chunkItemsForD1(requestedSkus, 1)) {
    const rows = await db
      .select({ sku: products.sku, type: products.type })
      .from(products)
      .where(inArray(sql`upper(${products.sku})`, skuChunk));
    matchingProducts.push(...rows);
  }

  const productBySku = new Map<string, { sku: string; type: ProductType }>();
  for (const row of matchingProducts) {
    productBySku.set(row.sku.toUpperCase(), row);
  }

  const resolved: Array<{ componentSku: string; quantity: number }> = [];
  for (const { componentSku, quantity } of merged) {
    const target = productBySku.get(componentSku);
    if (!target) {
      throw new DomainError({
        status: 400,
        errorCode: 'COMBO_COMPONENT_NOT_FOUND',
        title: 'Không tìm thấy thành phần combo',
        detail: `Mã SKU thành phần '${componentSku}' không tồn tại trong danh mục.`,
      });
    }

    if (target.type === 'Combo') {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_COMBO_COMPONENT_TYPE',
        title: 'Không thể lồng combo trong combo',
        detail: `Thành phần '${target.sku}' phải là Túi lẻ hoặc Bơm hút.`,
      });
    }

    resolved.push({ componentSku: target.sku, quantity });
  }

  return resolved;
}

async function loadComboCatalogBySku(
  d1: D1Database,
  product: ProductRow,
  rowComboItems: readonly ComboItemRow[],
): Promise<Map<string, DomainProduct>> {
  const db = createDb(d1);
  const componentSkus = rowComboItems.map((c) => c.componentSku);
  const components: ProductRow[] = [];

  for (const skuChunk of chunkItemsForD1(componentSkus, 1)) {
    const rows = await db.select().from(products).where(inArray(products.sku, skuChunk));
    components.push(...rows);
  }

  const componentRowMap = new Map<string, ProductRow>();
  for (const comp of components) {
    componentRowMap.set(comp.sku.toUpperCase(), comp);
  }

  const domainProducts: DomainProduct[] = [
    ...components.map((comp) => toDomainProduct(comp)),
    toDomainProduct(product, rowComboItems, componentRowMap),
  ];

  return buildCatalogBySkuMap(domainProducts);
}

export function registerProductRoutes(app: Hono<AdminAppEnv>): void {
  // 1. GET /api/admin/products
  app.get('/api/admin/products', requireAdmin, async (c) => {
    const filterType = parseOptionalProductTypeQuery(c.req.query('type'));
    const filterSaleStatus = parseOptionalSaleStatusQuery(c.req.query('saleStatus'));
    const searchRaw = c.req.query('search');
    const keyword = searchRaw?.trim().toLowerCase() ?? '';

    const db = createDb(c.env.DB);
    const [allProducts, allImages, allComboItems, soldAggRows, reviewAggRows] = await Promise.all([
      db.select().from(products).orderBy(asc(products.displayOrder), asc(products.name)),
      db.select().from(productImages),
      db.select().from(comboItems),
      db
        .select({
          productSku: orderItems.productSku,
          totalQuantity: sql<number>`COALESCE(SUM(${orderItems.quantity}), 0)`,
        })
        .from(orderItems)
        .innerJoin(orders, eq(orderItems.orderId, orders.id))
        .where(
          and(
            eq(orderItems.lineType, 'Purchase'),
            notInArray(orders.operationalStatus, [...NON_SOLD_ORDER_STATUSES]),
          ),
        )
        .groupBy(orderItems.productSku),
      db
        .select({
          productId: productReviews.productId,
          reviewCount: sql<number>`COUNT(*)`,
          ratingSum: sql<number>`COALESCE(SUM(${productReviews.rating}), 0)`,
        })
        .from(productReviews)
        .where(eq(productReviews.status, 'Published'))
        .groupBy(productReviews.productId),
    ]);

    const soldRealBySku = new Map<string, number>();
    for (const row of soldAggRows) {
      soldRealBySku.set(row.productSku.trim().toUpperCase(), Number(row.totalQuantity ?? 0));
    }

    const reviewStatsByProductId = new Map<string, { reviewCount: number; ratingAverage: number }>();
    for (const row of reviewAggRows) {
      const count = Number(row.reviewCount ?? 0);
      const sum = Number(row.ratingSum ?? 0);
      reviewStatsByProductId.set(row.productId, {
        reviewCount: count,
        ratingAverage: roundRatingAverage(sum, count),
      });
    }

    const imagesByProductId = new Map<string, ProductImageRow[]>();
    for (const img of allImages) {
      const list = imagesByProductId.get(img.productId);
      if (list) {
        list.push(img);
      } else {
        imagesByProductId.set(img.productId, [img]);
      }
    }

    const comboItemsByComboSku = new Map<string, ComboItemRow[]>();
    for (const item of allComboItems) {
      const key = item.comboSku.toUpperCase();
      const list = comboItemsByComboSku.get(key);
      if (list) {
        list.push(item);
      } else {
        comboItemsByComboSku.set(key, [item]);
      }
    }

    const productRowBySku = new Map<string, ProductRow>();
    for (const p of allProducts) {
      productRowBySku.set(p.sku.toUpperCase(), p);
    }

    const catalogBySku = buildCatalogBySkuMap(
      allProducts.map((p) =>
        toDomainProduct(p, comboItemsByComboSku.get(p.sku.toUpperCase()) ?? [], productRowBySku),
      ),
    );

    const filtered = allProducts.filter((p) => {
      if (filterType && p.type !== filterType) {
        return false;
      }
      if (filterSaleStatus && p.saleStatus !== filterSaleStatus) {
        return false;
      }
      if (keyword) {
        const matchSku = p.sku.toLowerCase().includes(keyword);
        const matchName = p.name.toLowerCase().includes(keyword);
        const matchSlug = p.slug.toLowerCase().includes(keyword);
        const matchDim = (p.dimensionsLabel ?? '').toLowerCase().includes(keyword);
        if (!matchSku && !matchName && !matchSlug && !matchDim) {
          return false;
        }
      }
      return true;
    });

    const items = filtered.map((p) => {
      const rStats = reviewStatsByProductId.get(p.id);
      return toProductSummaryDto(
        p,
        imagesByProductId.get(p.id) ?? [],
        comboItemsByComboSku.get(p.sku.toUpperCase()) ?? [],
        catalogBySku,
        {
          soldCountReal: soldRealBySku.get(p.sku.trim().toUpperCase()) ?? 0,
          ratingAverage: rStats?.ratingAverage ?? 0,
          reviewCount: rStats?.reviewCount ?? 0,
        },
      );
    });

    const response: AdminProductListResponse = {
      items,
      totalCount: items.length,
    };

    return c.json(response, 200);
  });

  // 6. PATCH /api/admin/products/reorder (registered before /:id parameterized routes)
  app.patch('/api/admin/products/reorder', requireAdmin, async (c) => {
    const raw = await readJsonBody<Partial<ReorderProductsRequest>>(c);

    if (!raw || !Array.isArray(raw.items) || raw.items.length === 0) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_REORDER_INPUT',
        title: 'Thiếu danh sách sắp xếp',
        detail: 'Vui lòng cung cấp ít nhất một sản phẩm để cập nhật thứ tự hiển thị.',
      });
    }

    const orderById = new Map<string, number>();
    for (const item of raw.items) {
      if (
        !item ||
        typeof item !== 'object' ||
        typeof item.id !== 'string' ||
        !item.id.trim() ||
        typeof item.displayOrder !== 'number' ||
        !Number.isInteger(item.displayOrder)
      ) {
        throw new DomainError({
          status: 400,
          errorCode: 'INVALID_REORDER_INPUT',
          title: 'Danh sách sắp xếp không hợp lệ',
          detail: 'Mỗi phần tử cần có mã sản phẩm (id) và thứ tự hiển thị (displayOrder) nguyên.',
        });
      }
      orderById.set(item.id.trim().toLowerCase(), item.displayOrder);
    }

    const db = createDb(c.env.DB);
    const ids = [...orderById.keys()];
    const existingRows: Array<{ id: string; displayOrder: number }> = [];

    for (const idChunk of chunkItemsForD1(ids, 1)) {
      const rows = await db
        .select({ id: products.id, displayOrder: products.displayOrder })
        .from(products)
        .where(inArray(products.id, idChunk));
      existingRows.push(...rows);
    }

    const utcNow = new Date().toISOString();
    const statements: D1PreparedStatement[] = [];

    for (const row of existingRows) {
      const nextOrder = orderById.get(row.id.toLowerCase());
      if (nextOrder !== undefined && row.displayOrder !== nextOrder) {
        statements.push(
          c.env.DB.prepare(
            'UPDATE products SET display_order = ?, updated_at_utc = ? WHERE id = ?',
          ).bind(nextOrder, utcNow, row.id),
        );
      }
    }

    for (const batch of chunkStatements(statements, 50)) {
      await c.env.DB.batch(batch);
    }

    return c.body(null, 204);
  });

  // 2. GET /api/admin/products/:id
  app.get('/api/admin/products/:id', requireAdmin, async (c) => {
    const id = c.req.param('id').trim().toLowerCase();
    const db = createDb(c.env.DB);

    const [product] = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (!product) {
      throw productNotFoundError(id);
    }

    const [rowImages, rowComboItems, soldAggRows, reviewAggRows] = await Promise.all([
      db
        .select()
        .from(productImages)
        .where(eq(productImages.productId, product.id))
        .orderBy(asc(productImages.sortOrder)),
      db
        .select()
        .from(comboItems)
        .where(eq(comboItems.comboSku, product.sku))
        .orderBy(asc(comboItems.sortOrder)),
      db
        .select({
          totalQuantity: sql<number>`COALESCE(SUM(${orderItems.quantity}), 0)`,
        })
        .from(orderItems)
        .innerJoin(orders, eq(orderItems.orderId, orders.id))
        .where(
          and(
            sql`UPPER(${orderItems.productSku}) = ${product.sku.trim().toUpperCase()}`,
            eq(orderItems.lineType, 'Purchase'),
            notInArray(orders.operationalStatus, [...NON_SOLD_ORDER_STATUSES]),
          ),
        ),
      db
        .select({
          reviewCount: sql<number>`COUNT(*)`,
          ratingSum: sql<number>`COALESCE(SUM(${productReviews.rating}), 0)`,
        })
        .from(productReviews)
        .where(
          and(eq(productReviews.productId, product.id), eq(productReviews.status, 'Published')),
        ),
    ]);

    const catalogBySku =
      rowComboItems.length > 0
        ? await loadComboCatalogBySku(c.env.DB, product, rowComboItems)
        : buildCatalogBySkuMap([toDomainProduct(product)]);

    const revCount = Number(reviewAggRows[0]?.reviewCount ?? 0);
    const revSum = Number(reviewAggRows[0]?.ratingSum ?? 0);
    const socialStats: ProductSocialStats = {
      soldCountReal: Number(soldAggRows[0]?.totalQuantity ?? 0),
      reviewCount: revCount,
      ratingAverage: roundRatingAverage(revSum, revCount),
    };

    return c.json(
      toProductDetailDto(product, rowImages, rowComboItems, catalogBySku, socialStats),
      200,
    );
  });

  // 3. POST /api/admin/products
  app.post('/api/admin/products', requireAdmin, async (c) => {
    const rawBody = await readJsonBody<Partial<UpsertAdminProductRequest>>(c);
    const validated = validateAndNormalizeProduct(rawBody);
    const db = createDb(c.env.DB);

    const [existingSku] = await db
      .select({ id: products.id })
      .from(products)
      .where(sql`upper(${products.sku}) = ${validated.sku}`)
      .limit(1);
    if (existingSku) {
      throw new DomainError({
        status: 409,
        errorCode: 'PRODUCT_SKU_CONFLICT',
        title: 'Trùng mã SKU',
        detail: `Mã SKU '${validated.sku}' đã tồn tại trong danh mục.`,
      });
    }

    const [existingSlug] = await db
      .select({ id: products.id })
      .from(products)
      .where(sql`lower(${products.slug}) = ${validated.slug}`)
      .limit(1);
    if (existingSlug) {
      throw new DomainError({
        status: 409,
        errorCode: 'PRODUCT_SLUG_CONFLICT',
        title: 'Trùng đường dẫn Slug',
        detail: `Slug '${validated.slug}' đã được sử dụng bởi một sản phẩm khác.`,
      });
    }

    const resolvedComboItems =
      validated.type === 'Combo' && Array.isArray(rawBody?.comboComponents)
        ? await resolveValidatedComboComponents(validated.sku, rawBody.comboComponents, c.env.DB)
        : null;

    const id = crypto.randomUUID();
    const utcNow = new Date().toISOString();
    const initialStock = validated.type === 'Combo' ? 0 : (validated.stockQuantity ?? 0);
    const lowStockThreshold =
      validated.lowStockThreshold ?? (validated.type === 'Combo' ? 5 : 10);
    const soldCountOffset = validated.soldCountOffset ?? 0;

    const usageNeedsJson = JSON.stringify(validated.usageNeeds);
    const suitableItemsJson = JSON.stringify(validated.suitableItems);
    const detailTabsJson = JSON.stringify(validated.detailTabs);

    const statements: D1PreparedStatement[] = [
      c.env.DB.prepare(
        `INSERT INTO products (
          id, sku, slug, name, type, usage_needs_json,
          dimensions_label, short_description, description, usage_guide, warranty_info,
          suitable_items_json, detail_tabs_json,
          price_vnd, is_sample_price, sale_status,
          stock_quantity, low_stock_threshold, sold_count_offset, display_order,
          created_at_utc, updated_at_utc
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        id,
        validated.sku,
        validated.slug,
        validated.name,
        validated.type,
        usageNeedsJson,
        validated.dimensionsLabel,
        validated.shortDescription,
        validated.description,
        validated.usageGuide,
        validated.warrantyInfo,
        suitableItemsJson,
        detailTabsJson,
        validated.priceVnd,
        validated.isSamplePrice ? 1 : 0,
        validated.saleStatus,
        initialStock,
        lowStockThreshold,
        soldCountOffset,
        validated.displayOrder,
        utcNow,
        utcNow,
      ),
    ];

    if (validated.type !== 'Combo' && initialStock > 0) {
      statements.push(
        c.env.DB.prepare(
          `INSERT INTO inventory_movements (
            id, product_id, product_sku, movement_type, quantity_delta,
            stock_before, stock_after, reference_code, note, created_by_source, created_at_utc
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          crypto.randomUUID(),
          id,
          validated.sku,
          'Import',
          initialStock,
          0,
          initialStock,
          'CREATE-SKU',
          'Tồn kho khởi tạo khi thêm SKU mới',
          getActorSource(c),
          utcNow,
        ),
      );
    }

    const insertedComboRows: ComboItemRow[] = [];
    if (resolvedComboItems && resolvedComboItems.length > 0) {
      for (let index = 0; index < resolvedComboItems.length; index++) {
        const item = resolvedComboItems[index];
        const sortOrder = index + 1;
        statements.push(
          c.env.DB.prepare(
            'INSERT INTO combo_items (combo_sku, component_sku, quantity, sort_order) VALUES (?, ?, ?, ?)',
          ).bind(validated.sku, item.componentSku, item.quantity, sortOrder),
        );
        insertedComboRows.push({
          comboSku: validated.sku,
          componentSku: item.componentSku,
          quantity: item.quantity,
          sortOrder,
        });
      }
    }

    try {
      await c.env.DB.batch(statements);
    } catch (err) {
      if (isSqliteUniqueConstraintError(err, 'sku')) {
        throw new DomainError({
          status: 409,
          errorCode: 'PRODUCT_SKU_CONFLICT',
          title: 'Trùng mã SKU',
          detail: `Mã SKU '${validated.sku}' đã tồn tại trong danh mục.`,
        });
      }
      if (isSqliteUniqueConstraintError(err, 'slug')) {
        throw new DomainError({
          status: 409,
          errorCode: 'PRODUCT_SLUG_CONFLICT',
          title: 'Trùng đường dẫn Slug',
          detail: `Slug '${validated.slug}' đã được sử dụng bởi một sản phẩm khác.`,
        });
      }
      throw err;
    }

    const createdRow: ProductRow = {
      id,
      sku: validated.sku,
      slug: validated.slug,
      name: validated.name,
      type: validated.type,
      usageNeedsJson,
      dimensionsLabel: validated.dimensionsLabel,
      shortDescription: validated.shortDescription,
      description: validated.description,
      usageGuide: validated.usageGuide,
      warrantyInfo: validated.warrantyInfo,
      suitableItemsJson,
      detailTabsJson,
      priceVnd: validated.priceVnd,
      isSamplePrice: validated.isSamplePrice,
      saleStatus: validated.saleStatus,
      stockQuantity: initialStock,
      lowStockThreshold,
      soldCountOffset,
      displayOrder: validated.displayOrder,
      createdAtUtc: utcNow,
      updatedAtUtc: utcNow,
    };

    const catalogBySku =
      createdRow.type === 'Combo'
        ? await loadComboCatalogBySku(c.env.DB, createdRow, insertedComboRows)
        : undefined;

    c.header('Location', `/api/admin/products/${id}`);
    return c.json(toProductSummaryDto(createdRow, [], insertedComboRows, catalogBySku), 201);
  });

  // 4. PUT /api/admin/products/:id
  app.put('/api/admin/products/:id', requireAdmin, async (c) => {
    const id = c.req.param('id').trim().toLowerCase();
    const rawBody = await readJsonBody<Partial<UpsertAdminProductRequest>>(c);
    const db = createDb(c.env.DB);

    const [existing] = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (!existing) {
      throw productNotFoundError(id);
    }

    const [existingImages, existingComboItems] = await Promise.all([
      db.select().from(productImages).where(eq(productImages.productId, existing.id)),
      db
        .select()
        .from(comboItems)
        .where(eq(comboItems.comboSku, existing.sku))
        .orderBy(asc(comboItems.sortOrder)),
    ]);

    const validated = validateAndNormalizeProduct(rawBody);

    if (existing.sku.toUpperCase() !== validated.sku.toUpperCase()) {
      throw new DomainError({
        status: 409,
        errorCode: 'PRODUCT_SKU_IMMUTABLE',
        title: 'Không thể đổi mã SKU',
        detail: `Mã SKU '${existing.sku}' là khóa định danh của sản phẩm và không thể thay đổi sau khi tạo.`,
      });
    }

    const [slugConflict] = await db
      .select({ id: products.id })
      .from(products)
      .where(sql`${products.id} <> ${existing.id} AND lower(${products.slug}) = ${validated.slug}`)
      .limit(1);
    if (slugConflict) {
      throw new DomainError({
        status: 409,
        errorCode: 'PRODUCT_SLUG_CONFLICT',
        title: 'Trùng đường dẫn Slug',
        detail: `Slug '${validated.slug}' đã được sử dụng bởi một sản phẩm khác.`,
      });
    }

    const resolvedComboItems =
      validated.type === 'Combo' && Array.isArray(rawBody?.comboComponents)
        ? await resolveValidatedComboComponents(existing.sku, rawBody.comboComponents, c.env.DB)
        : null;

    const utcNow = new Date().toISOString();
    const previousStock = existing.stockQuantity;
    const nextLowStockThreshold = validated.lowStockThreshold ?? existing.lowStockThreshold;
    const nextSoldCountOffset = validated.soldCountOffset ?? existing.soldCountOffset;

    const nextSuitableItemsJson =
      rawBody?.suitableItems !== undefined && rawBody?.suitableItems !== null
        ? JSON.stringify(validated.suitableItems)
        : existing.suitableItemsJson;

    const nextDetailTabsJson =
      rawBody?.detailTabs !== undefined && rawBody?.detailTabs !== null
        ? JSON.stringify(validated.detailTabs)
        : existing.detailTabsJson;

    const nextUsageNeedsJson = JSON.stringify(validated.usageNeeds);

    let nextStock = previousStock;
    const isExplicitPhysicalStockUpdate =
      validated.type !== 'Combo' && validated.stockQuantity !== null;
    if (validated.type === 'Combo') {
      nextStock = 0;
    } else if (validated.stockQuantity !== null) {
      nextStock = validated.stockQuantity;
    }

    const statements: D1PreparedStatement[] = [];

    if (isExplicitPhysicalStockUpdate) {
      // Log before UPDATE so p.stock_quantity reflects the true live stock_before inside the batch
      statements.push(
        c.env.DB.prepare(
          `INSERT INTO inventory_movements (
            id, product_id, product_sku, movement_type, quantity_delta,
            stock_before, stock_after, reference_code, note, created_by_source, created_at_utc
          )
          SELECT
            ?, p.id, p.sku, 'Adjustment', ? - p.stock_quantity,
            p.stock_quantity, ?, 'PRODUCT-EDIT', 'Điều chỉnh tồn kho từ trang cập nhật sản phẩm', ?, ?
          FROM products p
          WHERE p.id = ? AND p.stock_quantity <> ?`,
        ).bind(
          crypto.randomUUID(),
          nextStock,
          nextStock,
          getActorSource(c),
          utcNow,
          existing.id,
          nextStock,
        ),
      );
    }

    statements.push(
      c.env.DB.prepare(
        `UPDATE products SET
          slug = ?,
          name = ?,
          type = ?,
          usage_needs_json = ?,
          dimensions_label = ?,
          short_description = ?,
          description = ?,
          usage_guide = ?,
          warranty_info = ?,
          suitable_items_json = ?,
          detail_tabs_json = ?,
          price_vnd = ?,
          is_sample_price = ?,
          sale_status = ?,
          stock_quantity = ${isExplicitPhysicalStockUpdate || validated.type === 'Combo' ? '?' : 'stock_quantity'},
          low_stock_threshold = ?,
          sold_count_offset = ?,
          display_order = ?,
          updated_at_utc = ?
        WHERE id = ?`,
      ).bind(
        ...(isExplicitPhysicalStockUpdate || validated.type === 'Combo'
          ? [
              validated.slug,
              validated.name,
              validated.type,
              nextUsageNeedsJson,
              validated.dimensionsLabel,
              validated.shortDescription,
              validated.description,
              validated.usageGuide,
              validated.warrantyInfo,
              nextSuitableItemsJson,
              nextDetailTabsJson,
              validated.priceVnd,
              validated.isSamplePrice ? 1 : 0,
              validated.saleStatus,
              nextStock,
              nextLowStockThreshold,
              nextSoldCountOffset,
              validated.displayOrder,
              utcNow,
              existing.id,
            ]
          : [
              validated.slug,
              validated.name,
              validated.type,
              nextUsageNeedsJson,
              validated.dimensionsLabel,
              validated.shortDescription,
              validated.description,
              validated.usageGuide,
              validated.warrantyInfo,
              nextSuitableItemsJson,
              nextDetailTabsJson,
              validated.priceVnd,
              validated.isSamplePrice ? 1 : 0,
              validated.saleStatus,
              nextLowStockThreshold,
              nextSoldCountOffset,
              validated.displayOrder,
              utcNow,
              existing.id,
            ]),
      ),
    );

    let finalComboRows: ComboItemRow[] = existingComboItems;
    if (validated.type !== 'Combo') {
      if (existingComboItems.length > 0) {
        statements.push(
          c.env.DB.prepare('DELETE FROM combo_items WHERE combo_sku = ?').bind(existing.sku),
        );
      }
      finalComboRows = [];
    } else if (resolvedComboItems !== null) {
      statements.push(
        c.env.DB.prepare('DELETE FROM combo_items WHERE combo_sku = ?').bind(existing.sku),
      );
      finalComboRows = [];
      for (let index = 0; index < resolvedComboItems.length; index++) {
        const item = resolvedComboItems[index];
        const sortOrder = index + 1;
        statements.push(
          c.env.DB.prepare(
            'INSERT INTO combo_items (combo_sku, component_sku, quantity, sort_order) VALUES (?, ?, ?, ?)',
          ).bind(existing.sku, item.componentSku, item.quantity, sortOrder),
        );
        finalComboRows.push({
          comboSku: existing.sku,
          componentSku: item.componentSku,
          quantity: item.quantity,
          sortOrder,
        });
      }
    }

    try {
      await c.env.DB.batch(statements);
    } catch (err) {
      if (isSqliteUniqueConstraintError(err, 'slug')) {
        throw new DomainError({
          status: 409,
          errorCode: 'PRODUCT_SLUG_CONFLICT',
          title: 'Trùng đường dẫn Slug',
          detail: `Slug '${validated.slug}' đã được sử dụng bởi một sản phẩm khác.`,
        });
      }
      throw err;
    }

    const updatedRow: ProductRow = {
      ...existing,
      slug: validated.slug,
      name: validated.name,
      type: validated.type,
      usageNeedsJson: nextUsageNeedsJson,
      dimensionsLabel: validated.dimensionsLabel,
      shortDescription: validated.shortDescription,
      description: validated.description,
      usageGuide: validated.usageGuide,
      warrantyInfo: validated.warrantyInfo,
      suitableItemsJson: nextSuitableItemsJson,
      detailTabsJson: nextDetailTabsJson,
      priceVnd: validated.priceVnd,
      isSamplePrice: validated.isSamplePrice,
      saleStatus: validated.saleStatus,
      stockQuantity: nextStock,
      lowStockThreshold: nextLowStockThreshold,
      soldCountOffset: nextSoldCountOffset,
      displayOrder: validated.displayOrder,
      updatedAtUtc: utcNow,
    };

    const catalogBySku =
      updatedRow.type === 'Combo'
        ? await loadComboCatalogBySku(c.env.DB, updatedRow, finalComboRows)
        : undefined;

    return c.json(
      toProductSummaryDto(updatedRow, existingImages, finalComboRows, catalogBySku),
      200,
    );
  });

  // 5. DELETE /api/admin/products/:id
  app.delete('/api/admin/products/:id', requireAdmin, async (c) => {
    const id = c.req.param('id').trim().toLowerCase();
    const db = createDb(c.env.DB);

    const [product] = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (!product) {
      throw productNotFoundError(id);
    }

    const usedInCombo = await c.env.DB.prepare(
      'SELECT combo_sku FROM combo_items WHERE upper(component_sku) = upper(?) LIMIT 1',
    )
      .bind(product.sku)
      .first<{ combo_sku: string }>();

    if (usedInCombo) {
      throw new DomainError({
        status: 409,
        errorCode: 'PRODUCT_USED_IN_COMBO',
        title: 'Không thể xóa sản phẩm đang nằm trong combo',
        detail: `SKU '${product.sku}' đang là thành phần của ít nhất một combo. Hãy gỡ khỏi combo trước hoặc chuyển trạng thái Ngừng kinh doanh.`,
      });
    }

    const usedInOrders = await c.env.DB.prepare(
      'SELECT id FROM order_items WHERE upper(product_sku) = upper(?) LIMIT 1',
    )
      .bind(product.sku)
      .first<{ id: string }>();

    if (usedInOrders) {
      throw new DomainError({
        status: 409,
        errorCode: 'PRODUCT_USED_IN_ORDERS',
        title: 'Không thể xóa sản phẩm đã có đơn hàng',
        detail: `SKU '${product.sku}' đã phát sinh trong lịch sử đơn hàng. Hãy chuyển sang trạng thái Ngừng kinh doanh (Discontinued) để ẩn khỏi cửa hàng.`,
      });
    }

    const existingImages = await db
      .select({ imageUrl: productImages.imageUrl })
      .from(productImages)
      .where(eq(productImages.productId, product.id));

    try {
      await c.env.DB.batch([
        c.env.DB.prepare('DELETE FROM combo_items WHERE combo_sku = ?').bind(product.sku),
        c.env.DB.prepare('DELETE FROM products WHERE id = ?').bind(product.id),
      ]);
    } catch (err) {
      if (isSqliteForeignKeyConstraintError(err)) {
        throw new DomainError({
          status: 409,
          errorCode: 'PRODUCT_USED_IN_COMBO',
          title: 'Không thể xóa sản phẩm đang được tham chiếu',
          detail: `SKU '${product.sku}' đang được tham chiếu bởi combo hoặc bản ghi khác.`,
        });
      }
      throw err;
    }

    for (const img of existingImages) {
      await deleteUploadBestEffort(c, img.imageUrl);
    }

    return c.body(null, 204);
  });

  // 7. PATCH /api/admin/products/:id/pricing-status
  app.patch('/api/admin/products/:id/pricing-status', requireAdmin, async (c) => {
    const id = c.req.param('id').trim().toLowerCase();
    const raw = await readJsonBody<Partial<QuickUpdateProductPricingStatusRequest>>(c);

    if (
      !raw ||
      typeof raw !== 'object' ||
      typeof raw.saleStatus !== 'string' ||
      !PRODUCT_SALE_STATUS_SET.has(raw.saleStatus)
    ) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_PRODUCT_SALE_STATUS',
        title: 'Trạng thái bán không hợp lệ',
        detail: 'Trạng thái bán phải thuộc Available, OutOfStock, PendingPrice hoặc Discontinued.',
      });
    }
    const saleStatus = raw.saleStatus as ProductSaleStatus;

    let priceVnd: number | null = null;
    if (raw.priceVnd !== null && raw.priceVnd !== undefined) {
      if (typeof raw.priceVnd !== 'number' || !Number.isInteger(raw.priceVnd) || raw.priceVnd < 0) {
        throw new DomainError({
          status: 400,
          errorCode: 'INVALID_PRODUCT_PRICE',
          title: 'Giá bán không hợp lệ',
          detail: 'Giá bán (VND) phải là số nguyên không âm hoặc để trống khi chờ duyệt giá.',
        });
      }
      priceVnd = raw.priceVnd;
    }

    if (saleStatus === 'Available' && (priceVnd === null || priceVnd <= 0)) {
      throw new DomainError({
        status: 400,
        errorCode: 'AVAILABLE_PRODUCT_REQUIRES_PRICE',
        title: 'Thiếu giá bán để mở bán',
        detail: 'Sản phẩm ở trạng thái Đang mở bán (Available) cần có giá bán lớn hơn 0 VND.',
      });
    }

    const db = createDb(c.env.DB);
    const [existing] = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (!existing) {
      throw productNotFoundError(id);
    }

    const isSamplePrice = Boolean(raw.isSamplePrice);
    const utcNow = new Date().toISOString();

    await c.env.DB.prepare(
      'UPDATE products SET price_vnd = ?, is_sample_price = ?, sale_status = ?, updated_at_utc = ? WHERE id = ?',
    )
      .bind(priceVnd, isSamplePrice ? 1 : 0, saleStatus, utcNow, existing.id)
      .run();

    const updatedRow: ProductRow = {
      ...existing,
      priceVnd,
      isSamplePrice,
      saleStatus,
      updatedAtUtc: utcNow,
    };

    const [rowImages, rowComboItems] = await Promise.all([
      db.select().from(productImages).where(eq(productImages.productId, existing.id)),
      existing.type === 'Combo'
        ? db
            .select()
            .from(comboItems)
            .where(eq(comboItems.comboSku, existing.sku))
            .orderBy(asc(comboItems.sortOrder))
        : Promise.resolve<ComboItemRow[]>([]),
    ]);

    const catalogBySku =
      updatedRow.type === 'Combo'
        ? await loadComboCatalogBySku(c.env.DB, updatedRow, rowComboItems)
        : undefined;

    return c.json(toProductSummaryDto(updatedRow, rowImages, rowComboItems, catalogBySku), 200);
  });
}
