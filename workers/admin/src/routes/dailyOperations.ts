import type { Hono } from 'hono';
import { asc } from 'drizzle-orm';
import {
  createDb,
  getVietnamDayWindowUtc,
  productImages,
  products,
  type AdminAppEnv,
  type AdminDailyOperationsDto,
  type AdminDailyRevenueChannelDto,
  type AdminStockAlertItemDto,
  type AdminStockAlertsSummaryDto,
  type AdminTodayOrderItemDto,
  type AdminTodayRevenueSummaryDto,
  type AdminTopTodayItemDto,
  type OrderItemLineType,
  type OrderOperationalStatus,
  type PaymentMethod,
  type PaymentStatus,
  type ProductSaleStatus,
  type ProductType,
} from '@taman/core';
import { requireAdmin } from '../middleware/auth.ts';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export interface DailyOpsOrderItemInput {
  productSku: string;
  productNameSnapshot: string;
  quantity: number;
  lineType: OrderItemLineType;
  lineTotalVnd: number;
}

export interface DailyOpsShipmentInput {
  trackingNumber: string;
  createdAtUtc: string;
}

export interface DailyOpsOrderInput {
  id: string;
  publicOrderCode: string;
  recipientName: string;
  recipientPhone: string;
  paymentMethod: PaymentMethod;
  operationalStatus: OrderOperationalStatus;
  paymentStatus: PaymentStatus;
  subtotalVnd: number;
  shippingFeeVnd: number;
  totalVnd: number;
  createdAtUtc: string;
  items: DailyOpsOrderItemInput[];
  shipments: DailyOpsShipmentInput[];
}

export interface DailyOpsProductImageInput {
  imageUrl: string;
  sortOrder: number;
  isPrimary: boolean;
}

export interface DailyOpsProductInput {
  id: string;
  sku: string;
  slug: string;
  name: string;
  type: ProductType;
  dimensionsLabel: string | null;
  priceVnd: number | null;
  isSamplePrice: boolean;
  saleStatus: ProductSaleStatus;
  stockQuantity: number;
  lowStockThreshold: number;
  updatedAtUtc: string;
  images: DailyOpsProductImageInput[];
}

interface RawOrderRow {
  id: string;
  public_order_code: string;
  recipient_name: string;
  recipient_phone: string;
  payment_method: PaymentMethod;
  operational_status: OrderOperationalStatus;
  payment_status: PaymentStatus;
  subtotal_vnd: number;
  shipping_fee_vnd: number;
  total_vnd: number;
  created_at_utc: string;
}

interface RawOrderItemRow {
  order_id: string;
  product_sku: string;
  product_name_snapshot: string;
  quantity: number;
  line_type: OrderItemLineType;
  line_total_vnd: number;
}

interface RawOrderShipmentRow {
  order_id: string;
  tracking_number: string;
  created_at_utc: string;
}

interface RawRecentSalesRow {
  sku: string;
  quantity_sold: number | null;
}

interface ChannelStats {
  orders: number;
  paidOrders: number;
  pendingOrders: number;
  revenue: number;
  paidRevenue: number;
}

interface SkuTodayStats {
  sku: string;
  productName: string;
  qty: number;
  ordersCount: number;
  revenue: number;
}

function compareOrdinalIgnoreCase(a: string, b: string): number {
  const la = a.toLowerCase();
  const lb = b.toLowerCase();
  if (la < lb) return -1;
  if (la > lb) return 1;
  return 0;
}

