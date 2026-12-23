import type {
  OrderOperationalStatus,
  PaymentMethod,
  PaymentStatus,
  ShipmentDeliveryStatus,
} from '../contracts/index.ts';
import { DomainError } from '../http/index.ts';
import { formatVndNumber } from './phoneAndCodes.ts';

export const MIN_WEIGHT_GRAMS = 10;
export const MAX_WEIGHT_GRAMS = 100_000;
export const MIN_DIMENSION_CM = 1;
export const MAX_DIMENSION_CM = 200;

export interface DomainOrderForFlow {
  id?: string;
  publicOrderCode: string;
  recipientName: string;
  recipientPhone: string;
  provinceName: string;
  districtName: string;
  wardName: string;
  streetAddress: string;
  paymentMethod: PaymentMethod;
  totalVnd: number;
  paidAmountVnd: number;
  operationalStatus: OrderOperationalStatus;
  paymentStatus: PaymentStatus;
  paymentConfirmedAtUtc?: string | null;
  paymentTransactionReference?: string | null;
  updatedAtUtc?: string;
}

export interface PackageMeasurementsInput {
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}

export interface PackageConfirmationResult {
  codAmountToSendVnd: number;
}

export interface DomainShipmentAmounts {
  codCollectedAmountVnd: number;
  carrierShippingFeeVnd: number;
  carrierCodFeeVnd: number;
  returnFeeVnd: number;
}

export interface PayOsVerificationOutcome {
  isPaidInFull: boolean;
  previousPaidAmountVnd: number;
  updatedPaidAmountVnd: number;
  resultingPaymentStatus: PaymentStatus;
  autoConfirmedOrder: boolean;
  auditNote: string;
}

export interface MappedNhanhStatus {
  deliveryStatus: ShipmentDeliveryStatus;
  vietnameseLabel: string;
}

function ensureShippingAddressComplete(order: DomainOrderForFlow): void {
  if (
    !order.recipientName?.trim() ||
    !order.recipientPhone?.trim() ||
    !order.provinceName?.trim() ||
    !order.districtName?.trim() ||
    !order.wardName?.trim() ||
    !order.streetAddress?.trim()
  ) {
    throw new DomainError({
      status: 400,
      errorCode: 'INCOMPLETE_SHIPPING_ADDRESS',
      title: 'Thiếu thông tin giao hàng',
      detail: `Đơn ${order.publicOrderCode} chưa đầy đủ thông tin người nhận hoặc địa chỉ giao hàng.`,
    });
  }
}

/**
 * Ensures the order is eligible to enter warehouse packing (confirm weight & dimensions):
 * - Cannot be in a terminal state (Cancelled, Completed, Returned).
 * - Must have complete recipient & shipping address.
 * - VietQR: must have full payment confirmed (`Paid` and `paidAmountVnd >= totalVnd`).
 * - COD: must be confirmed by staff (`operationalStatus !== 'New'`).
 */
export function ensureReadyForPacking(order: DomainOrderForFlow): void {
  if (
    order.operationalStatus === 'Cancelled' ||
    order.operationalStatus === 'Completed' ||
    order.operationalStatus === 'Returned'
  ) {
    throw new DomainError({
      status: 409,
      errorCode: 'ORDER_NOT_PACKABLE',
      title: 'Đơn hàng không thể đóng gói',
      detail: `Đơn ${order.publicOrderCode} đang ở trạng thái ${order.operationalStatus}, không thể xác nhận đóng gói.`,
    });
  }

  ensureShippingAddressComplete(order);

  if (order.paymentMethod === 'VietQr') {
    if (order.paymentStatus !== 'Paid' || order.paidAmountVnd < order.totalVnd) {
      throw new DomainError({
        status: 409,
        errorCode: 'VIETQR_PAYMENT_NOT_CONFIRMED',
        title: 'Đơn VietQR chưa xác nhận thanh toán đủ',
        detail: `Đơn VietQR ${order.publicOrderCode} mới ghi nhận ${formatVndNumber(order.paidAmountVnd)} ₫ / ${formatVndNumber(order.totalVnd)} ₫. Hệ thống giữ trạng thái Chờ thanh toán cho tới khi PayOS xác nhận đủ trước khi đóng gói & tạo vận đơn.`,
      });
    }
  } else if (order.paymentMethod === 'Cod') {
    if (order.operationalStatus === 'New') {
      throw new DomainError({
        status: 409,
        errorCode: 'COD_ORDER_NOT_CONFIRMED',
        title: 'Đơn COD chưa được xác nhận',
        detail: `Vui lòng xác nhận đơn COD ${order.publicOrderCode} và địa chỉ giao hàng trước khi đóng gói và tạo vận đơn.`,
      });
    }
  }
}

