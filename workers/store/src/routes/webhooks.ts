import { and, desc, eq, ne, or, sql } from 'drizzle-orm';
import type { Hono } from 'hono';
import {
  applyNhanhWebhook,
  applyVerifiedPayOsPayment,
  createDb,
  DomainError,
  orders,
  PAYOS_ORDER_CODE_REGEX,
  readJsonBody,
  shipments,
  verifyPayOsWebhookSignature,
  verifyWebhookToken,
  type DomainOrderForFlow,
  type DomainShipmentForLifecycle,
  type NhanhWebhookAckResponse,
  type NhanhWebhookDataDto,
  type NhanhWebhookEventInput,
  type NhanhWebhookRequest,
  type OrderRow,
  type PayOsWebhookAckResponse,
  type PayOsWebhookData,
  type PayOsWebhookPayload,
  type ShipmentRow,
  type StoreAppEnv,
  type StoreDb,
} from '@taman/core';
import { parseStoreRuntimeConfig } from '../config.ts';

function toDomainOrderForFlow(row: OrderRow): DomainOrderForFlow {
  return {
    id: row.id,
    publicOrderCode: row.publicOrderCode,
    recipientName: row.recipientName,
    recipientPhone: row.recipientPhone,
    provinceName: row.provinceName,
    districtName: row.districtName,
    wardName: row.wardName,
    streetAddress: row.streetAddress,
    paymentMethod: row.paymentMethod,
    totalVnd: row.totalVnd,
    paidAmountVnd: row.paidAmountVnd,
    operationalStatus: row.operationalStatus,
    paymentStatus: row.paymentStatus,
    paymentConfirmedAtUtc: row.paymentConfirmedAtUtc ?? null,
    paymentTransactionReference: row.paymentTransactionReference ?? null,
    updatedAtUtc: row.updatedAtUtc,
  };
}

function toDomainShipmentForLifecycle(row: ShipmentRow): DomainShipmentForLifecycle {
  return {
    id: row.id,
    orderId: row.orderId,
    carrierName: row.carrierName,
    trackingNumber: row.trackingNumber,
    codAmountVnd: row.codAmountVnd,
    deliveryStatus: row.deliveryStatus,
    carrierStatusCode: row.carrierStatusCode ?? null,
    carrierStatusLabel: row.carrierStatusLabel ?? null,
    carrierUpdatedAtUtc: row.carrierUpdatedAtUtc ?? null,
    codCollectedAmountVnd: row.codCollectedAmountVnd,
    carrierShippingFeeVnd: row.carrierShippingFeeVnd,
    carrierCodFeeVnd: row.carrierCodFeeVnd,
    returnFeeVnd: row.returnFeeVnd,
    codReconciliationStatus: row.codReconciliationStatus,
    reconciliationSource: row.reconciliationSource,
    bankStatementReference: row.bankStatementReference ?? null,
    reconciliationNote: row.reconciliationNote ?? null,
    codCollectedAtUtc: row.codCollectedAtUtc ?? null,
    reconciledAtUtc: row.reconciledAtUtc ?? null,
    settledAtUtc: row.settledAtUtc ?? null,
    updatedAtUtc: row.updatedAtUtc,
  };
}

async function findOrderForPayOsWebhook(
  db: StoreDb,
  data: PayOsWebhookData,
): Promise<OrderRow | null> {
  if (typeof data.orderCode === 'number' && data.orderCode > 0) {
    const byPayOsCode = await db
      .select()
      .from(orders)
      .where(eq(orders.payOsOrderCode, data.orderCode))
      .limit(1);
    if (byPayOsCode[0]) {
      return byPayOsCode[0];
    }
  }

  if (typeof data.description === 'string' && data.description.trim().length > 0) {
    const match = PAYOS_ORDER_CODE_REGEX.exec(data.description);
    if (match?.[0]) {
      const publicCode = match[0].toUpperCase();
      const byPublicCode = await db
        .select()
        .from(orders)
        .where(sql`UPPER(${orders.publicOrderCode}) = ${publicCode}`)
        .limit(1);
      if (byPublicCode[0]) {
        return byPublicCode[0];
      }
    }
  }

  return null;
}

