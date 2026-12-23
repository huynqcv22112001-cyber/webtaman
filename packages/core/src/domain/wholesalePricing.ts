import { DomainError } from '../http/index.ts';
import { assertSafeInteger, formatVndNumber } from './phoneAndCodes.ts';

export interface DomainWholesaleTier {
  id?: string;
  tierKey: string;
  label: string;
  rangeLabel?: string | null;
  description?: string;
  minQuantity: number;
  shippingFeeVnd: number;
  isFreeShipping: boolean;
  noticeReached?: string | null;
  sortOrder: number;
  isActive: boolean;
}

export interface DomainWholesaleProduct {
  id?: string;
  sku: string;
  groupId?: string;
  name: string;
  unit: string;
  imageUrl?: string;
  defaultPriceVnd: number;
  tierPrices?: Readonly<Record<string, number>> | null;
  tierPricesJson?: string | null;
  sortOrder?: number;
  isActive: boolean;
}

export interface WholesaleTierResolution<T extends DomainWholesaleTier = DomainWholesaleTier> {
  activeTier: T | null;
  nextTier: T | null;
  activeTierNumber: number;
  minOrderQuantity: number;
  maxMilestoneQuantity: number;
  shippingFeeVnd: number | null;
}

export interface WholesaleSampleOrderLineInput {
  sku: string;
  quantity: number;
  price: number;
}

export interface ValidatedWholesaleSampleOrderLine {
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  price: number;
}

export interface ValidatedWholesaleSampleOrderResult {
  lines: ValidatedWholesaleSampleOrderLine[];
  totalQuantity: number;
  tierNumber: number;
  tierKey: string;
  tierLabel: string;
  subtotalVnd: number;
  shippingFeeVnd: number;
  totalVnd: number;
}

/**
 * Parses and normalizes tier prices from either a JSON string or a plain Record,
 * lowercasing keys and retaining non-negative numeric prices (matching C# `CmsJson.ParseTierPrices`).
 */
export function parseWholesaleTierPrices(
  input?: Readonly<Record<string, number>> | string | null,
): Record<string, number> {
  let raw: unknown = input;
  if (typeof input === 'string') {
    if (!input.trim()) {
      return {};
    }
    try {
      raw = JSON.parse(input);
    } catch {
      return {};
    }
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const normalized: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = key.trim().toLowerCase();
    if (cleanKey && typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      normalized[cleanKey] = value;
    }
  }
  return normalized;
}

/**
 * Filters active wholesale tiers with `minQuantity > 0` and sorts by `(minQuantity ASC, sortOrder ASC)`.
 */
export function orderActiveWholesaleTiers<T extends DomainWholesaleTier>(tiers: readonly T[]): T[] {
  return tiers
    .filter((t) => t.isActive && t.minQuantity > 0)
    .sort((a, b) => a.minQuantity - b.minQuantity || a.sortOrder - b.sortOrder);
}

/**
 * Resolves the highest active wholesale milestone satisfied by `totalQuantity`,
 * plus the next upcoming milestone and applicable shipping fee.
 */
export function resolveWholesaleTier<T extends DomainWholesaleTier>(
  totalQuantity: number,
  tiers: readonly T[],
): WholesaleTierResolution<T> {
  const activeTiers = orderActiveWholesaleTiers(tiers);
  if (activeTiers.length === 0) {
    return {
      activeTier: null,
      nextTier: null,
      activeTierNumber: 0,
      minOrderQuantity: 0,
      maxMilestoneQuantity: 0,
      shippingFeeVnd: null,
    };
  }

  let activeTier: T | null = null;
  let activeTierNumber = 0;
  let nextTier: T | null = null;

  for (let i = 0; i < activeTiers.length; i++) {
    const candidate = activeTiers[i];
    if (totalQuantity >= candidate.minQuantity) {
      activeTier = candidate;
      activeTierNumber = i + 1;
    } else if (nextTier === null) {
      nextTier = candidate;
    }
  }

  const shippingFeeVnd =
    activeTier === null
      ? null
      : activeTier.isFreeShipping
        ? 0
        : Math.max(0, activeTier.shippingFeeVnd);

  return {
    activeTier,
    nextTier,
    activeTierNumber,
    minOrderQuantity: activeTiers[0].minQuantity,
    maxMilestoneQuantity: activeTiers[activeTiers.length - 1].minQuantity,
    shippingFeeVnd,
  };
}

