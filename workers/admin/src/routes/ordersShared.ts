import { asc, desc, eq, sql } from 'drizzle-orm';
import {
  DomainError,
  chunkItemsForD1,
  computeNetCodReceivableVnd,
  createDb,
  orderItems,
  orderStatusHistory,
  orders,
  shipments,
  type AdminOrderDetailDto,
  type AdminOrderSummaryDto,
  type AdminSessionPrincipal,
  type AdminShipmentDto,
  type DomainOrderForFlow,
  type OrderItemLineType,
  type OrderItemRow,
  type OrderRow,
  type OrderStatusHistoryRow,
  type ShipmentRow,
  type WaybillLabelDto,
} from '@taman/core';

export const WAYBILL_PENDING_LOCK_TTL_MS = 60_000;

export interface LoadedOrderWithDetails {
  order: OrderRow;
  items: OrderItemRow[];
  statusHistory: OrderStatusHistoryRow[];
  shipments: ShipmentRow[];
}

export function getActorSource(user: AdminSessionPrincipal): string {
  const username = user.username?.trim();
  const source = username ? `admin:${username}` : 'admin';
  return source.length <= 64 ? source : source.slice(0, 64);
}

export function normalizeId(rawId: string): string {
  return rawId.trim().toLowerCase();
}

export function orderNotFoundError(id: string): DomainError {
  return new DomainError({
    status: 404,
    errorCode: 'ORDER_NOT_FOUND',
    title: 'Không tìm thấy đơn hàng',
    detail: `Không tìm thấy đơn hàng với mã định danh '${id}'.`,
  });
}

export function waybillCreationInProgressError(publicOrderCode: string): DomainError {
  return new DomainError({
    status: 409,
    errorCode: 'WAYBILL_CREATION_IN_PROGRESS',
    title: 'Đơn hàng đang tạo vận đơn',
    detail: `Đơn ${publicOrderCode} đang trong quá trình tạo vận đơn với hãng vận chuyển. Vui lòng thử lại sau ít giây.`,
  });
}

export function normalizeRequiredText(
  value: unknown,
  maxLength: number,
  fieldLabel: string,
): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Thiếu trường bắt buộc',
      detail: `${fieldLabel} không được để trống.`,
    });
  }
  if (trimmed.length > maxLength) {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Dữ liệu vượt quá độ dài cho phép',
      detail: `${fieldLabel} tối đa ${maxLength} ký tự.`,
    });
  }
  return trimmed;
}

export function normalizeOptionalText(
  value: unknown,
  maxLength: number,
  fieldLabel: string,
): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Dữ liệu không hợp lệ',
      detail: `${fieldLabel} phải là chuỗi ký tự.`,
    });
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length > maxLength) {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Dữ liệu vượt quá độ dài cho phép',
      detail: `${fieldLabel} tối đa ${maxLength} ký tự.`,
    });
  }
  return trimmed;
}

export function parseOptionalEnum<T extends string>(
  raw: string | undefined,
  allowed: readonly T[],
  fieldName: string,
): T | null {
  if (raw === undefined || raw.trim() === '') {
    return null;
  }
  const needle = raw.trim().toLowerCase();
  const match = allowed.find((item) => item.toLowerCase() === needle);
  if (!match) {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Tham số truy vấn không hợp lệ',
      detail: `Giá trị '${raw}' không hợp lệ cho tham số ${fieldName}.`,
    });
  }
  return match;
}

export function parseRequiredEnum<T extends string>(
  raw: unknown,
  allowed: readonly T[],
  fieldLabel: string,
): T {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Dữ liệu yêu cầu chưa hợp lệ',
      detail: `${fieldLabel} không được để trống.`,
    });
  }
  const needle = raw.trim().toLowerCase();
  const match = allowed.find((item) => item.toLowerCase() === needle);
  if (!match) {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Dữ liệu yêu cầu chưa hợp lệ',
      detail: `${fieldLabel} '${raw}' không hợp lệ.`,
    });
  }
  return match;
}

export function parseOptionalQueryInt(
  raw: string | undefined,
  fallback: number,
  fieldName: string,
): number {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  if (!/^-?\d+$/.test(raw.trim())) {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Tham số truy vấn không hợp lệ',
      detail: `Tham số ${fieldName} phải là số nguyên.`,
    });
  }
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isSafeInteger(parsed) ? parsed : fallback;
}

export function parseOptionalIntField(raw: unknown, fieldLabel: string): number | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== 'number' || !Number.isInteger(raw)) {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Dữ liệu yêu cầu chưa hợp lệ',
      detail: `${fieldLabel} phải là số nguyên.`,
    });
  }
  return raw;
}

function lineTypeSortRank(lineType: OrderItemLineType): number {
  return lineType === 'Purchase' ? 1 : 2;
}

