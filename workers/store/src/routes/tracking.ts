import { and, eq, sql } from 'drizzle-orm';
import type { Hono } from 'hono';
import {
  createDb,
  DomainError,
  normalizeVietnamesePhone,
  orderItems,
  orders,
  orderStatusHistory,
  products,
  readJsonBody,
  shipments,
  type OrderLookupRequest,
  type OrderLookupResponse,
  type StoreAppEnv,
} from '@taman/core';

export function registerTrackingRoutes(app: Hono<StoreAppEnv>): void {
  app.post('/api/orders/lookup', async (c) => {
    const rawBody = await readJsonBody(c);
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_REQUEST',
        title: 'Dữ liệu yêu cầu không hợp lệ',
        detail: 'Nội dung tra cứu đơn hàng phải là đối tượng JSON hợp lệ.',
      });
    }

    const request = rawBody as Partial<OrderLookupRequest>;
    const code = typeof request.publicOrderCode === 'string' ? request.publicOrderCode.trim().toUpperCase() : '';

    if (!code) {
      throw new DomainError({
        status: 400,
        errorCode: 'VALIDATION_ERROR',
        title: 'Thiếu mã đơn hàng',
        detail: 'Vui lòng nhập mã đơn hàng cần tra cứu.',
      });
    }

    const normalizedPhone = normalizeVietnamesePhone(
      typeof request.recipientPhone === 'string' ? request.recipientPhone : '',
    );

    const db = createDb(c.env.DB);
    const matchingOrders = await db
      .select()
      .from(orders)
      .where(
        and(
          sql`UPPER(${orders.publicOrderCode}) = ${code}`,
          eq(orders.recipientPhone, normalizedPhone),
        ),
      )
      .limit(1);

    const order = matchingOrders[0];
    if (!order) {
      // Intentionally return a single unified message whether the code or phone fails to match.
      throw new DomainError({
        status: 404,
        errorCode: 'ORDER_LOOKUP_NOT_FOUND',
        title: 'Không tìm thấy đơn hàng',
        detail:
          'Không tìm thấy đơn hàng khớp với mã đơn và số điện thoại đã nhập. Vui lòng kiểm tra lại.',
      });
    }

    const [itemRows, historyRows, shipmentRows, productRows] = await Promise.all([
      db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
      db.select().from(orderStatusHistory).where(eq(orderStatusHistory.orderId, order.id)),
      db.select().from(shipments).where(eq(shipments.orderId, order.id)),
      db.select({ sku: products.sku, slug: products.slug }).from(products),
    ]);

    const slugBySku = new Map<string, string>();
    for (const p of productRows) {
      slugBySku.set(p.sku.trim().toUpperCase(), p.slug);
    }

    const sortedItems = [...itemRows].sort((a, b) => {
      const aRank = a.lineType === 'Purchase' ? 0 : 1;
      const bRank = b.lineType === 'Purchase' ? 0 : 1;
      return aRank - bRank || a.productSku.localeCompare(b.productSku);
    });

    const sortedHistory = [...historyRows].sort((a, b) =>
      a.recordedAtUtc.localeCompare(b.recordedAtUtc),
    );

    const sortedShipments = shipmentRows
      .filter((s) => s.deliveryStatus !== 'WaybillPending')
      .sort(
        (a, b) =>
          Number(b.isActive) - Number(a.isActive) || b.createdAtUtc.localeCompare(a.createdAtUtc),
      );

    const shippingAddressSummary = [
      order.streetAddress,
      order.wardName,
      order.districtName,
      order.provinceName,
    ]
      .map((s) => s?.trim() ?? '')
      .filter((s) => s.length > 0)
      .join(', ');

    const response: OrderLookupResponse = {
      publicOrderCode: order.publicOrderCode,
      recipientName: order.recipientName,
      shippingAddressSummary,
      paymentMethod: order.paymentMethod,
      operationalStatus: order.operationalStatus,
      paymentStatus: order.paymentStatus,
      subtotalVnd: order.subtotalVnd,
      shippingFeeVnd: order.shippingFeeVnd,
      totalVnd: order.totalVnd,
      createdAtUtc: order.createdAtUtc,
      items: sortedItems.map((item) => ({
        sku: item.productSku,
        productSlug: slugBySku.get(item.productSku.trim().toUpperCase()) ?? null,
        productName: item.productNameSnapshot,
        unitPriceVnd: item.unitPriceVnd,
        quantity: item.quantity,
        lineType: item.lineType,
        lineTotalVnd: item.lineTotalVnd,
      })),
      statusHistory: sortedHistory.map((h) => ({
        status: h.status,
        recordedAtUtc: h.recordedAtUtc,
        updatedBySource: h.updatedBySource,
        note: h.note ?? null,
      })),
      shipments: sortedShipments.map((s) => ({
        carrierName: s.carrierName,
        trackingNumber: s.trackingNumber,
        createdAtUtc: s.createdAtUtc,
        updatedAtUtc: s.updatedAtUtc,
        deliveryStatus: s.deliveryStatus,
        carrierStatusCode: s.carrierStatusCode ?? null,
        carrierStatusLabel: s.carrierStatusLabel ?? null,
        carrierUpdatedAtUtc: s.carrierUpdatedAtUtc ?? null,
        codAmountVnd: s.codAmountVnd,
        codReconciliationStatus: s.codReconciliationStatus,
        returnFeeVnd: s.returnFeeVnd,
        isActive: Boolean(s.isActive),
      })),
      paidAmountVnd: order.paidAmountVnd,
      packageWeightGrams: order.packageWeightGrams ?? null,
      packageLengthCm: order.packageLengthCm ?? null,
      packageWidthCm: order.packageWidthCm ?? null,
      packageHeightCm: order.packageHeightCm ?? null,
    };

    return c.json(response, 200);
  });
}
