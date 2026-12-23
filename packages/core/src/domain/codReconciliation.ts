import type {
  CodReconciliationStatus,
  OrderOperationalStatus,
  ReconciliationSource,
  ShipmentDeliveryStatus,
} from '../contracts/index.ts';
import { DomainError } from '../http/index.ts';
import { formatVndNumber } from './phoneAndCodes.ts';
import {
  computeNetCodReceivableVnd,
  mapNhanhStatus,
  type DomainOrderForFlow,
  type DomainShipmentAmounts,
} from './shippingAndPaymentFlow.ts';

export interface DomainShipmentForLifecycle extends DomainShipmentAmounts {
  id: string;
  orderId: string;
  carrierName: string;
  trackingNumber: string;
  codAmountVnd: number;
  deliveryStatus: ShipmentDeliveryStatus;
  carrierStatusCode?: string | null;
  carrierStatusLabel?: string | null;
  carrierUpdatedAtUtc?: string | null;
  codReconciliationStatus: CodReconciliationStatus;
  reconciliationSource: ReconciliationSource;
  bankStatementReference?: string | null;
  reconciliationNote?: string | null;
  codCollectedAtUtc?: string | null;
  reconciledAtUtc?: string | null;
  settledAtUtc?: string | null;
  updatedAtUtc?: string;
}

export interface NhanhWebhookEventInput {
  nhanhOrderId?: string | null;
  externalOrderId?: string | null;
  carrierCode?: string | null;
  statusCode?: string | null;
  statusDescription?: string | null;
  codCollectedAmountVnd?: number | null;
  carrierShippingFeeVnd?: number | null;
  carrierCodFeeVnd?: number | null;
  returnFeeVnd?: number | null;
  eventTimeUtc?: string | null;
}

export interface CodReconciliationUpdateInput {
  nextStage: CodReconciliationStatus;
  codCollectedAmountVnd?: number | null;
  carrierShippingFeeVnd?: number | null;
  carrierCodFeeVnd?: number | null;
  returnFeeVnd?: number | null;
  reconciliationSource?: ReconciliationSource | null;
  bankStatementReference?: string | null;
  note?: string | null;
}

export interface OrderStatusHistoryEntry {
  id: string;
  orderId: string;
  status: OrderOperationalStatus;
  recordedAtUtc: string;
  updatedBySource: string;
  note: string | null;
}

function truncateNote(note: string, maxLength = 500): string {
  return note.length <= maxLength ? note : note.slice(0, maxLength);
}

/**
 * Applies a carrier status webhook from Nhanh.vn onto the order and shipment,
 * matching C# `ShipmentLifecycleUpdater.ApplyNhanhWebhook`:
 * - Updates carrier tracking status & fees.
 * - Delivered + HandedToCarrier -> Order becomes Completed.
 * - CRITICAL INVARIANT: COD delivered moves to `PendingReconciliation` and sets
 *   `order.paymentStatus = 'CodCollectedPendingReconciliation'` — NEVER `'Paid'` until
 *   explicitly settled with a bank statement reference!
 * - DeliveryFailed/Returning/Returned -> marks `ReturnIncurred`, and `Returned` transitions
 *   `HandedToCarrier` -> `Returned`.
 */
