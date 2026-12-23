import type { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import {
  COD_RECONCILIATION_STATUSES,
  DomainError,
  RECONCILIATION_SOURCES,
  applyCodReconciliation,
  buildExternalOrderId,
  computeCodAmountToSend,
  createDb,
  createNhanhVnClient,
  ensureReadyForPacking,
  executeAtomicBatch,
  formatVndNumber,
  isSqliteUniqueConstraintError,
  orders,
  readJsonBody,
  resolveNhanhReconciliationSource,
  shipments,
  validatePackageMeasurements,
  type AdminAppEnv,
  type CodReconciliationStatus,
  type CreateNhanhWaybillResponse,
  type DomainShipmentForLifecycle,
  type NhanhWaybillResult,
  type OrderOperationalStatus,
  type PaymentMethod,
  type ReconciliationSource,
  type ShipmentRow,
} from '@taman/core';
import { getAdminRuntimeConfig } from '../config.ts';
import { requireAdmin } from '../middleware/auth.ts';
import {
  WAYBILL_PENDING_LOCK_TTL_MS,
  compareShipmentsPrimaryFirst,
  getActorSource,
  isCommittedActiveShipment,
  isPendingWaybillShipment,
  loadOrderWithDetails,
  normalizeId,
  normalizeOptionalText,
  normalizeRequiredText,
  orderNotFoundError,
  parseOptionalIntField,
  parseRequiredEnum,
  toAdminShipmentDto,
  toDomainOrderForFlow,
  toOrderDetailDto,
  toWaybillLabelDto,
  waybillCreationInProgressError,
} from './ordersShared.ts';

function buildPackableOrderGuardSql(paymentMethod: PaymentMethod): string {
  const paymentCondition =
    paymentMethod === 'VietQr'
      ? "AND payment_status = 'Paid' AND paid_amount_vnd >= total_vnd"
      : "AND operational_status <> 'New'";
  return `id = ?
    AND operational_status = ?
    AND operational_status NOT IN ('Cancelled', 'Completed', 'Returned')
    ${paymentCondition}`;
}

async function releasePendingWaybillReservation(
  d1: D1Database,
  shipmentId: string,
): Promise<void> {
  try {
    await d1
      .prepare(
        `DELETE FROM shipments
         WHERE id = ? AND delivery_status = 'WaybillPending'`,
      )
      .bind(shipmentId)
      .run();
  } catch (cleanupErr) {
    console.warn(
      JSON.stringify({
        level: 'warn',
        message: 'waybill_pending_reservation_cleanup_failed',
        shipmentId,
        error: cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr),
      }),
    );
  }
}

