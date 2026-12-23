import { describe, expect, it } from 'vitest';
import type { PaymentMethod } from '../../src/contracts/index.ts';
import {
  applyCodReconciliation,
  applyNhanhWebhook,
  applyVerifiedPayOsPayment,
  buildExternalOrderId,
  computeCodAmountToSend,
  computeNetCodReceivableVnd,
  getInitialPaymentStatus,
  mapNhanhStatus,
  validatePackageConfirmation,
  type DomainOrderForFlow,
  type DomainShipmentForLifecycle,
} from '../../src/domain/index.ts';
import { DomainError } from '../../src/http/index.ts';

function createSampleOrder(paymentMethod: PaymentMethod, totalVnd: number): DomainOrderForFlow {
  return {
    id: '20000000-0000-0000-0000-000000000001',
    publicOrderCode: 'TA-20261215-TEST',
    recipientName: 'Nguyễn Minh Anh',
    recipientPhone: '0912345678',
    provinceName: 'Thành phố Hà Nội',
    districtName: 'Quận Cầu Giấy',
    wardName: 'Phường Dịch Vọng Hậu',
    streetAddress: 'Số 28 ngõ 85 Xuân Thủy',
    paymentMethod,
    totalVnd,
    paidAmountVnd: 0,
    operationalStatus: 'New',
    paymentStatus: getInitialPaymentStatus(paymentMethod),
    paymentConfirmedAtUtc: null,
    paymentTransactionReference: null,
    updatedAtUtc: '2026-12-15T10:00:00.000Z',
  };
}

function createSampleShipment(
  order: DomainOrderForFlow,
  overrides: Partial<DomainShipmentForLifecycle> = {},
): DomainShipmentForLifecycle {
  return {
    id: '30000000-0000-0000-0000-000000000001',
    orderId: order.id!,
    carrierName: 'Giao Hàng Nhanh (GHN)',
    trackingNumber: 'GHN11223344VN',
    codAmountVnd: order.paymentMethod === 'Cod' ? order.totalVnd : 0,
    deliveryStatus: 'OutForDelivery',
    codCollectedAmountVnd: 0,
    carrierShippingFeeVnd: 0,
    carrierCodFeeVnd: 0,
    returnFeeVnd: 0,
    codReconciliationStatus: order.paymentMethod === 'Cod' ? 'PendingCollection' : 'NotApplicable',
    reconciliationSource: 'NhanhVn',
    bankStatementReference: null,
    reconciliationNote: null,
    codCollectedAtUtc: null,
    reconciledAtUtc: null,
    settledAtUtc: null,
    ...overrides,
  };
}