async function findShipmentAndOrderForNhanhWebhook(
  db: StoreDb,
  data: NhanhWebhookDataDto,
): Promise<{ shipment: ShipmentRow; order: OrderRow } | null> {
  const loadWithOrder = async (
    shipmentRow: ShipmentRow | undefined,
  ): Promise<{ shipment: ShipmentRow; order: OrderRow } | null> => {
    if (!shipmentRow) {
      return null;
    }
    const orderRows = await db
      .select()
      .from(orders)
      .where(eq(orders.id, shipmentRow.orderId))
      .limit(1);
    if (!orderRows[0]) {
      return null;
    }
    return { shipment: shipmentRow, order: orderRows[0] };
  };

  if (typeof data.carrierCode === 'string' && data.carrierCode.trim().length > 0) {
    const tracking = data.carrierCode.trim();
    const byTracking = await db
      .select()
      .from(shipments)
      .where(and(eq(shipments.trackingNumber, tracking), ne(shipments.deliveryStatus, 'WaybillPending')))
      .orderBy(desc(shipments.isActive), desc(shipments.createdAtUtc))
      .limit(1);
    const matched = await loadWithOrder(byTracking[0]);
    if (matched) {
      return matched;
    }
  }

  if (typeof data.orderId === 'string' && data.orderId.trim().length > 0) {
    const nhanhId = data.orderId.trim();
    const byNhanhId = await db
      .select()
      .from(shipments)
      .where(and(eq(shipments.nhanhOrderId, nhanhId), ne(shipments.deliveryStatus, 'WaybillPending')))
      .orderBy(desc(shipments.isActive), desc(shipments.createdAtUtc))
      .limit(1);
    const matched = await loadWithOrder(byNhanhId[0]);
    if (matched) {
      return matched;
    }
  }

  if (typeof data.shopOrderId === 'string' && data.shopOrderId.trim().length > 0) {
    const extId = data.shopOrderId.trim();
    const byJoin = await db
      .select({ shipment: shipments, order: orders })
      .from(shipments)
      .innerJoin(orders, eq(shipments.orderId, orders.id))
      .where(
        and(
          ne(shipments.deliveryStatus, 'WaybillPending'),
          or(eq(shipments.externalOrderId, extId), eq(orders.publicOrderCode, extId)),
        ),
      )
      .orderBy(desc(shipments.isActive), desc(shipments.createdAtUtc))
      .limit(1);
    if (byJoin[0]) {
      return byJoin[0];
    }
  }

  return null;
}