export function compareOrderItems(a: OrderItemRow, b: OrderItemRow): number {
  const rankDiff = lineTypeSortRank(a.lineType) - lineTypeSortRank(b.lineType);
  if (rankDiff !== 0) return rankDiff;
  return a.productSku.localeCompare(b.productSku);
}

export function compareShipmentsPrimaryFirst(a: ShipmentRow, b: ShipmentRow): number {
  const activeDiff = Number(b.isActive) - Number(a.isActive);
  if (activeDiff !== 0) return activeDiff;
  return b.createdAtUtc.localeCompare(a.createdAtUtc);
}

export function isPendingWaybillShipment(s: Pick<ShipmentRow, 'isActive' | 'deliveryStatus'>): boolean {
  return Boolean(s.isActive) && s.deliveryStatus === 'WaybillPending';
}

export function isCommittedActiveShipment(
  s: Pick<ShipmentRow, 'isActive' | 'deliveryStatus'>,
): boolean {
  return (
    Boolean(s.isActive) &&
    s.deliveryStatus !== 'Cancelled' &&
    s.deliveryStatus !== 'WaybillPending'
  );
}

export function toAdminShipmentDto(s: ShipmentRow): AdminShipmentDto {
  return {
    id: s.id,
    carrierName: s.carrierName,
    trackingNumber: s.trackingNumber,
    createdAtUtc: s.createdAtUtc,
    carrierId: s.carrierId ?? null,
    carrierServiceName: s.carrierServiceName ?? null,
    nhanhOrderId: s.nhanhOrderId ?? null,
    externalOrderId: s.externalOrderId ?? null,
    isActive: Boolean(s.isActive),
    weightGrams: s.weightGrams,
    lengthCm: s.lengthCm,
    widthCm: s.widthCm,
    heightCm: s.heightCm,
    codAmountVnd: s.codAmountVnd,
    deliveryStatus: s.deliveryStatus,
    carrierStatusCode: s.carrierStatusCode ?? null,
    carrierStatusLabel: s.carrierStatusLabel ?? null,
    carrierUpdatedAtUtc: s.carrierUpdatedAtUtc ?? null,
    codCollectedAmountVnd: s.codCollectedAmountVnd,
    carrierShippingFeeVnd: s.carrierShippingFeeVnd,
    carrierCodFeeVnd: s.carrierCodFeeVnd,
    returnFeeVnd: s.returnFeeVnd,
    netCodReceivableVnd: computeNetCodReceivableVnd(s),
    codReconciliationStatus: s.codReconciliationStatus,
    reconciliationSource: s.reconciliationSource,
    bankStatementReference: s.bankStatementReference ?? null,
    reconciliationNote: s.reconciliationNote ?? null,
    codCollectedAtUtc: s.codCollectedAtUtc ?? null,
    reconciledAtUtc: s.reconciledAtUtc ?? null,
    settledAtUtc: s.settledAtUtc ?? null,
    labelPrintUrl: s.labelPrintUrl ?? null,
  };
}

export function toOrderDetailDto(loaded: LoadedOrderWithDetails): AdminOrderDetailDto {
  const { order } = loaded;
  const sortedItems = [...loaded.items].sort(compareOrderItems);
  const sortedHistory = [...loaded.statusHistory].sort((a, b) =>
    a.recordedAtUtc.localeCompare(b.recordedAtUtc),
  );
  const sortedShipments = [...loaded.shipments].sort(compareShipmentsPrimaryFirst);

  return {
    id: order.id,
    publicOrderCode: order.publicOrderCode,
    recipientName: order.recipientName,
    recipientPhone: order.recipientPhone,
    shippingAddress: {
      provinceCode: order.provinceCode,
      provinceName: order.provinceName,
      districtCode: order.districtCode,
      districtName: order.districtName,
      wardCode: order.wardCode,
      wardName: order.wardName,
      streetAddress: order.streetAddress,
    },
    note: order.note ?? null,
    paymentMethod: order.paymentMethod,
    operationalStatus: order.operationalStatus,
    paymentStatus: order.paymentStatus,
    subtotalVnd: order.subtotalVnd,
    shippingFeeVnd: order.shippingFeeVnd,
    totalVnd: order.totalVnd,
    createdAtUtc: order.createdAtUtc,
    updatedAtUtc: order.updatedAtUtc,
    items: sortedItems.map((i) => ({
      sku: i.productSku,
      productName: i.productNameSnapshot,
      unitPriceVnd: i.unitPriceVnd,
      quantity: i.quantity,
      lineType: i.lineType,
      lineTotalVnd: i.lineTotalVnd,
    })),
    statusHistory: sortedHistory.map((h) => ({
      status: h.status,
      recordedAtUtc: h.recordedAtUtc,
      updatedBySource: h.updatedBySource,
      note: h.note ?? null,
    })),
    shipments: sortedShipments.map(toAdminShipmentDto),
    paidAmountVnd: order.paidAmountVnd,
    codRemainingVnd:
      order.paymentMethod === 'VietQr' ? 0 : Math.max(0, order.totalVnd - order.paidAmountVnd),
    payOsOrderCode: order.payOsOrderCode ?? null,
    payOsCheckoutUrl: order.payOsCheckoutUrl ?? null,
    paymentConfirmedAtUtc: order.paymentConfirmedAtUtc ?? null,
    paymentTransactionReference: order.paymentTransactionReference ?? null,
    packageWeightGrams: order.packageWeightGrams ?? null,
    packageLengthCm: order.packageLengthCm ?? null,
    packageWidthCm: order.packageWidthCm ?? null,
    packageHeightCm: order.packageHeightCm ?? null,
    packageConfirmedAtUtc: order.packageConfirmedAtUtc ?? null,
  };
}

