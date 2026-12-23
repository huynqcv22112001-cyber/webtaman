import type { Hono } from 'hono';
import {
  computeEffectiveStock,
  createDb,
  DomainError,
  isEffectivePurchasable,
  PRODUCT_TYPES,
  type ComboComponentDto,
  type ProductDetailDto,
  type ProductImageDto,
  type ProductListResponse,
  type ProductSummaryDto,
  type ProductType,
  type StoreAppEnv,
} from '@taman/core';
import {
  loadCatalogProducts,
  parseDetailTabs,
  parseSuitableItems,
  type LoadedCatalogProduct,
} from '../helpers.ts';

function parseProductTypeQuery(rawType: string | undefined): ProductType | null {
  if (rawType === undefined || rawType.trim() === '') {
    return null;
  }
  const normalized = rawType.trim().toLowerCase();
  const matched = PRODUCT_TYPES.find((t) => t.toLowerCase() === normalized);
  if (!matched) {
    throw new DomainError({
      status: 400,
      errorCode: 'INVALID_PRODUCT_TYPE',
      title: 'Loại sản phẩm không hợp lệ',
      detail: `Giá trị type '${rawType}' không hợp lệ. Các giá trị hỗ trợ: ${PRODUCT_TYPES.join(', ')}.`,
    });
  }
  return matched;
}

function mapOrderedImages(product: LoadedCatalogProduct): ProductImageDto[] {
  return [...product.images]
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.sortOrder - b.sortOrder)
    .map((img) => ({
      imageUrl: img.imageUrl,
      altText: img.altText,
      sortOrder: img.sortOrder,
      isPrimary: Boolean(img.isPrimary),
    }));
}

function mapComboComponents(product: LoadedCatalogProduct): ComboComponentDto[] {
  return [...product.comboComponents]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((comp) => ({
      sku: comp.componentSku,
      slug: comp.componentProduct?.slug ?? '',
      name: comp.componentProduct?.name ?? comp.componentSku,
      type: comp.componentProduct?.type ?? 'SingleBag',
      dimensionsLabel: comp.componentProduct?.dimensionsLabel ?? null,
      quantity: comp.quantity,
      sortOrder: comp.sortOrder,
      stockQuantity: comp.componentProduct?.stockQuantity ?? 0,
    }));
}

function toProductSummaryDto(
  product: LoadedCatalogProduct,
  catalogBySku: ReadonlyMap<string, LoadedCatalogProduct>,
): ProductSummaryDto {
  const orderedImages = mapOrderedImages(product);
  const primaryImage = orderedImages[0] ?? null;

  const effectiveStock = computeEffectiveStock(product, catalogBySku);
  const isPurchasable = isEffectivePurchasable(product, effectiveStock.availableStock);

  const summary: ProductSummaryDto = {
    id: product.id,
    sku: product.sku,
    slug: product.slug,
    name: product.name,
    type: product.type,
    usageNeeds: product.usageNeeds,
    dimensionsLabel: product.dimensionsLabel,
    shortDescription: product.shortDescription,
    priceVnd: product.priceVnd,
    isSamplePrice: product.isSamplePrice,
    saleStatus: product.saleStatus,
    isPurchasable,
    stockQuantity: effectiveStock.availableStock,
    displayOrder: product.displayOrder,
    soldCount: product.soldCount,
    ratingAverage: product.ratingAverage,
    reviewCount: product.reviewCount,
    primaryImage,
    suitableItems: parseSuitableItems(product.suitableItemsJson),
  };

  if (product.type === 'Combo') {
    summary.comboComponents = mapComboComponents(product);
  }

  return summary;
}