/**
 * Resolves the unit price (VND) for a wholesale SKU given the active tier:
 * 1. Exact tier override (`tierPrices[activeTier.tierKey] > 0`).
 * 2. Fallback downwards to the nearest lower active tier with a positive price.
 * 3. Preview first active tier price (when below minimum milestone or all lower overrides missing).
 * 4. Fallback to `Math.max(0, product.defaultPriceVnd)`.
 */
export function resolveWholesaleUnitPrice(
  product: DomainWholesaleProduct,
  activeTier: DomainWholesaleTier | null,
  orderedActiveTiers: readonly DomainWholesaleTier[],
): number {
  const tierPrices = parseWholesaleTierPrices(
    product.tierPrices !== undefined && product.tierPrices !== null
      ? product.tierPrices
      : product.tierPricesJson,
  );

  if (activeTier !== null) {
    const matchedPrice = tierPrices[activeTier.tierKey.trim().toLowerCase()];
    if (matchedPrice !== undefined && matchedPrice > 0) {
      return matchedPrice;
    }

    // Fall back downwards to the nearest lower tier.
    for (let i = orderedActiveTiers.length - 1; i >= 0; i--) {
      const candidate = orderedActiveTiers[i];
      if (candidate.minQuantity > activeTier.minQuantity) {
        continue;
      }
      const fallbackTierPrice = tierPrices[candidate.tierKey.trim().toLowerCase()];
      if (fallbackTierPrice !== undefined && fallbackTierPrice > 0) {
        return fallbackTierPrice;
      }
    }
  }

  // Before reaching the first milestone, preview the first active milestone price if available.
  const firstTier = orderedActiveTiers[0];
  if (firstTier) {
    const firstTierPrice = tierPrices[firstTier.tierKey.trim().toLowerCase()];
    if (firstTierPrice !== undefined && firstTierPrice > 0) {
      return firstTierPrice;
    }
  }

  return Math.max(0, product.defaultPriceVnd);
}

/**
 * Formats the display range label for a wholesale tier when `rangeLabel` is blank.
 */
export function resolveWholesaleRangeLabel(
  tier: Pick<DomainWholesaleTier, 'minQuantity' | 'rangeLabel'>,
  nextTier: Pick<DomainWholesaleTier, 'minQuantity'> | null,
): string {
  if (tier.rangeLabel?.trim()) {
    return tier.rangeLabel.trim();
  }

  return nextTier !== null && nextTier.minQuantity > tier.minQuantity
    ? `${tier.minQuantity}–${nextTier.minQuantity - 1} sản phẩm`
    : `Từ ${tier.minQuantity} sản phẩm`;
}

/**
 * Validates wholesale sample order lines, milestone threshold, per-line unit prices, and total amount
 * matching C# `WholesaleEndpoints.Create`.
 * Throws `DomainError` 409 on unconfigured tiers or price/total mismatch, and 400 on invalid items or below min qty.
 */
