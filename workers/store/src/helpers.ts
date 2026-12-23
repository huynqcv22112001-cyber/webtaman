import { and, eq, notInArray, sql } from 'drizzle-orm';
import type { Context } from 'hono';
import {
  comboItems,
  computeTotalSoldCount,
  NON_SOLD_ORDER_STATUSES,
  orderItems,
  orders,
  productImages,
  productReviews,
  products,
  roundRatingAverage,
  STOREFRONT_SETTING_DEFAULT_ID,
  storefrontSettings,
  type DomainComboComponent,
  type DomainProduct,
  type InfoPageSectionData,
  type ProductDetailTabDto,
  type ProductImageRow,
  type ProductRow,
  type ProductSuitableItemDto,
  type StoreAppEnv,
  type StoreDb,
  type StorefrontContentDocument,
  type WholesaleGroupData,
} from '@taman/core';
import { createDefaultStorefrontContent, SEED_TIMESTAMP_UTC } from '@taman/core/seed';

export interface LoadedComboComponent extends DomainComboComponent {
  comboSku: string;
  componentSku: string;
  quantity: number;
  sortOrder: number;
  componentProduct: LoadedCatalogProduct | null;
}

export interface LoadedCatalogProduct extends DomainProduct {
  id: string;
  sku: string;
  slug: string;
  name: string;
  usageNeeds: string[];
  dimensionsLabel: string | null;
  shortDescription: string | null;
  description: string | null;
  usageGuide: string | null;
  warrantyInfo: string | null;
  suitableItemsJson: string;
  detailTabsJson: string;
  lowStockThreshold: number;
  soldCountOffset: number;
  soldCountReal: number;
  soldCount: number;
  ratingAverage: number;
  reviewCount: number;
  displayOrder: number;
  createdAtUtc: string;
  updatedAtUtc: string;
  images: ProductImageRow[];
  comboComponents: LoadedComboComponent[];
}

export function parseJsonOrDefault<T>(json: string | null | undefined, fallback: () => T): T {
  if (!json || !json.trim()) {
    return fallback();
  }
  try {
    const parsed = JSON.parse(json) as T | null | undefined;
    return parsed !== null && parsed !== undefined ? parsed : fallback();
  } catch {
    return fallback();
  }
}

export function parseStringArray(json: string | null | undefined): string[] {
  const parsed = parseJsonOrDefault<unknown>(json, () => []);
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed.filter((item): item is string => typeof item === 'string');
}

export function parseSuitableItems(json: string | null | undefined): ProductSuitableItemDto[] {
  const parsed = parseJsonOrDefault<unknown>(json, () => []);
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed.filter(
    (item): item is ProductSuitableItemDto =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as ProductSuitableItemDto).icon === 'string' &&
      typeof (item as ProductSuitableItemDto).label === 'string',
  );
}

export function parseDetailTabs(json: string | null | undefined): ProductDetailTabDto[] {
  const parsed = parseJsonOrDefault<unknown>(json, () => []);
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed.filter(
    (item): item is ProductDetailTabDto =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as ProductDetailTabDto).id === 'string' &&
      typeof (item as ProductDetailTabDto).title === 'string' &&
      typeof (item as ProductDetailTabDto).content === 'string',
  );
}

export function parseInfoSections(json: string | null | undefined): InfoPageSectionData[] {
  const parsed = parseJsonOrDefault<unknown>(json, () => []);
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed.filter(
    (item): item is InfoPageSectionData =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as InfoPageSectionData).id === 'string' &&
      typeof (item as InfoPageSectionData).heading === 'string',
  );
}

export function parseWholesaleGroups(json: string | null | undefined): WholesaleGroupData[] {
  const parsed = parseJsonOrDefault<unknown>(json, () => []);
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed.filter(
    (item): item is WholesaleGroupData =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as WholesaleGroupData).id === 'string' &&
      typeof (item as WholesaleGroupData).label === 'string',
  );
}

