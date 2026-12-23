import type {
  OrderOperationalStatus,
  PaymentMethod,
  PaymentStatus,
} from '../contracts/index.ts';
import { DomainError } from '../http/index.ts';

/**
 * Valid operational status transitions matching C# `OrderStatusTransitions.AllowedTransitions`.
 * `Completed`, `Cancelled`, and `Returned` are terminal states.
 */
export const ALLOWED_ORDER_STATUS_TRANSITIONS: Readonly<
  Record<OrderOperationalStatus, readonly OrderOperationalStatus[]>
> = {
  New: ['Confirmed', 'Cancelled'],
  Confirmed: ['Packing', 'Cancelled'],
  Packing: ['HandedToCarrier', 'Cancelled'],
  HandedToCarrier: ['Completed', 'Returned'],
  Completed: [],
  Cancelled: [],
  Returned: [],
};

export function canTransitionOrderStatus(
  from: OrderOperationalStatus,
  to: OrderOperationalStatus,
): boolean {
  const nextStates = ALLOWED_ORDER_STATUS_TRANSITIONS[from];
  return Array.isArray(nextStates) && nextStates.includes(to);
}

export function isTerminalOrderStatus(status: OrderOperationalStatus): boolean {
  const nextStates = ALLOWED_ORDER_STATUS_TRANSITIONS[status];
  return !nextStates || nextStates.length === 0;
}

/**
 * Asserts that transitioning an order from `from` to `to` is permitted by the state machine.
 * Throws `DomainError` 409 `INVALID_ORDER_STATUS_TRANSITION` matching C# `AdminEndpoints`.
 */
export function assertOrderStatusTransition(
  from: OrderOperationalStatus,
  to: OrderOperationalStatus,
  publicOrderCode?: string,
): void {
  if (!canTransitionOrderStatus(from, to)) {
    throw new DomainError({
      status: 409,
      errorCode: 'INVALID_ORDER_STATUS_TRANSITION',
      title: 'Không thể chuyển trạng thái đơn hàng',
      detail: publicOrderCode
        ? `Không thể chuyển đơn ${publicOrderCode} từ ${from} sang ${to}.`
        : `Không thể chuyển trạng thái đơn hàng từ ${from} sang ${to}.`,
    });
  }
}

/**
 * Returns the initial payment status for a newly placed order matching C# `OrderStatusTransitions.GetInitialPaymentStatus`.
 */
export function getInitialPaymentStatus(method: PaymentMethod): PaymentStatus {
  switch (method) {
    case 'Cod':
      return 'PendingCod';
    case 'VietQr':
      return 'PendingTransferConfirmation';
    default:
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_PAYMENT_METHOD',
        title: 'Phương thức thanh toán không hợp lệ',
        detail: 'Chỉ hỗ trợ thanh toán COD hoặc chuyển khoản VietQR.',
      });
  }
}

/**
 * Physical warehouse stock must be restored if and only if an active (non-cancelled) order
 * transitions validly into `Cancelled`.
 */
export function shouldRestoreInventory(
  prevStatus: OrderOperationalStatus,
  nextStatus: OrderOperationalStatus,
): boolean {
  return (
    nextStatus === 'Cancelled' &&
    prevStatus !== 'Cancelled' &&
    canTransitionOrderStatus(prevStatus, nextStatus)
  );
}
