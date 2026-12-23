import { describe, expect, it } from 'vitest';
import {
  buildCatalogBySkuMap,
  buildShippingDestination,
  calculateOrderPricing,
  resolveGiftRuleParameters,
  type DomainProduct,
  type ShippingDestination,
} from '../../src/domain/index.ts';
import type { StorefrontContentDocument } from '../../src/contracts/index.ts';
import { DomainError } from '../../src/http/index.ts';

const COMPLETE_HCM_ADDRESS: ShippingDestination = {
  provinceCode: '79',
  districtCode: '760',
  wardCode: '26734',
};

function createSampleCatalog(): Map<string, DomainProduct> {
  const bag60x40: DomainProduct = {
    id: '10000000-0000-0000-0000-000000000001',
    sku: 'BAG-60X40',
    slug: 'tui-hut-chan-khong-60x40',
    name: 'Túi hút chân không 60×40 cm',
    type: 'SingleBag',
    priceVnd: 19_000,
    isSamplePrice: true,
    saleStatus: 'Available',
    stockQuantity: 60,
    lowStockThreshold: 10,
  };

  const bag70x50: DomainProduct = {
    id: '10000000-0000-0000-0000-000000000002',
    sku: 'BAG-70X50',
    slug: 'tui-hut-chan-khong-70x50',
    name: 'Túi hút chân không 70×50 cm',
    type: 'SingleBag',
    priceVnd: 24_400,
    isSamplePrice: true,
    saleStatus: 'Available',
    stockQuantity: 50,
    lowStockThreshold: 10,
  };

  const bag100x120: DomainProduct = {
    id: '10000000-0000-0000-0000-000000000003',
    sku: 'BAG-100X120',
    slug: 'tui-hut-chan-khong-100x120',
    name: 'Túi hút chân không 100×120 cm',
    type: 'SingleBag',
    priceVnd: null,
    isSamplePrice: true,
    saleStatus: 'PendingPrice',
    stockQuantity: 10,
    lowStockThreshold: 5,
  };

  const pumpHand: DomainProduct = {
    id: '10000000-0000-0000-0000-000000000004',
    sku: 'PUMP-HAND',
    slug: 'bom-tay-hut-chan-khong',
    name: 'Bơm tay hút chân không',
    type: 'Pump',
    priceVnd: 25_000,
    isSamplePrice: true,
    saleStatus: 'Available',
    stockQuantity: 30,
    lowStockThreshold: 10,
  };

  const pumpElectric: DomainProduct = {
    id: '10000000-0000-0000-0000-000000000005',
    sku: 'PUMP-ELECTRIC',
    slug: 'bom-dien-hut-chan-khong',
    name: 'Bơm điện hút chân không',
    type: 'Pump',
    priceVnd: 149_000,
    isSamplePrice: true,
    saleStatus: 'OutOfStock',
    stockQuantity: 0,
    lowStockThreshold: 5,
  };

  // COMBO-DU-LICH: 3x BAG-60X40 (60/3 = 20), 2x BAG-70X50 (50/2 = 25), 1x PUMP-HAND (30/1 = 30) => max 20 combos
  const comboDuLich: DomainProduct = {
    id: '10000000-0000-0000-0000-000000000006',
    sku: 'COMBO-DU-LICH',
    slug: 'combo-du-lich-gon-nhe',
    name: 'Combo Du Lịch Gọn Nhẹ',
    type: 'Combo',
    priceVnd: 119_000,
    isSamplePrice: true,
    saleStatus: 'Available',
    stockQuantity: 0,
    lowStockThreshold: 5,
    comboComponents: [
      {
        comboSku: 'COMBO-DU-LICH',
        componentSku: 'BAG-60X40',
        quantity: 3,
        sortOrder: 1,
        componentProduct: bag60x40,
      },
      {
        comboSku: 'COMBO-DU-LICH',
        componentSku: 'BAG-70X50',
        quantity: 2,
        sortOrder: 2,
        componentProduct: bag70x50,
      },
      {
        comboSku: 'COMBO-DU-LICH',
        componentSku: 'PUMP-HAND',
        quantity: 1,
        sortOrder: 3,
        componentProduct: pumpHand,
      },
    ],
  };

  return buildCatalogBySkuMap([
    comboDuLich,
    bag60x40,
    bag70x50,
    bag100x120,
    pumpHand,
    pumpElectric,
  ]);
}