export function validateWholesaleSampleOrderPricing(
  items: readonly WholesaleSampleOrderLineInput[],
  confirmedTotalVnd: number,
  tiers: readonly DomainWholesaleTier[],
  products: readonly DomainWholesaleProduct[],
): ValidatedWholesaleSampleOrderResult {
  const activeTiers = orderActiveWholesaleTiers(tiers);
  if (activeTiers.length === 0) {
    throw new DomainError({
      status: 409,
      errorCode: 'WHOLESALE_TIERS_NOT_CONFIGURED',
      title: 'Bảng mốc giỏ sỉ chưa được cấu hình',
      detail: 'Bảng mốc giỏ sỉ hiện chưa được cấu hình.',
    });
  }

  if (items.length === 0 || items.length > 200) {
    throw new DomainError({
      status: 400,
      errorCode: 'INVALID_WHOLESALE_ITEMS',
      title: 'Danh sách mặt hàng sỉ không hợp lệ',
      detail: 'Mặt hàng hoặc số lượng sỉ không hợp lệ.',
    });
  }

  const catalogBySku = new Map<string, DomainWholesaleProduct>();
  for (const product of products) {
    if (product.isActive) {
      catalogBySku.set(product.sku.trim().toUpperCase(), product);
    }
  }

  const seenSkus = new Set<string>();
  let totalQuantity = 0;

  for (const item of items) {
    const normalizedSku = (item?.sku ?? '').trim().toUpperCase();
    if (
      !normalizedSku ||
      !catalogBySku.has(normalizedSku) ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 9999 ||
      seenSkus.has(normalizedSku)
    ) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_WHOLESALE_ITEMS',
        title: 'Danh sách mặt hàng sỉ không hợp lệ',
        detail: 'Mặt hàng hoặc số lượng sỉ không hợp lệ.',
      });
    }
    seenSkus.add(normalizedSku);
    totalQuantity = assertSafeInteger(totalQuantity + item.quantity, 'Tổng số lượng sỉ');
  }

  const tierResolution = resolveWholesaleTier(totalQuantity, activeTiers);
  if (tierResolution.activeTier === null || tierResolution.shippingFeeVnd === null) {
    throw new DomainError({
      status: 400,
      errorCode: 'WHOLESALE_MIN_QUANTITY_NOT_MET',
      title: 'Chưa đạt số lượng tối thiểu của đơn sỉ',
      detail: `Đơn sỉ cần ít nhất ${tierResolution.minOrderQuantity} sản phẩm để đạt ${activeTiers[0].label}.`,
    });
  }

  const activeTier = tierResolution.activeTier;
  const shippingFeeVnd = tierResolution.shippingFeeVnd;
  const lines: ValidatedWholesaleSampleOrderLine[] = [];
  let subtotalVnd = 0;

  for (const input of items) {
    const product = catalogBySku.get(input.sku.trim().toUpperCase())!;
    const unitPrice = resolveWholesaleUnitPrice(product, activeTier, activeTiers);

    if (unitPrice !== input.price) {
      throw new DomainError({
        status: 409,
        errorCode: 'WHOLESALE_PRICE_CHANGED',
        title: 'Đơn giá sỉ đã thay đổi',
        detail: `Giá mới của ${product.name} là ${formatVndNumber(unitPrice)} đ. Tải lại bảng giá và xác nhận lại.`,
        extensions: {
          sku: product.sku,
          expectedUnitPriceVnd: unitPrice,
        },
      });
    }

    const lineTotal = assertSafeInteger(unitPrice * input.quantity, 'Thành tiền dòng sỉ');
    subtotalVnd = assertSafeInteger(subtotalVnd + lineTotal, 'Tạm tính đơn sỉ');

    lines.push({
      sku: product.sku,
      name: product.name,
      unit: product.unit,
      quantity: input.quantity,
      price: unitPrice,
    });
  }

  const expectedTotalVnd = assertSafeInteger(subtotalVnd + shippingFeeVnd, 'Tổng tiền đơn sỉ');
  if (confirmedTotalVnd !== expectedTotalVnd) {
    throw new DomainError({
      status: 409,
      errorCode: 'WHOLESALE_TOTAL_CHANGED',
      title: 'Tổng tiền đơn sỉ đã thay đổi',
      detail: 'Tổng tiền đã thay đổi. Tải lại giỏ sỉ và xác nhận lại.',
      extensions: {
        expectedTotalVnd,
        subtotalVnd,
        shippingFeeVnd,
      },
    });
  }

  return {
    lines,
    totalQuantity,
    tierNumber: tierResolution.activeTierNumber,
    tierKey: activeTier.tierKey,
    tierLabel: activeTier.label,
    subtotalVnd,
    shippingFeeVnd,
    totalVnd: expectedTotalVnd,
  };
}
