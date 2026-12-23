import type {
  OrderItemLineType,
  QuoteItemInput,
  ShippingAddressInput,
  StorefrontContentDocument,
} from '../contracts/index.ts';
import { DomainError } from '../http/index.ts';
import {
  assertSufficientPhysicalStock,
  computeEffectiveStock,
  expandPhysicalDemand,
  lookupProductBySku,
  type CatalogBySku,
  type DomainProduct,
} from './inventoryStock.ts';
import { assertSafeInteger } from './phoneAndCodes.ts';

export type PricingRequestItem = QuoteItemInput;

export interface ShippingDestination {
  provinceCode?: string | null;
  districtCode?: string | null;
  wardCode?: string | null;
}

export interface PricingLineItem {
  sku: string;
  productName: string;
  unitPriceVnd: number;
  quantity: number;
  lineType: OrderItemLineType;
  lineTotalVnd: number;
  isSamplePrice: boolean;
  availableStock: number;
}

export interface GiftRuleParameters {
  singleBagThreshold: number;
  giftProductSku: string;
  allowMultipleGifts: boolean;
}

export interface ShippingFeeOptions {
  flatFeeVnd: number;
  isSampleFee: boolean;
}

export interface ShippingFeeCalculationResult {
  feeVnd: number | null;
  isSampleFee: boolean;
}

export interface GiftEvaluationResult {
  giftLines: PricingLineItem[];
  qualifyingSingleBagCount: number;
  giftThresholdSingleBags: number;
}

export interface PricingCalculationResult {
  purchaseLines: PricingLineItem[];
  giftLines: PricingLineItem[];
  qualifyingSingleBagCount: number;
  giftThresholdSingleBags: number;
  subtotalVnd: number;
  shippingFeeVnd: number | null;
  totalVnd: number | null;
  isShippingFeeSample: boolean;
}

export interface OrderPricingOptions {
  giftRule?: Partial<GiftRuleParameters>;
  shipping?: Partial<ShippingFeeOptions>;
  /** Optional live CMS content; overrides gift threshold/SKU matching C# DatabaseGiftPolicy. */
  storefrontContent?: StorefrontContentDocument | null;
}

export const DEFAULT_GIFT_RULE_PARAMETERS: Readonly<GiftRuleParameters> = {
  singleBagThreshold: 6,
  giftProductSku: 'PUMP-HAND',
  allowMultipleGifts: false,
};

export const DEFAULT_SHIPPING_FEE_OPTIONS: Readonly<ShippingFeeOptions> = {
  flatFeeVnd: 30_000,
  isSampleFee: true,
};

export function isShippingDestinationComplete(
  destination: ShippingDestination | null | undefined,
): boolean {
  return Boolean(
    destination &&
      destination.provinceCode?.trim() &&
      destination.districtCode?.trim() &&
      destination.wardCode?.trim(),
  );
}

/**
 * Extracts a ShippingDestination from a partial ShippingAddressInput,
 * falling back from `*Code` to `*Name` matching C# `CheckoutEndpoints.BuildShippingDestination`.
 */
export function buildShippingDestination(
  address: Partial<ShippingAddressInput> | null | undefined,
): ShippingDestination | null {
  if (!address) {
    return null;
  }

  const province = address.provinceCode?.trim() || address.provinceName?.trim() || null;
  const district = address.districtCode?.trim() || address.districtName?.trim() || null;
  const ward = address.wardCode?.trim() || address.wardName?.trim() || null;

  return {
    provinceCode: province,
    districtCode: district,
    wardCode: ward,
  };
}

/**
 * Resolves live gift rule parameters from CMS `StorefrontContentDocument` with fallback defaults,
 * matching C# `DatabaseGiftPolicy`.
 */
