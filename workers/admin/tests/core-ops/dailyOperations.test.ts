import { beforeEach, describe, expect, it } from 'vitest';
import type { AdminDailyOperationsDto } from '@taman/core';
import {
  buildDailyOperations,
  type DailyOpsOrderInput,
  type DailyOpsProductInput,
} from '../../src/routes/dailyOperations.ts';
import {
  adminFetch,
  assertProblemResponse,
  getTestDb,
  insertTestOrder,
  loginAsAdmin,
  setupFreshSeededDb,
} from './testHelpers.ts';

describe('Admin Core Ops — Daily Operations (UTC+7)', () => {
  beforeEach(async () => {
    await setupFreshSeededDb(getTestDb());
  });

  it('buildDailyOperations matches C# AdminDailyOperationsCalculator exact revenue, top items & stock alerts', () => {
    const nowUtc = '2026-12-09T04:00:00.000Z';
    const fromUtc = '2026-12-08T17:00:00.000Z';
    const toUtc = '2026-12-09T16:59:59.999Z';

    const products: DailyOpsProductInput[] = [
      {
        id: crypto.randomUUID(),
        sku: 'COMBO-DU-LICH',
        slug: 'combo-du-lich',
        name: 'Combo Du Lịch Gọn Nhẹ',
        type: 'Combo',
        dimensionsLabel: null,
        priceVnd: 119_000,
        isSamplePrice: false,
        saleStatus: 'Available',
        stockQuantity: 3,
        lowStockThreshold: 5,
        updatedAtUtc: nowUtc,
        images: [],
      },
      {
        id: crypto.randomUUID(),
        sku: 'BAG-70X50',
        slug: 'tui-70x50',
        name: 'Túi hút chân không 70×50 cm',
        type: 'SingleBag',
        dimensionsLabel: '70×50 cm',
        priceVnd: 24_400,
        isSamplePrice: false,
        saleStatus: 'Available',
        stockQuantity: 150,
        lowStockThreshold: 20,
        updatedAtUtc: nowUtc,
        images: [],
      },
      {
        id: crypto.randomUUID(),
        sku: 'BAG-100X120',
        slug: 'tui-100x120',
        name: 'Túi hút chân không 100×120 cm',
        type: 'SingleBag',
        dimensionsLabel: '100×120 cm',
        priceVnd: null,
        isSamplePrice: true,
        saleStatus: 'PendingPrice',
        stockQuantity: 25,
        lowStockThreshold: 10,
        updatedAtUtc: nowUtc,
        images: [],
      },
      {
        id: crypto.randomUUID(),
        sku: 'PUMP-ELECTRIC',
        slug: 'bom-dien',
        name: 'Bơm điện hút chân không',
        type: 'Pump',
        dimensionsLabel: null,
        priceVnd: 125_000,
        isSamplePrice: false,
        saleStatus: 'OutOfStock',
        stockQuantity: 0,
        lowStockThreshold: 10,
        updatedAtUtc: nowUtc,
        images: [],
      },
      {
        id: crypto.randomUUID(),
        sku: 'COMBO-HEALTHY',
        slug: 'combo-healthy',
        name: 'Combo Cân Bằng',
        type: 'Combo',
        dimensionsLabel: null,
        priceVnd: 169_000,
        isSamplePrice: false,
        saleStatus: 'Available',
        stockQuantity: 12,
        lowStockThreshold: 5,
        updatedAtUtc: nowUtc,
        images: [],
      },
      {
        id: crypto.randomUUID(),
        sku: 'OLD-SKU',
        slug: 'old-sku',
        name: 'Sản phẩm ngừng bán',
        type: 'SingleBag',
        dimensionsLabel: null,
        priceVnd: 15_000,
        isSamplePrice: false,
        saleStatus: 'Discontinued',
        stockQuantity: 0,
        lowStockThreshold: 5,
        updatedAtUtc: nowUtc,
        images: [],
      },
    ];

    const orders: DailyOpsOrderInput[] = [
      {
        id: crypto.randomUUID(),
        publicOrderCode: 'TA-20261209-001',
        recipientName: 'Nguyễn Minh Anh',
        recipientPhone: '0912345678',
        paymentMethod: 'VietQr',
        operationalStatus: 'Completed',
        paymentStatus: 'Paid',
        subtotalVnd: 265_400,
        shippingFeeVnd: 30_000,
        totalVnd: 295_400,
        createdAtUtc: nowUtc,
        shipments: [],
        items: [
          {
            productSku: 'COMBO-DU-LICH',
            productNameSnapshot: 'Combo Du Lịch Gọn Nhẹ',
            quantity: 1,
            lineType: 'Purchase',
            lineTotalVnd: 119_000,
          },
          {
            productSku: 'BAG-70X50',
            productNameSnapshot: 'Túi hút chân không 70×50 cm',
            quantity: 6,
            lineType: 'Purchase',
            lineTotalVnd: 146_400,
          },
          {
            productSku: 'PUMP-HAND',
            productNameSnapshot: 'Bơm tay quà tặng',
            quantity: 1,
            lineType: 'Gift',
            lineTotalVnd: 0,
          },
        ],
      },
      {
        id: crypto.randomUUID(),
        publicOrderCode: 'TA-20261209-002',
        recipientName: 'Trần Quốc Bảo',
        recipientPhone: '0987654321',
        paymentMethod: 'Cod',
        operationalStatus: 'New',
        paymentStatus: 'PendingCod',
        subtotalVnd: 238_000,
        shippingFeeVnd: 30_000,
        totalVnd: 268_000,
        createdAtUtc: '2026-12-09T03:40:00.000Z',
        shipments: [],
        items: [
          {
            productSku: 'COMBO-DU-LICH',
            productNameSnapshot: 'Combo Du Lịch Gọn Nhẹ',
            quantity: 2,
            lineType: 'Purchase',
            lineTotalVnd: 238_000,
          },
        ],
      },
      {
        id: crypto.randomUUID(),
        publicOrderCode: 'TA-20261209-003',
        recipientName: 'Đơn Hủy',
        recipientPhone: '0900000000',
        paymentMethod: 'Cod',
        operationalStatus: 'Cancelled',
        paymentStatus: 'PendingCod',
        subtotalVnd: 119_000,
        shippingFeeVnd: 30_000,
        totalVnd: 149_000,
        createdAtUtc: '2026-12-09T03:20:00.000Z',
        shipments: [],
        items: [
          {
            productSku: 'COMBO-DU-LICH',
            productNameSnapshot: 'Combo Du Lịch Gọn Nhẹ',
            quantity: 1,
            lineType: 'Purchase',
            lineTotalVnd: 119_000,
          },
        ],
      },
    ];

    const soldLast7DaysBySku = new Map<string, number>([
      ['COMBO-DU-LICH', 5],
      ['BAG-70X50', 6],
      ['COMBO-HEALTHY', 4],
    ]);

    const result = buildDailyOperations({
      dateLabel: '2026-12-09',
      fromUtc,
      toUtc,
      todayOrders: orders,
      allProducts: products,
      soldLast7DaysBySku,
    });

    // Revenue checks (cancelled excluded)
    expect(result.revenue.totalOrdersCount).toBe(3);
    expect(result.revenue.validOrdersCount).toBe(2);
    expect(result.revenue.completedOrdersCount).toBe(1);
    expect(result.revenue.pendingOrdersCount).toBe(1);
    expect(result.revenue.cancelledOrdersCount).toBe(1);
    expect(result.revenue.grossRevenueVnd).toBe(563_400);
    expect(result.revenue.paidRevenueVnd).toBe(295_400);
    expect(result.revenue.unpaidRevenueVnd).toBe(268_000);
    expect(result.revenue.cancelledValueVnd).toBe(149_000);
    expect(result.revenue.totalItemsSold).toBe(9);
    expect(result.revenue.paymentBreakdown.map((c) => c.paymentMethod)).toEqual(['VietQr', 'Cod']);

    // Top items today (gift excluded, cancelled excluded)
    expect(result.topItemsToday).toHaveLength(2);
    expect(result.topItemsToday[0].sku).toBe('COMBO-DU-LICH');
    expect(result.topItemsToday[0].quantitySold).toBe(3);
    expect(result.topItemsToday[0].ordersCount).toBe(2);
    expect(result.topItemsToday[0].revenueVnd).toBe(357_000);
    expect(result.topItemsToday[0].currentStockQuantity).toBe(3);

    expect(result.topItemsToday[1].sku).toBe('BAG-70X50');
    expect(result.topItemsToday[1].quantitySold).toBe(6);
    expect(result.topItemsToday[1].revenueVnd).toBe(146_400);

    // Stock alerts checks (Discontinued & healthy excluded)
    expect(result.stockAlerts.outOfStockCount).toBe(1);
    expect(result.stockAlerts.lowStockCount).toBe(1);
    expect(result.stockAlerts.shortageCount).toBe(2);
    expect(result.stockAlerts.overstockCount).toBe(2);
    expect(result.stockAlerts.totalAttentionCount).toBe(4);

    // Priority ordering: OutOfStock -> LowStock -> Overstock
    expect(result.stockAlerts.items[0].sku).toBe('PUMP-ELECTRIC');
    expect(result.stockAlerts.items[0].alertType).toBe('OutOfStock');
    expect(result.stockAlerts.items[0].recommendedAction).toBe('Restock');

    expect(result.stockAlerts.items[1].sku).toBe('COMBO-DU-LICH');
    expect(result.stockAlerts.items[1].alertType).toBe('LowStock');

    const overstockSkus = result.stockAlerts.items.slice(2).map((x) => x.sku);
    expect(overstockSkus).toEqual(['BAG-70X50', 'BAG-100X120']);
    expect(result.stockAlerts.items[3].recommendedAction).toBe('SetPriceAndOpen');
  });

  it('GET /api/admin/dashboard/daily-operations respects Vietnam UTC+7 day boundaries, 7-day velocity & rejects invalid date', async () => {
    const { cookie } = await loginAsAdmin();

    // Invalid date formats -> 400 INVALID_DATE_PARAMETER
    const invalid1 = await adminFetch(
      '/api/admin/dashboard/daily-operations?date=2026-02-30',
      { cookie },
    );
    await assertProblemResponse(invalid1, 400, 'INVALID_DATE_PARAMETER');

    const invalid2 = await adminFetch(
      '/api/admin/dashboard/daily-operations?date=09-12-2026',
      { cookie },
    );
    await assertProblemResponse(invalid2, 400, 'INVALID_DATE_PARAMETER');

    // Target VN date: 2026-12-09 => UTC window [2026-12-08T17:00:00.000Z, 2026-12-09T17:00:00.000Z)
    // Order inside window (00:05 VN 2026-12-09)
    await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-VN-IN-1',
      paymentMethod: 'VietQr',
      operationalStatus: 'Completed',
      paymentStatus: 'Paid',
      subtotalVnd: 146_400,
      shippingFeeVnd: 30_000,
      totalVnd: 176_400,
      createdAtUtc: '2026-12-08T17:05:00.000Z',
      items: [
        {
          productSku: 'BAG-70X50',
          productNameSnapshot: 'Túi hút chân không 70×50 cm',
          unitPriceVnd: 24_400,
          quantity: 6,
          lineType: 'Purchase',
          lineTotalVnd: 146_400,
        },
      ],
    });

    // Order BEFORE window (23:59:59 VN 2026-12-08 -> NOT in 2026-12-09, YES in 7-day sales velocity!)
    await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-VN-PREV',
      paymentMethod: 'Cod',
      operationalStatus: 'Completed',
      paymentStatus: 'Paid',
      subtotalVnd: 76_000,
      shippingFeeVnd: 30_000,
      totalVnd: 106_000,
      createdAtUtc: '2026-12-08T16:59:59.000Z',
      items: [
        {
          productSku: 'BAG-60X40',
          productNameSnapshot: 'Túi hút chân không 60×40 cm',
          unitPriceVnd: 19_000,
          quantity: 4,
          lineType: 'Purchase',
          lineTotalVnd: 76_000,
        },
      ],
    });

    // Order AFTER window (00:00:00 VN 2026-12-10 -> NOT in 2026-12-09)
    await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-VN-NEXT',
      paymentMethod: 'Cod',
      operationalStatus: 'New',
      paymentStatus: 'PendingCod',
      subtotalVnd: 100_000,
      shippingFeeVnd: 30_000,
      totalVnd: 130_000,
      createdAtUtc: '2026-12-09T17:00:00.000Z',
    });

    const res = await adminFetch('/api/admin/dashboard/daily-operations?date=2026-12-09', {
      cookie,
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as AdminDailyOperationsDto;

    expect(data.revenue.dateLabel).toBe('2026-12-09');
    expect(data.revenue.fromUtc).toBe('2026-12-08T17:00:00.000Z');
    expect(data.revenue.toUtc).toBe('2026-12-09T16:59:59.999Z');
    expect(data.revenue.totalOrdersCount).toBe(1);
    expect(data.revenue.validOrdersCount).toBe(1);
    expect(data.revenue.grossRevenueVnd).toBe(176_400);
    expect(data.revenue.paidRevenueVnd).toBe(176_400);
    expect(data.todayOrders).toHaveLength(1);
    expect(data.todayOrders[0].publicOrderCode).toBe('TA-VN-IN-1');
    expect(data.todayOrders[0].itemsPreview).toBe('Túi hút chân không 70×50 cm ×6');

    expect(data.topItemsToday).toHaveLength(1);
    expect(data.topItemsToday[0].sku).toBe('BAG-70X50');
    expect(data.topItemsToday[0].revenueSharePercent).toBe(100);

    // BAG-60X40 has stock=120 (>= 3*20=60 -> HighStock overstock alert) AND soldLast7Days=4 from TA-VN-PREV
    const bag60Alert = data.stockAlerts.items.find((item) => item.sku === 'BAG-60X40');
    expect(bag60Alert).toBeDefined();
    expect(bag60Alert!.soldToday).toBe(0);
    expect(bag60Alert!.soldLast7Days).toBe(4);
    expect(bag60Alert!.alertGroup).toBe('Overstock');
  });
});
