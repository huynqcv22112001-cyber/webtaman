import { describe, expect, it } from 'vitest';
import {
  ORDER_CODE_ALPHABET,
  assertSufficientPhysicalStock,
  buildCatalogBySkuMap,
  computeEffectiveStock,
  computeStockState,
  expandPhysicalDemand,
  generateInventoryReceiptCode,
  generatePublicOrderCode,
  generateWholesaleSampleOrderCode,
  getVietnamDayWindowUtc,
  getVietnamMonthWindowUtc,
  isEffectivePurchasable,
  isPhysicalInventorySku,
  normalizeVietnamesePhone,
  normalizeVietnameseSearch,
  tryNormalizeVietnamesePhone,
  type DomainProduct,
} from '../../src/domain/index.ts';
import { DomainError } from '../../src/http/index.ts';

function createInventoryFixture() {
  const bag60x40: DomainProduct = {
    id: 'p-bag-60x40',
    sku: 'BAG-60X40',
    slug: 'tui-60x40',
    name: 'Túi hút chân không 60×40 cm',
    type: 'SingleBag',
    dimensionsLabel: '60×40 cm',
    priceVnd: 19_000,
    isSamplePrice: true,
    saleStatus: 'Available',
    stockQuantity: 60,
    lowStockThreshold: 10,
  };

  const bag70x50: DomainProduct = {
    id: 'p-bag-70x50',
    sku: 'BAG-70X50',
    slug: 'tui-70x50',
    name: 'Túi hút chân không 70×50 cm',
    type: 'SingleBag',
    dimensionsLabel: '70×50 cm',
    priceVnd: 24_400,
    isSamplePrice: true,
    saleStatus: 'Available',
    stockQuantity: 50,
    lowStockThreshold: 10,
  };

  const pumpHand: DomainProduct = {
    id: 'p-pump-hand',
    sku: 'PUMP-HAND',
    slug: 'bom-tay',
    name: 'Bơm tay hút chân không',
    type: 'Pump',
    dimensionsLabel: null,
    priceVnd: 25_000,
    isSamplePrice: true,
    saleStatus: 'Available',
    stockQuantity: 15,
    lowStockThreshold: 10,
  };

  // Max combos: min(floor(60/3)=20, floor(50/2)=25, floor(15/1)=15) = 15 (bottleneck: PUMP-HAND)
  const comboDuLich: DomainProduct = {
    id: 'p-combo-du-lich',
    sku: 'COMBO-DU-LICH',
    slug: 'combo-du-lich',
    name: 'Combo Du Lịch Gọn Nhẹ',
    type: 'Combo',
    dimensionsLabel: '5 túi + 1 bơm',
    priceVnd: 119_000,
    isSamplePrice: true,
    saleStatus: 'Available',
    stockQuantity: 0,
    lowStockThreshold: 5,
    comboComponents: [
      { comboSku: 'COMBO-DU-LICH', componentSku: 'BAG-60X40', quantity: 3, sortOrder: 1 },
      { comboSku: 'COMBO-DU-LICH', componentSku: 'BAG-70X50', quantity: 2, sortOrder: 2 },
      { comboSku: 'COMBO-DU-LICH', componentSku: 'PUMP-HAND', quantity: 1, sortOrder: 3 },
    ],
  };

  const catalog = buildCatalogBySkuMap([bag60x40, bag70x50, pumpHand, comboDuLich]);
  return { bag60x40, bag70x50, pumpHand, comboDuLich, catalog };
}