export function registerCatalogRoutes(app: Hono<StoreAppEnv>): void {
  app.get('/api/products', async (c) => {
    const productType = parseProductTypeQuery(c.req.query('type'));
    const rawNeed = c.req.query('need');

    const db = createDb(c.env.DB);
    const { allProducts, catalogBySku } = await loadCatalogProducts(db);

    let filtered = allProducts.filter((p) => p.saleStatus !== 'Discontinued');

    if (productType !== null) {
      filtered = filtered.filter((p) => p.type === productType);
    }

    if (rawNeed && rawNeed.trim().length > 0) {
      const normalizedNeed = rawNeed.trim().toLowerCase();
      filtered = filtered.filter((p) =>
        p.usageNeeds.some((n) => n.trim().toLowerCase() === normalizedNeed),
      );
    }

    const items = filtered.map((p) => toProductSummaryDto(p, catalogBySku));

    const response: ProductListResponse = {
      items,
      totalCount: items.length,
    };
    return c.json(response, 200);
  });

  app.get('/api/products/:slug', async (c) => {
    const rawSlug = c.req.param('slug') ?? '';
    const normalizedSlug = rawSlug.trim().toLowerCase();

    if (!normalizedSlug) {
      throw new DomainError({
        status: 404,
        errorCode: 'PRODUCT_NOT_FOUND',
        title: 'Không tìm thấy sản phẩm',
        detail: 'Đường dẫn sản phẩm không hợp lệ.',
      });
    }

    const db = createDb(c.env.DB);
    const { allProducts, catalogBySku } = await loadCatalogProducts(db);

    const product = allProducts.find(
      (p) => p.saleStatus !== 'Discontinued' && p.slug.trim().toLowerCase() === normalizedSlug,
    );

    if (!product) {
      throw new DomainError({
        status: 404,
        errorCode: 'PRODUCT_NOT_FOUND',
        title: 'Không tìm thấy sản phẩm',
        detail: `Không tìm thấy sản phẩm với đường dẫn '${rawSlug}'.`,
      });
    }

    const productNeeds = new Set(product.usageNeeds.map((n) => n.trim().toLowerCase()));

    const relatedProducts = allProducts
      .filter((p) => p.id !== product.id && p.saleStatus !== 'Discontinued')
      .sort((a, b) => {
        const sameTypeDiff = Number(b.type === product.type) - Number(a.type === product.type);
        if (sameTypeDiff !== 0) {
          return sameTypeDiff;
        }
        const aNeedOverlap = a.usageNeeds.filter((n) =>
          productNeeds.has(n.trim().toLowerCase()),
        ).length;
        const bNeedOverlap = b.usageNeeds.filter((n) =>
          productNeeds.has(n.trim().toLowerCase()),
        ).length;
        if (bNeedOverlap !== aNeedOverlap) {
          return bNeedOverlap - aNeedOverlap;
        }
        return a.displayOrder - b.displayOrder;
      })
      .slice(0, 4)
      .map((p) => toProductSummaryDto(p, catalogBySku));

    const orderedImages = mapOrderedImages(product);
    const orderedComboComponents = mapComboComponents(product);

    const effectiveStock = computeEffectiveStock(product, catalogBySku);
    const isPurchasable = isEffectivePurchasable(product, effectiveStock.availableStock);

    const detail: ProductDetailDto = {
      id: product.id,
      sku: product.sku,
      slug: product.slug,
      name: product.name,
      type: product.type,
      usageNeeds: product.usageNeeds,
      dimensionsLabel: product.dimensionsLabel,
      shortDescription: product.shortDescription,
      description: product.description,
      usageGuide: product.usageGuide,
      warrantyInfo: product.warrantyInfo,
      priceVnd: product.priceVnd,
      isSamplePrice: product.isSamplePrice,
      saleStatus: product.saleStatus,
      isPurchasable,
      stockQuantity: effectiveStock.availableStock,
      displayOrder: product.displayOrder,
      soldCount: product.soldCount,
      ratingAverage: product.ratingAverage,
      reviewCount: product.reviewCount,
      primaryImage: orderedImages[0] ?? null,
      images: orderedImages,
      comboComponents: orderedComboComponents,
      relatedProducts,
      suitableItems: parseSuitableItems(product.suitableItemsJson),
      detailTabs: parseDetailTabs(product.detailTabsJson),
    };

    return c.json(detail, 200);
  });
}
