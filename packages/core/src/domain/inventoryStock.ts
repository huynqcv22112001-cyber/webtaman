import type {
  OrderItemLineType,
  ProductSaleStatus,
  ProductType,
  StockState,
} from '../contracts/index.ts';
import { DomainError } from '../http/index.ts';
import { assertSafeInteger } from './phoneAndCodes.ts';

export interface DomainComboComponent {
  comboSku?: string;
  componentSku: string;
  quantity: number;
  sortOrder: number;
  componentProduct?: DomainProduct | null;
}

export interface DomainProduct {
  id?: string;
  sku: string;
  slug: string;
  name: string;
  type: ProductType;
  dimensionsLabel?: string | null;
  priceVnd: number | null;
  isSamplePrice: boolean;
  saleStatus: ProductSaleStatus;
  stockQuantity: number;
  lowStockThreshold?: number;
  comboComponents?: readonly DomainComboComponent[];
}

export type CatalogBySku<T extends DomainProduct = DomainProduct> =
  | ReadonlyMap<string, T>
  | Readonly<Record<string, T>>;

export interface ComboComponentStockBreakdown {
  componentProductId: string | null;
  componentSku: string;
  componentName: string;
  componentSlug: string;
  componentType: ProductType;
  dimensionsLabel: string | null;
  requiredPerCombo: number;
  componentStockQuantity: number;
  maxCombosFromComponent: number;
  isBottleneck: boolean;
}

export interface EffectiveStockResult {
  availableStock: number;
  isDerivedFromComponents: boolean;
  componentBreakdown: ComboComponentStockBreakdown[];
  limitingComponentSku: string | null;
  limitingComponentName: string | null;
  limitingComponentProductId: string | null;
  /** Alias for limitingComponentSku used in inventory screens. */
  bottleneckComponentSku: string | null;
}

export interface PhysicalDemandSource {
  sourceSku: string;
  sourceName: string;
  sourceQuantity: number;
  physicalQuantity: number;
  lineType: OrderItemLineType;
}

export interface PhysicalStockDemand<T extends DomainProduct = DomainProduct> {
  physicalProduct: T;
  totalRequiredQuantity: number;
  sources: PhysicalDemandSource[];
}

export interface PhysicalDemandLineInput<T extends DomainProduct = DomainProduct> {
  product: T;
  quantity: number;
  lineType: OrderItemLineType;
}

/**
 * Builds a normalized uppercase-SKU Map from an iterable of products.
 */
export function buildCatalogBySkuMap<T extends { sku: string }>(
  products: Iterable<T>,
): Map<string, T> {
  const map = new Map<string, T>();
  for (const product of products) {
    map.set(product.sku.trim().toUpperCase(), product);
  }
  return map;
}

/**
 * Case-insensitive SKU lookup supporting both `Map` and plain `Record` catalogs.
 */
export function lookupProductBySku<T extends DomainProduct>(
  catalogBySku: CatalogBySku<T>,
  sku: string,
): T | undefined {
  const trimmed = sku.trim();
  if (!trimmed) {
    return undefined;
  }

  const upper = trimmed.toUpperCase();

  if (catalogBySku instanceof Map) {
    const direct = catalogBySku.get(trimmed) ?? catalogBySku.get(upper);
    if (direct) {
      return direct;
    }
    for (const [key, value] of catalogBySku.entries()) {
      if (key.trim().toUpperCase() === upper) {
        return value;
      }
    }
    return undefined;
  }

  const record = catalogBySku as Readonly<Record<string, T>>;
  if (Object.prototype.hasOwnProperty.call(record, trimmed)) {
    return record[trimmed];
  }
  if (Object.prototype.hasOwnProperty.call(record, upper)) {
    return record[upper];
  }
  for (const key of Object.keys(record)) {
    if (key.trim().toUpperCase() === upper) {
      return record[key];
    }
  }
  return undefined;
}

/**
 * Only non-Combo SKUs (SingleBag, Pump, Accessory) hold physical warehouse stock.
 */