describe('inventoryStock (BOM & physical stock)', () => {
  it('identifies physical inventory SKUs correctly', () => {
    expect(isPhysicalInventorySku('SingleBag')).toBe(true);
    expect(isPhysicalInventorySku('Pump')).toBe(true);
    expect(isPhysicalInventorySku('Accessory')).toBe(true);
    expect(isPhysicalInventorySku('Combo')).toBe(false);
  });

  it('computes effective stock for physical SKU and clamps negative stock to 0', () => {
    const { bag60x40, catalog } = createInventoryFixture();

    const normal = computeEffectiveStock(bag60x40, catalog);
    expect(normal.availableStock).toBe(60);
    expect(normal.isDerivedFromComponents).toBe(false);
    expect(normal.componentBreakdown).toEqual([]);
    expect(normal.bottleneckComponentSku).toBeNull();
    expect(normal.limitingComponentSku).toBeNull();

    const negative: DomainProduct = { ...bag60x40, stockQuantity: -5 };
    expect(computeEffectiveStock(negative, catalog).availableStock).toBe(0);
  });

  it('derives Combo effective stock from BOM components and identifies bottleneck SKU', () => {
    const { comboDuLich, catalog } = createInventoryFixture();

    const result = computeEffectiveStock(comboDuLich, catalog);
    expect(result.availableStock).toBe(15);
    expect(result.isDerivedFromComponents).toBe(true);
    expect(result.limitingComponentSku).toBe('PUMP-HAND');
    expect(result.bottleneckComponentSku).toBe('PUMP-HAND');
    expect(result.limitingComponentName).toBe('Bơm tay hút chân không');
    expect(result.limitingComponentProductId).toBe('p-pump-hand');
    expect(result.componentBreakdown).toHaveLength(3);
    expect(result.componentBreakdown.find((c) => c.componentSku === 'PUMP-HAND')?.isBottleneck).toBe(
      true,
    );
    expect(result.componentBreakdown.find((c) => c.componentSku === 'BAG-60X40')?.isBottleneck).toBe(
      false,
    );
  });

  it('returns 0 available stock for Combo with empty BOM, missing component, or Discontinued component', () => {
    const { comboDuLich, bag70x50, catalog } = createInventoryFixture();

    const emptyCombo: DomainProduct = { ...comboDuLich, comboComponents: [] };
    expect(computeEffectiveStock(emptyCombo, catalog).availableStock).toBe(0);

    const missingCompCombo: DomainProduct = {
      ...comboDuLich,
      comboComponents: [{ componentSku: 'NON-EXISTENT', quantity: 1, sortOrder: 1 }],
    };
    const missingResult = computeEffectiveStock(missingCompCombo, catalog);
    expect(missingResult.availableStock).toBe(0);
    expect(missingResult.bottleneckComponentSku).toBe('NON-EXISTENT');

    bag70x50.saleStatus = 'Discontinued';
    const discontinuedResult = computeEffectiveStock(comboDuLich, catalog);
    expect(discontinuedResult.availableStock).toBe(0);
    expect(discontinuedResult.bottleneckComponentSku).toBe('BAG-70X50');
  });

  it('evaluates stockState and effective purchasability accurately', () => {
    const { bag60x40 } = createInventoryFixture();
    expect(computeStockState(0, 10)).toBe('OutOfStock');
    expect(computeStockState(10, 10)).toBe('LowStock');
    expect(computeStockState(11, 10)).toBe('InStock');

    expect(isEffectivePurchasable(bag60x40, 1)).toBe(true);
    expect(isEffectivePurchasable(bag60x40, 0)).toBe(false);
    expect(isEffectivePurchasable({ ...bag60x40, priceVnd: null }, 10)).toBe(false);
    expect(isEffectivePurchasable({ ...bag60x40, saleStatus: 'PendingPrice' }, 10)).toBe(false);
  });

  it('expands purchase + gift + combo lines into aggregated physical SKU demand and catches shared component shortage', () => {
    const { bag60x40, pumpHand, comboDuLich, catalog } = createInventoryFixture();

    // 2 combos (6x BAG-60X40, 4x BAG-70X50, 2x PUMP-HAND) + 55 standalone BAG-60X40 + 1 gift PUMP-HAND
    // Total BAG-60X40 = 61 (> 60 stock!), Total PUMP-HAND = 3 (<= 15)
    const demands = expandPhysicalDemand(
      [
        { product: comboDuLich, quantity: 2, lineType: 'Purchase' },
        { product: bag60x40, quantity: 55, lineType: 'Purchase' },
        { product: pumpHand, quantity: 1, lineType: 'Gift' },
      ],
      catalog,
    );

    expect(demands.get('BAG-60X40')?.totalRequiredQuantity).toBe(61);
    expect(demands.get('BAG-60X40')?.sources).toHaveLength(2);
    expect(demands.get('BAG-70X50')?.totalRequiredQuantity).toBe(4);
    expect(demands.get('PUMP-HAND')?.totalRequiredQuantity).toBe(3);
    expect(demands.get('PUMP-HAND')?.sources.map((s) => s.lineType)).toEqual(['Purchase', 'Gift']);

    let caught: unknown;
    try {
      assertSufficientPhysicalStock(demands);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(DomainError);
    const domainErr = caught as DomainError;
    expect(domainErr.status).toBe(409);
    expect(domainErr.errorCode).toBe('INSUFFICIENT_STOCK');
    expect(domainErr.extensions).toMatchObject({
      sku: 'BAG-60X40',
      availableStock: 60,
      requestedQuantity: 61,
    });
  });
});

describe('phoneAndCodes (VN phone, secure codes, UTC+7 windows, Vietnamese search)', () => {
  it('normalizes valid Vietnamese 10-digit phone numbers in all common formats', () => {
    expect(normalizeVietnamesePhone('0912345678')).toBe('0912345678');
    expect(normalizeVietnamesePhone('0912 345 678')).toBe('0912345678');
    expect(normalizeVietnamesePhone('0912.345-678')).toBe('0912345678');
    expect(normalizeVietnamesePhone('+84 912 345 678')).toBe('0912345678');
    expect(normalizeVietnamesePhone('84912345678')).toBe('0912345678');
    expect(tryNormalizeVietnamesePhone('+84-901.234.567')).toBe('0901234567');
  });

  it('rejects invalid Vietnamese phone numbers with 400 INVALID_PHONE_NUMBER', () => {
    for (const invalid of ['', '09123', '1234567890', '+840912345678', '849123456789']) {
      expect(tryNormalizeVietnamesePhone(invalid)).toBeNull();
      expect(() => normalizeVietnamesePhone(invalid)).toThrow(DomainError);
      try {
        normalizeVietnamesePhone(invalid);
      } catch (err) {
        expect((err as DomainError).status).toBe(400);
        expect((err as DomainError).errorCode).toBe('INVALID_PHONE_NUMBER');
      }
    }
  });

  it('generates TA-YYYYMMDD-XXXX, PN-YYYYMMDD-XXXX, and SI-MAU-... codes using Vietnam UTC+7 date', () => {
    // 2026-12-15T18:30:00Z == 2026-12-16 01:30:00+07:00 in Vietnam
    const lateUtc = new Date('2026-12-15T18:30:00.000Z');

    const orderCode = generatePublicOrderCode(lateUtc);
    expect(orderCode).toMatch(/^TA-20261216-[A-Z0-9]{4}$/);
    for (const ch of orderCode.slice(-4)) {
      expect(ORDER_CODE_ALPHABET.includes(ch)).toBe(true);
    }

    const receiptCode = generateInventoryReceiptCode(lateUtc);
    expect(receiptCode).toMatch(/^PN-20261216-[0-9A-F]{4}$/);

    const wholesaleRandom = generateWholesaleSampleOrderCode();
    expect(wholesaleRandom).toMatch(/^SI-MAU-[0-9a-f]{32}$/);

    const wholesaleFromId = generateWholesaleSampleOrderCode('1234-abcd-5678');
    expect(wholesaleFromId).toBe('SI-MAU-1234abcd5678');
  });

  it('computes exact Vietnam UTC+7 day and month windows and rejects invalid date strings', () => {
    const explicitDay = getVietnamDayWindowUtc('2026-12-09');
    expect(explicitDay.dateLabel).toBe('2026-12-09');
    expect(explicitDay.fromUtc).toBe('2026-12-08T17:00:00.000Z');
    expect(explicitDay.toUtc).toBe('2026-12-09T17:00:00.000Z');
    expect(explicitDay.toInclusiveUtc).toBe('2026-12-09T16:59:59.999Z');

    // UTC 2026-12-09T17:05:00Z is already 2026-12-10 00:05+07 in Vietnam
    const crossMidnightDay = getVietnamDayWindowUtc(null, new Date('2026-12-09T17:05:00.000Z'));
    expect(crossMidnightDay.dateLabel).toBe('2026-12-10');
    expect(crossMidnightDay.fromUtc).toBe('2026-12-09T17:00:00.000Z');
    expect(crossMidnightDay.toUtc).toBe('2026-12-10T17:00:00.000Z');

    // Month window in December wraps cleanly into January next year
    const decMonth = getVietnamMonthWindowUtc(new Date('2026-12-15T05:00:00.000Z'));
    expect(decMonth.dateLabel).toBe('2026-12');
    expect(decMonth.fromUtc).toBe('2026-11-30T17:00:00.000Z');
    expect(decMonth.toUtc).toBe('2026-12-31T17:00:00.000Z');

    for (const badDate of ['2026-02-30', '2026-13-01', '09-12-2026', 'invalid']) {
      try {
        getVietnamDayWindowUtc(badDate);
        expect.unreachable('should throw INVALID_DATE_PARAMETER');
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).status).toBe(400);
        expect((err as DomainError).errorCode).toBe('INVALID_DATE_PARAMETER');
      }
    }
  });

  it('normalizes Vietnamese search strings removing diacritics and folding đ/Đ', () => {
    expect(normalizeVietnameseSearch('Túi hút chân không Đựng Chăn Màn')).toBe(
      'tui hut chan khong dung chan man',
    );
    expect(normalizeVietnameseSearch('  ĐƠN   hàng  Bơm   điện  ')).toBe('don hang bom dien');
    expect(normalizeVietnameseSearch(null)).toBe('');
  });
});