/**
 * Computes the COD collection amount to transmit to Nhanh.vn / carrier:
 * - VietQR prepaid (verified paid in full): 0 VND.
 * - COD: remaining amount due on the order (`Math.max(0, totalVnd - paidAmountVnd)`).
 */
export function computeCodAmountToSend(order: DomainOrderForFlow): number {
  ensureReadyForPacking(order);

  if (order.paymentMethod === 'VietQr') {
    return 0;
  }

  return Math.max(0, order.totalVnd - order.paidAmountVnd);
}

/**
 * Validates package weight (10g..100,000g) and dimensions (1cm..200cm) matching C# `ShippingAndPaymentFlowRules`.
 */
export function validatePackageMeasurements(
  weightGrams: number,
  lengthCm: number,
  widthCm: number,
  heightCm: number,
): void {
  if (
    !Number.isInteger(weightGrams) ||
    weightGrams < MIN_WEIGHT_GRAMS ||
    weightGrams > MAX_WEIGHT_GRAMS
  ) {
    throw new DomainError({
      status: 400,
      errorCode: 'INVALID_PACKAGE_WEIGHT',
      title: 'Cân nặng kiện hàng không hợp lệ',
      detail: `Cân nặng kiện hàng phải từ ${MIN_WEIGHT_GRAMS}g đến ${formatVndNumber(MAX_WEIGHT_GRAMS)}g.`,
    });
  }

  if (
    !Number.isInteger(lengthCm) ||
    lengthCm < MIN_DIMENSION_CM ||
    lengthCm > MAX_DIMENSION_CM ||
    !Number.isInteger(widthCm) ||
    widthCm < MIN_DIMENSION_CM ||
    widthCm > MAX_DIMENSION_CM ||
    !Number.isInteger(heightCm) ||
    heightCm < MIN_DIMENSION_CM ||
    heightCm > MAX_DIMENSION_CM
  ) {
    throw new DomainError({
      status: 400,
      errorCode: 'INVALID_PACKAGE_DIMENSIONS',
      title: 'Kích thước kiện hàng không hợp lệ',
      detail: `Chiều dài, rộng, cao kiện hàng phải từ ${MIN_DIMENSION_CM} cm đến ${MAX_DIMENSION_CM} cm.`,
    });
  }
}

/**
 * Composite package confirmation check: validates measurements, packing readiness, and returns `codAmountToSendVnd`.
 */
export function validatePackageConfirmation(
  order: DomainOrderForFlow,
  pkg: PackageMeasurementsInput,
): PackageConfirmationResult {
  validatePackageMeasurements(pkg.weightGrams, pkg.lengthCm, pkg.widthCm, pkg.heightCm);
  const codAmountToSendVnd = computeCodAmountToSend(order);
  return { codAmountToSendVnd };
}

/**
 * Applies a verified PayOS transfer amount onto a VietQR order (idempotent by `transactionReference`).
 * Keeps `paymentStatus = 'PendingTransferConfirmation'` until `paidAmountVnd >= totalVnd`,
 * at which point `paymentStatus` becomes `'Paid'` and `New` auto-transitions to `'Confirmed'`.
 */