function resolvePrimaryImageUrl(images: readonly DailyOpsProductImageInput[]): string | null {
  if (images.length === 0) {
    return null;
  }
  const sorted = [...images].sort(
    (a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.sortOrder - b.sortOrder,
  );
  return sorted[0]?.imageUrl ?? null;
}

function buildItemsPreview(purchaseItems: readonly DailyOpsOrderItemInput[]): string {
  if (purchaseItems.length === 0) {
    return 'Không có dòng hàng';
  }

  const head = purchaseItems
    .slice(0, 2)
    .map((item) => `${item.productNameSnapshot} ×${item.quantity}`);

  let preview = head.join(', ');
  if (purchaseItems.length > 2) {
    preview += ` +${purchaseItems.length - 2} món`;
  }

  return preview;
}

function buildChannelDto(
  method: PaymentMethod,
  stats: ChannelStats,
): AdminDailyRevenueChannelDto {
  return {
    paymentMethod: method,
    ordersCount: stats.orders,
    paidOrdersCount: stats.paidOrders,
    pendingOrdersCount: stats.pendingOrders,
    revenueVnd: stats.revenue,
    paidRevenueVnd: stats.paidRevenue,
  };
}

function isProductDirectPurchasable(product: DailyOpsProductInput): boolean {
  return (
    product.saleStatus === 'Available' &&
    product.priceVnd !== null &&
    product.priceVnd > 0 &&
    product.stockQuantity > 0
  );
}

export function evaluateStockAlerts(
  allProducts: readonly DailyOpsProductInput[],
  soldTodayBySku: ReadonlyMap<string, number>,
  soldLast7DaysBySku: ReadonlyMap<string, number>,
): AdminStockAlertsSummaryDto {
  const alertItems: AdminStockAlertItemDto[] = [];
  let outOfStockCount = 0;
  let lowStockCount = 0;
  let overstockCount = 0;
  let overstockUnits = 0;
  let overstockValueVnd = 0;

  for (const product of allProducts) {
    if (product.saleStatus === 'Discontinued') {
      continue;
    }

    const skuKey = product.sku.toUpperCase();
    const soldToday = soldTodayBySku.get(skuKey) ?? 0;
    const soldLast7Days = soldLast7DaysBySku.get(skuKey) ?? 0;
    const estimatedValueVnd = (product.priceVnd ?? 0) * Math.max(0, product.stockQuantity);
    const primaryImageUrl = resolvePrimaryImageUrl(product.images);
    const isPurchasable = isProductDirectPurchasable(product);

    if (product.saleStatus === 'OutOfStock' || product.stockQuantity <= 0) {
      outOfStockCount += 1;
      const suggestedQty = Math.max(Math.max(product.lowStockThreshold, 5) * 2, 20);
      const reason =
        product.stockQuantity <= 0
          ? 'Tồn kho bằng 0, sản phẩm đang bị khóa mua trên cửa hàng.'
          : `Đang gắn trạng thái Tạm hết hàng (tồn hiện tại ${product.stockQuantity} sp).`;

      alertItems.push({
        productId: product.id,
        sku: product.sku,
        slug: product.slug,
        name: product.name,
        type: product.type,
        dimensionsLabel: product.dimensionsLabel,
        primaryImageUrl,
        priceVnd: product.priceVnd,
        isSamplePrice: product.isSamplePrice,
        saleStatus: product.saleStatus,
        isPurchasable,
        stockQuantity: product.stockQuantity,
        lowStockThreshold: product.lowStockThreshold,
        soldToday,
        soldLast7Days,
        estimatedStockValueVnd: estimatedValueVnd,
        alertGroup: 'Shortage',
        alertType: 'OutOfStock',
        recommendedAction: 'Restock',
        suggestedRestockQuantity: suggestedQty,
        reason,
        updatedAtUtc: product.updatedAtUtc,
      });
      continue;
    }

    if (product.stockQuantity <= product.lowStockThreshold) {
      lowStockCount += 1;
      const targetSafeStock = Math.max(
        product.lowStockThreshold * 2,
        product.lowStockThreshold + 10,
      );
      const suggestedQty = Math.max(targetSafeStock - product.stockQuantity, 10);
      const reason = `Chỉ còn ${product.stockQuantity} sp (ngưỡng cảnh báo ≤ ${product.lowStockThreshold}).`;

      alertItems.push({
        productId: product.id,
        sku: product.sku,
        slug: product.slug,
        name: product.name,
        type: product.type,
        dimensionsLabel: product.dimensionsLabel,
        primaryImageUrl,
        priceVnd: product.priceVnd,
        isSamplePrice: product.isSamplePrice,
        saleStatus: product.saleStatus,
        isPurchasable,
        stockQuantity: product.stockQuantity,
        lowStockThreshold: product.lowStockThreshold,
        soldToday,
        soldLast7Days,
        estimatedStockValueVnd: estimatedValueVnd,
        alertGroup: 'Shortage',
        alertType: 'LowStock',
        recommendedAction: 'Restock',
        suggestedRestockQuantity: suggestedQty,
        reason,
        updatedAtUtc: product.updatedAtUtc,
      });
      continue;
    }

    const isPendingPriceWithStock =
      product.saleStatus === 'PendingPrice' ||
      product.priceVnd === null ||
      product.priceVnd <= 0;
    const highStockFloor = Math.max(product.lowStockThreshold * 3, 40);
    const isHighStock = product.stockQuantity >= highStockFloor;
    const isSlowMoving =
      soldLast7Days === 0 &&
      product.stockQuantity >= Math.max(product.lowStockThreshold * 2, 20);

    if (isPendingPriceWithStock || isHighStock || isSlowMoving) {
      overstockCount += 1;
      overstockUnits += product.stockQuantity;
      overstockValueVnd += estimatedValueVnd;

      let recommendedAction: string;
      let reason: string;

      if (isPendingPriceWithStock) {
        recommendedAction = 'SetPriceAndOpen';
        reason = `Đang tồn ${product.stockQuantity} sp trong kho nhưng chưa duyệt giá mở bán.`;
      } else if (isHighStock) {
        recommendedAction = 'ClearanceOrExport';
        const ratio =
          product.lowStockThreshold > 0
            ? Math.round((product.stockQuantity / product.lowStockThreshold) * 10) / 10
            : 0;
        const ratioText = ratio > 0 ? ` (gấp ${ratio}× ngưỡng)` : '';
        reason =
          soldLast7Days === 0
            ? `Tồn cao ${product.stockQuantity} sp${ratioText} · chưa bán đơn nào trong 7 ngày.`
            : `Tồn cao ${product.stockQuantity} sp${ratioText} · bán ${soldLast7Days} sp trong 7 ngày.`;
      } else {
        recommendedAction = 'ClearanceOrExport';
        reason = `Chậm luân chuyển: tồn ${product.stockQuantity} sp · 0 đơn bán trong 7 ngày qua.`;
      }

      alertItems.push({
        productId: product.id,
        sku: product.sku,
        slug: product.slug,
        name: product.name,
        type: product.type,
        dimensionsLabel: product.dimensionsLabel,
        primaryImageUrl,
        priceVnd: product.priceVnd,
        isSamplePrice: product.isSamplePrice,
        saleStatus: product.saleStatus,
        isPurchasable,
        stockQuantity: product.stockQuantity,
        lowStockThreshold: product.lowStockThreshold,
        soldToday,
        soldLast7Days,
        estimatedStockValueVnd: estimatedValueVnd,
        alertGroup: 'Overstock',
        alertType: 'Overstock',
        recommendedAction,
        suggestedRestockQuantity: 0,
        reason,
        updatedAtUtc: product.updatedAtUtc,
      });
    }
  }

  const priorityRank = (alertType: string): number => {
    if (alertType === 'OutOfStock') return 0;
    if (alertType === 'LowStock') return 1;
    return 2;
  };

  alertItems.sort((a, b) => {
    const pDiff = priorityRank(a.alertType) - priorityRank(b.alertType);
    if (pDiff !== 0) return pDiff;

    const aQtySort = a.alertGroup === 'Shortage' ? a.stockQuantity : -a.stockQuantity;
    const bQtySort = b.alertGroup === 'Shortage' ? b.stockQuantity : -b.stockQuantity;
    if (aQtySort !== bQtySort) return aQtySort - bQtySort;

    if (b.estimatedStockValueVnd !== a.estimatedStockValueVnd) {
      return b.estimatedStockValueVnd - a.estimatedStockValueVnd;
    }

    return compareOrdinalIgnoreCase(a.sku, b.sku);
  });

  return {
    outOfStockCount,
    lowStockCount,
    shortageCount: outOfStockCount + lowStockCount,
    overstockCount,
    overstockUnits,
    overstockValueVnd,
    totalAttentionCount: outOfStockCount + lowStockCount + overstockCount,
    items: alertItems,
  };
}

export function buildDailyOperations(params: {
  dateLabel: string;
  fromUtc: string;
  toUtc: string;
  todayOrders: readonly DailyOpsOrderInput[];
  allProducts: readonly DailyOpsProductInput[];
  soldLast7DaysBySku: ReadonlyMap<string, number>;
}): AdminDailyOperationsDto {
  const { dateLabel, fromUtc, toUtc, todayOrders, allProducts, soldLast7DaysBySku } = params;

  const productsBySku = new Map<string, DailyOpsProductInput>();
  for (const product of allProducts) {
    productsBySku.set(product.sku.toUpperCase(), product);
  }

  const totalOrdersCount = todayOrders.length;
  let validOrdersCount = 0;
  let pendingOrdersCount = 0;
  let handedToCarrierCount = 0;
  let completedOrdersCount = 0;
  let cancelledOrdersCount = 0;

  let grossRevenueVnd = 0;
  let subtotalRevenueVnd = 0;
  let shippingFeeRevenueVnd = 0;
  let paidRevenueVnd = 0;
  let unpaidRevenueVnd = 0;
  let cancelledValueVnd = 0;
  let totalItemsSold = 0;

  const channelAgg: Record<PaymentMethod, ChannelStats> = {
    Cod: { orders: 0, paidOrders: 0, pendingOrders: 0, revenue: 0, paidRevenue: 0 },
    VietQr: { orders: 0, paidOrders: 0, pendingOrders: 0, revenue: 0, paidRevenue: 0 },
  };

  const skuTodayAgg = new Map<string, SkuTodayStats>();
  const todayOrderItems: AdminTodayOrderItemDto[] = [];

  for (const order of todayOrders) {
    const purchaseItems = order.items
      .filter((item) => item.lineType === 'Purchase')
      .sort(
        (a, b) =>
          b.lineTotalVnd - a.lineTotalVnd ||
          compareOrdinalIgnoreCase(a.productSku, b.productSku),
      );

    let orderItemsCount = 0;
    for (const item of purchaseItems) {
      orderItemsCount += item.quantity;
    }

    const itemsPreview = buildItemsPreview(purchaseItems);
    const latestTracking =
      order.shipments.length > 0
        ? [...order.shipments].sort((a, b) => b.createdAtUtc.localeCompare(a.createdAtUtc))[0]
            ?.trackingNumber ?? null
        : null;

    todayOrderItems.push({
      id: order.id,
      publicOrderCode: order.publicOrderCode,
      recipientName: order.recipientName,
      recipientPhone: order.recipientPhone,
      paymentMethod: order.paymentMethod,
      operationalStatus: order.operationalStatus,
      paymentStatus: order.paymentStatus,
      subtotalVnd: order.subtotalVnd,
      shippingFeeVnd: order.shippingFeeVnd,
      totalVnd: order.totalVnd,
      itemsCount: orderItemsCount,
      itemsPreview,
      trackingNumber: latestTracking,
      createdAtUtc: order.createdAtUtc,
    });

    if (order.operationalStatus === 'Cancelled') {
      cancelledOrdersCount += 1;
      cancelledValueVnd += order.totalVnd;
      continue;
    }

    validOrdersCount += 1;
    grossRevenueVnd += order.totalVnd;
    subtotalRevenueVnd += order.subtotalVnd;
    shippingFeeRevenueVnd += order.shippingFeeVnd;
    totalItemsSold += orderItemsCount;

    switch (order.operationalStatus) {
      case 'New':
      case 'Confirmed':
      case 'Packing':
        pendingOrdersCount += 1;
        break;
      case 'HandedToCarrier':
        handedToCarrierCount += 1;
        break;
      case 'Completed':
        completedOrdersCount += 1;
        break;
      default:
        break;
    }

    const isPaid = order.paymentStatus === 'Paid';
    if (isPaid) {
      paidRevenueVnd += order.totalVnd;
    } else {
      unpaidRevenueVnd += order.totalVnd;
    }

    const channel = channelAgg[order.paymentMethod];
    if (channel) {
      channel.orders += 1;
      channel.paidOrders += isPaid ? 1 : 0;
      channel.pendingOrders += isPaid ? 0 : 1;
      channel.revenue += order.totalVnd;
      channel.paidRevenue += isPaid ? order.totalVnd : 0;
    }

    const seenSkusInOrder = new Set<string>();
    for (const item of purchaseItems) {
      const skuKey = item.productSku.toUpperCase();
      const incrementOrder = seenSkusInOrder.has(skuKey) ? 0 : 1;
      seenSkusInOrder.add(skuKey);

      const existing = skuTodayAgg.get(skuKey);
      if (existing) {
        existing.qty += item.quantity;
        existing.ordersCount += incrementOrder;
        existing.revenue += item.lineTotalVnd;
      } else {
        skuTodayAgg.set(skuKey, {
          sku: item.productSku,
          productName: item.productNameSnapshot,
          qty: item.quantity,
          ordersCount: incrementOrder,
          revenue: item.lineTotalVnd,
        });
      }
    }
  }

  const averageOrderValueVnd =
    validOrdersCount > 0 ? Math.trunc(grossRevenueVnd / validOrdersCount) : 0;

  const paymentBreakdown: AdminDailyRevenueChannelDto[] = [
    buildChannelDto('VietQr', channelAgg.VietQr),
    buildChannelDto('Cod', channelAgg.Cod),
  ];

  const revenueSummary: AdminTodayRevenueSummaryDto = {
    dateLabel,
    fromUtc,
    toUtc,
    totalOrdersCount,
    validOrdersCount,
    pendingOrdersCount,
    handedToCarrierCount,
    completedOrdersCount,
    cancelledOrdersCount,
    grossRevenueVnd,
    subtotalRevenueVnd,
    shippingFeeRevenueVnd,
    paidRevenueVnd,
    unpaidRevenueVnd,
    cancelledValueVnd,
    averageOrderValueVnd,
    totalItemsSold,
    paymentBreakdown,
  };

  let totalTopSkuRevenue = 0;
  for (const stats of skuTodayAgg.values()) {
    totalTopSkuRevenue += stats.revenue;
  }

  const topItemsToday: AdminTopTodayItemDto[] = [...skuTodayAgg.values()]
    .sort(
      (a, b) =>
        b.revenue - a.revenue ||
        b.qty - a.qty ||
        compareOrdinalIgnoreCase(a.sku, b.sku),
    )
    .slice(0, 12)
    .map((entry, index) => {
      const product = productsBySku.get(entry.sku.toUpperCase()) ?? null;
      const sharePct =
        totalTopSkuRevenue > 0
          ? Math.round((entry.revenue * 100 / totalTopSkuRevenue) * 10) / 10
          : 0;

      return {
        rank: index + 1,
        productId: product?.id ?? null,
        sku: entry.sku,
        productName: product?.name ?? entry.productName,
        type: product?.type ?? null,
        dimensionsLabel: product?.dimensionsLabel ?? null,
        primaryImageUrl: product ? resolvePrimaryImageUrl(product.images) : null,
        quantitySold: entry.qty,
        ordersCount: entry.ordersCount,
        revenueVnd: entry.revenue,
        revenueSharePercent: sharePct,
        currentStockQuantity: product?.stockQuantity ?? null,
        lowStockThreshold: product?.lowStockThreshold ?? null,
        saleStatus: product?.saleStatus ?? null,
      };
    });

  const soldTodayBySku = new Map<string, number>();
  for (const [skuKey, stats] of skuTodayAgg.entries()) {
    soldTodayBySku.set(skuKey, stats.qty);
  }

  const stockAlerts = evaluateStockAlerts(allProducts, soldTodayBySku, soldLast7DaysBySku);

  return {
    revenue: revenueSummary,
    todayOrders: todayOrderItems,
    topItemsToday,
    stockAlerts,
  };
}

export function registerDailyOperationsRoutes(app: Hono<AdminAppEnv>): void {
  app.get('/api/admin/dashboard/daily-operations', requireAdmin, async (c) => {
    const window = getVietnamDayWindowUtc(c.req.query('date'));
    const dayStartUtc = window.fromUtc;
    const dayEndUtc = window.toUtc;
    const recentSalesStartUtc = new Date(
      new Date(dayEndUtc).getTime() - SEVEN_DAYS_MS,
    ).toISOString();

    const db = createDb(c.env.DB);

    const [
      todayOrdersResult,
      todayOrderItemsResult,
      todayOrderShipmentsResult,
      recentSalesResult,
      allProductRows,
      allImageRows,
    ] = await Promise.all([
      c.env.DB.prepare(
        `SELECT
          id, public_order_code, recipient_name, recipient_phone,
          payment_method, operational_status, payment_status,
          subtotal_vnd, shipping_fee_vnd, total_vnd, created_at_utc
        FROM orders
        WHERE created_at_utc >= ? AND created_at_utc < ?
        ORDER BY created_at_utc DESC
        LIMIT 200`,
      )
        .bind(dayStartUtc, dayEndUtc)
        .all<RawOrderRow>(),
      c.env.DB.prepare(
        `SELECT
          order_id, product_sku, product_name_snapshot, quantity, line_type, line_total_vnd
        FROM order_items
        WHERE order_id IN (
          SELECT id FROM orders
          WHERE created_at_utc >= ? AND created_at_utc < ?
          ORDER BY created_at_utc DESC
          LIMIT 200
        )`,
      )
        .bind(dayStartUtc, dayEndUtc)
        .all<RawOrderItemRow>(),
      c.env.DB.prepare(
        `SELECT order_id, tracking_number, created_at_utc
        FROM shipments
        WHERE order_id IN (
          SELECT id FROM orders
          WHERE created_at_utc >= ? AND created_at_utc < ?
          ORDER BY created_at_utc DESC
          LIMIT 200
        )`,
      )
        .bind(dayStartUtc, dayEndUtc)
        .all<RawOrderShipmentRow>(),
      c.env.DB.prepare(
        `SELECT
          oi.product_sku AS sku,
          COALESCE(SUM(oi.quantity), 0) AS quantity_sold
        FROM order_items oi
        INNER JOIN orders o ON o.id = oi.order_id
        WHERE oi.line_type = 'Purchase'
          AND o.operational_status <> 'Cancelled'
          AND o.created_at_utc >= ?
          AND o.created_at_utc < ?
        GROUP BY oi.product_sku`,
      )
        .bind(recentSalesStartUtc, dayEndUtc)
        .all<RawRecentSalesRow>(),
      db.select().from(products).orderBy(asc(products.displayOrder), asc(products.name)),
      db.select().from(productImages),
    ]);

    const itemsByOrderId = new Map<string, DailyOpsOrderItemInput[]>();
    for (const row of todayOrderItemsResult.results ?? []) {
      let list = itemsByOrderId.get(row.order_id);
      if (!list) {
        list = [];
        itemsByOrderId.set(row.order_id, list);
      }
      list.push({
        productSku: row.product_sku,
        productNameSnapshot: row.product_name_snapshot,
        quantity: Number(row.quantity),
        lineType: row.line_type,
        lineTotalVnd: Number(row.line_total_vnd),
      });
    }

    const shipmentsByOrderId = new Map<string, DailyOpsShipmentInput[]>();
    for (const row of todayOrderShipmentsResult.results ?? []) {
      let list = shipmentsByOrderId.get(row.order_id);
      if (!list) {
        list = [];
        shipmentsByOrderId.set(row.order_id, list);
      }
      list.push({
        trackingNumber: row.tracking_number,
        createdAtUtc: row.created_at_utc,
      });
    }

    const todayOrders: DailyOpsOrderInput[] = (todayOrdersResult.results ?? []).map((row) => ({
      id: row.id,
      publicOrderCode: row.public_order_code,
      recipientName: row.recipient_name,
      recipientPhone: row.recipient_phone,
      paymentMethod: row.payment_method,
      operationalStatus: row.operational_status,
      paymentStatus: row.payment_status,
      subtotalVnd: Number(row.subtotal_vnd),
      shippingFeeVnd: Number(row.shipping_fee_vnd),
      totalVnd: Number(row.total_vnd),
      createdAtUtc: row.created_at_utc,
      items: itemsByOrderId.get(row.id) ?? [],
      shipments: shipmentsByOrderId.get(row.id) ?? [],
    }));

    const soldLast7DaysBySku = new Map<string, number>();
    for (const row of recentSalesResult.results ?? []) {
      const key = row.sku.toUpperCase();
      soldLast7DaysBySku.set(key, (soldLast7DaysBySku.get(key) ?? 0) + Number(row.quantity_sold ?? 0));
    }

    const imagesByProductId = new Map<string, DailyOpsProductImageInput[]>();
    for (const img of allImageRows) {
      let list = imagesByProductId.get(img.productId);
      if (!list) {
        list = [];
        imagesByProductId.set(img.productId, list);
      }
      list.push({
        imageUrl: img.imageUrl,
        sortOrder: img.sortOrder,
        isPrimary: img.isPrimary,
      });
    }

    const allProducts: DailyOpsProductInput[] = allProductRows.map((p) => ({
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
      updatedAtUtc: p.updatedAtUtc,
      images: imagesByProductId.get(p.id) ?? [],
    }));

    const result = buildDailyOperations({
      dateLabel: window.dateLabel,
      fromUtc: window.fromUtc,
      toUtc: window.toInclusiveUtc,
      todayOrders,
      allProducts,
      soldLast7DaysBySku,
    });

    return c.json(result, 200);
  });
}