export function resolveGiftRuleParameters(
  storefrontContent?: StorefrontContentDocument | null,
  fallback?: Partial<GiftRuleParameters>,
): GiftRuleParameters {
  let singleBagThreshold =
    fallback?.singleBagThreshold ?? DEFAULT_GIFT_RULE_PARAMETERS.singleBagThreshold;
  let giftProductSku = (fallback?.giftProductSku ?? DEFAULT_GIFT_RULE_PARAMETERS.giftProductSku)
    .trim()
    .toUpperCase();
  const allowMultipleGifts =
    fallback?.allowMultipleGifts ?? DEFAULT_GIFT_RULE_PARAMETERS.allowMultipleGifts;

  const section = storefrontContent?.home?.singleBagSection;
  if (section) {
    if (
      typeof section.giftThresholdSingleBags === 'number' &&
      Number.isInteger(section.giftThresholdSingleBags) &&
      section.giftThresholdSingleBags >= 0
    ) {
      singleBagThreshold = section.giftThresholdSingleBags;
    }
    if (section.giftProductSku?.trim()) {
      giftProductSku = section.giftProductSku.trim().toUpperCase();
    }
  }

  return {
    singleBagThreshold,
    giftProductSku,
    allowMultipleGifts,
  };
}

/**
 * Calculates shipping fee matching C# `DefaultShippingFeeCalculator`.
 * Returns `feeVnd: null` when destination is missing or incomplete (province + district + ward required).
 */
export function calculateShippingFee(
  destination: ShippingDestination | null | undefined,
  _subtotalVnd: number,
  options?: Partial<ShippingFeeOptions>,
): ShippingFeeCalculationResult {
  const flatFeeVnd = options?.flatFeeVnd ?? DEFAULT_SHIPPING_FEE_OPTIONS.flatFeeVnd;
  const isSampleFee = options?.isSampleFee ?? DEFAULT_SHIPPING_FEE_OPTIONS.isSampleFee;

  if (!isShippingDestinationComplete(destination)) {
    return { feeVnd: null, isSampleFee };
  }

  return { feeVnd: flatFeeVnd, isSampleFee };
}

/**
 * Evaluates the standalone SingleBag gift policy matching C# `SingleBagPumpGiftPolicy`.
 * - ONLY standalone `SingleBag` lines count toward the threshold (bags inside `Combo` NEVER count).
 * - Checks remaining physical stock of the gift SKU AFTER deducting purchased demand (including combos).
 * - Never throws if gift SKU is unavailable/exhausted; simply omits gift line.
 */
export function evaluateGiftPolicy<T extends DomainProduct>(
  purchaseItems: readonly { product: T; quantity: number }[],
  catalogBySku: CatalogBySku<T>,
  parameters: Partial<GiftRuleParameters> = {},
): GiftEvaluationResult {
  const singleBagThreshold =
    parameters.singleBagThreshold ?? DEFAULT_GIFT_RULE_PARAMETERS.singleBagThreshold;
  const giftProductSku =
    parameters.giftProductSku ?? DEFAULT_GIFT_RULE_PARAMETERS.giftProductSku;
  const allowMultipleGifts =
    parameters.allowMultipleGifts ?? DEFAULT_GIFT_RULE_PARAMETERS.allowMultipleGifts;

  const qualifyingSingleBagCount = purchaseItems
    .filter((item) => item.product.type === 'SingleBag')
    .reduce((sum, item) => sum + item.quantity, 0);

  if (singleBagThreshold <= 0 || qualifyingSingleBagCount < singleBagThreshold) {
    return {
      giftLines: [],
      qualifyingSingleBagCount,
      giftThresholdSingleBags: singleBagThreshold,
    };
  }

  const giftQuantity = allowMultipleGifts
    ? Math.floor(qualifyingSingleBagCount / singleBagThreshold)
    : 1;

  if (giftQuantity <= 0) {
    return {
      giftLines: [],
      qualifyingSingleBagCount,
      giftThresholdSingleBags: singleBagThreshold,
    };
  }

  const giftProduct = lookupProductBySku(catalogBySku, giftProductSku);
  if (!giftProduct) {
    return {
      giftLines: [],
      qualifyingSingleBagCount,
      giftThresholdSingleBags: singleBagThreshold,
    };
  }

  if (
    giftProduct.saleStatus === 'OutOfStock' ||
    giftProduct.saleStatus === 'Discontinued' ||
    giftProduct.stockQuantity <= 0
  ) {
    return {
      giftLines: [],
      qualifyingSingleBagCount,
      giftThresholdSingleBags: singleBagThreshold,
    };
  }

  const physicalDemand = expandPhysicalDemand(
    purchaseItems.map((i) => ({
      product: i.product,
      quantity: i.quantity,
      lineType: 'Purchase' as const,
    })),
    catalogBySku,
  );
  const alreadyUsedGiftSkuQty =
    physicalDemand.get(giftProduct.sku.trim().toUpperCase())?.totalRequiredQuantity ?? 0;
  const availableForGift = giftProduct.stockQuantity - alreadyUsedGiftSkuQty;

  if (availableForGift <= 0) {
    return {
      giftLines: [],
      qualifyingSingleBagCount,
      giftThresholdSingleBags: singleBagThreshold,
    };
  }

  const effectiveGiftQuantity = Math.min(giftQuantity, availableForGift);

  return {
    giftLines: [
      {
        sku: giftProduct.sku,
        productName: giftProduct.name,
        unitPriceVnd: 0,
        quantity: effectiveGiftQuantity,
        lineType: 'Gift',
        lineTotalVnd: 0,
        isSamplePrice: false,
        availableStock: giftProduct.stockQuantity,
      },
    ],
    qualifyingSingleBagCount,
    giftThresholdSingleBags: singleBagThreshold,
  };
}