export async function loadCatalogProducts(db: StoreDb): Promise<{
  allProducts: LoadedCatalogProduct[];
  catalogBySku: Map<string, LoadedCatalogProduct>;
}> {
  const [productRows, imageRows, comboRows, soldAggRows, reviewAggRows] = await Promise.all([
    db.select().from(products),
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
  for (const img of imageRows) {
    let list = imagesByProductId.get(img.productId);
    if (!list) {
      list = [];
      imagesByProductId.set(img.productId, list);
    }
    list.push(img);
  }

  const loadedProducts: LoadedCatalogProduct[] = productRows.map((row: ProductRow) => {
    const soldCountOffset = Number(row.soldCountOffset ?? 0);
    const soldCountReal = soldRealBySku.get(row.sku.trim().toUpperCase()) ?? 0;
    const reviewStats = reviewStatsByProductId.get(row.id) ?? {
      reviewCount: 0,
      ratingAverage: 0,
    };

    return {
      id: row.id,
      sku: row.sku,
      slug: row.slug,
      name: row.name,
      type: row.type,
      usageNeeds: parseStringArray(row.usageNeedsJson),
      dimensionsLabel: row.dimensionsLabel ?? null,
      shortDescription: row.shortDescription ?? null,
      description: row.description ?? null,
      usageGuide: row.usageGuide ?? null,
      warrantyInfo: row.warrantyInfo ?? null,
      suitableItemsJson: row.suitableItemsJson,
      detailTabsJson: row.detailTabsJson,
      priceVnd: row.priceVnd ?? null,
      isSamplePrice: Boolean(row.isSamplePrice),
      saleStatus: row.saleStatus,
      stockQuantity: row.stockQuantity,
      lowStockThreshold: row.lowStockThreshold,
      soldCountOffset,
      soldCountReal,
      soldCount: computeTotalSoldCount(soldCountOffset, soldCountReal),
      ratingAverage: reviewStats.ratingAverage,
      reviewCount: reviewStats.reviewCount,
      displayOrder: row.displayOrder,
      createdAtUtc: row.createdAtUtc,
      updatedAtUtc: row.updatedAtUtc,
      images: imagesByProductId.get(row.id) ?? [],
      comboComponents: [],
    };
  });

  loadedProducts.sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));

  const catalogBySku = new Map<string, LoadedCatalogProduct>();
  for (const product of loadedProducts) {
    catalogBySku.set(product.sku.trim().toUpperCase(), product);
  }

  for (const comboRow of comboRows) {
    const comboProduct = catalogBySku.get(comboRow.comboSku.trim().toUpperCase());
    if (!comboProduct) {
      continue;
    }
    const componentProduct = catalogBySku.get(comboRow.componentSku.trim().toUpperCase()) ?? null;
    comboProduct.comboComponents.push({
      comboSku: comboRow.comboSku,
      componentSku: comboRow.componentSku,
      quantity: comboRow.quantity,
      sortOrder: comboRow.sortOrder,
      componentProduct,
    });
  }

  for (const product of loadedProducts) {
    if (product.comboComponents.length > 1) {
      product.comboComponents.sort((a, b) => a.sortOrder - b.sortOrder);
    }
  }

  return { allProducts: loadedProducts, catalogBySku };
}

export async function loadLiveStorefrontContent(db: StoreDb): Promise<{
  content: StorefrontContentDocument;
  updatedAtUtc: string;
}> {
  const rows = await db
    .select()
    .from(storefrontSettings)
    .where(eq(storefrontSettings.id, STOREFRONT_SETTING_DEFAULT_ID))
    .limit(1);

  const row = rows[0];
  if (!row) {
    return {
      content: createDefaultStorefrontContent(),
      updatedAtUtc: SEED_TIMESTAMP_UTC,
    };
  }

  const content = parseJsonOrDefault<StorefrontContentDocument>(
    row.contentJson,
    createDefaultStorefrontContent,
  );

  return {
    content,
    updatedAtUtc: row.updatedAtUtc || SEED_TIMESTAMP_UTC,
  };
}

export async function tryLoadLiveStorefrontContentForGiftRule(
  db: StoreDb,
): Promise<StorefrontContentDocument | null> {
  try {
    const rows = await db
      .select()
      .from(storefrontSettings)
      .where(eq(storefrontSettings.id, STOREFRONT_SETTING_DEFAULT_ID))
      .limit(1);

    const row = rows[0];
    if (!row) {
      return null;
    }

    return parseJsonOrDefault<StorefrontContentDocument>(
      row.contentJson,
      createDefaultStorefrontContent,
    );
  } catch {
    return null;
  }
}

function hasWaitUntil(value: unknown): value is ExecutionContext {
  return (
    typeof value === 'object' &&
    value !== null &&
    'waitUntil' in value &&
    typeof (value as { waitUntil?: unknown }).waitUntil === 'function'
  );
}

export function getExecutionContextOrUndefined(
  c: Context<StoreAppEnv>,
): ExecutionContext | undefined {
  try {
    const candidate: unknown = c.executionCtx;
    return hasWaitUntil(candidate) ? candidate : undefined;
  } catch {
    return undefined;
  }
}

export function scheduleBackgroundTask(c: Context<StoreAppEnv>, promise: Promise<unknown>): void {
  const executionCtx = getExecutionContextOrUndefined(c);
  if (executionCtx) {
    executionCtx.waitUntil(promise);
    return;
  }

  void promise.catch((err) => {
    console.warn(
      JSON.stringify({
        level: 'warn',
        message: 'background_task_unhandled_error',
        error: err instanceof Error ? err.message : String(err),
      }),
    );
  });
}