describe('VietQrCodNhanhFlow (1:1 port of VietQrCodNhanhFlowTests.cs domain rules)', () => {
  it('VietQr partial PayOS payment keeps PendingTransferConfirmation and blocks waybill; full payment auto-confirms and sets COD=0', () => {
    const order = createSampleOrder('VietQr', 295_400);
    const t1 = '2026-12-15T10:00:00.000Z';
    const t2 = '2026-12-15T10:02:00.000Z';

    // 1. Partial payment (100,000 / 295,400) must NOT mark order as Paid.
    const partialOutcome = applyVerifiedPayOsPayment(order, 100_000, 'PAYOS-TX-01', t1);
    expect(partialOutcome.isPaidInFull).toBe(false);
    expect(order.paymentStatus).toBe('PendingTransferConfirmation');
    expect(order.paidAmountVnd).toBe(100_000);
    expect(order.operationalStatus).toBe('New');

    // Duplicate webhook with same transactionRef is idempotent (must NOT double-add!).
    const dupOutcome = applyVerifiedPayOsPayment(order, 100_000, 'payos-tx-01', t1);
    expect(dupOutcome.isPaidInFull).toBe(false);
    expect(order.paidAmountVnd).toBe(100_000);

    try {
      computeCodAmountToSend(order);
      expect.unreachable('should throw VIETQR_PAYMENT_NOT_CONFIRMED');
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).errorCode).toBe('VIETQR_PAYMENT_NOT_CONFIRMED');
      expect((err as DomainError).status).toBe(409);
    }

    // 2. Remaining payment completes total -> Paid + auto-confirmed + COD to carrier = 0đ.
    const finalOutcome = applyVerifiedPayOsPayment(order, 195_400, 'PAYOS-TX-02', t2);
    expect(finalOutcome.isPaidInFull).toBe(true);
    expect(finalOutcome.autoConfirmedOrder).toBe(true);
    expect(order.paymentStatus).toBe('Paid');
    expect(order.paidAmountVnd).toBe(295_400);
    expect(order.operationalStatus).toBe('Confirmed');
    expect(computeCodAmountToSend(order)).toBe(0);

    const pkgResult = validatePackageConfirmation(order, {
      weightGrams: 700,
      lengthCm: 28,
      widthCm: 20,
      heightCm: 10,
    });
    expect(pkgResult.codAmountToSendVnd).toBe(0);
  });

  it('rejects PayOS payment on non-VietQR or Cancelled orders', () => {
    const codOrder = createSampleOrder('Cod', 299_000);
    expect(() => applyVerifiedPayOsPayment(codOrder, 299_000, 'TX-1', '2026-12-15T10:00:00.000Z')).toThrow(
      DomainError,
    );
    try {
      applyVerifiedPayOsPayment(codOrder, 299_000, 'TX-1', '2026-12-15T10:00:00.000Z');
    } catch (err) {
      expect((err as DomainError).errorCode).toBe('NOT_VIETQR_ORDER');
      expect((err as DomainError).status).toBe(409);
    }

    const cancelledVietQr = createSampleOrder('VietQr', 295_400);
    cancelledVietQr.operationalStatus = 'Cancelled';
    try {
      applyVerifiedPayOsPayment(cancelledVietQr, 295_400, 'TX-2', '2026-12-15T10:00:00.000Z');
      expect.unreachable();
    } catch (err) {
      expect((err as DomainError).errorCode).toBe('ORDER_CANCELLED');
      expect((err as DomainError).status).toBe(409);
    }
  });

  it('validates COD packing confirmation, address completeness, terminal states, and package bounds', () => {
    const codOrder = createSampleOrder('Cod', 299_000);

    // COD still New -> blocked
    try {
      validatePackageConfirmation(codOrder, { weightGrams: 500, lengthCm: 20, widthCm: 15, heightCm: 10 });
      expect.unreachable();
    } catch (err) {
      expect((err as DomainError).errorCode).toBe('COD_ORDER_NOT_CONFIRMED');
      expect((err as DomainError).status).toBe(409);
    }

    // Confirmed COD -> computes remaining COD
    codOrder.operationalStatus = 'Confirmed';
    codOrder.paidAmountVnd = 50_000;
    const confirmedPkg = validatePackageConfirmation(codOrder, {
      weightGrams: 500,
      lengthCm: 20,
      widthCm: 15,
      heightCm: 10,
    });
    expect(confirmedPkg.codAmountToSendVnd).toBe(249_000);

    // Invalid weight
    try {
      validatePackageConfirmation(codOrder, { weightGrams: 5, lengthCm: 20, widthCm: 15, heightCm: 10 });
      expect.unreachable();
    } catch (err) {
      expect((err as DomainError).errorCode).toBe('INVALID_PACKAGE_WEIGHT');
      expect((err as DomainError).status).toBe(400);
    }

    // Invalid dimension
    try {
      validatePackageConfirmation(codOrder, { weightGrams: 500, lengthCm: 201, widthCm: 15, heightCm: 10 });
      expect.unreachable();
    } catch (err) {
      expect((err as DomainError).errorCode).toBe('INVALID_PACKAGE_DIMENSIONS');
      expect((err as DomainError).status).toBe(400);
    }

    // Missing street address
    const missingAddrOrder: DomainOrderForFlow = { ...codOrder, streetAddress: '   ' };
    try {
      computeCodAmountToSend(missingAddrOrder);
      expect.unreachable();
    } catch (err) {
      expect((err as DomainError).errorCode).toBe('INCOMPLETE_SHIPPING_ADDRESS');
      expect((err as DomainError).status).toBe(400);
    }

    // Terminal state
    const completedOrder: DomainOrderForFlow = { ...codOrder, operationalStatus: 'Completed' };
    try {
      computeCodAmountToSend(completedOrder);
      expect.unreachable();
    } catch (err) {
      expect((err as DomainError).errorCode).toBe('ORDER_NOT_PACKABLE');
      expect((err as DomainError).status).toBe(409);
    }
  });

  it('COD delivered before bank settlement remains CodCollectedPendingReconciliation until bank statement settles it', () => {
    const order = createSampleOrder('Cod', 299_000);
    order.operationalStatus = 'HandedToCarrier';
    const shipment = createSampleShipment(order);

    const deliveredAt = '2026-12-15T14:00:00.000Z';
    const settledAt = '2026-12-16T09:00:00.000Z';

    // 1. Nhanh.vn webhook reports carrier delivered & collected COD -> money NOT in bank yet!
    const webhookHistory = applyNhanhWebhook(
      order,
      shipment,
      {
        nhanhOrderId: 'NH1001',
        externalOrderId: 'TA-20261215-TEST-P1',
        carrierCode: 'GHN11223344VN',
        statusCode: 'Success',
        statusDescription: 'Giao hàng thành công',
        codCollectedAmountVnd: 299_000,
        carrierShippingFeeVnd: 28_000,
        carrierCodFeeVnd: 3_000,
        returnFeeVnd: null,
        eventTimeUtc: deliveredAt,
      },
      deliveredAt,
    );

    expect(webhookHistory.updatedBySource).toBe('webhook:nhanhvn');
    expect(order.operationalStatus).toBe('Completed');
    expect(shipment.deliveryStatus).toBe('Delivered');
    expect(shipment.codCollectedAmountVnd).toBe(299_000);
    expect(shipment.codReconciliationStatus).toBe('PendingReconciliation');
    expect(order.paymentStatus).toBe('CodCollectedPendingReconciliation');
    expect(order.paidAmountVnd).toBe(0);

    // 2. Trying to settle without bank statement reference MUST fail with 400.
    try {
      applyCodReconciliation(
        order,
        shipment,
        {
          nextStage: 'Settled',
          codCollectedAmountVnd: 299_000,
          carrierShippingFeeVnd: 28_000,
          carrierCodFeeVnd: 3_000,
          returnFeeVnd: 0,
          reconciliationSource: 'NhanhVn',
          bankStatementReference: null,
          note: null,
        },
        settledAt,
        'admin:ketoan',
      );
      expect.unreachable('should throw BANK_STATEMENT_REFERENCE_REQUIRED');
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).errorCode).toBe('BANK_STATEMENT_REFERENCE_REQUIRED');
      expect((err as DomainError).status).toBe(400);
    }

    // 3. Bank statement matches -> Settled & Order becomes Paid!
    const settleHistory = applyCodReconciliation(
      order,
      shipment,
      {
        nextStage: 'Settled',
        codCollectedAmountVnd: 299_000,
        carrierShippingFeeVnd: 28_000,
        carrierCodFeeVnd: 3_000,
        returnFeeVnd: 0,
        reconciliationSource: 'NhanhVn',
        bankStatementReference: 'VCB-SK-20261216-8891',
        note: 'Khớp sao kê tài khoản công ty',
      },
      settledAt,
      'admin:ketoan',
    );

    expect(settleHistory.updatedBySource).toBe('admin:ketoan');
    expect(shipment.codReconciliationStatus).toBe('Settled');
    expect(order.paymentStatus).toBe('Paid');
    expect(order.paidAmountVnd).toBe(299_000);
    expect(computeNetCodReceivableVnd(shipment)).toBe(268_000);
    expect(shipment.bankStatementReference).toBe('VCB-SK-20261216-8891');
  });

  it('COD delivery failed / Returned webhook tracks return status & return fee without marking Paid', () => {
    const order = createSampleOrder('Cod', 299_000);
    order.operationalStatus = 'HandedToCarrier';
    const shipment = createSampleShipment(order, {
      carrierName: 'J&T Express',
      trackingNumber: 'JT99887766VN',
      reconciliationSource: 'DirectCarrier',
    });

    const now = '2026-12-15T16:00:00.000Z';
    applyNhanhWebhook(
      order,
      shipment,
      {
        nhanhOrderId: 'NH2002',
        externalOrderId: 'TA-20261215-TEST-P1',
        carrierCode: 'JT99887766VN',
        statusCode: 'Returned',
        statusDescription: 'Khách từ chối nhận, đã hoàn hàng về kho',
        codCollectedAmountVnd: 0,
        carrierShippingFeeVnd: 30_000,
        carrierCodFeeVnd: 0,
        returnFeeVnd: 15_000,
        eventTimeUtc: now,
      },
      now,
    );

    expect(order.operationalStatus).toBe('Returned');
    expect(shipment.deliveryStatus).toBe('Returned');
    expect(shipment.codReconciliationStatus).toBe('ReturnIncurred');
    expect(order.paymentStatus).toBe('PendingCod');
    expect(shipment.returnFeeVnd).toBe(15_000);
    expect(shipment.codCollectedAmountVnd).toBe(0);
  });

  it('guards VietQR COD reconciliation, negative fees, invalid stage, and maps Nhanh status + externalOrderId', () => {
    const vietQrOrder = createSampleOrder('VietQr', 295_400);
    vietQrOrder.paymentStatus = 'Paid';
    vietQrOrder.paidAmountVnd = 295_400;
    const vietQrShipment = createSampleShipment(vietQrOrder, { codAmountVnd: 0 });

    try {
      applyCodReconciliation(
        vietQrOrder,
        vietQrShipment,
        { nextStage: 'CollectedByCarrier' },
        '2026-12-15T10:00:00.000Z',
      );
      expect.unreachable();
    } catch (err) {
      expect((err as DomainError).errorCode).toBe('COD_RECONCILIATION_NOT_APPLICABLE');
      expect((err as DomainError).status).toBe(409);
    }

    const codOrder = createSampleOrder('Cod', 299_000);
    const codShipment = createSampleShipment(codOrder);

    try {
      applyCodReconciliation(
        codOrder,
        codShipment,
        { nextStage: 'PendingReconciliation', carrierShippingFeeVnd: -1000 },
        '2026-12-15T10:00:00.000Z',
      );
      expect.unreachable();
    } catch (err) {
      expect((err as DomainError).errorCode).toBe('INVALID_RECONCILIATION_AMOUNT');
      expect((err as DomainError).status).toBe(400);
    }

    try {
      applyCodReconciliation(
        codOrder,
        codShipment,
        { nextStage: 'NotApplicable' },
        '2026-12-15T10:00:00.000Z',
      );
      expect.unreachable();
    } catch (err) {
      expect((err as DomainError).errorCode).toBe('INVALID_COD_RECONCILIATION_STAGE');
      expect((err as DomainError).status).toBe(400);
    }

    expect(buildExternalOrderId(' ta-20261215-abcd ')).toBe('TA-20261215-ABCD-P1');
    expect(mapNhanhStatus('Pickup').deliveryStatus).toBe('PickedUp');
    expect(mapNhanhStatus('Delivering').deliveryStatus).toBe('OutForDelivery');
    expect(mapNhanhStatus('Canceled').deliveryStatus).toBe('Cancelled');
    expect(mapNhanhStatus('CustomStatus')).toEqual({
      deliveryStatus: 'InTransit',
      vietnameseLabel: 'CustomStatus',
    });
  });

  it('supports CollectedByCarrier, PendingReconciliation, ReturnIncurred stages and preserves already-Settled orders on replay webhook', () => {
    const order = createSampleOrder('Cod', 299_000);
    order.operationalStatus = 'HandedToCarrier';
    const shipment = createSampleShipment(order);
    const t = '2026-12-16T10:00:00.000Z';

    // CollectedByCarrier keeps CodCollectedPendingReconciliation (NOT Paid)
    applyCodReconciliation(order, shipment, { nextStage: 'CollectedByCarrier' }, t, 'admin:ketoan');
    expect(shipment.codReconciliationStatus).toBe('CollectedByCarrier');
    expect(shipment.codCollectedAmountVnd).toBe(299_000);
    expect(order.paymentStatus).toBe('CodCollectedPendingReconciliation');

    // PendingReconciliation updates fees and still keeps CodCollectedPendingReconciliation
    applyCodReconciliation(
      order,
      shipment,
      {
        nextStage: 'PendingReconciliation',
        carrierShippingFeeVnd: 25_000,
        carrierCodFeeVnd: 2_000,
        reconciliationSource: 'DirectCarrier',
      },
      t,
      'admin:ketoan',
    );
    expect(shipment.codReconciliationStatus).toBe('PendingReconciliation');
    expect(shipment.reconciliationSource).toBe('DirectCarrier');
    expect(order.paymentStatus).toBe('CodCollectedPendingReconciliation');
    expect(computeNetCodReceivableVnd(shipment)).toBe(272_000);

    // ReturnIncurred reverts unpaid COD order back to PendingCod
    applyCodReconciliation(
      order,
      shipment,
      { nextStage: 'ReturnIncurred', returnFeeVnd: 12_000, note: 'Khách hẹn lại không nhận' },
      t,
      'admin:ketoan',
    );
    expect(shipment.codReconciliationStatus).toBe('ReturnIncurred');
    expect(order.paymentStatus).toBe('PendingCod');
    expect(shipment.returnFeeVnd).toBe(12_000);

    // Settle then replay Delivered webhook -> must stay Settled & Paid!
    applyCodReconciliation(
      order,
      shipment,
      { nextStage: 'Settled', bankStatementReference: 'SK-001', returnFeeVnd: 0 },
      t,
      'admin:ketoan',
    );
    expect(shipment.codReconciliationStatus).toBe('Settled');
    expect(order.paymentStatus).toBe('Paid');

    applyNhanhWebhook(order, shipment, { statusCode: 'Delivered' }, t);
    expect(shipment.codReconciliationStatus).toBe('Settled');
    expect(order.paymentStatus).toBe('Paid');
  });

  it('Delivered webhook for prepaid VietQR shipment completes order without changing Paid status', () => {
    const order = createSampleOrder('VietQr', 295_400);
    order.operationalStatus = 'HandedToCarrier';
    order.paymentStatus = 'Paid';
    order.paidAmountVnd = 295_400;
    const shipment = createSampleShipment(order, { codAmountVnd: 0 });

    const history = applyNhanhWebhook(
      order,
      shipment,
      { statusCode: 'Delivered', carrierShippingFeeVnd: 26_000 },
      '2026-12-16T11:00:00.000Z',
    );

    expect(order.operationalStatus).toBe('Completed');
    expect(order.paymentStatus).toBe('Paid');
    expect(shipment.codReconciliationStatus).toBe('NotApplicable');
    expect(history.note).toContain('COD = 0 ₫');
  });
});