export function registerWebhookRoutes(app: Hono<StoreAppEnv>): void {
  app.post('/api/webhooks/payos', async (c) => {
    const rawBody = await readJsonBody(c);
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      throw new DomainError({
        status: 400,
        errorCode: 'PAYOS_INVALID_PAYLOAD',
        title: 'Dữ liệu webhook PayOS không hợp lệ',
        detail: 'Thiếu trường data trong webhook PayOS.',
      });
    }

    const payload = rawBody as PayOsWebhookPayload;
    if (!payload.data || typeof payload.data !== 'object' || Array.isArray(payload.data)) {
      throw new DomainError({
        status: 400,
        errorCode: 'PAYOS_INVALID_PAYLOAD',
        title: 'Dữ liệu webhook PayOS không hợp lệ',
        detail: 'Thiếu trường data trong webhook PayOS.',
      });
    }

    const config = parseStoreRuntimeConfig(c.env);
    const validSignature = await verifyPayOsWebhookSignature(payload, config.payOs.checksumKey);
    if (!validSignature) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          message: 'payos_webhook_invalid_signature',
          orderCode: payload.data.orderCode,
        }),
      );
      throw new DomainError({
        status: 401,
        errorCode: 'PAYOS_INVALID_SIGNATURE',
        title: 'Chữ ký webhook PayOS không hợp lệ',
        detail:
          'Xác thực HMAC-SHA256 chữ ký PayOS thất bại. Trạng thái thanh toán được giữ nguyên.',
      });
    }

    if (
      !payload.success ||
      (typeof payload.code === 'string' &&
        payload.code.trim().length > 0 &&
        payload.code.trim() !== '00')
    ) {
      const ack: PayOsWebhookAckResponse = {
        success: true,
        message: 'PayOS reported non-success event; order payment status unchanged.',
      };
      return c.json(ack, 200);
    }

    const db = createDb(c.env.DB);
    const orderRow = await findOrderForPayOsWebhook(db, payload.data);
    if (!orderRow) {
      throw new DomainError({
        status: 404,
        errorCode: 'ORDER_NOT_FOUND',
        title: 'Không tìm thấy đơn hàng tương ứng webhook PayOS',
        detail: `Không tìm thấy đơn hàng khớp orderCode=${payload.data.orderCode}.`,
      });
    }

    const utcNowIso = new Date().toISOString();
    const orderForFlow = toDomainOrderForFlow(orderRow);
    const outcome = applyVerifiedPayOsPayment(
      orderForFlow,
      payload.data.amount,
      payload.data.reference ?? payload.data.paymentLinkId,
      utcNowIso,
    );

    const historyNote =
      outcome.auditNote.length <= 500 ? outcome.auditNote : outcome.auditNote.slice(0, 500);

    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE orders
         SET paid_amount_vnd = ?,
             payment_status = ?,
             operational_status = ?,
             payment_confirmed_at_utc = ?,
             payment_transaction_reference = ?,
             updated_at_utc = ?
         WHERE id = ?`,
      ).bind(
        orderForFlow.paidAmountVnd,
        orderForFlow.paymentStatus,
        orderForFlow.operationalStatus,
        orderForFlow.paymentConfirmedAtUtc ?? null,
        orderForFlow.paymentTransactionReference ?? null,
        utcNowIso,
        orderRow.id,
      ),
      c.env.DB.prepare(
        `INSERT INTO order_status_history (
          id, order_id, status, recorded_at_utc, updated_by_source, note
        ) VALUES (?, ?, ?, ?, 'webhook:payos', ?)`,
      ).bind(
        crypto.randomUUID(),
        orderRow.id,
        orderForFlow.operationalStatus,
        utcNowIso,
        historyNote,
      ),
    ]);

    console.log(
      JSON.stringify({
        level: 'info',
        message: 'payos_webhook_processed',
        publicOrderCode: orderForFlow.publicOrderCode,
        receivedAmountVnd: payload.data.amount,
        paidAmountVnd: orderForFlow.paidAmountVnd,
        paymentStatus: orderForFlow.paymentStatus,
        operationalStatus: orderForFlow.operationalStatus,
        isPaidInFull: outcome.isPaidInFull,
      }),
    );

    const response: PayOsWebhookAckResponse = {
      success: true,
      message: outcome.isPaidInFull
        ? 'PayOS đã xác nhận thanh toán đủ; số tiền thu hộ gửi hãng = 0đ.'
        : 'Đã ghi nhận một phần thanh toán; giữ trạng thái Chờ thanh toán cho tới khi nhận đủ.',
      publicOrderCode: orderForFlow.publicOrderCode,
      paymentStatus: orderForFlow.paymentStatus,
      paidAmountVnd: orderForFlow.paidAmountVnd,
      codAmountToSendVnd: outcome.isPaidInFull ? 0 : null,
    };

    return c.json(response, 200);
  });

  app.post('/api/webhooks/nhanhvn', async (c) => {
    const rawBody = await readJsonBody(c);
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      throw new DomainError({
        status: 400,
        errorCode: 'NHANHVN_INVALID_PAYLOAD',
        title: 'Dữ liệu webhook Nhanh.vn không hợp lệ',
        detail: 'Thiếu trường data trong webhook Nhanh.vn.',
      });
    }

    const request = rawBody as NhanhWebhookRequest;
    const config = parseStoreRuntimeConfig(c.env);

    if (!verifyWebhookToken(request.webhooksVerifyToken, config.nhanhVn.secretKey)) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          message: 'nhanhvn_webhook_invalid_token',
          event: request.event ?? null,
        }),
      );
      throw new DomainError({
        status: 401,
        errorCode: 'NHANHVN_INVALID_WEBHOOK_TOKEN',
        title: 'Xác thực webhook Nhanh.vn thất bại',
        detail: 'webhooksVerifyToken không khớp cấu hình Store:NhanhVn:SecretKey.',
      });
    }

    if (!request.data || typeof request.data !== 'object' || Array.isArray(request.data)) {
      throw new DomainError({
        status: 400,
        errorCode: 'NHANHVN_INVALID_PAYLOAD',
        title: 'Dữ liệu webhook Nhanh.vn không hợp lệ',
        detail: 'Thiếu trường data trong webhook Nhanh.vn.',
      });
    }

    const data = request.data;
    const db = createDb(c.env.DB);
    const matched = await findShipmentAndOrderForNhanhWebhook(db, data);
    if (!matched) {
      throw new DomainError({
        status: 404,
        errorCode: 'SHIPMENT_NOT_FOUND',
        title: 'Không tìm thấy vận đơn tương ứng',
        detail: `Không tìm thấy vận đơn khớp orderId='${data.orderId ?? ''}', shopOrderId='${data.shopOrderId ?? ''}', carrierCode='${data.carrierCode ?? ''}'.`,
      });
    }

    const utcNowIso = new Date().toISOString();
    const orderForFlow = toDomainOrderForFlow(matched.order);
    const shipmentForLifecycle = toDomainShipmentForLifecycle(matched.shipment);

    const webhookInput: NhanhWebhookEventInput = {
      nhanhOrderId: data.orderId ?? null,
      externalOrderId: data.shopOrderId ?? null,
      carrierCode: data.carrierCode ?? null,
      statusCode: data.status ?? null,
      statusDescription: data.statusName ?? data.description ?? null,
      codCollectedAmountVnd: data.moneyCollected ?? data.codAmount ?? null,
      carrierShippingFeeVnd: data.shipFee ?? null,
      carrierCodFeeVnd: data.codFee ?? null,
      returnFeeVnd: data.returnFee ?? null,
      eventTimeUtc: data.updatedAtUtc ?? null,
    };

    const historyEntry = applyNhanhWebhook(
      orderForFlow,
      shipmentForLifecycle,
      webhookInput,
      utcNowIso,
    );

    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE shipments
         SET delivery_status = ?,
             carrier_status_code = ?,
             carrier_status_label = ?,
             carrier_updated_at_utc = ?,
             cod_collected_amount_vnd = ?,
             carrier_shipping_fee_vnd = ?,
             carrier_cod_fee_vnd = ?,
             return_fee_vnd = ?,
             cod_reconciliation_status = ?,
             cod_collected_at_utc = ?,
             updated_at_utc = ?
         WHERE id = ?`,
      ).bind(
        shipmentForLifecycle.deliveryStatus,
        shipmentForLifecycle.carrierStatusCode ?? null,
        shipmentForLifecycle.carrierStatusLabel ?? null,
        shipmentForLifecycle.carrierUpdatedAtUtc ?? null,
        shipmentForLifecycle.codCollectedAmountVnd,
        shipmentForLifecycle.carrierShippingFeeVnd,
        shipmentForLifecycle.carrierCodFeeVnd,
        shipmentForLifecycle.returnFeeVnd,
        shipmentForLifecycle.codReconciliationStatus,
        shipmentForLifecycle.codCollectedAtUtc ?? null,
        utcNowIso,
        matched.shipment.id,
      ),
      c.env.DB.prepare(
        `UPDATE orders
         SET operational_status = ?,
             payment_status = ?,
             updated_at_utc = ?
         WHERE id = ?`,
      ).bind(
        orderForFlow.operationalStatus,
        orderForFlow.paymentStatus,
        utcNowIso,
        matched.order.id,
      ),
      c.env.DB.prepare(
        `INSERT INTO order_status_history (
          id, order_id, status, recorded_at_utc, updated_by_source, note
        ) VALUES (?, ?, ?, ?, ?, ?)`,
      ).bind(
        historyEntry.id,
        historyEntry.orderId,
        historyEntry.status,
        historyEntry.recordedAtUtc,
        historyEntry.updatedBySource,
        historyEntry.note,
      ),
    ]);

    console.log(
      JSON.stringify({
        level: 'info',
        message: 'nhanhvn_webhook_processed',
        publicOrderCode: orderForFlow.publicOrderCode,
        trackingNumber: shipmentForLifecycle.trackingNumber,
        deliveryStatus: shipmentForLifecycle.deliveryStatus,
        operationalStatus: orderForFlow.operationalStatus,
        paymentStatus: orderForFlow.paymentStatus,
        codReconciliationStatus: shipmentForLifecycle.codReconciliationStatus,
      }),
    );

    const response: NhanhWebhookAckResponse = {
      success: true,
      message: 'Đã đồng bộ trạng thái vận đơn từ Nhanh.vn.',
      publicOrderCode: orderForFlow.publicOrderCode,
      trackingNumber: shipmentForLifecycle.trackingNumber,
      deliveryStatus: shipmentForLifecycle.deliveryStatus,
      operationalStatus: orderForFlow.operationalStatus,
      paymentStatus: orderForFlow.paymentStatus,
      codReconciliationStatus: shipmentForLifecycle.codReconciliationStatus,
    };

    return c.json(response, 200);
  });
}
