import type { Hono } from 'hono';
import {
  buildCatalogBySkuMap,
  comboItems,
  computeEffectiveStock,
  createDb,
  getVietnamDayWindowUtc,
  getVietnamMonthWindowUtc,
  products,
  type AdminAppEnv,
  type AdminDashboardSummaryDto,
  type DomainComboComponent,
  type DomainProduct,
} from '@taman/core';
import { requireAdmin } from '../middleware/auth.ts';

interface OrderSummarySqlRow {
  new_orders_count: number | null;
  pending_transfer_count: number | null;
  packing_orders_count: number | null;
  today_revenue_vnd: number | null;
  month_revenue_vnd: number | null;
}

export function registerDashboardRoutes(app: Hono<AdminAppEnv>): void {
  app.get('/api/admin/dashboard/summary', requireAdmin, async (c) => {
    const now = new Date();
    const todayStartUtc = getVietnamDayWindowUtc(undefined, now).fromUtc;
    const monthStartUtc = getVietnamMonthWindowUtc(now).fromUtc;
    const db = createDb(c.env.DB);

    const [orderStats, allProducts, allComboItems] = await Promise.all([
      c.env.DB.prepare(
        `SELECT
          COALESCE(SUM(CASE WHEN operational_status = 'New' THEN 1 ELSE 0 END), 0) AS new_orders_count,
          COALESCE(SUM(CASE WHEN payment_status = 'PendingTransferConfirmation' AND operational_status <> 'Cancelled' THEN 1 ELSE 0 END), 0) AS pending_transfer_count,
          COALESCE(SUM(CASE WHEN operational_status = 'Packing' THEN 1 ELSE 0 END), 0) AS packing_orders_count,
          COALESCE(SUM(CASE WHEN operational_status <> 'Cancelled' AND created_at_utc >= ? THEN total_vnd ELSE 0 END), 0) AS today_revenue_vnd,
          COALESCE(SUM(CASE WHEN operational_status <> 'Cancelled' AND created_at_utc >= ? THEN total_vnd ELSE 0 END), 0) AS month_revenue_vnd
        FROM orders`,
      )
        .bind(todayStartUtc, monthStartUtc)
        .first<OrderSummarySqlRow>(),
      db.select().from(products),
      db.select().from(comboItems),
    ]);

    const comboItemsByComboSku = new Map<string, DomainComboComponent[]>();
    for (const ci of allComboItems) {
      const key = ci.comboSku.trim().toUpperCase();
      let list = comboItemsByComboSku.get(key);
      if (!list) {
        list = [];
        comboItemsByComboSku.set(key, list);
      }
      list.push({
        comboSku: ci.comboSku,
        componentSku: ci.componentSku,
        quantity: ci.quantity,
        sortOrder: ci.sortOrder,
      });
    }

    const domainProducts: DomainProduct[] = allProducts.map((p) => ({
      id: p.id,
      sku: p.sku,
      slug: p.slug,
      name: p.name,
      type: p.type,
      dimensionsLabel: p.dimensionsLabel,
      priceVnd: p.priceVnd,
      isSamplePrice: p.isSamplePrice,
      saleStatus: p.saleStatus,
      stockQuantity: p.stockQuantity,
      lowStockThreshold: p.lowStockThreshold,
      comboComponents: comboItemsByComboSku.get(p.sku.trim().toUpperCase()) ?? [],
    }));

    const catalogBySku = buildCatalogBySkuMap(domainProducts);

    let outOfStockCount = 0;
    let pendingPriceCount = 0;
    let lowStockCount = 0;
    let totalPhysicalUnits = 0;

    for (const p of domainProducts) {
      if (p.saleStatus === 'PendingPrice' || p.priceVnd === null) {
        pendingPriceCount += 1;
      }

      const effectiveStock = computeEffectiveStock(p, catalogBySku).availableStock;

      if (p.saleStatus === 'OutOfStock' || (p.saleStatus === 'Available' && effectiveStock <= 0)) {
        outOfStockCount += 1;
      }

      if (p.type !== 'Combo' && p.saleStatus !== 'Discontinued') {
        totalPhysicalUnits += p.stockQuantity;
        const threshold = p.lowStockThreshold ?? 10;
        if (p.stockQuantity > 0 && p.stockQuantity <= threshold) {
          lowStockCount += 1;
        }
      }
    }

    const dto: AdminDashboardSummaryDto = {
      newOrdersCount: Number(orderStats?.new_orders_count ?? 0),
      pendingTransferCount: Number(orderStats?.pending_transfer_count ?? 0),
      packingOrdersCount: Number(orderStats?.packing_orders_count ?? 0),
      outOfStockProductsCount: outOfStockCount,
      pendingPriceProductsCount: pendingPriceCount,
      todayRevenueVnd: Number(orderStats?.today_revenue_vnd ?? 0),
      monthRevenueVnd: Number(orderStats?.month_revenue_vnd ?? 0),
      lowStockProductsCount: lowStockCount,
      totalStockUnits: totalPhysicalUnits,
    };

    return c.json(dto, 200);
  });
}