export function isPhysicalInventorySku(type: ProductType): boolean {
  return type !== 'Combo';
}

/**
 * Computes Admin Inventory stock state label from available stock and low-stock threshold.
 */
export function computeStockState(stockQuantity: number, lowStockThreshold: number): StockState {
  if (stockQuantity <= 0) {
    return 'OutOfStock';
  }
  if (stockQuantity <= lowStockThreshold) {
    return 'LowStock';
  }
  return 'InStock';
}

/**
 * Computes effective available stock for a product.
 * - Non-Combo SKUs return `Math.max(0, product.stockQuantity)`.
 * - Combo SKUs derive availability dynamically as `min(floor(comp.stockQuantity / bom.quantity))`,
 *   returning `0` if BOM is empty, a component is missing, or any component is `Discontinued`.
 */
export function computeEffectiveStock<T extends DomainProduct>(
  product: T,
  catalogBySku: CatalogBySku<T>,
): EffectiveStockResult {
  if (product.type !== 'Combo') {
    return {
      availableStock: Math.max(0, product.stockQuantity),
      isDerivedFromComponents: false,
      componentBreakdown: [],
      limitingComponentSku: null,
      limitingComponentName: null,
      limitingComponentProductId: null,
      bottleneckComponentSku: null,
    };
  }

  const orderedComponents = [...(product.comboComponents ?? [])].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );

  if (orderedComponents.length === 0) {
    return {
      availableStock: 0,
      isDerivedFromComponents: true,
      componentBreakdown: [],
      limitingComponentSku: null,
      limitingComponentName: null,
      limitingComponentProductId: null,
      bottleneckComponentSku: null,
    };
  }

  interface RawBreakdownItem {
    productId: string | null;
    sku: string;
    name: string;
    slug: string;
    type: ProductType;
    dimensions: string | null;
    requiredQty: number;
    componentStock: number;
    maxCombos: number;
  }

  const rawItems: RawBreakdownItem[] = [];
  let minCombos = Number.MAX_SAFE_INTEGER;

  for (const comp of orderedComponents) {
    const componentProduct =
      lookupProductBySku(catalogBySku, comp.componentSku) ?? (comp.componentProduct as T | undefined) ?? null;

    const isDiscontinued = !componentProduct || componentProduct.saleStatus === 'Discontinued';
    const componentStock = isDiscontinued ? 0 : Math.max(0, componentProduct.stockQuantity);
    const maxCombos = comp.quantity > 0 ? Math.floor(componentStock / comp.quantity) : 0;

    if (maxCombos < minCombos) {
      minCombos = maxCombos;
    }

    rawItems.push({
      productId: componentProduct?.id ?? null,
      sku: componentProduct?.sku ?? comp.componentSku,
      name: componentProduct?.name ?? comp.componentSku,
      slug: componentProduct?.slug ?? '',
      type: componentProduct?.type ?? 'SingleBag',
      dimensions: componentProduct?.dimensionsLabel ?? null,
      requiredQty: comp.quantity,
      componentStock,
      maxCombos,
    });
  }

  if (minCombos === Number.MAX_SAFE_INTEGER) {
    minCombos = 0;
  }

  const breakdown: ComboComponentStockBreakdown[] = rawItems.map((item) => ({
    componentProductId: item.productId,
    componentSku: item.sku,
    componentName: item.name,
    componentSlug: item.slug,
    componentType: item.type,
    dimensionsLabel: item.dimensions,
    requiredPerCombo: item.requiredQty,
    componentStockQuantity: item.componentStock,
    maxCombosFromComponent: item.maxCombos,
    isBottleneck: item.maxCombos === minCombos,
  }));

  const firstLimiting = breakdown.find((b) => b.isBottleneck) ?? null;

  return {
    availableStock: minCombos,
    isDerivedFromComponents: true,
    componentBreakdown: breakdown,
    limitingComponentSku: firstLimiting?.componentSku ?? null,
    limitingComponentName: firstLimiting?.componentName ?? null,
    limitingComponentProductId: firstLimiting?.componentProductId ?? null,
    bottleneckComponentSku: firstLimiting?.componentSku ?? null,
  };
}