export function applyNhanhWebhook(
  order: DomainOrderForFlow,
  shipment: DomainShipmentForLifecycle,
  webhook: NhanhWebhookEventInput,
  utcNowIso: string,
): OrderStatusHistoryEntry {
  const { deliveryStatus, vietnameseLabel: defaultLabel } = mapNhanhStatus(webhook.statusCode);
  const label = webhook.statusDescription?.trim() || defaultLabel;

  shipment.deliveryStatus = deliveryStatus;
  shipment.carrierStatusCode = webhook.statusCode?.trim() || deliveryStatus;
  shipment.carrierStatusLabel = label;
  shipment.carrierUpdatedAtUtc = webhook.eventTimeUtc ?? utcNowIso;

  if (webhook.carrierShippingFeeVnd != null && webhook.carrierShippingFeeVnd >= 0) {
    shipment.carrierShippingFeeVnd = webhook.carrierShippingFeeVnd;
  }

  if (webhook.carrierCodFeeVnd != null && webhook.carrierCodFeeVnd >= 0) {
    shipment.carrierCodFeeVnd = webhook.carrierCodFeeVnd;
  }

  if (webhook.returnFeeVnd != null && webhook.returnFeeVnd >= 0) {
    shipment.returnFeeVnd = webhook.returnFeeVnd;
  }

  let auditNote: string;

  if (deliveryStatus === 'Delivered') {
    if (order.operationalStatus === 'HandedToCarrier') {
      order.operationalStatus = 'Completed';
    }

    if (shipment.codAmountVnd > 0) {
      const collected =
        webhook.codCollectedAmountVnd != null && webhook.codCollectedAmountVnd > 0
          ? webhook.codCollectedAmountVnd
          : shipment.codAmountVnd;

      shipment.codCollectedAmountVnd = collected;
      if (!shipment.codCollectedAtUtc) {
        shipment.codCollectedAtUtc = shipment.carrierUpdatedAtUtc ?? utcNowIso;
      }

      // Keep Settled if already reconciled; otherwise move to PendingReconciliation (NOT Paid!).
      if (shipment.codReconciliationStatus !== 'Settled') {
        shipment.codReconciliationStatus = 'PendingReconciliation';
        order.paymentStatus = 'CodCollectedPendingReconciliation';
      }

      auditNote = `[${shipment.carrierName} · ${shipment.trackingNumber}] ${label}. Hãng xác nhận đã thu COD ${formatVndNumber(collected)} ₫ — đang chờ đối soát tiền về tài khoản.`;
    } else {
      auditNote = `[${shipment.carrierName} · ${shipment.trackingNumber}] ${label} (đơn trả trước VietQR · COD = 0 ₫).`;
    }
  } else if (
    deliveryStatus === 'DeliveryFailed' ||
    deliveryStatus === 'Returning' ||
    deliveryStatus === 'Returned'
  ) {
    if (shipment.codAmountVnd > 0 && shipment.codReconciliationStatus !== 'Settled') {
      shipment.codReconciliationStatus = 'ReturnIncurred';
    }

    if (deliveryStatus === 'Returned' && order.operationalStatus === 'HandedToCarrier') {
      order.operationalStatus = 'Returned';
    }

    const returnFeeText =
      shipment.returnFeeVnd > 0
        ? ` · Phí hoàn phát sinh: ${formatVndNumber(shipment.returnFeeVnd)} ₫`
        : '';

    auditNote = `[${shipment.carrierName} · ${shipment.trackingNumber}] ${label}${returnFeeText}.`;
  } else {
    auditNote = `[${shipment.carrierName} · ${shipment.trackingNumber}] Cập nhật từ hãng: ${label}.`;
  }

  shipment.updatedAtUtc = utcNowIso;
  order.updatedAtUtc = utcNowIso;

  return {
    id: crypto.randomUUID(),
    orderId: order.id ?? shipment.orderId,
    status: order.operationalStatus,
    recordedAtUtc: utcNowIso,
    updatedBySource: 'webhook:nhanhvn',
    note: truncateNote(auditNote),
  };
}

/**
 * Updates COD reconciliation stage for a COD shipment, matching C#
 * `ShipmentLifecycleUpdater.ApplyCodReconciliationUpdate`:
 * 1. `CollectedByCarrier`: carrier confirmed COD collected (order stays `CodCollectedPendingReconciliation`).
 * 2. `PendingReconciliation`: matched tracking number, collected amount & fees (still `CodCollectedPendingReconciliation`).
 * 3. `Settled`: requires non-empty `bankStatementReference`, marks `order.paymentStatus = 'Paid'`.
 * 4. `ReturnIncurred`: tracks failed COD delivery and return fees without marking `Paid`.
 */