export function applyVerifiedPayOsPayment(
  order: DomainOrderForFlow,
  receivedAmountVnd: number,
  transactionReference: string | null | undefined,
  utcNowIso: string,
): PayOsVerificationOutcome {
  if (order.paymentMethod !== 'VietQr') {
    throw new DomainError({
      status: 409,
      errorCode: 'NOT_VIETQR_ORDER',
      title: 'Đơn hàng không dùng phương thức VietQR',
      detail: `Đơn ${order.publicOrderCode} không phải đơn VietQR.`,
    });
  }

  if (order.operationalStatus === 'Cancelled') {
    throw new DomainError({
      status: 409,
      errorCode: 'ORDER_CANCELLED',
      title: 'Đơn hàng đã hủy',
      detail: `Đơn ${order.publicOrderCode} đã bị hủy, không thể xác nhận thanh toán.`,
    });
  }

  const previousPaid = order.paidAmountVnd;
  const trimmedRef = transactionReference?.trim() || null;
  const existingRef = order.paymentTransactionReference?.trim() || null;
  const isSameTransaction =
    trimmedRef !== null &&
    existingRef !== null &&
    existingRef.toLowerCase() === trimmedRef.toLowerCase();

  if (!isSameTransaction && receivedAmountVnd > 0) {
    order.paidAmountVnd = previousPaid + receivedAmountVnd;
  }

  if (trimmedRef !== null) {
    order.paymentTransactionReference = trimmedRef;
  }

  order.updatedAtUtc = utcNowIso;

  if (order.paidAmountVnd >= order.totalVnd) {
    order.paymentStatus = 'Paid';
    if (!order.paymentConfirmedAtUtc) {
      order.paymentConfirmedAtUtc = utcNowIso;
    }

    let autoConfirmedOrder = false;
    if (order.operationalStatus === 'New') {
      order.operationalStatus = 'Confirmed';
      autoConfirmedOrder = true;
    }

    const refSuffix = order.paymentTransactionReference?.trim()
      ? ` (Mã GD: ${order.paymentTransactionReference.trim()})`
      : '';

    return {
      isPaidInFull: true,
      previousPaidAmountVnd: previousPaid,
      updatedPaidAmountVnd: order.paidAmountVnd,
      resultingPaymentStatus: 'Paid',
      autoConfirmedOrder,
      auditNote: `PayOS xác nhận đã thanh toán đủ ${formatVndNumber(order.paidAmountVnd)} ₫${refSuffix} · Thu hộ COD gửi hãng = 0 ₫.`,
    };
  }

  order.paymentStatus = 'PendingTransferConfirmation';
  const remaining = order.totalVnd - order.paidAmountVnd;

  return {
    isPaidInFull: false,
    previousPaidAmountVnd: previousPaid,
    updatedPaidAmountVnd: order.paidAmountVnd,
    resultingPaymentStatus: 'PendingTransferConfirmation',
    autoConfirmedOrder: false,
    auditNote: `PayOS ghi nhận chuyển khoản ${formatVndNumber(receivedAmountVnd)} ₫ (tổng đã nhận ${formatVndNumber(order.paidAmountVnd)} ₫ / ${formatVndNumber(order.totalVnd)} ₫, còn thiếu ${formatVndNumber(remaining)} ₫) · Giữ trạng thái Chờ thanh toán.`,
  };
}

/**
 * Computes net COD receivable:
 * `codCollectedAmountVnd - carrierShippingFeeVnd - carrierCodFeeVnd - returnFeeVnd`.
 */
export function computeNetCodReceivableVnd(shipment: DomainShipmentAmounts): number {
  return (
    shipment.codCollectedAmountVnd -
    shipment.carrierShippingFeeVnd -
    shipment.carrierCodFeeVnd -
    shipment.returnFeeVnd
  );
}

/**
 * Maps raw Nhanh.vn carrier status codes into internal `ShipmentDeliveryStatus` and Vietnamese labels.
 */
export function mapNhanhStatus(rawStatus?: string | null): MappedNhanhStatus {
  const normalized = (rawStatus ?? '').trim().toLowerCase();

  switch (normalized) {
    case 'new':
    case 'confirming':
    case 'confirmed':
    case 'packing':
    case 'packed':
    case 'waybillcreated':
    case 'created':
      return { deliveryStatus: 'WaybillCreated', vietnameseLabel: 'Đã tạo vận đơn' };
    case 'pickup':
    case 'picked':
    case 'pickedup':
    case 'picked_up':
      return { deliveryStatus: 'PickedUp', vietnameseLabel: 'Hãng đã lấy hàng' };
    case 'shipping':
    case 'intransit':
    case 'in_transit':
    case 'transporting':
      return { deliveryStatus: 'InTransit', vietnameseLabel: 'Đang trung chuyển' };
    case 'delivering':
    case 'outfordelivery':
    case 'out_for_delivery':
      return { deliveryStatus: 'OutForDelivery', vietnameseLabel: 'Đang giao tới khách' };
    case 'success':
    case 'delivered':
    case 'completed':
      return { deliveryStatus: 'Delivered', vietnameseLabel: 'Hãng giao thành công' };
    case 'failed':
    case 'deliveryfailed':
    case 'delivery_failed':
    case 'carrierfail':
      return { deliveryStatus: 'DeliveryFailed', vietnameseLabel: 'Giao hàng thất bại' };
    case 'returning':
    case 'return_in_transit':
      return { deliveryStatus: 'Returning', vietnameseLabel: 'Đang hoàn hàng về kho' };
    case 'returned':
    case 'return_success':
      return { deliveryStatus: 'Returned', vietnameseLabel: 'Đã hoàn hàng về kho' };
    case 'canceled':
    case 'cancelled':
    case 'aborted':
    case 'carriercanceled':
      return { deliveryStatus: 'Cancelled', vietnameseLabel: 'Vận đơn đã hủy' };
    default:
      return {
        deliveryStatus: 'InTransit',
        vietnameseLabel: rawStatus?.trim() ? rawStatus.trim() : 'Đang cập nhật từ hãng',
      };
  }
}

/**
 * Builds deterministic Nhanh.vn externalOrderId (`{PUBLIC_ORDER_CODE}-P1`) to guarantee single-package deduplication.
 */
export function buildExternalOrderId(publicOrderCode: string): string {
  return `${publicOrderCode.trim().toUpperCase()}-P1`;
}