function expectDomainError(fn: () => unknown, expectedCode: string, expectedStatus: number): DomainError {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(DomainError);
    const domainErr = err as DomainError;
    expect(domainErr.errorCode).toBe(expectedCode);
    expect(domainErr.status).toBe(expectedStatus);
    return domainErr;
  }
  expect.unreachable(`Expected DomainError(${expectedStatus}, ${expectedCode}) to be thrown`);
}

describe('OrderPricingService (1:1 port of OrderPricingServiceTests.cs)', () => {
  it('OneComboAndSixSingleBagsWithAddress awards one free hand pump and expected totals', () => {
    const catalog = createSampleCatalog();

    const result = calculateOrderPricing(
      [
        { sku: 'COMBO-DU-LICH', quantity: 1 },
        { sku: 'BAG-70X50', quantity: 6 },
      ],
      catalog,
      COMPLETE_HCM_ADDRESS,
    );

    expect(result.purchaseLines).toHaveLength(2);
    expect(result.qualifyingSingleBagCount).toBe(6);
    expect(result.giftThresholdSingleBags).toBe(6);

    expect(result.giftLines).toHaveLength(1);
    const gift = result.giftLines[0];
    expect(gift.sku).toBe('PUMP-HAND');
    expect(gift.quantity).toBe(1);
    expect(gift.unitPriceVnd).toBe(0);
    expect(gift.lineTotalVnd).toBe(0);
    expect(gift.lineType).toBe('Gift');

    expect(result.subtotalVnd).toBe(265_400);
    expect(result.shippingFeeVnd).toBe(30_000);
    expect(result.isShippingFeeSample).toBe(true);
    expect(result.totalVnd).toBe(295_400);
  });

  it('DroppingSingleBagsFromSixToFiveWithCombo removes gift and returns expected totals (combo bags do not count)', () => {
    const catalog = createSampleCatalog();

    const result = calculateOrderPricing(
      [
        { sku: 'COMBO-DU-LICH', quantity: 1 },
        { sku: 'BAG-70X50', quantity: 5 },
      ],
      catalog,
      COMPLETE_HCM_ADDRESS,
    );

    expect(result.qualifyingSingleBagCount).toBe(5);
    expect(result.giftLines).toHaveLength(0);
    expect(result.subtotalVnd).toBe(241_000);
    expect(result.shippingFeeVnd).toBe(30_000);
    expect(result.totalVnd).toBe(271_000);
  });

  it('MissingShippingAddress leaves shippingFeeVnd and totalVnd null', () => {
    const catalog = createSampleCatalog();

    const result = calculateOrderPricing(
      [
        { sku: 'COMBO-DU-LICH', quantity: 1 },
        { sku: 'BAG-70X50', quantity: 6 },
      ],
      catalog,
      null,
    );

    expect(result.subtotalVnd).toBe(265_400);
    expect(result.giftLines).toHaveLength(1);
    expect(result.shippingFeeVnd).toBeNull();
    expect(result.totalVnd).toBeNull();
  });

  it('IncompleteShippingAddress leaves shippingFeeVnd and totalVnd null', () => {
    const catalog = createSampleCatalog();

    const result = calculateOrderPricing(
      [{ sku: 'COMBO-DU-LICH', quantity: 1 }],
      catalog,
      { provinceCode: '79', districtCode: '760', wardCode: null },
    );

    expect(result.subtotalVnd).toBe(119_000);
    expect(result.shippingFeeVnd).toBeNull();
    expect(result.totalVnd).toBeNull();
  });

  it('ProductWithoutApprovedPrice throws DomainError 409 PRODUCT_PRICE_UNAVAILABLE', () => {
    const catalog = createSampleCatalog();

    expectDomainError(
      () => calculateOrderPricing([{ sku: 'BAG-100X120', quantity: 1 }], catalog, COMPLETE_HCM_ADDRESS),
      'PRODUCT_PRICE_UNAVAILABLE',
      409,
    );
  });

  it('OutOfStockProduct throws DomainError 409 PRODUCT_OUT_OF_STOCK', () => {
    const catalog = createSampleCatalog();

    expectDomainError(
      () => calculateOrderPricing([{ sku: 'PUMP-ELECTRIC', quantity: 1 }], catalog, COMPLETE_HCM_ADDRESS),
      'PRODUCT_OUT_OF_STOCK',
      409,
    );
  });

  it('DuplicateSingleBagLinesReachingThreshold merges case-insensitively and awards gift', () => {
    const catalog = createSampleCatalog();

    const result = calculateOrderPricing(
      [
        { sku: 'bag-70x50', quantity: 2 },
        { sku: 'BAG-70X50', quantity: 4 },
      ],
      catalog,
      COMPLETE_HCM_ADDRESS,
    );

    expect(result.purchaseLines).toHaveLength(1);
    expect(result.purchaseLines[0].quantity).toBe(6);
    expect(result.purchaseLines[0].availableStock).toBe(50);
    expect(result.subtotalVnd).toBe(146_400);
    expect(result.giftLines).toHaveLength(1);
    expect(result.totalVnd).toBe(176_400);
  });

  it('QuantityExceedsStock throws DomainError 409 INSUFFICIENT_STOCK', () => {
    const catalog = createSampleCatalog();

    expectDomainError(
      () => calculateOrderPricing([{ sku: 'COMBO-DU-LICH', quantity: 21 }], catalog, COMPLETE_HCM_ADDRESS),
      'INSUFFICIENT_STOCK',
      409,
    );
  });

  it('ZeroStockOnComboComponent throws DomainError 409 PRODUCT_OUT_OF_STOCK', () => {
    const catalog = createSampleCatalog();
    catalog.get('PUMP-HAND')!.stockQuantity = 0;

    expectDomainError(
      () => calculateOrderPricing([{ sku: 'COMBO-DU-LICH', quantity: 1 }], catalog, COMPLETE_HCM_ADDRESS),
      'PRODUCT_OUT_OF_STOCK',
      409,
    );
  });

  it('ComboPlusStandaloneExceedsSharedComponentStock throws 409 INSUFFICIENT_STOCK', () => {
    const catalog = createSampleCatalog();
    // BAG-60X40 has 60 in stock. 2 combos need 6 + 55 standalone = 61 > 60!
    const err = expectDomainError(
      () =>
        calculateOrderPricing(
          [
            { sku: 'COMBO-DU-LICH', quantity: 2 },
            { sku: 'BAG-60X40', quantity: 55 },
          ],
          catalog,
          COMPLETE_HCM_ADDRESS,
        ),
      'INSUFFICIENT_STOCK',
      409,
    );
    expect(err.extensions).toMatchObject({
      sku: 'BAG-60X40',
      availableStock: 60,
      requestedQuantity: 61,
    });
  });

  it('ComboConsumesLastHandPump does not award unavailable free gift pump', () => {
    const catalog = createSampleCatalog();
    catalog.get('PUMP-HAND')!.stockQuantity = 1;

    const result = calculateOrderPricing(
      [
        { sku: 'COMBO-DU-LICH', quantity: 1 },
        { sku: 'BAG-70X50', quantity: 6 },
      ],
      catalog,
      COMPLETE_HCM_ADDRESS,
    );

    expect(result.qualifyingSingleBagCount).toBe(6);
    expect(result.giftLines).toHaveLength(0);
  });

  it('GiftPumpStockExhaustedByPurchase does not award unavailable gift', () => {
    const catalog = createSampleCatalog();
    catalog.get('PUMP-HAND')!.stockQuantity = 2;

    const result = calculateOrderPricing(
      [
        { sku: 'BAG-70X50', quantity: 6 },
        { sku: 'PUMP-HAND', quantity: 2 },
      ],
      catalog,
      COMPLETE_HCM_ADDRESS,
    );

    expect(result.qualifyingSingleBagCount).toBe(6);
    expect(result.giftLines).toHaveLength(0);
  });

  it('validates empty cart, invalid quantity, unknown SKU, discontinued SKU, and live CMS gift overrides', () => {
    const catalog = createSampleCatalog();
    catalog.set('OLD-BAG', {
      id: 'old-bag',
      sku: 'OLD-BAG',
      slug: 'old-bag',
      name: 'Túi cũ',
      type: 'SingleBag',
      priceVnd: 15_000,
      isSamplePrice: false,
      saleStatus: 'Discontinued',
      stockQuantity: 10,
    });

    expectDomainError(() => calculateOrderPricing([], catalog, COMPLETE_HCM_ADDRESS), 'CART_EMPTY', 400);
    expectDomainError(
      () => calculateOrderPricing([{ sku: 'BAG-60X40', quantity: 0 }], catalog, COMPLETE_HCM_ADDRESS),
      'INVALID_QUANTITY',
      400,
    );
    expectDomainError(
      () => calculateOrderPricing([{ sku: 'UNKNOWN-SKU', quantity: 1 }], catalog, COMPLETE_HCM_ADDRESS),
      'PRODUCT_NOT_FOUND',
      400,
    );
    expectDomainError(
      () => calculateOrderPricing([{ sku: 'OLD-BAG', quantity: 1 }], catalog, COMPLETE_HCM_ADDRESS),
      'PRODUCT_DISCONTINUED',
      409,
    );

    // Live CMS storefrontContent overrides giftThresholdSingleBags to 4
    const mockCms = {
      home: {
        singleBagSection: {
          giftThresholdSingleBags: 4,
          giftProductSku: 'pump-hand',
        },
      },
    } as unknown as StorefrontContentDocument;

    const resolvedGiftRule = resolveGiftRuleParameters(mockCms);
    expect(resolvedGiftRule).toEqual({
      singleBagThreshold: 4,
      giftProductSku: 'PUMP-HAND',
      allowMultipleGifts: false,
    });

    const cmsResult = calculateOrderPricing(
      [{ sku: 'BAG-60X40', quantity: 4 }],
      catalog,
      buildShippingDestination({ provinceName: 'Hà Nội', districtName: 'Cầu Giấy', wardName: 'Dịch Vọng' }),
      { storefrontContent: mockCms },
    );
    expect(cmsResult.giftThresholdSingleBags).toBe(4);
    expect(cmsResult.giftLines).toHaveLength(1);
    expect(cmsResult.shippingFeeVnd).toBe(30_000);
  });

  it('omits gift without erroring when gift SKU is Discontinued', () => {
    const catalog = createSampleCatalog();
    catalog.get('PUMP-HAND')!.saleStatus = 'Discontinued';

    const result = calculateOrderPricing(
      [{ sku: 'BAG-70X50', quantity: 6 }],
      catalog,
      COMPLETE_HCM_ADDRESS,
    );
    expect(result.qualifyingSingleBagCount).toBe(6);
    expect(result.giftLines).toHaveLength(0);
  });

  it('caps allowMultipleGifts by remaining gift stock after purchase demand', () => {
    const catalog = createSampleCatalog();
    catalog.get('PUMP-HAND')!.stockQuantity = 2;

    // 12 single bags with threshold 6 & allowMultipleGifts=true wants 2 gifts,
    // but 1 pump is already purchased => only 1 remaining for gift.
    const capped = calculateOrderPricing(
      [
        { sku: 'BAG-70X50', quantity: 12 },
        { sku: 'PUMP-HAND', quantity: 1 },
      ],
      catalog,
      COMPLETE_HCM_ADDRESS,
      { giftRule: { allowMultipleGifts: true } },
    );
    expect(capped.giftLines).toHaveLength(1);
    expect(capped.giftLines[0].quantity).toBe(1);

    // Rejects negative quantity even when paired with positive duplicate SKU line
    expectDomainError(
      () =>
        calculateOrderPricing(
          [
            { sku: 'BAG-60X40', quantity: -1 },
            { sku: 'BAG-60X40', quantity: 5 },
          ],
          catalog,
          COMPLETE_HCM_ADDRESS,
        ),
      'INVALID_QUANTITY',
      400,
    );
  });
});