export function applyCodReconciliation(
  order: DomainOrderForFlow,
  shipment: DomainShipmentForLifecycle,
  input: CodReconciliationUpdateInput,
  utcNowIso: string,
  actorSource = 'admin',
): OrderStatusHistoryEntry {
  if (shipment.codAmountVnd <= 0 && order.paymentMethod === 'VietQr') {
    throw new DomainError({
      status: 409,
      errorCode: 'COD_RECONCILIATION_NOT_APPLICABLE',
      title: 'Đơn VietQR không có tiền thu hộ COD',
      detail: `Đơn ${order.publicOrderCode} thanh toán trước VietQR (COD gửi hãng = 0 ₫), không cần đối soát COD.`,
    });
  }

  if (
    (input.codCollectedAmountVnd != null && input.codCollectedAmountVnd < 0) ||
    (input.carrierShippingFeeVnd != null && input.carrierShippingFeeVnd < 0) ||
    (input.carrierCodFeeVnd != null && input.carrierCodFeeVnd < 0) ||
    (input.returnFeeVnd != null && input.returnFeeVnd < 0)
  ) {
    throw new DomainError({
      status: 400,
      errorCode: 'INVALID_RECONCILIATION_AMOUNT',
      title: 'Số tiền hoặc phí không hợp lệ',
      detail: 'Số tiền thu hộ và các khoản phí vận chuyển/hoàn hàng phải lớn hơn hoặc bằng 0.',
    });
  }

  if (input.codCollectedAmountVnd != null) {
    shipment.codCollectedAmountVnd = input.codCollectedAmountVnd;
  }

  if (input.carrierShippingFeeVnd != null) {
    shipment.carrierShippingFeeVnd = input.carrierShippingFeeVnd;
  }

  if (input.carrierCodFeeVnd != null) {
    shipment.carrierCodFeeVnd = input.carrierCodFeeVnd;
  }

  if (input.returnFeeVnd != null) {
    shipment.returnFeeVnd = input.returnFeeVnd;
  }

  if (input.reconciliationSource != null && input.reconciliationSource !== 'None') {
    shipment.reconciliationSource = input.reconciliationSource;
  }

  const bankRef = input.bankStatementReference?.trim() || null;
  const note = input.note?.trim() || null;

  if (bankRef !== null) {
    shipment.bankStatementReference = bankRef;
  }

  if (note !== null) {
    shipment.reconciliationNote = note;
  }

  const sourceLabel =
    shipment.reconciliationSource === 'DirectCarrier' ? 'trực tiếp với hãng' : 'qua Nhanh.vn';

  let auditNote: string;

  switch (input.nextStage) {
    case 'CollectedByCarrier':
      if (shipment.codCollectedAmountVnd <= 0) {
        shipment.codCollectedAmountVnd = shipment.codAmountVnd;
      }
      shipment.codReconciliationStatus = 'CollectedByCarrier';
      if (!shipment.codCollectedAtUtc) {
        shipment.codCollectedAtUtc = utcNowIso;
      }
      order.paymentStatus = 'CodCollectedPendingReconciliation';
      auditNote = `Hãng xác nhận đã thu COD ${formatVndNumber(shipment.codCollectedAmountVnd)} ₫ (Mã vận đơn ${shipment.trackingNumber}) · Chờ đối soát.`;
      break;

    case 'PendingReconciliation': {
      if (shipment.codCollectedAmountVnd <= 0) {
        shipment.codCollectedAmountVnd = shipment.codAmountVnd;
      }
      shipment.codReconciliationStatus = 'PendingReconciliation';
      if (!shipment.codCollectedAtUtc) {
        shipment.codCollectedAtUtc = utcNowIso;
      }
      shipment.reconciledAtUtc = utcNowIso;
      order.paymentStatus = 'CodCollectedPendingReconciliation';
      const netPending = computeNetCodReceivableVnd(shipment);
      auditNote = `Chờ đối soát COD ${sourceLabel} · Mã ${shipment.trackingNumber} · Thu ${formatVndNumber(shipment.codCollectedAmountVnd)} ₫ · Phí VC ${formatVndNumber(shipment.carrierShippingFeeVnd)} ₫ · Thực nhận dự kiến ${formatVndNumber(netPending)} ₫.`;
      break;
    }

    case 'Settled': {
      if (!shipment.bankStatementReference?.trim()) {
        throw new DomainError({
          status: 400,
          errorCode: 'BANK_STATEMENT_REFERENCE_REQUIRED',
          title: 'Thiếu mã sao kê tài khoản công ty',
          detail:
            'Vui lòng nhập mã giao dịch / số tham chiếu sao kê tài khoản công ty trước khi xác nhận Tiền COD đã về tài khoản.',
        });
      }
      if (shipment.codCollectedAmountVnd <= 0) {
        shipment.codCollectedAmountVnd = shipment.codAmountVnd;
      }
      shipment.codReconciliationStatus = 'Settled';
      if (!shipment.codCollectedAtUtc) {
        shipment.codCollectedAtUtc = utcNowIso;
      }
      if (!shipment.reconciledAtUtc) {
        shipment.reconciledAtUtc = utcNowIso;
      }
      shipment.settledAtUtc = utcNowIso;

      order.paidAmountVnd = Math.max(order.paidAmountVnd, order.totalVnd);
      order.paymentStatus = 'Paid';
      order.paymentConfirmedAtUtc = utcNowIso;
      order.paymentTransactionReference = shipment.bankStatementReference;

      const netSettled = computeNetCodReceivableVnd(shipment);
      auditNote = `Tiền COD đã về tài khoản (${sourceLabel}) · Sao kê: ${shipment.bankStatementReference} · Thu ${formatVndNumber(shipment.codCollectedAmountVnd)} ₫ · Thực nhận ${formatVndNumber(netSettled)} ₫.`;
      break;
    }

    case 'ReturnIncurred':
      shipment.codReconciliationStatus = 'ReturnIncurred';
      if (order.paymentStatus !== 'Paid') {
        order.paymentStatus = 'PendingCod';
      }
      auditNote = `Theo dõi hoàn hàng COD · Mã ${shipment.trackingNumber} · Phí phát sinh: ${formatVndNumber(shipment.returnFeeVnd)} ₫.`;
      break;

    default:
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_COD_RECONCILIATION_STAGE',
        title: 'Trạng thái đối soát COD không hợp lệ',
        detail: `Không hỗ trợ chuyển sang trạng thái đối soát '${String(input.nextStage)}'.`,
      });
  }

  if (note !== null) {
    auditNote = `${auditNote} Ghi chú: ${note}`;
  }

  shipment.updatedAtUtc = utcNowIso;
  order.updatedAtUtc = utcNowIso;

  return {
    id: crypto.randomUUID(),
    orderId: order.id ?? shipment.orderId,
    status: order.operationalStatus,
    recordedAtUtc: utcNowIso,
    updatedBySource: actorSource,
    note: truncateNote(auditNote),
  };
}
