import { describe, expect, it } from 'vitest';
import {
  orderActiveWholesaleTiers,
  parseWholesaleTierPrices,
  resolveWholesaleRangeLabel,
  resolveWholesaleTier,
  resolveWholesaleUnitPrice,
  validateWholesaleSampleOrderPricing,
  type DomainWholesaleProduct,
  type DomainWholesaleTier,
} from '../../src/domain/index.ts';
import { DomainError } from '../../src/http/index.ts';

describe('WholesalePricingRules (1:1 port of WholesalePricingRulesTests.cs + sample order validation)', () => {
  it('ResolveTier with three custom milestones evaluates active, next, and shipping accurately', () => {
    const tiers: DomainWholesaleTier[] = [
      {
        id: 't1',
        tierKey: 'tier-1',
        label: 'Mốc 1',
        minQuantity: 5,
        shippingFeeVnd: 30_000,
        isFreeShipping: false,
        sortOrder: 1,
        isActive: true,
      },
      {
        id: 't2',
        tierKey: 'tier-2',
        label: 'Mốc 2',
        minQuantity: 20,
        shippingFeeVnd: 15_000,
        isFreeShipping: false,
        sortOrder: 2,
        isActive: true,
      },
      {
        id: 't3',
        tierKey: 'tier-3',
        label: 'Mốc Đại Lý',
        minQuantity: 50,
        shippingFeeVnd: 0,
        isFreeShipping: true,
        sortOrder: 3,
        isActive: true,
      },
      {
        id: 't4',
        tierKey: 'tier-disabled',
        label: 'Mốc ẩn',
        minQuantity: 10,
        shippingFeeVnd: 0,
        isFreeShipping: true,
        sortOrder: 4,
        isActive: false,
      },
    ];

    const belowMin = resolveWholesaleTier(4, tiers);
    expect(belowMin.activeTier).toBeNull();
    expect(belowMin.nextTier?.tierKey).toBe('tier-1');
    expect(belowMin.shippingFeeVnd).toBeNull();
    expect(belowMin.minOrderQuantity).toBe(5);
    expect(belowMin.maxMilestoneQuantity).toBe(50);

    const atTier1 = resolveWholesaleTier(12, tiers);
    expect(atTier1.activeTier?.tierKey).toBe('tier-1');
    expect(atTier1.nextTier?.tierKey).toBe('tier-2');
    expect(atTier1.shippingFeeVnd).toBe(30_000);
    expect(atTier1.activeTierNumber).toBe(1);

    const atTier2 = resolveWholesaleTier(20, tiers);
    expect(atTier2.activeTier?.tierKey).toBe('tier-2');
    expect(atTier2.nextTier?.tierKey).toBe('tier-3');
    expect(atTier2.shippingFeeVnd).toBe(15_000);
    expect(atTier2.activeTierNumber).toBe(2);

    const atTier3 = resolveWholesaleTier(65, tiers);
    expect(atTier3.activeTier?.tierKey).toBe('tier-3');
    expect(atTier3.nextTier).toBeNull();
    expect(atTier3.shippingFeeVnd).toBe(0);
    expect(atTier3.activeTierNumber).toBe(3);
  });

  it('ResolveUnitPrice uses tier price and falls back downwards when higher tier missing, then defaultPriceVnd', () => {
    const tiers = orderActiveWholesaleTiers([
      {
        tierKey: 'tier-3',
        label: 'Mốc 3',
        minQuantity: 60,
        shippingFeeVnd: 0,
        isFreeShipping: true,
        sortOrder: 3,
        isActive: true,
      },
      {
        tierKey: 'tier-1',
        label: 'Mốc 1',
        minQuantity: 10,
        shippingFeeVnd: 30_000,
        isFreeShipping: false,
        sortOrder: 1,
        isActive: true,
      },
      {
        tierKey: 'tier-2',
        label: 'Mốc 2',
        minQuantity: 30,
        shippingFeeVnd: 0,
        isFreeShipping: true,
        sortOrder: 2,
        isActive: true,
      },
    ]);

    const product: DomainWholesaleProduct = {
      sku: 'BAG-80X60',
      name: 'Túi 80×60 cm',
      unit: 'túi',
      defaultPriceVnd: 25_000,
      tierPricesJson: JSON.stringify({
        'tier-1': 22_000,
        'tier-2': 19_500,
      }),
      isActive: true,
    };

    // Before first tier -> previews tier-1 price
    expect(resolveWholesaleUnitPrice(product, null, tiers)).toBe(22_000);
    // Tier 1 -> exact match
    expect(resolveWholesaleUnitPrice(product, tiers[0], tiers)).toBe(22_000);
    // Tier 2 -> exact match
    expect(resolveWholesaleUnitPrice(product, tiers[1], tiers)).toBe(19_500);
    // Tier 3 (no explicit override) -> falls back to nearest lower tier (tier-2)
    expect(resolveWholesaleUnitPrice(product, tiers[2], tiers)).toBe(19_500);

    // Product with no tier overrides -> falls back to defaultPriceVnd
    const noOverrideProduct: DomainWholesaleProduct = {
      sku: 'PUMP-HAND',
      name: 'Bơm tay',
      unit: 'cái',
      defaultPriceVnd: 18_000,
      tierPrices: {},
      isActive: true,
    };
    expect(resolveWholesaleUnitPrice(noOverrideProduct, tiers[0], tiers)).toBe(18_000);
    expect(parseWholesaleTierPrices('invalid-json')).toEqual({});
  });

  it('ResolveRangeLabel auto-formats when blank and preserves custom labels', () => {
    const t1 = { minQuantity: 15, rangeLabel: '' };
    const t2 = { minQuantity: 40, rangeLabel: '   ' };
    const t3 = { minQuantity: 100, rangeLabel: 'Từ 100 chiếc trở lên' };

    expect(resolveWholesaleRangeLabel(t1, t2)).toBe('15–39 sản phẩm');
    expect(resolveWholesaleRangeLabel(t2, null)).toBe('Từ 40 sản phẩm');
    expect(resolveWholesaleRangeLabel(t3, null)).toBe('Từ 100 chiếc trở lên');
  });

  it('validates wholesale sample order lines and rejects price/total drift with 409', () => {
    const tiers: DomainWholesaleTier[] = [
      {
        tierKey: 'tier-1',
        label: 'Mốc 1',
        minQuantity: 10,
        shippingFeeVnd: 30_000,
        isFreeShipping: false,
        sortOrder: 1,
        isActive: true,
      },
      {
        tierKey: 'tier-2',
        label: 'Mốc 2',
        minQuantity: 30,
        shippingFeeVnd: 0,
        isFreeShipping: true,
        sortOrder: 2,
        isActive: true,
      },
    ];

    const products: DomainWholesaleProduct[] = [
      {
        sku: 'BAG-80X60',
        name: 'Túi 80×60 cm',
        unit: 'túi',
        defaultPriceVnd: 25_000,
        tierPrices: { 'tier-1': 22_000, 'tier-2': 19_500 },
        isActive: true,
      },
      {
        sku: 'PUMP-HAND',
        name: 'Bơm tay',
        unit: 'cái',
        defaultPriceVnd: 18_000,
        tierPrices: { 'tier-1': 16_000, 'tier-2': 14_000 },
        isActive: true,
      },
    ];

    // Valid Tier 1 order: 10 * 22,000 + 30,000 ship = 250,000
    const valid = validateWholesaleSampleOrderPricing(
      [{ sku: 'bag-80x60', quantity: 10, price: 22_000 }],
      250_000,
      tiers,
      products,
    );
    expect(valid.tierNumber).toBe(1);
    expect(valid.tierKey).toBe('tier-1');
    expect(valid.subtotalVnd).toBe(220_000);
    expect(valid.shippingFeeVnd).toBe(30_000);
    expect(valid.totalVnd).toBe(250_000);

    // Line unit price mismatch -> 409 WHOLESALE_PRICE_CHANGED
    try {
      validateWholesaleSampleOrderPricing(
        [{ sku: 'BAG-80X60', quantity: 30, price: 22_000 }],
        660_000,
        tiers,
        products,
      );
      expect.unreachable('should throw WHOLESALE_PRICE_CHANGED');
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).status).toBe(409);
      expect((err as DomainError).errorCode).toBe('WHOLESALE_PRICE_CHANGED');
    }

    // Total mismatch -> 409 WHOLESALE_TOTAL_CHANGED
    try {
      validateWholesaleSampleOrderPricing(
        [{ sku: 'BAG-80X60', quantity: 10, price: 22_000 }],
        220_000, // forgot 30,000 shipping fee
        tiers,
        products,
      );
      expect.unreachable('should throw WHOLESALE_TOTAL_CHANGED');
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).status).toBe(409);
      expect((err as DomainError).errorCode).toBe('WHOLESALE_TOTAL_CHANGED');
    }

    // Below min quantity -> 400 WHOLESALE_MIN_QUANTITY_NOT_MET
    try {
      validateWholesaleSampleOrderPricing(
        [{ sku: 'BAG-80X60', quantity: 5, price: 22_000 }],
        110_000,
        tiers,
        products,
      );
      expect.unreachable('should throw WHOLESALE_MIN_QUANTITY_NOT_MET');
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).status).toBe(400);
      expect((err as DomainError).errorCode).toBe('WHOLESALE_MIN_QUANTITY_NOT_MET');
    }

    // Duplicate SKU -> 400 INVALID_WHOLESALE_ITEMS
    try {
      validateWholesaleSampleOrderPricing(
        [
          { sku: 'BAG-80X60', quantity: 5, price: 22_000 },
          { sku: 'bag-80x60', quantity: 5, price: 22_000 },
        ],
        250_000,
        tiers,
        products,
      );
      expect.unreachable('should throw INVALID_WHOLESALE_ITEMS');
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).status).toBe(400);
      expect((err as DomainError).errorCode).toBe('INVALID_WHOLESALE_ITEMS');
    }

    // No active tiers configured -> 409 WHOLESALE_TIERS_NOT_CONFIGURED
    try {
      validateWholesaleSampleOrderPricing(
        [{ sku: 'BAG-80X60', quantity: 10, price: 22_000 }],
        250_000,
        [],
        products,
      );
      expect.unreachable('should throw WHOLESALE_TIERS_NOT_CONFIGURED');
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).status).toBe(409);
      expect((err as DomainError).errorCode).toBe('WHOLESALE_TIERS_NOT_CONFIGURED');
    }
  });
});