export function toWaybillLabelDto(
  order: OrderRow,
  items: readonly OrderItemRow[],
  shipment: ShipmentRow,
): WaybillLabelDto {
  const fullAddress = [
    order.streetAddress,
    order.wardName,
    order.districtName,
    order.provinceName,
  ]
    .filter((part) => typeof part === 'string' && part.trim().length > 0)
    .join(', ');

  return {
    publicOrderCode: order.publicOrderCode,
    carrierName: shipment.carrierName,
    carrierCode: shipment.trackingNumber,
    nhanhOrderId: shipment.nhanhOrderId ?? null,
    recipientName: order.recipientName,
    recipientPhone: order.recipientPhone,
    fullAddress,
    paymentMethod: order.paymentMethod,
    codAmountVnd: shipment.codAmountVnd,
    weightGrams: shipment.weightGrams,
    lengthCm: shipment.lengthCm,
    widthCm: shipment.widthCm,
    heightCm: shipment.heightCm,
    note: order.note ?? null,
    labelPrintUrl: shipment.labelPrintUrl ?? null,
    createdAtUtc: shipment.createdAtUtc,
    items: [...items].sort(compareOrderItems).map((i) => ({
      sku: i.productSku,
      productName: i.productNameSnapshot,
      unitPriceVnd: i.unitPriceVnd,
      quantity: i.quantity,
      lineType: i.lineType,
      lineTotalVnd: i.lineTotalVnd,
    })),
  };
}

export async function loadOrderWithDetails(
  d1: D1Database,
  id: string,
): Promise<LoadedOrderWithDetails | null> {
  const db = createDb(d1);
  const normalizedId = normalizeId(id);

  const order = await db.query.orders.findFirst({
    where: eq(orders.id, normalizedId),
  });

  if (!order) {
    return null;
  }

  const [itemRows, historyRows, shipmentRows] = await Promise.all([
    db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
    db
      .select()
      .from(orderStatusHistory)
      .where(eq(orderStatusHistory.orderId, order.id))
      .orderBy(asc(orderStatusHistory.recordedAtUtc), sql`rowid ASC`),
    db
      .select()
      .from(shipments)
      .where(eq(shipments.orderId, order.id))
      .orderBy(desc(shipments.isActive), desc(shipments.createdAtUtc)),
  ]);

  return {
    order,
    items: itemRows,
    statusHistory: historyRows,
    shipments: shipmentRows,
  };
}