/**
 * Full server-side order pricing calculation matching C# `OrderPricingService.Calculate`.
 */
export function calculateOrderPricing<T extends DomainProduct>(
  requestedItems: readonly PricingRequestItem[],
  catalogBySku: CatalogBySku<T>,
  destination: ShippingDestination | null | undefined,
  options?: OrderPricingOptions,
): PricingCalculationResult {
  if (requestedItems.length === 0) {
    throw new DomainError({
      status: 400,
      errorCode: 'CART_EMPTY',
      title: 'Giỏ hàng đang trống',
      detail: 'Vui lòng chọn ít nhất một sản phẩm để tính giá hoặc đặt hàng.',
    });
  }

  // Merge duplicate SKU requests deterministically (case-insensitive), preserving first-seen order.
  const mergedMap = new Map<string, number>();
  for (const raw of requestedItems) {
    const normalizedSku = (raw.sku ?? '').trim().toUpperCase();
    if (!Number.isInteger(raw.quantity) || raw.quantity <= 0) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_QUANTITY',
        title: 'Số lượng không hợp lệ',
        detail: `Số lượng sản phẩm '${normalizedSku}' phải lớn hơn 0.`,
      });
    }
    const prev = mergedMap.get(normalizedSku) ?? 0;
    mergedMap.set(normalizedSku, assertSafeInteger(prev + raw.quantity, 'Số lượng sản phẩm'));
  }

  const resolvedPurchases: { product: T; quantity: number }[] = [];
  const purchaseLines: PricingLineItem[] = [];

  for (const [sku, quantity] of mergedMap.entries()) {
    if (quantity <= 0) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_QUANTITY',
        title: 'Số lượng không hợp lệ',
        detail: `Số lượng sản phẩm '${sku}' phải lớn hơn 0.`,
      });
    }

    const product = lookupProductBySku(catalogBySku, sku);
    if (!product) {
      throw new DomainError({
        status: 400,
        errorCode: 'PRODUCT_NOT_FOUND',
        title: 'Không tìm thấy sản phẩm',
        detail: `Mã sản phẩm '${sku}' không tồn tại trong danh mục.`,
      });
    }

    if (product.saleStatus === 'Discontinued') {
      throw new DomainError({
        status: 409,
        errorCode: 'PRODUCT_DISCONTINUED',
        title: 'Sản phẩm ngừng bán',
        detail: `Sản phẩm '${product.name}' hiện đã ngừng kinh doanh.`,
      });
    }

    if (product.saleStatus === 'PendingPrice' || product.priceVnd === null || product.priceVnd <= 0) {
      throw new DomainError({
        status: 409,
        errorCode: 'PRODUCT_PRICE_UNAVAILABLE',
        title: 'Sản phẩm chưa có giá bán',
        detail: `Sản phẩm '${product.name}' chưa có giá duyệt nên chưa thể đặt mua.`,
      });
    }

    const effectiveStock = computeEffectiveStock(product, catalogBySku);

    if (product.saleStatus === 'OutOfStock' || effectiveStock.availableStock <= 0) {
      const detail =
        product.type === 'Combo' && effectiveStock.limitingComponentName?.trim()
          ? `Combo '${product.name}' hiện tạm hết hàng vì linh kiện '${effectiveStock.limitingComponentName}' không đủ tồn kho.`
          : `Sản phẩm '${product.name}' hiện đang tạm hết hàng trong kho.`;

      throw new DomainError({
        status: 409,
        errorCode: 'PRODUCT_OUT_OF_STOCK',
        title: 'Sản phẩm tạm hết hàng',
        detail,
        extensions: {
          sku: product.sku,
          availableStock: 0,
          requestedQuantity: quantity,
        },
      });
    }

    if (quantity > effectiveStock.availableStock) {
      const detail =
        product.type === 'Combo'
          ? `Combo '${product.name}' hiện chỉ còn đủ linh kiện ghép tối đa ${effectiveStock.availableStock} bộ (bạn đang chọn ${quantity}).`
          : `Sản phẩm '${product.name}' hiện chỉ còn ${effectiveStock.availableStock} sản phẩm trong kho (bạn đang chọn ${quantity}).`;

      throw new DomainError({
        status: 409,
        errorCode: 'INSUFFICIENT_STOCK',
        title: 'Số lượng vượt quá tồn kho',
        detail,
        extensions: {
          sku: product.sku,
          availableStock: effectiveStock.availableStock,
          requestedQuantity: quantity,
        },
      });
    }

    const unitPriceVnd = assertSafeInteger(product.priceVnd, 'Đơn giá sản phẩm');
    const lineTotalVnd = assertSafeInteger(unitPriceVnd * quantity, 'Thành tiền dòng sản phẩm');

    resolvedPurchases.push({ product, quantity });
    purchaseLines.push({
      sku: product.sku,
      productName: product.name,
      unitPriceVnd,
      quantity,
      lineType: 'Purchase',
      lineTotalVnd,
      isSamplePrice: product.isSamplePrice,
      availableStock: effectiveStock.availableStock,
    });
  }

  // Cross-SKU validation: combined demand across standalone items and combo components must fit physical stock.
  const combinedPhysicalDemand = expandPhysicalDemand(
    resolvedPurchases.map((p) => ({
      product: p.product,
      quantity: p.quantity,
      lineType: 'Purchase' as const,
    })),
    catalogBySku,
  );
  assertSufficientPhysicalStock(combinedPhysicalDemand);

  const giftParams = resolveGiftRuleParameters(options?.storefrontContent, options?.giftRule);
  const giftResult = evaluateGiftPolicy(resolvedPurchases, catalogBySku, giftParams);

  let subtotalVnd = 0;
  for (const line of purchaseLines) {
    subtotalVnd = assertSafeInteger(subtotalVnd + line.lineTotalVnd, 'Tạm tính đơn hàng');
  }

  const shippingResult = calculateShippingFee(destination, subtotalVnd, options?.shipping);
  const totalVnd =
    shippingResult.feeVnd !== null
      ? assertSafeInteger(subtotalVnd + shippingResult.feeVnd, 'Tổng tiền đơn hàng')
      : null;

  return {
    purchaseLines,
    giftLines: giftResult.giftLines,
    qualifyingSingleBagCount: giftResult.qualifyingSingleBagCount,
    giftThresholdSingleBags: giftResult.giftThresholdSingleBags,
    subtotalVnd,
    shippingFeeVnd: shippingResult.feeVnd,
    totalVnd,
    isShippingFeeSample: shippingResult.isSampleFee,
  };
}
