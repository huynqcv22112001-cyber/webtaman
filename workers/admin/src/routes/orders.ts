import type { Hono } from 'hono';
import { and, desc, eq, sql } from 'drizzle-orm';
import {
  DomainError,
  ORDER_OPERATIONAL_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  assertOrderStatusTransition,
  buildCatalogBySkuMap,
  comboItems,
  createDb,
  executeAtomicBatch,
  expandPhysicalDemand,
  normalizeVietnameseSearch,
  orders,
  products,
  readJsonBody,
  shouldRestoreInventory,
  type AdminAppEnv,
  type AdminOrderListResponse,
  type DomainComboComponent,
  type DomainProduct,
  type ProductRow,
} from '@taman/core';
import { requireAdmin } from '../middleware/auth.ts';
import {
  getActorSource,
  isPendingWaybillShipment,
  loadOrderWithDetails,
  loadShipmentsByOrderIds,
  normalizeOptionalText,
  orderNotFoundError,
  parseOptionalEnum,
  parseOptionalQueryInt,
  parseRequiredEnum,
  toOrderDetailDto,
  toOrderSummaryDto,
  waybillCreationInProgressError,
} from './ordersShared.ts';

interface RawDeductionRow {
  product_sku: string;
  quantity_delta: number;
}

export function registerOrdersRoutes(app: Hono<AdminAppEnv>): void {
  // 1. GET /api/admin/orders
  app.get('/api/admin/orders', requireAdmin, async (c) => {
    const statusFilter = parseOptionalEnum(
      c.req.query('status'),
      ORDER_OPERATIONAL_STATUSES,
      'status',
    );
    const paymentStatusFilter = parseOptionalEnum(
      c.req.query('paymentStatus'),
      PAYMENT_STATUSES,
      'paymentStatus',
    );
    const paymentMethodFilter = parseOptionalEnum(
      c.req.query('paymentMethod'),
      PAYMENT_METHODS,
      'paymentMethod',
    );
    const rawSearch = c.req.query('search')?.trim() ?? '';
    const safePage = Math.max(1, parseOptionalQueryInt(c.req.query('page'), 1, 'page'));
    const safePageSize = Math.min(
      100,
      Math.max(1, parseOptionalQueryInt(c.req.query('pageSize'), 20, 'pageSize')),
    );

    const db = createDb(c.env.DB);
    const conditions = [];
    if (statusFilter) {
      conditions.push(eq(orders.operationalStatus, statusFilter));
    }
    if (paymentStatusFilter) {
      conditions.push(eq(orders.paymentStatus, paymentStatusFilter));
    }
    if (paymentMethodFilter) {
      conditions.push(eq(orders.paymentMethod, paymentMethodFilter));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    if (!rawSearch) {
      const [countRows, pageOrders] = await Promise.all([
        db
          .select({ count: sql<number>`count(*)` })
          .from(orders)
          .where(whereClause),
        db
          .select()
          .from(orders)
          .where(whereClause)
          .orderBy(desc(orders.createdAtUtc))
          .limit(safePageSize)
          .offset((safePage - 1) * safePageSize),
      ]);

      const totalCount = Number(countRows[0]?.count ?? 0);
      const shipmentsByOrderId = await loadShipmentsByOrderIds(
        c.env.DB,
        pageOrders.map((o) => o.id),
      );

      const response: AdminOrderListResponse = {
        items: pageOrders.map((o) => toOrderSummaryDto(o, shipmentsByOrderId.get(o.id) ?? [])),
        totalCount,
        page: safePage,
        pageSize: safePageSize,
      };
      return c.json(response, 200);
    }

    // Search active: normalize Vietnamese text across order fields and shipment tracking numbers
    const candidateOrders = await db
      .select()
      .from(orders)
      .where(whereClause)
      .orderBy(desc(orders.createdAtUtc));

    const shipmentsByOrderId = await loadShipmentsByOrderIds(
      c.env.DB,
      candidateOrders.map((o) => o.id),
    );

    const needle = normalizeVietnameseSearch(rawSearch);
    const matched = candidateOrders.filter((order) => {
      if (
        normalizeVietnameseSearch(order.publicOrderCode).includes(needle) ||
        normalizeVietnameseSearch(order.recipientName).includes(needle) ||
        normalizeVietnameseSearch(order.recipientPhone).includes(needle)
      ) {
        return true;
      }
      const orderShipments = shipmentsByOrderId.get(order.id) ?? [];
      return orderShipments.some(
        (s) =>
          s.deliveryStatus !== 'WaybillPending' &&
          normalizeVietnameseSearch(s.trackingNumber).includes(needle),
      );
    });

    const totalCount = matched.length;
    const startIndex = (safePage - 1) * safePageSize;
    const paged = matched.slice(startIndex, startIndex + safePageSize);

    const response: AdminOrderListResponse = {
      items: paged.map((o) => toOrderSummaryDto(o, shipmentsByOrderId.get(o.id) ?? [])),
      totalCount,
      page: safePage,
      pageSize: safePageSize,
    };
    return c.json(response, 200);
  });

  // 2. GET /api/admin/orders/:id
  app.get('/api/admin/orders/:id', requireAdmin, async (c) => {
    const id = c.req.param('id');
    const loaded = await loadOrderWithDetails(c.env.DB, id);
    if (!loaded) {
      throw orderNotFoundError(id);
    }
    return c.json(toOrderDetailDto(loaded), 200);
  });

  // 3. PATCH /api/admin/orders/:id/status
  app.patch('/api/admin/orders/:id/status', requireAdmin, async (c) => {
    const id = c.req.param('id');
    const raw = await readJsonBody<{ nextStatus?: unknown; note?: unknown }>(c);
    const nextStatus = parseRequiredEnum(
      raw?.nextStatus,
      ORDER_OPERATIONAL_STATUSES,
      'Trạng thái tiếp theo',
    );
    const note = normalizeOptionalText(raw?.note, 500, 'Ghi chú trạng thái');

    const loaded = await loadOrderWithDetails(c.env.DB, id);
    if (!loaded) {
      throw orderNotFoundError(id);
    }

    const { order } = loaded;
    if (loaded.shipments.some(isPendingWaybillShipment)) {
      throw waybillCreationInProgressError(order.publicOrderCode);
    }

    const previousStatus = order.operationalStatus;
    assertOrderStatusTransition(previousStatus, nextStatus, order.publicOrderCode);

    const utcNow = new Date().toISOString();
    const actor = getActorSource(c.get('adminUser'));
    const statements: D1PreparedStatement[] = [];

    // Restore exact physical warehouse stock when cancelling a previously active order
    if (shouldRestoreInventory(previousStatus, nextStatus) && loaded.items.length > 0) {
      const recordedResult = await c.env.DB.prepare(
        `SELECT product_sku, quantity_delta
        FROM inventory_movements
        WHERE reference_code = ?
          AND movement_type = 'OrderDeduction'
          AND quantity_delta < 0`,
      )
        .bind(order.publicOrderCode)
        .all<RawDeductionRow>();

      const recordedDeductions = recordedResult.results ?? [];
      const db = createDb(c.env.DB);
      const restoreByPhysicalSku = new Map<string, number>();
      let physicalCatalog: ProductRow[] = [];

      if (recordedDeductions.length > 0) {
        for (const row of recordedDeductions) {
          const skuKey = row.product_sku.trim().toUpperCase();
          restoreByPhysicalSku.set(
            skuKey,
            (restoreByPhysicalSku.get(skuKey) ?? 0) + -Number(row.quantity_delta),
          );
        }
        physicalCatalog = await db.select().from(products);
      } else {
        const [allProductRows, allComboRows] = await Promise.all([
          db.select().from(products),
          db.select().from(comboItems),
        ]);
        physicalCatalog = allProductRows;

        const comboMap = new Map<string, DomainComboComponent[]>();
        for (const ci of allComboRows) {
          const key = ci.comboSku.trim().toUpperCase();
          let list = comboMap.get(key);
          if (!list) {
            list = [];
            comboMap.set(key, list);
          }
          list.push({
            comboSku: ci.comboSku,
            componentSku: ci.componentSku,
            quantity: ci.quantity,
            sortOrder: ci.sortOrder,
          });
        }

        const domainCatalog: DomainProduct[] = allProductRows.map((p) => ({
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
          comboComponents: comboMap.get(p.sku.trim().toUpperCase()) ?? [],
        }));

        const catalogBySku = buildCatalogBySkuMap(domainCatalog);
        const orderLines = loaded.items
          .map((item) => {
            const product = catalogBySku.get(item.productSku.trim().toUpperCase());
            return product
              ? { product, quantity: item.quantity, lineType: item.lineType }
              : null;
          })
          .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

        const expanded = expandPhysicalDemand(orderLines, catalogBySku);
        for (const [skuKey, demand] of expanded.entries()) {
          restoreByPhysicalSku.set(skuKey, demand.totalRequiredQuantity);
        }
      }

      for (const product of physicalCatalog) {
        if (product.type === 'Combo') {
          continue;
        }
        const restoreQty = restoreByPhysicalSku.get(product.sku.trim().toUpperCase()) ?? 0;
        if (restoreQty <= 0) {
          continue;
        }

        // Guarded by EXISTS on previousStatus AND NOT EXISTS on WaybillPending,
        // and computes sale_status + movement stock_before/stock_after from live SQL state.
        statements.push(
          c.env.DB.prepare(
            `UPDATE products
            SET stock_quantity = stock_quantity + ?,
                sale_status = CASE
                  WHEN sale_status = 'OutOfStock'
                    AND price_vnd IS NOT NULL
                    AND price_vnd > 0
                    AND stock_quantity + ? > 0
                  THEN 'Available'
                  ELSE sale_status
                END,
                updated_at_utc = ?
            WHERE id = ?
              AND EXISTS (SELECT 1 FROM orders WHERE id = ? AND operational_status = ?)
              AND NOT EXISTS (
                SELECT 1 FROM shipments
                WHERE order_id = ? AND is_active = 1 AND delivery_status = 'WaybillPending'
              )`,
          ).bind(
            restoreQty,
            restoreQty,
            utcNow,
            product.id,
            order.id,
            previousStatus,
            order.id,
          ),
        );

        statements.push(
          c.env.DB.prepare(
            `INSERT INTO inventory_movements (
              id, product_id, product_sku, movement_type, quantity_delta,
              stock_before, stock_after, reference_code, note, created_by_source, created_at_utc
            )
            SELECT
              ?, p.id, p.sku, 'OrderCancellationRestore', ?,
              p.stock_quantity - ?, p.stock_quantity, ?, ?, ?, ?
            FROM products p
            WHERE p.id = ?
              AND EXISTS (SELECT 1 FROM orders WHERE id = ? AND operational_status = ?)
              AND NOT EXISTS (
                SELECT 1 FROM shipments
                WHERE order_id = ? AND is_active = 1 AND delivery_status = 'WaybillPending'
              )`,
          ).bind(
            crypto.randomUUID(),
            restoreQty,
            restoreQty,
            order.publicOrderCode,
            `Hoàn kho linh kiện do hủy đơn ${order.publicOrderCode}`,
            actor,
            utcNow,
            product.id,
            order.id,
            previousStatus,
            order.id,
          ),
        );
      }
    }

    const historyId = crypto.randomUUID();
    statements.push(
      c.env.DB.prepare(
        `INSERT INTO order_status_history (
          id, order_id, status, recorded_at_utc, updated_by_source, note
        )
        SELECT ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM orders WHERE id = ? AND operational_status = ?)
          AND NOT EXISTS (
            SELECT 1 FROM shipments
            WHERE order_id = ? AND is_active = 1 AND delivery_status = 'WaybillPending'
          )`,
      ).bind(
        historyId,
        order.id,
        nextStatus,
        utcNow,
        actor,
        note,
        order.id,
        previousStatus,
        order.id,
      ),
    );

    const updateOrderStmtIndex = statements.length;
    statements.push(
      c.env.DB.prepare(
        `UPDATE orders
        SET operational_status = ?, updated_at_utc = ?
        WHERE id = ?
          AND operational_status = ?
          AND NOT EXISTS (
            SELECT 1 FROM shipments
            WHERE order_id = ? AND is_active = 1 AND delivery_status = 'WaybillPending'
          )`,
      ).bind(nextStatus, utcNow, order.id, previousStatus, order.id),
    );

    const results = await executeAtomicBatch(c.env.DB, statements);
    if ((results[updateOrderStmtIndex]?.meta?.changes ?? 0) < 1) {
      const latest = await loadOrderWithDetails(c.env.DB, order.id);
      if (latest?.shipments.some(isPendingWaybillShipment)) {
        throw waybillCreationInProgressError(order.publicOrderCode);
      }
      throw new DomainError({
        status: 409,
        errorCode: 'INVALID_ORDER_STATUS_TRANSITION',
        title: 'Không thể chuyển trạng thái đơn hàng',
        detail: `Trạng thái đơn ${order.publicOrderCode} đã thay đổi đồng thời. Vui lòng tải lại và thử lại.`,
      });
    }

    const refreshed = await loadOrderWithDetails(c.env.DB, order.id);
    if (!refreshed) {
      throw orderNotFoundError(order.id);
    }

    return c.json(toOrderDetailDto(refreshed), 200);
  });

  // 4. PATCH /api/admin/orders/:id/payment
  app.patch('/api/admin/orders/:id/payment', requireAdmin, async (c) => {
    const id = c.req.param('id');
    const raw = await readJsonBody<{ nextPaymentStatus?: unknown; note?: unknown }>(c);
    const nextPaymentStatus = parseRequiredEnum(
      raw?.nextPaymentStatus,
      PAYMENT_STATUSES,
      'Trạng thái thanh toán',
    );
    const note = normalizeOptionalText(raw?.note, 420, 'Ghi chú đối soát');

    const loaded = await loadOrderWithDetails(c.env.DB, id);
    if (!loaded) {
      throw orderNotFoundError(id);
    }

    const { order } = loaded;
    if (order.operationalStatus === 'Cancelled' && nextPaymentStatus === 'Paid') {
      throw new DomainError({
        status: 409,
        errorCode: 'ORDER_CANCELLED',
        title: 'Đơn hàng đã hủy',
        detail: `Không thể xác nhận đã thanh toán cho đơn ${order.publicOrderCode} đã bị hủy.`,
      });
    }

    const utcNow = new Date().toISOString();
    const actor = getActorSource(c.get('adminUser'));
    const previousPaymentStatus = order.paymentStatus;

    let nextPaidAmountVnd = order.paidAmountVnd;
    let nextPaymentConfirmedAtUtc = order.paymentConfirmedAtUtc;

    if (nextPaymentStatus === 'Paid') {
      nextPaidAmountVnd = Math.max(order.paidAmountVnd, order.totalVnd);
      nextPaymentConfirmedAtUtc = order.paymentConfirmedAtUtc ?? utcNow;
    } else if (
      nextPaymentStatus === 'PendingTransferConfirmation' &&
      order.paidAmountVnd >= order.totalVnd
    ) {
      nextPaidAmountVnd = 0;
      nextPaymentConfirmedAtUtc = null;
    }

    const cancelGuard =
      nextPaymentStatus === 'Paid' ? "AND operational_status <> 'Cancelled'" : '';

    const statements: D1PreparedStatement[] = [
      c.env.DB.prepare(
        `UPDATE orders
        SET payment_status = ?, paid_amount_vnd = ?, payment_confirmed_at_utc = ?, updated_at_utc = ?
        WHERE id = ? ${cancelGuard}`,
      ).bind(nextPaymentStatus, nextPaidAmountVnd, nextPaymentConfirmedAtUtc, utcNow, order.id),
    ];

    if (previousPaymentStatus !== nextPaymentStatus || note !== null) {
      const auditNoteRaw =
        note === null
          ? `Đối soát thanh toán: ${previousPaymentStatus} → ${nextPaymentStatus}`
          : `Đối soát thanh toán (${nextPaymentStatus}): ${note}`;
      const auditNote =
        auditNoteRaw.length <= 500 ? auditNoteRaw : auditNoteRaw.slice(0, 500);

      statements.push(
        c.env.DB.prepare(
          `INSERT INTO order_status_history (
            id, order_id, status, recorded_at_utc, updated_by_source, note
          )
          SELECT ?, ?, operational_status, ?, ?, ?
          FROM orders
          WHERE id = ? ${cancelGuard}`,
        ).bind(crypto.randomUUID(), order.id, utcNow, actor, auditNote, order.id),
      );
    }

    const results = await executeAtomicBatch(c.env.DB, statements);
    if ((results[0]?.meta?.changes ?? 0) < 1 && nextPaymentStatus === 'Paid') {
      throw new DomainError({
        status: 409,
        errorCode: 'ORDER_CANCELLED',
        title: 'Đơn hàng đã hủy',
        detail: `Không thể xác nhận đã thanh toán cho đơn ${order.publicOrderCode} đã bị hủy.`,
      });
    }

    const refreshed = await loadOrderWithDetails(c.env.DB, order.id);
    if (!refreshed) {
      throw orderNotFoundError(order.id);
    }

    return c.json(toOrderDetailDto(refreshed), 200);
  });
}