export async function loadShipmentsByOrderIds(
  d1: D1Database,
  orderIds: readonly string[],
): Promise<Map<string, ShipmentRow[]>> {
  const map = new Map<string, ShipmentRow[]>();
  if (orderIds.length === 0) {
    return map;
  }

  const chunks = chunkItemsForD1(orderIds, 1, 80);
  for (const chunk of chunks) {
    const placeholders = chunk.map(() => '?').join(', ');
    const result = await d1
      .prepare(
        `SELECT
          id, order_id, carrier_id, carrier_name, carrier_service_id, carrier_service_name,
          tracking_number, nhanh_order_id, external_order_id, idempotency_key, is_active,
          weight_grams, length_cm, width_cm, height_cm, cod_amount_vnd, delivery_status,
          carrier_status_code, carrier_status_label, carrier_updated_at_utc,
          cod_collected_amount_vnd, carrier_shipping_fee_vnd, carrier_cod_fee_vnd, return_fee_vnd,
          cod_reconciliation_status, reconciliation_source, bank_statement_reference,
          reconciliation_note, cod_collected_at_utc, reconciled_at_utc, settled_at_utc,
          label_print_url, created_at_utc, updated_at_utc
        FROM shipments
        WHERE order_id IN (${placeholders})
        ORDER BY is_active DESC, created_at_utc DESC`,
      )
      .bind(...chunk)
      .all<Record<string, unknown>>();

    for (const row of result.results ?? []) {
      const mapped: ShipmentRow = {
        id: String(row.id),
        orderId: String(row.order_id),
        carrierId: row.carrier_id === null ? null : Number(row.carrier_id),
        carrierName: String(row.carrier_name),
        carrierServiceId: row.carrier_service_id === null ? null : Number(row.carrier_service_id),
        carrierServiceName:
          row.carrier_service_name === null ? null : String(row.carrier_service_name),
        trackingNumber: String(row.tracking_number),
        nhanhOrderId: row.nhanh_order_id === null ? null : String(row.nhanh_order_id),
        externalOrderId: row.external_order_id === null ? null : String(row.external_order_id),
        idempotencyKey: row.idempotency_key === null ? null : String(row.idempotency_key),
        isActive: Boolean(row.is_active),
        weightGrams: Number(row.weight_grams ?? 0),
        lengthCm: Number(row.length_cm ?? 0),
        widthCm: Number(row.width_cm ?? 0),
        heightCm: Number(row.height_cm ?? 0),
        codAmountVnd: Number(row.cod_amount_vnd ?? 0),
        deliveryStatus: row.delivery_status as ShipmentRow['deliveryStatus'],
        carrierStatusCode:
          row.carrier_status_code === null ? null : String(row.carrier_status_code),
        carrierStatusLabel:
          row.carrier_status_label === null ? null : String(row.carrier_status_label),
        carrierUpdatedAtUtc:
          row.carrier_updated_at_utc === null ? null : String(row.carrier_updated_at_utc),
        codCollectedAmountVnd: Number(row.cod_collected_amount_vnd ?? 0),
        carrierShippingFeeVnd: Number(row.carrier_shipping_fee_vnd ?? 0),
        carrierCodFeeVnd: Number(row.carrier_cod_fee_vnd ?? 0),
        returnFeeVnd: Number(row.return_fee_vnd ?? 0),
        codReconciliationStatus:
          row.cod_reconciliation_status as ShipmentRow['codReconciliationStatus'],
        reconciliationSource: row.reconciliation_source as ShipmentRow['reconciliationSource'],
        bankStatementReference:
          row.bank_statement_reference === null ? null : String(row.bank_statement_reference),
        reconciliationNote:
          row.reconciliation_note === null ? null : String(row.reconciliation_note),
        codCollectedAtUtc:
          row.cod_collected_at_utc === null ? null : String(row.cod_collected_at_utc),
        reconciledAtUtc: row.reconciled_at_utc === null ? null : String(row.reconciled_at_utc),
        settledAtUtc: row.settled_at_utc === null ? null : String(row.settled_at_utc),
        labelPrintUrl: row.label_print_url === null ? null : String(row.label_print_url),
        createdAtUtc: String(row.created_at_utc),
        updatedAtUtc: String(row.updated_at_utc),
      };
      let list = map.get(mapped.orderId);
      if (!list) {
        list = [];
        map.set(mapped.orderId, list);
      }
      list.push(mapped);
    }
  }

  return map;
}

export function toOrderSummaryDto(
  order: OrderRow,
  orderShipments: readonly ShipmentRow[],
): AdminOrderSummaryDto {
  const visibleShipments = orderShipments.filter((s) => s.deliveryStatus !== 'WaybillPending');
  const primaryShipment =
    visibleShipments.length > 0
      ? [...visibleShipments].sort(compareShipmentsPrimaryFirst)[0]
      : undefined;

  return {
    id: order.id,
    publicOrderCode: order.publicOrderCode,
    recipientName: order.recipientName,
    recipientPhone: order.recipientPhone,
    paymentMethod: order.paymentMethod,
    operationalStatus: order.operationalStatus,
    paymentStatus: order.paymentStatus,
    totalVnd: order.totalVnd,
    trackingNumber: primaryShipment?.trackingNumber || null,
    createdAtUtc: order.createdAtUtc,
    deliveryStatus: primaryShipment?.deliveryStatus ?? null,
    codReconciliationStatus: primaryShipment?.codReconciliationStatus ?? null,
  };
}

export function toDomainOrderForFlow(order: OrderRow): DomainOrderForFlow {
  return {
    id: order.id,
    publicOrderCode: order.publicOrderCode,
    recipientName: order.recipientName,
    recipientPhone: order.recipientPhone,
    provinceName: order.provinceName,
    districtName: order.districtName,
    wardName: order.wardName,
    streetAddress: order.streetAddress,
    paymentMethod: order.paymentMethod,
    totalVnd: order.totalVnd,
    paidAmountVnd: order.paidAmountVnd,
    operationalStatus: order.operationalStatus,
    paymentStatus: order.paymentStatus,
    paymentConfirmedAtUtc: order.paymentConfirmedAtUtc,
    paymentTransactionReference: order.paymentTransactionReference,
    updatedAtUtc: order.updatedAtUtc,
  };
}