export function registerOrderShippingRoutes(app: Hono<AdminAppEnv>): void {
  // 5. POST /api/admin/orders/:id/shipments
  app.post('/api/admin/orders/:id/shipments', requireAdmin, async (c) => {
    const id = c.req.param('id');
    const raw = await readJsonBody<{ carrierName?: unknown; trackingNumber?: unknown }>(c);
    const carrierName = normalizeRequiredText(raw?.carrierName, 120, 'Đơn vị vận chuyển');
    const trackingNumber = normalizeRequiredText(raw?.trackingNumber, 120, 'Mã vận đơn');

    const db = createDb(c.env.DB);
    const normalizedId = normalizeId(id);
    const order = await db.query.orders.findFirst({
      where: eq(orders.id, normalizedId),
    });

    if (!order) {
      throw orderNotFoundError(id);
    }

    if (order.operationalStatus === 'Cancelled') {
      throw new DomainError({
        status: 409,
        errorCode: 'ORDER_CANCELLED',
        title: 'Đơn hàng đã hủy',
        detail: `Không thể gắn vận đơn cho đơn ${order.publicOrderCode} đã bị hủy.`,
      });
    }

    const orderShipments = await db
      .select()
      .from(shipments)
      .where(eq(shipments.orderId, order.id));

    if (orderShipments.some(isPendingWaybillShipment)) {
      throw waybillCreationInProgressError(order.publicOrderCode);
    }

    const utcNow = new Date().toISOString();
    const codAmountVnd =
      order.paymentMethod === 'VietQr' ? 0 : Math.max(0, order.totalVnd - order.paidAmountVnd);

    const committedShipments = orderShipments.filter(
      (s) => s.deliveryStatus !== 'WaybillPending',
    );
    const existingShipment =
      committedShipments.find(
        (s) => s.trackingNumber.toLowerCase() === trackingNumber.toLowerCase(),
      ) ?? committedShipments.find((s) => s.isActive);

    const statements: D1PreparedStatement[] = [];
    let resultingShipment: ShipmentRow;
    let primaryWriteIndex = 0;

    if (existingShipment) {
      if (!existingShipment.isActive) {
        statements.push(
          c.env.DB.prepare(
            `UPDATE shipments
            SET is_active = 0, updated_at_utc = ?
            WHERE order_id = ? AND id <> ? AND is_active = 1
              AND delivery_status <> 'WaybillPending'
              AND EXISTS (SELECT 1 FROM orders WHERE id = ? AND operational_status <> 'Cancelled')`,
          ).bind(utcNow, order.id, existingShipment.id, order.id),
        );
      }

      primaryWriteIndex = statements.length;
      statements.push(
        c.env.DB.prepare(
          `UPDATE shipments
          SET carrier_name = ?, tracking_number = ?, cod_amount_vnd = ?, is_active = 1, updated_at_utc = ?
          WHERE id = ?
            AND delivery_status <> 'WaybillPending'
            AND EXISTS (SELECT 1 FROM orders WHERE id = ? AND operational_status <> 'Cancelled')
            AND NOT EXISTS (
              SELECT 1 FROM shipments
              WHERE order_id = ? AND is_active = 1 AND delivery_status = 'WaybillPending'
            )`,
        ).bind(
          carrierName,
          trackingNumber,
          codAmountVnd,
          utcNow,
          existingShipment.id,
          order.id,
          order.id,
        ),
      );

      resultingShipment = {
        ...existingShipment,
        carrierName,
        trackingNumber,
        codAmountVnd,
        isActive: true,
        updatedAtUtc: utcNow,
      };
    } else {
      const shipmentId = crypto.randomUUID();
      const externalOrderId = buildExternalOrderId(order.publicOrderCode);
      const codReconciliationStatus: CodReconciliationStatus =
        codAmountVnd > 0 ? 'PendingCollection' : 'NotApplicable';
      const reconciliationSource: ReconciliationSource = codAmountVnd > 0 ? 'NhanhVn' : 'None';

      primaryWriteIndex = statements.length;
      statements.push(
        c.env.DB.prepare(
          `INSERT INTO shipments (
            id, order_id, carrier_name, tracking_number, external_order_id, is_active,
            weight_grams, length_cm, width_cm, height_cm, cod_amount_vnd,
            delivery_status, carrier_status_code, carrier_status_label, carrier_updated_at_utc,
            cod_collected_amount_vnd, carrier_shipping_fee_vnd, carrier_cod_fee_vnd, return_fee_vnd,
            cod_reconciliation_status, reconciliation_source, created_at_utc, updated_at_utc
          )
          SELECT ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, 'WaybillCreated', 'WaybillCreated', 'Đã tạo vận đơn', ?, 0, 0, 0, 0, ?, ?, ?, ?
          WHERE EXISTS (SELECT 1 FROM orders WHERE id = ? AND operational_status <> 'Cancelled')
            AND NOT EXISTS (
              SELECT 1 FROM shipments
              WHERE order_id = ? AND is_active = 1 AND delivery_status = 'WaybillPending'
            )`,
        ).bind(
          shipmentId,
          order.id,
          carrierName,
          trackingNumber,
          externalOrderId,
          order.packageWeightGrams ?? 0,
          order.packageLengthCm ?? 0,
          order.packageWidthCm ?? 0,
          order.packageHeightCm ?? 0,
          codAmountVnd,
          utcNow,
          codReconciliationStatus,
          reconciliationSource,
          utcNow,
          utcNow,
          order.id,
          order.id,
        ),
      );

      resultingShipment = {
        id: shipmentId,
        orderId: order.id,
        carrierId: null,
        carrierName,
        carrierServiceId: null,
        carrierServiceName: null,
        trackingNumber,
        nhanhOrderId: null,
        externalOrderId,
        idempotencyKey: null,
        isActive: true,
        weightGrams: order.packageWeightGrams ?? 0,
        lengthCm: order.packageLengthCm ?? 0,
        widthCm: order.packageWidthCm ?? 0,
        heightCm: order.packageHeightCm ?? 0,
        codAmountVnd,
        deliveryStatus: 'WaybillCreated',
        carrierStatusCode: 'WaybillCreated',
        carrierStatusLabel: 'Đã tạo vận đơn',
        carrierUpdatedAtUtc: utcNow,
        codCollectedAmountVnd: 0,
        carrierShippingFeeVnd: 0,
        carrierCodFeeVnd: 0,
        returnFeeVnd: 0,
        codReconciliationStatus,
        reconciliationSource,
        bankStatementReference: null,
        reconciliationNote: null,
        codCollectedAtUtc: null,
        reconciledAtUtc: null,
        settledAtUtc: null,
        labelPrintUrl: null,
        createdAtUtc: utcNow,
        updatedAtUtc: utcNow,
      };
    }

    statements.push(
      c.env.DB.prepare(
        `UPDATE orders
        SET updated_at_utc = ?
        WHERE id = ? AND operational_status <> 'Cancelled'`,
      ).bind(utcNow, order.id),
    );

    const results = await executeAtomicBatch(c.env.DB, statements);
    if ((results[primaryWriteIndex]?.meta?.changes ?? 0) < 1) {
      const latest = await loadOrderWithDetails(c.env.DB, order.id);
      if (latest?.shipments.some(isPendingWaybillShipment)) {
        throw waybillCreationInProgressError(order.publicOrderCode);
      }
      if (latest?.order.operationalStatus === 'Cancelled') {
        throw new DomainError({
          status: 409,
          errorCode: 'ORDER_CANCELLED',
          title: 'Đơn hàng đã hủy',
          detail: `Không thể gắn vận đơn cho đơn ${order.publicOrderCode} đã bị hủy.`,
        });
      }
      throw new DomainError({
        status: 409,
        errorCode: 'ORDER_STATUS_CONFLICT',
        title: 'Trạng thái đơn hàng đã thay đổi',
        detail: `Đơn ${order.publicOrderCode} vừa thay đổi đồng thời. Vui lòng tải lại và thử lại.`,
      });
    }

    return c.json(toAdminShipmentDto(resultingShipment), 200);
  });

  // 6. PATCH /api/admin/orders/:id/package
  app.patch('/api/admin/orders/:id/package', requireAdmin, async (c) => {
    const id = c.req.param('id');
    const raw = await readJsonBody<{
      weightGrams?: unknown;
      lengthCm?: unknown;
      widthCm?: unknown;
      heightCm?: unknown;
      note?: unknown;
    }>(c);

    const weightGrams = typeof raw?.weightGrams === 'number' ? raw.weightGrams : Number.NaN;
    const lengthCm = typeof raw?.lengthCm === 'number' ? raw.lengthCm : Number.NaN;
    const widthCm = typeof raw?.widthCm === 'number' ? raw.widthCm : Number.NaN;
    const heightCm = typeof raw?.heightCm === 'number' ? raw.heightCm : Number.NaN;

    validatePackageMeasurements(weightGrams, lengthCm, widthCm, heightCm);

    const loaded = await loadOrderWithDetails(c.env.DB, id);
    if (!loaded) {
      throw orderNotFoundError(id);
    }

    const { order } = loaded;
    if (loaded.shipments.some(isPendingWaybillShipment)) {
      throw waybillCreationInProgressError(order.publicOrderCode);
    }
    ensureReadyForPacking(toDomainOrderForFlow(order));

    const utcNow = new Date().toISOString();
    const actor = getActorSource(c.get('adminUser'));
    const extraNote = normalizeOptionalText(raw?.note, 250, 'Ghi chú đóng gói');
    const expectedStatus = order.operationalStatus;
    const nextOperationalStatus: OrderOperationalStatus =
      expectedStatus === 'Confirmed' ? 'Packing' : expectedStatus;
    const orderGuardSql = buildPackableOrderGuardSql(order.paymentMethod);

    let noteText = `Kho đóng gói & xác nhận kiện: ${formatVndNumber(weightGrams)}g · ${lengthCm}×${widthCm}×${heightCm} cm.`;
    if (extraNote) {
      noteText = `${noteText} ${extraNote}`;
    }
    if (noteText.length > 500) {
      noteText = noteText.slice(0, 500);
    }

    const results = await executeAtomicBatch(c.env.DB, [
      c.env.DB.prepare(
        `INSERT INTO order_status_history (
          id, order_id, status, recorded_at_utc, updated_by_source, note
        )
        SELECT ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM orders WHERE ${orderGuardSql})
          AND NOT EXISTS (
            SELECT 1 FROM shipments
            WHERE order_id = ? AND is_active = 1 AND delivery_status = 'WaybillPending'
          )`,
      ).bind(
        crypto.randomUUID(),
        order.id,
        nextOperationalStatus,
        utcNow,
        actor,
        noteText,
        order.id,
        expectedStatus,
        order.id,
      ),
      c.env.DB.prepare(
        `UPDATE orders
        SET package_weight_grams = ?, package_length_cm = ?, package_width_cm = ?, package_height_cm = ?,
            package_confirmed_at_utc = ?, operational_status = ?, updated_at_utc = ?
        WHERE ${orderGuardSql}
          AND NOT EXISTS (
            SELECT 1 FROM shipments
            WHERE order_id = ? AND is_active = 1 AND delivery_status = 'WaybillPending'
          )`,
      ).bind(
        weightGrams,
        lengthCm,
        widthCm,
        heightCm,
        utcNow,
        nextOperationalStatus,
        utcNow,
        order.id,
        expectedStatus,
        order.id,
      ),
    ]);

    if ((results[1]?.meta?.changes ?? 0) < 1) {
      const latest = await loadOrderWithDetails(c.env.DB, order.id);
      if (latest?.shipments.some(isPendingWaybillShipment)) {
        throw waybillCreationInProgressError(order.publicOrderCode);
      }
      throw new DomainError({
        status: 409,
        errorCode: 'ORDER_NOT_PACKABLE',
        title: 'Đơn hàng không thể đóng gói',
        detail: `Trạng thái đơn ${order.publicOrderCode} đã thay đổi đồng thời. Vui lòng tải lại và thử lại.`,
      });
    }

    const refreshed = await loadOrderWithDetails(c.env.DB, order.id);
    if (!refreshed) {
      throw orderNotFoundError(order.id);
    }

    return c.json(toOrderDetailDto(refreshed), 200);
  });

  // 7. POST /api/admin/orders/:id/waybill
  app.post('/api/admin/orders/:id/waybill', requireAdmin, async (c) => {
    const id = c.req.param('id');
    const raw = await readJsonBody<{
      carrierName?: unknown;
      carrierId?: unknown;
      carrierServiceId?: unknown;
      carrierServiceName?: unknown;
      weightGrams?: unknown;
      lengthCm?: unknown;
      widthCm?: unknown;
      heightCm?: unknown;
      reconciliationSource?: unknown;
      idempotencyKey?: unknown;
      note?: unknown;
    }>(c);

    const carrierName = typeof raw?.carrierName === 'string' ? raw.carrierName.trim() : '';
    if (!carrierName || carrierName.length > 120) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_CARRIER_NAME',
        title: 'Đơn vị vận chuyển không hợp lệ',
        detail: 'Vui lòng chọn hãng vận chuyển hợp lệ (GHN, GHTK, J&T Express...).',
      });
    }

    const carrierId = parseOptionalIntField(raw?.carrierId, 'Mã hãng vận chuyển');
    const carrierServiceId = parseOptionalIntField(raw?.carrierServiceId, 'Mã dịch vụ vận chuyển');
    const carrierServiceName = normalizeOptionalText(
      raw?.carrierServiceName,
      120,
      'Tên dịch vụ vận chuyển',
    );
    const reqWeightGrams = parseOptionalIntField(raw?.weightGrams, 'Cân nặng kiện hàng');
    const reqLengthCm = parseOptionalIntField(raw?.lengthCm, 'Chiều dài kiện hàng');
    const reqWidthCm = parseOptionalIntField(raw?.widthCm, 'Chiều rộng kiện hàng');
    const reqHeightCm = parseOptionalIntField(raw?.heightCm, 'Chiều cao kiện hàng');
    const requestedReconciliationSource =
      raw?.reconciliationSource !== undefined && raw?.reconciliationSource !== null
        ? parseRequiredEnum(
            raw.reconciliationSource,
            RECONCILIATION_SOURCES,
            'Nguồn đối soát COD',
          )
        : null;
    const reqIdempotencyKey = normalizeOptionalText(raw?.idempotencyKey, 128, 'Khóa chống lặp');
    const reqNote = normalizeOptionalText(raw?.note, 500, 'Ghi chú vận đơn');

    const loaded = await loadOrderWithDetails(c.env.DB, id);
    if (!loaded) {
      throw orderNotFoundError(id);
    }

    const { order } = loaded;

    // 1. Idempotency & single-active-waybill-per-parcel guarantee
    const sortedShipments = [...loaded.shipments].sort((a, b) =>
      b.createdAtUtc.localeCompare(a.createdAtUtc),
    );
    const existingCommitted = sortedShipments.find(isCommittedActiveShipment);

    if (existingCommitted) {
      const replayResponse: CreateNhanhWaybillResponse = {
        order: toOrderDetailDto(loaded),
        shipment: toAdminShipmentDto(existingCommitted),
        label: toWaybillLabelDto(order, loaded.items, existingCommitted),
        isIdempotentReplay: true,
        recoveredFromNhanhLookup: false,
        isSimulated: false,
      };
      return c.json(replayResponse, 200);
    }

    const existingPending = sortedShipments.find(isPendingWaybillShipment);
    let reclaimPendingShipment: ShipmentRow | null = null;
    if (existingPending) {
      const pendingUpdatedMs = Date.parse(existingPending.updatedAtUtc);
      const pendingAgeMs = Date.now() - pendingUpdatedMs;
      if (!Number.isFinite(pendingUpdatedMs) || pendingAgeMs < WAYBILL_PENDING_LOCK_TTL_MS) {
        throw waybillCreationInProgressError(order.publicOrderCode);
      }
      reclaimPendingShipment = existingPending;
    }

    // 2. Enforce VietQR paid / COD confirmed & compute exact COD amount to send
    const codAmountVnd = computeCodAmountToSend(toDomainOrderForFlow(order));

    // 3. Require confirmed parcel weight & dimensions
    const weightGrams = reqWeightGrams ?? order.packageWeightGrams ?? 0;
    const lengthCm = reqLengthCm ?? order.packageLengthCm ?? 0;
    const widthCm = reqWidthCm ?? order.packageWidthCm ?? 0;
    const heightCm = reqHeightCm ?? order.packageHeightCm ?? 0;

    if (weightGrams <= 0 || lengthCm <= 0 || widthCm <= 0 || heightCm <= 0) {
      throw new DomainError({
        status: 400,
        errorCode: 'PACKAGE_MEASUREMENTS_REQUIRED',
        title: 'Chưa xác nhận cân nặng và kích thước kiện hàng',
        detail:
          'Kho cần đóng gói và xác nhận cân nặng (g) cùng kích thước Dài × Rộng × Cao (cm) trước khi tạo mã vận đơn.',
      });
    }

    validatePackageMeasurements(weightGrams, lengthCm, widthCm, heightCm);

    const externalOrderId = buildExternalOrderId(order.publicOrderCode);
    const runtimeConfig = getAdminRuntimeConfig(c.env);
    const reconciliationSource = resolveNhanhReconciliationSource(
      codAmountVnd,
      requestedReconciliationSource,
      runtimeConfig.nhanhVn.defaultReconciliationSource,
    );
    const codReconciliationStatus: CodReconciliationStatus =
      codAmountVnd > 0 ? 'PendingCollection' : 'NotApplicable';
    const expectedStatus = order.operationalStatus;
    const orderGuardSql = buildPackableOrderGuardSql(order.paymentMethod);
    const reserveUtcNow = new Date().toISOString();
    const shipmentId = reclaimPendingShipment ? reclaimPendingShipment.id : crypto.randomUUID();

    // 4. Atomically claim intermediate WaybillPending reservation BEFORE calling Nhanh.vn
    //    so concurrent order cancellation or duplicate waybill calls cannot interleave unsafely.
    const reserveStatements: D1PreparedStatement[] = [];
    let reserveWriteIdx = 0;

    if (reclaimPendingShipment) {
      reserveWriteIdx = 0;
      reserveStatements.push(
        c.env.DB.prepare(
          `UPDATE shipments
          SET carrier_id = ?,
              carrier_name = ?,
              carrier_service_id = ?,
              carrier_service_name = ?,
              external_order_id = ?,
              idempotency_key = ?,
              weight_grams = ?,
              length_cm = ?,
              width_cm = ?,
              height_cm = ?,
              cod_amount_vnd = ?,
              cod_reconciliation_status = ?,
              reconciliation_source = ?,
              carrier_status_code = 'WaybillPending',
              carrier_status_label = 'Đang tạo vận đơn',
              carrier_updated_at_utc = ?,
              updated_at_utc = ?
          WHERE id = ?
            AND order_id = ?
            AND is_active = 1
            AND delivery_status = 'WaybillPending'
            AND updated_at_utc = ?
            AND EXISTS (SELECT 1 FROM orders WHERE ${orderGuardSql})`,
        ).bind(
          carrierId,
          carrierName,
          carrierServiceId,
          carrierServiceName,
          externalOrderId,
          reqIdempotencyKey ?? externalOrderId,
          weightGrams,
          lengthCm,
          widthCm,
          heightCm,
          codAmountVnd,
          codReconciliationStatus,
          reconciliationSource,
          reserveUtcNow,
          reserveUtcNow,
          reclaimPendingShipment.id,
          order.id,
          reclaimPendingShipment.updatedAtUtc,
          order.id,
          expectedStatus,
        ),
      );
    } else {
      reserveStatements.push(
        c.env.DB.prepare(
          `UPDATE shipments
          SET is_active = 0, updated_at_utc = ?
          WHERE order_id = ? AND is_active = 1 AND delivery_status = 'Cancelled'`,
        ).bind(reserveUtcNow, order.id),
      );

      reserveWriteIdx = reserveStatements.length;
      reserveStatements.push(
        c.env.DB.prepare(
          `INSERT INTO shipments (
            id, order_id, carrier_id, carrier_name, carrier_service_id, carrier_service_name,
            tracking_number, nhanh_order_id, external_order_id, idempotency_key, is_active,
            weight_grams, length_cm, width_cm, height_cm, cod_amount_vnd,
            delivery_status, carrier_status_code, carrier_status_label, carrier_updated_at_utc,
            cod_collected_amount_vnd, carrier_shipping_fee_vnd, carrier_cod_fee_vnd, return_fee_vnd,
            cod_reconciliation_status, reconciliation_source, label_print_url,
            created_at_utc, updated_at_utc
          )
          SELECT
            ?, ?, ?, ?, ?, ?,
            '', NULL, ?, ?, 1,
            ?, ?, ?, ?, ?,
            'WaybillPending', 'WaybillPending', 'Đang tạo vận đơn', ?,
            0, 0, 0, 0,
            ?, ?, NULL,
            ?, ?
          WHERE EXISTS (SELECT 1 FROM orders WHERE ${orderGuardSql})`,
        ).bind(
          shipmentId,
          order.id,
          carrierId,
          carrierName,
          carrierServiceId,
          carrierServiceName,
          externalOrderId,
          reqIdempotencyKey ?? externalOrderId,
          weightGrams,
          lengthCm,
          widthCm,
          heightCm,
          codAmountVnd,
          reserveUtcNow,
          codReconciliationStatus,
          reconciliationSource,
          reserveUtcNow,
          reserveUtcNow,
          order.id,
          expectedStatus,
        ),
      );
    }

    try {
      const reserveResults = await executeAtomicBatch(c.env.DB, reserveStatements);
      if ((reserveResults[reserveWriteIdx]?.meta?.changes ?? 0) < 1) {
        const reloaded = await loadOrderWithDetails(c.env.DB, order.id);
        const concurrentCommitted = reloaded?.shipments.find(isCommittedActiveShipment);
        if (reloaded && concurrentCommitted) {
          const replayResponse: CreateNhanhWaybillResponse = {
            order: toOrderDetailDto(reloaded),
            shipment: toAdminShipmentDto(concurrentCommitted),
            label: toWaybillLabelDto(reloaded.order, reloaded.items, concurrentCommitted),
            isIdempotentReplay: true,
            recoveredFromNhanhLookup: false,
            isSimulated: false,
          };
          return c.json(replayResponse, 200);
        }
        if (reloaded?.shipments.some(isPendingWaybillShipment)) {
          throw waybillCreationInProgressError(order.publicOrderCode);
        }
        if (reloaded?.order.operationalStatus === 'Cancelled') {
          throw new DomainError({
            status: 409,
            errorCode: 'ORDER_CANCELLED',
            title: 'Đơn hàng đã hủy',
            detail: `Đơn ${order.publicOrderCode} đã bị hủy, không thể tạo vận đơn.`,
          });
        }
        throw new DomainError({
          status: 409,
          errorCode: 'ORDER_STATUS_CONFLICT',
          title: 'Trạng thái đơn hàng đã thay đổi',
          detail: `Trạng thái đơn ${order.publicOrderCode} đã thay đổi đồng thời. Vui lòng tải lại và thử lại.`,
        });
      }
    } catch (err) {
      if (isSqliteUniqueConstraintError(err)) {
        const reloaded = await loadOrderWithDetails(c.env.DB, order.id);
        const concurrentCommitted = reloaded?.shipments.find(isCommittedActiveShipment);
        if (reloaded && concurrentCommitted) {
          const replayResponse: CreateNhanhWaybillResponse = {
            order: toOrderDetailDto(reloaded),
            shipment: toAdminShipmentDto(concurrentCommitted),
            label: toWaybillLabelDto(reloaded.order, reloaded.items, concurrentCommitted),
            isIdempotentReplay: true,
            recoveredFromNhanhLookup: false,
            isSimulated: false,
          };
          return c.json(replayResponse, 200);
        }
        if (reloaded?.shipments.some(isPendingWaybillShipment)) {
          throw waybillCreationInProgressError(order.publicOrderCode);
        }
      }
      throw err;
    }

    // 5. Call Nhanh.vn outside DB transaction (with lost-response lookup recovery first)
    const nhanhClient = createNhanhVnClient(runtimeConfig.nhanhVn);
    let recoveredFromLookup = false;
    let waybillResult: NhanhWaybillResult;

    try {
      const recovered = await nhanhClient.findOrderByExternalId(externalOrderId);
      if (recovered) {
        waybillResult = recovered;
        recoveredFromLookup = true;
      } else {
        waybillResult = await nhanhClient.createWaybill({
          externalOrderId,
          publicOrderCode: order.publicOrderCode,
          recipientName: order.recipientName,
          recipientPhone: order.recipientPhone,
          provinceName: order.provinceName,
          districtName: order.districtName,
          wardName: order.wardName,
          streetAddress: order.streetAddress,
          carrierId,
          carrierName,
          carrierServiceId,
          carrierServiceName,
          weightGrams,
          lengthCm,
          widthCm,
          heightCm,
          codAmountVnd,
          orderTotalVnd: order.totalVnd,
          customerNote: reqNote ?? order.note,
          items: loaded.items.map((item) => ({
            sku: item.productSku,
            name: item.productNameSnapshot,
            quantity: item.quantity,
            priceVnd: item.unitPriceVnd,
          })),
        });
      }
    } catch (err) {
      await releasePendingWaybillReservation(c.env.DB, shipmentId);
      throw err;
    }

    // 6. Atomically finalize WaybillPending -> WaybillCreated & update order ONLY IF
    //    the order is still in the expected non-cancelled operational status in the SAME transaction.
    const utcNow = new Date().toISOString();
    const actor = getActorSource(c.get('adminUser'));
    const resolvedCarrierName = waybillResult.carrierName?.trim() || carrierName;
    const nextStatus: OrderOperationalStatus =
      expectedStatus === 'Confirmed' || expectedStatus === 'Packing'
        ? 'HandedToCarrier'
        : expectedStatus;

    const commitStatements: D1PreparedStatement[] = [];
    const updateShipmentIdx = commitStatements.length;
    commitStatements.push(
      c.env.DB.prepare(
        `UPDATE shipments
        SET carrier_id = ?,
            carrier_name = ?,
            carrier_service_id = ?,
            carrier_service_name = ?,
            tracking_number = ?,
            nhanh_order_id = ?,
            external_order_id = ?,
            idempotency_key = ?,
            weight_grams = ?,
            length_cm = ?,
            width_cm = ?,
            height_cm = ?,
            cod_amount_vnd = ?,
            delivery_status = 'WaybillCreated',
            carrier_status_code = ?,
            carrier_status_label = 'Đã tạo vận đơn',
            carrier_updated_at_utc = ?,
            carrier_shipping_fee_vnd = ?,
            cod_reconciliation_status = ?,
            reconciliation_source = ?,
            label_print_url = ?,
            updated_at_utc = ?
        WHERE id = ?
          AND order_id = ?
          AND is_active = 1
          AND delivery_status = 'WaybillPending'
          AND EXISTS (SELECT 1 FROM orders WHERE ${orderGuardSql})`,
      ).bind(
        waybillResult.carrierId ?? carrierId,
        resolvedCarrierName,
        carrierServiceId,
        waybillResult.carrierServiceName ?? carrierServiceName,
        waybillResult.carrierCode,
        waybillResult.nhanhOrderId,
        externalOrderId,
        reqIdempotencyKey ?? externalOrderId,
        weightGrams,
        lengthCm,
        widthCm,
        heightCm,
        codAmountVnd,
        waybillResult.rawStatusCode ?? 'WaybillCreated',
        utcNow,
        waybillResult.shippingFeeVnd,
        codReconciliationStatus,
        reconciliationSource,
        waybillResult.labelPrintUrl,
        utcNow,
        shipmentId,
        order.id,
        order.id,
        expectedStatus,
      ),
    );

    if (expectedStatus === 'Confirmed') {
      commitStatements.push(
        c.env.DB.prepare(
          `INSERT INTO order_status_history (
            id, order_id, status, recorded_at_utc, updated_by_source, note
          )
          SELECT ?, ?, 'Packing', ?, ?, ?
          WHERE EXISTS (SELECT 1 FROM orders WHERE ${orderGuardSql})
            AND EXISTS (
              SELECT 1 FROM shipments
              WHERE id = ? AND order_id = ? AND delivery_status = 'WaybillCreated'
            )`,
        ).bind(
          crypto.randomUUID(),
          order.id,
          utcNow,
          actor,
          `Kho xác nhận kiện ${formatVndNumber(weightGrams)}g (${lengthCm}×${widthCm}×${heightCm} cm) sẵn sàng gửi.`,
          order.id,
          expectedStatus,
          shipmentId,
          order.id,
        ),
      );
    }

    const recoveryTag = recoveredFromLookup ? ' (khôi phục từ tra cứu Nhanh.vn)' : '';
    const rawWaybillNote = `Đã tạo vận đơn ${resolvedCarrierName} · Mã ${waybillResult.carrierCode}${recoveryTag} · Thu hộ COD: ${formatVndNumber(codAmountVnd)} ₫ · Kiện ${formatVndNumber(weightGrams)}g (${lengthCm}×${widthCm}×${heightCm} cm).`;
    const waybillNote =
      rawWaybillNote.length <= 500 ? rawWaybillNote : rawWaybillNote.slice(0, 500);

    commitStatements.push(
      c.env.DB.prepare(
        `INSERT INTO order_status_history (
          id, order_id, status, recorded_at_utc, updated_by_source, note
        )
        SELECT ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM orders WHERE ${orderGuardSql})
          AND EXISTS (
            SELECT 1 FROM shipments
            WHERE id = ? AND order_id = ? AND delivery_status = 'WaybillCreated'
          )`,
      ).bind(
        crypto.randomUUID(),
        order.id,
        nextStatus,
        utcNow,
        actor,
        waybillNote,
        order.id,
        expectedStatus,
        shipmentId,
        order.id,
      ),
    );

    const updateOrderIdx = commitStatements.length;
    commitStatements.push(
      c.env.DB.prepare(
        `UPDATE orders
        SET package_weight_grams = ?,
            package_length_cm = ?,
            package_width_cm = ?,
            package_height_cm = ?,
            package_confirmed_at_utc = ?,
            operational_status = ?,
            updated_at_utc = ?
        WHERE ${orderGuardSql}
          AND EXISTS (
            SELECT 1 FROM shipments
            WHERE id = ? AND order_id = ? AND delivery_status = 'WaybillCreated'
          )`,
      ).bind(
        weightGrams,
        lengthCm,
        widthCm,
        heightCm,
        order.packageConfirmedAtUtc ?? utcNow,
        nextStatus,
        utcNow,
        order.id,
        expectedStatus,
        shipmentId,
        order.id,
      ),
    );

    const commitResults = await executeAtomicBatch(c.env.DB, commitStatements);
    const shipmentCommitted = (commitResults[updateShipmentIdx]?.meta?.changes ?? 0) >= 1;
    const orderUpdated = (commitResults[updateOrderIdx]?.meta?.changes ?? 0) >= 1;

    if (!shipmentCommitted || !orderUpdated) {
      await releasePendingWaybillReservation(c.env.DB, shipmentId);
      const reloaded = await loadOrderWithDetails(c.env.DB, order.id);

      if (reloaded?.order.operationalStatus === 'Cancelled') {
        throw new DomainError({
          status: 409,
          errorCode: 'ORDER_CANCELLED',
          title: 'Đơn hàng đã bị hủy trong lúc tạo vận đơn',
          detail: `Đơn ${order.publicOrderCode} đã chuyển sang Đã hủy trong lúc chờ Nhanh.vn phản hồi. Trạng thái đơn được giữ nguyên; vui lòng kiểm tra và hủy vận đơn ${waybillResult.carrierCode} trên Nhanh.vn nếu cần.`,
        });
      }

      const concurrentCommitted = reloaded?.shipments.find(isCommittedActiveShipment);
      if (reloaded && concurrentCommitted) {
        const replayResponse: CreateNhanhWaybillResponse = {
          order: toOrderDetailDto(reloaded),
          shipment: toAdminShipmentDto(concurrentCommitted),
          label: toWaybillLabelDto(reloaded.order, reloaded.items, concurrentCommitted),
          isIdempotentReplay: true,
          recoveredFromNhanhLookup: false,
          isSimulated: false,
        };
        return c.json(replayResponse, 200);
      }

      throw new DomainError({
        status: 409,
        errorCode: 'ORDER_STATUS_CONFLICT',
        title: 'Trạng thái đơn hàng đã thay đổi',
        detail: `Trạng thái đơn ${order.publicOrderCode} đã thay đổi đồng thời trong lúc tạo vận đơn. Vui lòng tải lại đơn hàng.`,
      });
    }

    const refreshed = await loadOrderWithDetails(c.env.DB, order.id);
    if (!refreshed) {
      throw orderNotFoundError(order.id);
    }

    const createdShipment =
      refreshed.shipments.find((s) => s.id === shipmentId) ??
      refreshed.shipments.find(isCommittedActiveShipment);
    if (!createdShipment) {
      throw new DomainError({
        status: 500,
        errorCode: 'INTERNAL_SERVER_ERROR',
        title: 'Không thể tải lại vận đơn vừa tạo',
        detail: 'Vận đơn đã được lưu nhưng không thể truy xuất ngay.',
      });
    }

    const response: CreateNhanhWaybillResponse = {
      order: toOrderDetailDto(refreshed),
      shipment: toAdminShipmentDto(createdShipment),
      label: toWaybillLabelDto(refreshed.order, refreshed.items, createdShipment),
      isIdempotentReplay: false,
      recoveredFromNhanhLookup: recoveredFromLookup,
      isSimulated: waybillResult.isSimulated,
    };

    return c.json(response, 200);
  });

  // 8. GET /api/admin/orders/:id/waybill/label
  app.get('/api/admin/orders/:id/waybill/label', requireAdmin, async (c) => {
    const id = c.req.param('id');
    const loaded = await loadOrderWithDetails(c.env.DB, id);
    if (!loaded) {
      throw orderNotFoundError(id);
    }

    const activeShipment = [...loaded.shipments]
      .sort(compareShipmentsPrimaryFirst)
      .find(isCommittedActiveShipment);

    if (!activeShipment) {
      throw new DomainError({
        status: 404,
        errorCode: 'WAYBILL_NOT_CREATED',
        title: 'Đơn hàng chưa có mã vận đơn hiệu lực',
        detail: `Đơn ${loaded.order.publicOrderCode} chưa có mã vận đơn để in tem kho.`,
      });
    }

    return c.json(toWaybillLabelDto(loaded.order, loaded.items, activeShipment), 200);
  });

  // 9. PATCH /api/admin/orders/:id/shipments/:shipmentId/cod-reconciliation
  app.patch(
    '/api/admin/orders/:id/shipments/:shipmentId/cod-reconciliation',
    requireAdmin,
    async (c) => {
      const id = c.req.param('id');
      const shipmentId = c.req.param('shipmentId');
      const raw = await readJsonBody<{
        nextStage?: unknown;
        codCollectedAmountVnd?: unknown;
        carrierShippingFeeVnd?: unknown;
        carrierCodFeeVnd?: unknown;
        returnFeeVnd?: unknown;
        reconciliationSource?: unknown;
        bankStatementReference?: unknown;
        note?: unknown;
      }>(c);

      const nextStage = parseRequiredEnum(
        raw?.nextStage,
        COD_RECONCILIATION_STATUSES,
        'Trạng thái đối soát COD',
      );
      const codCollectedAmountVnd = parseOptionalIntField(
        raw?.codCollectedAmountVnd,
        'Số tiền COD đã thu',
      );
      const carrierShippingFeeVnd = parseOptionalIntField(
        raw?.carrierShippingFeeVnd,
        'Phí vận chuyển hãng',
      );
      const carrierCodFeeVnd = parseOptionalIntField(raw?.carrierCodFeeVnd, 'Phí thu hộ COD');
      const returnFeeVnd = parseOptionalIntField(raw?.returnFeeVnd, 'Phí hoàn hàng');
      const reconciliationSource =
        raw?.reconciliationSource !== undefined && raw?.reconciliationSource !== null
          ? parseRequiredEnum(
              raw.reconciliationSource,
              RECONCILIATION_SOURCES,
              'Nguồn đối soát COD',
            )
          : null;
      const bankStatementReference =
        raw?.bankStatementReference === undefined || raw?.bankStatementReference === null
          ? null
          : typeof raw.bankStatementReference === 'string'
            ? raw.bankStatementReference
            : (() => {
                throw new DomainError({
                  status: 400,
                  errorCode: 'VALIDATION_ERROR',
                  title: 'Dữ liệu yêu cầu chưa hợp lệ',
                  detail: 'Mã sao kê ngân hàng phải là chuỗi ký tự.',
                });
              })();
      const note =
        raw?.note === undefined || raw?.note === null
          ? null
          : typeof raw.note === 'string'
            ? raw.note
            : (() => {
                throw new DomainError({
                  status: 400,
                  errorCode: 'VALIDATION_ERROR',
                  title: 'Dữ liệu yêu cầu chưa hợp lệ',
                  detail: 'Ghi chú đối soát phải là chuỗi ký tự.',
                });
              })();

      const loaded = await loadOrderWithDetails(c.env.DB, id);
      if (!loaded) {
        throw orderNotFoundError(id);
      }

      const normalizedShipmentId = normalizeId(shipmentId);
      const shipment = loaded.shipments.find(
        (s) => s.id.toLowerCase() === normalizedShipmentId,
      );
      if (!shipment) {
        throw new DomainError({
          status: 404,
          errorCode: 'SHIPMENT_NOT_FOUND',
          title: 'Không tìm thấy vận đơn',
          detail: `Không tìm thấy vận đơn '${shipmentId}' trong đơn ${loaded.order.publicOrderCode}.`,
        });
      }

      if (shipment.deliveryStatus === 'WaybillPending') {
        throw waybillCreationInProgressError(loaded.order.publicOrderCode);
      }

      const utcNow = new Date().toISOString();
      const actor = getActorSource(c.get('adminUser'));

      const orderModel = toDomainOrderForFlow(loaded.order);
      const shipmentModel: DomainShipmentForLifecycle = {
        id: shipment.id,
        orderId: shipment.orderId,
        carrierName: shipment.carrierName,
        trackingNumber: shipment.trackingNumber,
        codAmountVnd: shipment.codAmountVnd,
        deliveryStatus: shipment.deliveryStatus,
        carrierStatusCode: shipment.carrierStatusCode,
        carrierStatusLabel: shipment.carrierStatusLabel,
        carrierUpdatedAtUtc: shipment.carrierUpdatedAtUtc,
        codCollectedAmountVnd: shipment.codCollectedAmountVnd,
        carrierShippingFeeVnd: shipment.carrierShippingFeeVnd,
        carrierCodFeeVnd: shipment.carrierCodFeeVnd,
        returnFeeVnd: shipment.returnFeeVnd,
        codReconciliationStatus: shipment.codReconciliationStatus,
        reconciliationSource: shipment.reconciliationSource,
        bankStatementReference: shipment.bankStatementReference,
        reconciliationNote: shipment.reconciliationNote,
        codCollectedAtUtc: shipment.codCollectedAtUtc,
        reconciledAtUtc: shipment.reconciledAtUtc,
        settledAtUtc: shipment.settledAtUtc,
        updatedAtUtc: shipment.updatedAtUtc,
      };

      const historyEntry = applyCodReconciliation(
        orderModel,
        shipmentModel,
        {
          nextStage,
          codCollectedAmountVnd,
          carrierShippingFeeVnd,
          carrierCodFeeVnd,
          returnFeeVnd,
          reconciliationSource,
          bankStatementReference,
          note,
        },
        utcNow,
        actor,
      );

      await executeAtomicBatch(c.env.DB, [
        c.env.DB.prepare(
          `UPDATE shipments
          SET cod_collected_amount_vnd = ?,
              carrier_shipping_fee_vnd = ?,
              carrier_cod_fee_vnd = ?,
              return_fee_vnd = ?,
              cod_reconciliation_status = ?,
              reconciliation_source = ?,
              bank_statement_reference = ?,
              reconciliation_note = ?,
              cod_collected_at_utc = ?,
              reconciled_at_utc = ?,
              settled_at_utc = ?,
              updated_at_utc = ?
          WHERE id = ?`,
        ).bind(
          shipmentModel.codCollectedAmountVnd,
          shipmentModel.carrierShippingFeeVnd,
          shipmentModel.carrierCodFeeVnd,
          shipmentModel.returnFeeVnd,
          shipmentModel.codReconciliationStatus,
          shipmentModel.reconciliationSource,
          shipmentModel.bankStatementReference ?? null,
          shipmentModel.reconciliationNote ?? null,
          shipmentModel.codCollectedAtUtc ?? null,
          shipmentModel.reconciledAtUtc ?? null,
          shipmentModel.settledAtUtc ?? null,
          utcNow,
          shipment.id,
        ),
        c.env.DB.prepare(
          `UPDATE orders
          SET paid_amount_vnd = ?,
              payment_status = ?,
              payment_confirmed_at_utc = ?,
              payment_transaction_reference = ?,
              updated_at_utc = ?
          WHERE id = ?`,
        ).bind(
          orderModel.paidAmountVnd,
          orderModel.paymentStatus,
          orderModel.paymentConfirmedAtUtc ?? null,
          orderModel.paymentTransactionReference ?? null,
          utcNow,
          loaded.order.id,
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

      const refreshed = await loadOrderWithDetails(c.env.DB, loaded.order.id);
      if (!refreshed) {
        throw orderNotFoundError(loaded.order.id);
      }

      return c.json(toOrderDetailDto(refreshed), 200);
    },
  );
}