/**
 * Determines whether a product is effectively purchasable given its computed effective stock.
 */
export function isEffectivePurchasable(product: DomainProduct, effectiveStock: number): boolean {
  return (
    product.saleStatus === 'Available' &&
    product.priceVnd !== null &&
    product.priceVnd > 0 &&
    effectiveStock > 0
  );
}

/**
 * Expands purchase and gift lines (including Combos) into aggregated physical SKU demand.
 * Keys in the returned Map are normalized uppercase SKUs.
 */
export function expandPhysicalDemand<T extends DomainProduct>(
  lines: readonly PhysicalDemandLineInput<T>[],
  catalogBySku: CatalogBySku<T>,
): Map<string, PhysicalStockDemand<T>> {
  const totalsBySku = new Map<string, PhysicalStockDemand<T>>();

  function addPhysical(
    physicalProduct: T,
    physicalQty: number,
    sourceProduct: T,
    sourceQty: number,
    lineType: OrderItemLineType,
  ): void {
    if (physicalQty <= 0) {
      return;
    }

    const key = physicalProduct.sku.trim().toUpperCase();
    let entry = totalsBySku.get(key);
    if (!entry) {
      entry = {
        physicalProduct,
        totalRequiredQuantity: 0,
        sources: [],
      };
      totalsBySku.set(key, entry);
    }

    entry.totalRequiredQuantity = assertSafeInteger(
      entry.totalRequiredQuantity + physicalQty,
      'Tổng nhu cầu tồn kho',
    );
    entry.sources.push({
      sourceSku: sourceProduct.sku,
      sourceName: sourceProduct.name,
      sourceQuantity: sourceQty,
      physicalQuantity: physicalQty,
      lineType,
    });
  }

  for (const { product, quantity, lineType } of lines) {
    if (quantity <= 0) {
      continue;
    }

    if (product.type !== 'Combo') {
      addPhysical(product, quantity, product, quantity, lineType);
      continue;
    }

    const orderedComponents = [...(product.comboComponents ?? [])].sort(
      (a, b) => a.sortOrder - b.sortOrder,
    );

    for (const comp of orderedComponents) {
      const componentProduct =
        lookupProductBySku(catalogBySku, comp.componentSku) ??
        (comp.componentProduct as T | undefined) ??
        null;

      if (!componentProduct) {
        continue;
      }

      const required = assertSafeInteger(comp.quantity * quantity, 'Số lượng linh kiện combo');
      addPhysical(componentProduct, required, product, quantity, lineType);
    }
  }

  return totalsBySku;
}

/**
 * Validates that aggregated physical demand across all purchase/gift lines (including Combos)
 * does not exceed physical stock on any component SKU.
 * Throws `DomainError` 409 `INSUFFICIENT_STOCK` matching C# `OrderPricingService` cross-SKU validation.
 */
export function assertSufficientPhysicalStock<T extends DomainProduct>(
  demands: ReadonlyMap<string, PhysicalStockDemand<T>> | Iterable<PhysicalStockDemand<T>>,
): void {
  const values = demands instanceof Map ? demands.values() : demands;
  for (const demand of values) {
    if (demand.totalRequiredQuantity > demand.physicalProduct.stockQuantity) {
      throw new DomainError({
        status: 409,
        errorCode: 'INSUFFICIENT_STOCK',
        title: 'Tổng số lượng vượt quá tồn kho linh kiện',
        detail: `Linh kiện '${demand.physicalProduct.name}' (${demand.physicalProduct.sku}) cần tổng cộng ${demand.totalRequiredQuantity} sản phẩm cho giỏ hàng hiện tại (bao gồm cả thành phần trong combo), nhưng kho chỉ còn ${demand.physicalProduct.stockQuantity}.`,
        extensions: {
          sku: demand.physicalProduct.sku,
          availableStock: demand.physicalProduct.stockQuantity,
          requestedQuantity: demand.totalRequiredQuantity,
        },
      });
    }
  }
}
