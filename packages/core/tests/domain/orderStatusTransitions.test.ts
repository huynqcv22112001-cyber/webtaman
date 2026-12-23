import { describe, expect, it } from 'vitest';
import type { OrderOperationalStatus } from '../../src/contracts/index.ts';
import {
  assertOrderStatusTransition,
  canTransitionOrderStatus,
  getInitialPaymentStatus,
  isTerminalOrderStatus,
  shouldRestoreInventory,
} from '../../src/domain/index.ts';
import { DomainError } from '../../src/http/index.ts';

describe('OrderStatusTransitions (1:1 port of OrderStatusTransitionsTests.cs)', () => {
  const validTransitions: Array<[OrderOperationalStatus, OrderOperationalStatus]> = [
    ['New', 'Confirmed'],
    ['New', 'Cancelled'],
    ['Confirmed', 'Packing'],
    ['Confirmed', 'Cancelled'],
    ['Packing', 'HandedToCarrier'],
    ['Packing', 'Cancelled'],
    ['HandedToCarrier', 'Completed'],
    ['HandedToCarrier', 'Returned'],
  ];

  it.each(validTransitions)('CanTransition(%s -> %s) returns true', (from, to) => {
    expect(canTransitionOrderStatus(from, to)).toBe(true);
    expect(() => assertOrderStatusTransition(from, to, 'TA-20261215-TEST')).not.toThrow();
  });

  const invalidTransitions: Array<[OrderOperationalStatus, OrderOperationalStatus]> = [
    ['New', 'New'],
    ['New', 'Packing'],
    ['New', 'HandedToCarrier'],
    ['New', 'Completed'],
    ['New', 'Returned'],
    ['Confirmed', 'New'],
    ['Confirmed', 'Completed'],
    ['Confirmed', 'Returned'],
    ['Packing', 'Confirmed'],
    ['Packing', 'Completed'],
    ['Packing', 'Returned'],
    ['HandedToCarrier', 'Cancelled'],
    ['HandedToCarrier', 'Packing'],
    ['Completed', 'Cancelled'],
    ['Completed', 'New'],
    ['Completed', 'Returned'],
    ['Cancelled', 'Confirmed'],
    ['Cancelled', 'New'],
    ['Cancelled', 'Cancelled'],
    ['Returned', 'Completed'],
    ['Returned', 'Cancelled'],
    ['Returned', 'New'],
  ];

  it.each(invalidTransitions)(
    'CanTransition(%s -> %s) returns false and assertOrderStatusTransition throws 409',
    (from, to) => {
      expect(canTransitionOrderStatus(from, to)).toBe(false);
      try {
        assertOrderStatusTransition(from, to, 'TA-20261215-TEST');
        expect.unreachable('should throw INVALID_ORDER_STATUS_TRANSITION');
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        const domainErr = err as DomainError;
        expect(domainErr.status).toBe(409);
        expect(domainErr.errorCode).toBe('INVALID_ORDER_STATUS_TRANSITION');
      }
    },
  );

  it('identifies Completed, Cancelled, and Returned as terminal statuses', () => {
    expect(isTerminalOrderStatus('Completed')).toBe(true);
    expect(isTerminalOrderStatus('Cancelled')).toBe(true);
    expect(isTerminalOrderStatus('Returned')).toBe(true);
    expect(isTerminalOrderStatus('New')).toBe(false);
    expect(isTerminalOrderStatus('Confirmed')).toBe(false);
    expect(isTerminalOrderStatus('Packing')).toBe(false);
    expect(isTerminalOrderStatus('HandedToCarrier')).toBe(false);
  });

  it('GetInitialPaymentStatus maps Cod -> PendingCod and VietQr -> PendingTransferConfirmation', () => {
    expect(getInitialPaymentStatus('Cod')).toBe('PendingCod');
    expect(getInitialPaymentStatus('VietQr')).toBe('PendingTransferConfirmation');
  });

  it('shouldRestoreInventory returns true only when cancelling a non-cancelled active order', () => {
    expect(shouldRestoreInventory('New', 'Cancelled')).toBe(true);
    expect(shouldRestoreInventory('Confirmed', 'Cancelled')).toBe(true);
    expect(shouldRestoreInventory('Packing', 'Cancelled')).toBe(true);

    expect(shouldRestoreInventory('Cancelled', 'Cancelled')).toBe(false);
    expect(shouldRestoreInventory('HandedToCarrier', 'Cancelled')).toBe(false);
    expect(shouldRestoreInventory('Completed', 'Cancelled')).toBe(false);
    expect(shouldRestoreInventory('HandedToCarrier', 'Returned')).toBe(false);
    expect(shouldRestoreInventory('New', 'Confirmed')).toBe(false);
  });
});
