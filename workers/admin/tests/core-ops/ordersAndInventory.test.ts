import { fetchMock } from 'cloudflare:test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AdminInventoryItemDto,
  AdminInventoryListResponse,
  AdminInventoryMovementListResponse,
  AdminInventoryReceiptResponse,
  AdminOrderDetailDto,
  AdminOrderListResponse,
  AdminShipmentDto,
  CreateNhanhWaybillResponse,
  WaybillLabelDto,
} from '@taman/core';
import {
  adminFetch,
  adminJsonFetch,
  assertProblemResponse,
  getTestDb,
  getTestEnv,
  insertTestOrder,
  loginAsAdmin,
  setupFreshSeededDb,
} from './testHelpers.ts';

async function getProductBySku(sku: string): Promise<{
  id: string;
  sku: string;
  stock_quantity: number;
  sale_status: string;
  low_stock_threshold: number;
}> {
  const row = await getTestDb().prepare(
    'SELECT id, sku, stock_quantity, sale_status, low_stock_threshold FROM products WHERE sku = ?',
  )
    .bind(sku)
    .first<{
      id: string;
      sku: string;
      stock_quantity: number;
      sale_status: string;
      low_stock_threshold: number;
    }>();
  if (!row) {
    throw new Error(`Product ${sku} not found in seeded DB`);
  }
  return row;
}

describe('Admin Core Ops — Orders, Packing, Waybill, COD Reconciliation & Inventory', () => {
  beforeEach(async () => {
    await setupFreshSeededDb(getTestDb());
  });

  it('lists orders with filters, pagination, and Vietnamese accent-insensitive search', async () => {
    const { cookie } = await loginAsAdmin();

    const order1 = await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-20261218-AA01',
      recipientName: 'Nguyễn Thị Hồng Nhung',
      recipientPhone: '0911222333',
      paymentMethod: 'VietQr',
      operationalStatus: 'Confirmed',
      paymentStatus: 'Paid',
      createdAtUtc: '2026-12-18T10:00:00.000Z',
    });

    const order2 = await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-20261218-BB02',
      recipientName: 'Trần Quốc Bảo',
      recipientPhone: '0988777666',
      paymentMethod: 'Cod',
      operationalStatus: 'New',
      paymentStatus: 'PendingCod',
      createdAtUtc: '2026-12-18T11:00:00.000Z',
    });

    // Attach manual shipment to order1 to verify search by trackingNumber
    const shipRes = await adminJsonFetch(
      `/api/admin/orders/${order1.id}/shipments`,
      'POST',
      { carrierName: 'GHN', trackingNumber: 'GHN99887766VN' },
      { cookie },
    );
    expect(shipRes.status).toBe(200);
    const createdShip = (await shipRes.json()) as AdminShipmentDto;
    expect(createdShip.trackingNumber).toBe('GHN99887766VN');
    expect(createdShip.codAmountVnd).toBe(0);

    // Default paginated listing (ordered newest first)
    const listRes = await adminFetch('/api/admin/orders?page=1&pageSize=1', { cookie });
    expect(listRes.status).toBe(200);
    const list = (await listRes.json()) as AdminOrderListResponse;
    expect(list.totalCount).toBe(2);
    expect(list.page).toBe(1);
    expect(list.pageSize).toBe(1);
    expect(list.items).toHaveLength(1);
    expect(list.items[0].id).toBe(order2.id);

    // Filter by status & paymentMethod
    const filteredRes = await adminFetch(
      '/api/admin/orders?status=Confirmed&paymentMethod=VietQr',
      { cookie },
    );
    expect(filteredRes.status).toBe(200);
    const filtered = (await filteredRes.json()) as AdminOrderListResponse;
    expect(filtered.totalCount).toBe(1);
    expect(filtered.items[0].publicOrderCode).toBe('TA-20261218-AA01');
    expect(filtered.items[0].trackingNumber).toBe('GHN99887766VN');

    // Accent-insensitive Vietnamese search on recipientName
    const vnSearchRes = await adminFetch('/api/admin/orders?search=hong+nhung', { cookie });
    expect(vnSearchRes.status).toBe(200);
    const vnSearch = (await vnSearchRes.json()) as AdminOrderListResponse;
    expect(vnSearch.totalCount).toBe(1);
    expect(vnSearch.items[0].id).toBe(order1.id);

    // Search by tracking number
    const trackSearchRes = await adminFetch('/api/admin/orders?search=ghn99887766', { cookie });
    expect(trackSearchRes.status).toBe(200);
    const trackSearch = (await trackSearchRes.json()) as AdminOrderListResponse;
    expect(trackSearch.totalCount).toBe(1);
    expect(trackSearch.items[0].id).toBe(order1.id);
  });

  it('enforces VietQR flow: blocks packing before Paid, creates idempotent sandbox waybill (COD=0), returns label, blocks COD reconciliation', async () => {
    const { cookie } = await loginAsAdmin();

    const { id: orderId, publicOrderCode } = await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-20261218-VQR1',
      paymentMethod: 'VietQr',
      operationalStatus: 'New',
      paymentStatus: 'PendingTransferConfirmation',
      subtotalVnd: 238_000,
      shippingFeeVnd: 30_000,
      totalVnd: 268_000,
      paidAmountVnd: 0,
      items: [
        {
          productSku: 'PUMP-HAND',
          productNameSnapshot: 'Bơm tay quà tặng',
          unitPriceVnd: 0,
          quantity: 1,
          lineType: 'Gift',
          lineTotalVnd: 0,
        },
        {
          productSku: 'COMBO-DU-LICH',
          productNameSnapshot: 'Combo Du Lịch Gọn Nhẹ',
          unitPriceVnd: 119_000,
          quantity: 2,
          lineType: 'Purchase',
          lineTotalVnd: 238_000,
        },
      ],
    });

    // Check GET /orders/:id orders Purchase before Gift
    const detailRes = await adminFetch(`/api/admin/orders/${orderId}`, { cookie });
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as AdminOrderDetailDto;
    expect(detail.items.map((i) => i.lineType)).toEqual(['Purchase', 'Gift']);
    expect(detail.codRemainingVnd).toBe(0);

    // Label before waybill exists -> 404 WAYBILL_NOT_CREATED
    const noLabelRes = await adminFetch(`/api/admin/orders/${orderId}/waybill/label`, { cookie });
    await assertProblemResponse(noLabelRes, 404, 'WAYBILL_NOT_CREATED');

    // Confirm order status New -> Confirmed
    const confirmRes = await adminJsonFetch(
      `/api/admin/orders/${orderId}/status`,
      'PATCH',
      { nextStatus: 'Confirmed', note: 'Đã gọi xác nhận' },
      { cookie },
    );
    expect(confirmRes.status).toBe(200);

    // Attempt to pack unpaid VietQR -> 409 VIETQR_PAYMENT_NOT_CONFIRMED
    const blockedPackRes = await adminJsonFetch(
      `/api/admin/orders/${orderId}/package`,
      'PATCH',
      { weightGrams: 850, lengthCm: 30, widthCm: 20, heightCm: 12 },
      { cookie },
    );
    await assertProblemResponse(blockedPackRes, 409, 'VIETQR_PAYMENT_NOT_CONFIRMED');

    // Confirm payment Paid
    const paidRes = await adminJsonFetch(
      `/api/admin/orders/${orderId}/payment`,
      'PATCH',
      { nextPaymentStatus: 'Paid', note: 'Đã nhận chuyển khoản VCB' },
      { cookie },
    );
    expect(paidRes.status).toBe(200);
    const paidOrder = (await paidRes.json()) as AdminOrderDetailDto;
    expect(paidOrder.paymentStatus).toBe('Paid');
    expect(paidOrder.paidAmountVnd).toBe(268_000);
    expect(paidOrder.paymentConfirmedAtUtc).not.toBeNull();

    // Now confirm package -> transitions Confirmed -> Packing
    const packRes = await adminJsonFetch(
      `/api/admin/orders/${orderId}/package`,
      'PATCH',
      { weightGrams: 850, lengthCm: 30, widthCm: 20, heightCm: 12, note: 'Đóng hộp carton' },
      { cookie },
    );
    expect(packRes.status).toBe(200);
    const packedOrder = (await packRes.json()) as AdminOrderDetailDto;
    expect(packedOrder.operationalStatus).toBe('Packing');
    expect(packedOrder.packageWeightGrams).toBe(850);
    expect(packedOrder.packageLengthCm).toBe(30);

    // Create Nhanh waybill (1st call) -> sandbox simulated, COD=0, HandedToCarrier
    const wb1Res = await adminJsonFetch(
      `/api/admin/orders/${orderId}/waybill`,
      'POST',
      { carrierId: 2, carrierName: 'Giao Hàng Nhanh (GHN)' },
      { cookie },
    );
    expect(wb1Res.status).toBe(200);
    const wb1 = (await wb1Res.json()) as CreateNhanhWaybillResponse;
    expect(wb1.isIdempotentReplay).toBe(false);
    expect(wb1.recoveredFromNhanhLookup).toBe(false);
    expect(wb1.isSimulated).toBe(true);
    expect(wb1.order.operationalStatus).toBe('HandedToCarrier');
    expect(wb1.shipment.codAmountVnd).toBe(0);
    expect(wb1.shipment.codReconciliationStatus).toBe('NotApplicable');
    expect(wb1.shipment.trackingNumber).toMatch(/^GHN\d{8}VN$/);
    expect(wb1.shipment.externalOrderId).toBe(`${publicOrderCode}-P1`);
    expect(wb1.label.carrierCode).toBe(wb1.shipment.trackingNumber);
    expect(wb1.label.codAmountVnd).toBe(0);

    // Create Nhanh waybill (2nd call) -> idempotent replay, identical tracking number, NO duplicate shipment
    const wb2Res = await adminJsonFetch(
      `/api/admin/orders/${orderId}/waybill`,
      'POST',
      { carrierId: 2, carrierName: 'Giao Hàng Nhanh (GHN)' },
      { cookie },
    );
    expect(wb2Res.status).toBe(200);
    const wb2 = (await wb2Res.json()) as CreateNhanhWaybillResponse;
    expect(wb2.isIdempotentReplay).toBe(true);
    expect(wb2.shipment.id).toBe(wb1.shipment.id);
    expect(wb2.shipment.trackingNumber).toBe(wb1.shipment.trackingNumber);
    expect(wb2.order.shipments).toHaveLength(1);

    // GET /waybill/label returns printable label
    const labelRes = await adminFetch(`/api/admin/orders/${orderId}/waybill/label`, { cookie });
    expect(labelRes.status).toBe(200);
    const label = (await labelRes.json()) as WaybillLabelDto;
    expect(label.publicOrderCode).toBe(publicOrderCode);
    expect(label.carrierCode).toBe(wb1.shipment.trackingNumber);
    expect(label.fullAddress).toContain('12 Nguyễn Huệ');
    expect(label.items).toHaveLength(2);

    // COD reconciliation rejected for prepaid VietQR -> 409 COD_RECONCILIATION_NOT_APPLICABLE
    const codReconcilRes = await adminJsonFetch(
      `/api/admin/orders/${orderId}/shipments/${wb1.shipment.id}/cod-reconciliation`,
      'PATCH',
      { nextStage: 'CollectedByCarrier', codCollectedAmountVnd: 268_000 },
      { cookie },
    );
    await assertProblemResponse(codReconcilRes, 409, 'COD_RECONCILIATION_NOT_APPLICABLE');
  });

  it('enforces COD flow: blocks packing while New, creates waybill, advances COD reconciliation through Settled', async () => {
    const { cookie } = await loginAsAdmin();

    const { id: orderId } = await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-20261218-COD1',
      paymentMethod: 'Cod',
      operationalStatus: 'New',
      paymentStatus: 'PendingCod',
      subtotalVnd: 269_000,
      shippingFeeVnd: 30_000,
      totalVnd: 299_000,
      paidAmountVnd: 0,
    });

    // Packing while New -> 409 COD_ORDER_NOT_CONFIRMED
    const packNewRes = await adminJsonFetch(
      `/api/admin/orders/${orderId}/package`,
      'PATCH',
      { weightGrams: 700, lengthCm: 25, widthCm: 20, heightCm: 10 },
      { cookie },
    );
    await assertProblemResponse(packNewRes, 409, 'COD_ORDER_NOT_CONFIRMED');

    // Confirm New -> Confirmed
    const confirmRes = await adminJsonFetch(
      `/api/admin/orders/${orderId}/status`,
      'PATCH',
      { nextStatus: 'Confirmed' },
      { cookie },
    );
    expect(confirmRes.status).toBe(200);

    // Waybill without measurements -> 400 PACKAGE_MEASUREMENTS_REQUIRED
    const missingMeasureRes = await adminJsonFetch(
      `/api/admin/orders/${orderId}/waybill`,
      'POST',
      { carrierName: 'GHTK' },
      { cookie },
    );
    await assertProblemResponse(missingMeasureRes, 400, 'PACKAGE_MEASUREMENTS_REQUIRED');

    // Create waybill directly from Confirmed with inline measurements -> inserts Packing + HandedToCarrier history
    const wbRes = await adminJsonFetch(
      `/api/admin/orders/${orderId}/waybill`,
      'POST',
      {
        carrierId: 5,
        carrierName: 'Giao Hàng Tiết Kiệm (GHTK)',
        weightGrams: 700,
        lengthCm: 25,
        widthCm: 20,
        heightCm: 10,
      },
      { cookie },
    );
    expect(wbRes.status).toBe(200);
    const wb = (await wbRes.json()) as CreateNhanhWaybillResponse;
    expect(wb.order.operationalStatus).toBe('HandedToCarrier');
    expect(wb.shipment.codAmountVnd).toBe(299_000);
    expect(wb.shipment.codReconciliationStatus).toBe('PendingCollection');
    expect(wb.shipment.reconciliationSource).toBe('NhanhVn');
    expect(wb.shipment.trackingNumber).toMatch(/^GHTK\d{8}VN$/);
    expect(wb.order.statusHistory.some((h) => h.status === 'Packing')).toBe(true);
    expect(wb.order.statusHistory.some((h) => h.status === 'HandedToCarrier')).toBe(true);

    const shipmentId = wb.shipment.id!;

    // Stage 1: CollectedByCarrier -> order stays CodCollectedPendingReconciliation (NOT Paid!)
    const stage1Res = await adminJsonFetch(
      `/api/admin/orders/${orderId}/shipments/${shipmentId}/cod-reconciliation`,
      'PATCH',
      { nextStage: 'CollectedByCarrier', codCollectedAmountVnd: 299_000 },
      { cookie },
    );
    expect(stage1Res.status).toBe(200);
    const stage1 = (await stage1Res.json()) as AdminOrderDetailDto;
    expect(stage1.paymentStatus).toBe('CodCollectedPendingReconciliation');
    expect(stage1.shipments[0].codReconciliationStatus).toBe('CollectedByCarrier');

    // Stage 2: PendingReconciliation with fees -> netCodReceivableVnd computed accurately
    const stage2Res = await adminJsonFetch(
      `/api/admin/orders/${orderId}/shipments/${shipmentId}/cod-reconciliation`,
      'PATCH',
      {
        nextStage: 'PendingReconciliation',
        codCollectedAmountVnd: 299_000,
        carrierShippingFeeVnd: 28_000,
        carrierCodFeeVnd: 5_000,
        returnFeeVnd: 0,
      },
      { cookie },
    );
    expect(stage2Res.status).toBe(200);
    const stage2 = (await stage2Res.json()) as AdminOrderDetailDto;
    expect(stage2.paymentStatus).toBe('CodCollectedPendingReconciliation');
    expect(stage2.shipments[0].netCodReceivableVnd).toBe(266_000);

    // Stage 3a: Settled without bankStatementReference -> 400 BANK_STATEMENT_REFERENCE_REQUIRED
    const missingRefRes = await adminJsonFetch(
      `/api/admin/orders/${orderId}/shipments/${shipmentId}/cod-reconciliation`,
      'PATCH',
      { nextStage: 'Settled' },
      { cookie },
    );
    await assertProblemResponse(missingRefRes, 400, 'BANK_STATEMENT_REFERENCE_REQUIRED');

    // Stage 3b: Settled with bankStatementReference -> Paid + Settled
    const settledRes = await adminJsonFetch(
      `/api/admin/orders/${orderId}/shipments/${shipmentId}/cod-reconciliation`,
      'PATCH',
      {
        nextStage: 'Settled',
        bankStatementReference: 'VCB-FT261218999',
        note: 'Tiền đối soát về VCB',
      },
      { cookie },
    );
    expect(settledRes.status).toBe(200);
    const settled = (await settledRes.json()) as AdminOrderDetailDto;
    expect(settled.paymentStatus).toBe('Paid');
    expect(settled.paidAmountVnd).toBe(299_000);
    expect(settled.paymentTransactionReference).toBe('VCB-FT261218999');
    expect(settled.shipments[0].codReconciliationStatus).toBe('Settled');
    expect(settled.shipments[0].settledAtUtc).not.toBeNull();
  });

  it('restores physical component stock & records OrderCancellationRestore when cancelling a Combo order (both with OrderDeduction and BOM fallback)', async () => {
    const { cookie } = await loginAsAdmin();

    // COMBO-DU-LICH BOM: 3x BAG-60X40, 2x BAG-70X50, 1x PUMP-HAND
    const bag60 = await getProductBySku('BAG-60X40');
    const bag70 = await getProductBySku('BAG-70X50');
    const pumpHand = await getProductBySku('PUMP-HAND');

    // Simulate BAG-60X40 was exhausted to 0 & marked OutOfStock when order was placed
    await getTestDb().batch([
      getTestDb().prepare(
        "UPDATE products SET stock_quantity = 0, sale_status = 'OutOfStock' WHERE id = ?",
      ).bind(bag60.id),
      getTestDb().prepare('UPDATE products SET stock_quantity = 50 WHERE id = ?').bind(bag70.id),
      getTestDb().prepare('UPDATE products SET stock_quantity = 30 WHERE id = ?').bind(pumpHand.id),
    ]);

    // Case A: Order with explicit OrderDeduction records (2x COMBO-DU-LICH -> 6x BAG-60X40, 4x BAG-70X50, 2x PUMP-HAND)
    const orderA = await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-CANCEL-COMBO-A',
      paymentMethod: 'Cod',
      operationalStatus: 'Confirmed',
      items: [
        {
          productSku: 'COMBO-DU-LICH',
          productNameSnapshot: 'Combo Du Lịch Gọn Nhẹ',
          unitPriceVnd: 119_000,
          quantity: 2,
          lineType: 'Purchase',
          lineTotalVnd: 238_000,
        },
      ],
      deductions: [
        {
          productId: bag60.id,
          productSku: 'BAG-60X40',
          quantityDeducted: 6,
          stockBefore: 6,
          stockAfter: 0,
        },
        {
          productId: bag70.id,
          productSku: 'BAG-70X50',
          quantityDeducted: 4,
          stockBefore: 54,
          stockAfter: 50,
        },
        {
          productId: pumpHand.id,
          productSku: 'PUMP-HAND',
          quantityDeducted: 2,
          stockBefore: 32,
          stockAfter: 30,
        },
      ],
    });

    // Invalid direct transition Confirmed -> Completed -> 409 INVALID_ORDER_STATUS_TRANSITION
    const invalidTransRes = await adminJsonFetch(
      `/api/admin/orders/${orderA.id}/status`,
      'PATCH',
      { nextStatus: 'Completed' },
      { cookie },
    );
    await assertProblemResponse(invalidTransRes, 409, 'INVALID_ORDER_STATUS_TRANSITION');

    // Cancel Order A
    const cancelARes = await adminJsonFetch(
      `/api/admin/orders/${orderA.id}/status`,
      'PATCH',
      { nextStatus: 'Cancelled', note: 'Khách đổi ý' },
      { cookie },
    );
    expect(cancelARes.status).toBe(200);
    const cancelledA = (await cancelARes.json()) as AdminOrderDetailDto;
    expect(cancelledA.operationalStatus).toBe('Cancelled');

    // Verify physical stocks restored AND BAG-60X40 flipped back from OutOfStock -> Available
    const bag60AfterA = await getProductBySku('BAG-60X40');
    const bag70AfterA = await getProductBySku('BAG-70X50');
    const pumpAfterA = await getProductBySku('PUMP-HAND');
    expect(bag60AfterA.stock_quantity).toBe(6);
    expect(bag60AfterA.sale_status).toBe('Available');
    expect(bag70AfterA.stock_quantity).toBe(54);
    expect(pumpAfterA.stock_quantity).toBe(32);

    // Verify OrderCancellationRestore movements recorded
    const movARes = await adminFetch(
      `/api/admin/inventory/movements?movementType=OrderCancellationRestore&search=${orderA.publicOrderCode}`,
      { cookie },
    );
    expect(movARes.status).toBe(200);
    const movA = (await movARes.json()) as AdminInventoryMovementListResponse;
    expect(movA.totalCount).toBe(3);
    const deltaBySku = new Map(movA.items.map((m) => [m.productSku, m.quantityDelta]));
    expect(deltaBySku.get('BAG-60X40')).toBe(6);
    expect(deltaBySku.get('BAG-70X50')).toBe(4);
    expect(deltaBySku.get('PUMP-HAND')).toBe(2);

    // Cannot mark Cancelled order as Paid -> 409 ORDER_CANCELLED
    const payCancelledRes = await adminJsonFetch(
      `/api/admin/orders/${orderA.id}/payment`,
      'PATCH',
      { nextPaymentStatus: 'Paid' },
      { cookie },
    );
    await assertProblemResponse(payCancelledRes, 409, 'ORDER_CANCELLED');

    // Case B: Order WITHOUT OrderDeduction records -> falls back to expanding COMBO-DU-LICH BOM!
    const orderB = await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-CANCEL-COMBO-B',
      paymentMethod: 'Cod',
      operationalStatus: 'New',
      items: [
        {
          productSku: 'COMBO-DU-LICH',
          productNameSnapshot: 'Combo Du Lịch Gọn Nhẹ',
          unitPriceVnd: 119_000,
          quantity: 1,
          lineType: 'Purchase',
          lineTotalVnd: 119_000,
        },
      ],
      deductions: [],
    });

    const cancelBRes = await adminJsonFetch(
      `/api/admin/orders/${orderB.id}/status`,
      'PATCH',
      { nextStatus: 'Cancelled' },
      { cookie },
    );
    expect(cancelBRes.status).toBe(200);

    // BOM fallback restored +3 BAG-60X40, +2 BAG-70X50, +1 PUMP-HAND
    expect((await getProductBySku('BAG-60X40')).stock_quantity).toBe(9);
    expect((await getProductBySku('BAG-70X50')).stock_quantity).toBe(56);
    expect((await getProductBySku('PUMP-HAND')).stock_quantity).toBe(33);
  });

  it('manages inventory: derived Combo BOM bottlenecks, adjust (blocks Combo), multi-line atomic receipts & paginated movements', async () => {
    const { cookie } = await loginAsAdmin();

    const comboDuLich = await getProductBySku('COMBO-DU-LICH');
    const bag60 = await getProductBySku('BAG-60X40');
    const bag70 = await getProductBySku('BAG-70X50');
    const pumpHand = await getProductBySku('PUMP-HAND');

    // Set known stock so PUMP-HAND (stock=4) is clearly the bottleneck for COMBO-DU-LICH (3x60, 2x70, 1xPUMP)
    await getTestDb().batch([
      getTestDb().prepare('UPDATE products SET stock_quantity = 30 WHERE id = ?').bind(bag60.id),
      getTestDb().prepare('UPDATE products SET stock_quantity = 20 WHERE id = ?').bind(bag70.id),
      getTestDb().prepare('UPDATE products SET stock_quantity = 4 WHERE id = ?').bind(pumpHand.id),
    ]);

    // 1. GET /api/admin/inventory verifies derived BOM & bottleneck
    const invRes = await adminFetch('/api/admin/inventory', { cookie });
    expect(invRes.status).toBe(200);
    const inv = (await invRes.json()) as AdminInventoryListResponse;
    expect(inv.summary.totalSkus).toBeGreaterThan(0);
    expect(inv.combos?.length).toBeGreaterThan(0);

    const comboItem = inv.combos?.find((c) => c.sku === 'COMBO-DU-LICH');
    expect(comboItem).toBeDefined();
    expect(comboItem!.availableStock).toBe(4);
    expect(comboItem!.limitingComponentSku).toBe('PUMP-HAND');
    const pumpComp = comboItem!.components.find((comp) => comp.componentSku === 'PUMP-HAND');
    expect(pumpComp?.isBottleneck).toBe(true);

    // Search with accent-insensitive Vietnamese text
    const searchInvRes = await adminFetch('/api/admin/inventory?search=bom+tay', { cookie });
    expect(searchInvRes.status).toBe(200);
    const searchInv = (await searchInvRes.json()) as AdminInventoryListResponse;
    expect(searchInv.items.some((i) => i.sku === 'PUMP-HAND')).toBe(true);
    expect(searchInv.combos?.some((c) => c.sku === 'COMBO-DU-LICH')).toBe(true);

    // 2. POST /api/admin/inventory/:productId/adjust rejects Combo -> 409 COMBO_STOCK_IS_DERIVED
    const comboAdjustRes = await adminJsonFetch(
      `/api/admin/inventory/${comboDuLich.id}/adjust`,
      'POST',
      { mode: 'Import', quantity: 10 },
      { cookie },
    );
    await assertProblemResponse(comboAdjustRes, 409, 'COMBO_STOCK_IS_DERIVED');

    // Export exceeding current stock -> 409 INSUFFICIENT_STOCK
    const overExportRes = await adminJsonFetch(
      `/api/admin/inventory/${pumpHand.id}/adjust`,
      'POST',
      { mode: 'Export', quantity: 10 },
      { cookie },
    );
    await assertProblemResponse(overExportRes, 409, 'INSUFFICIENT_STOCK');

    // Export bringing stock to 0 with autoSyncSaleStatus=true -> flips Available -> OutOfStock
    const zeroExportRes = await adminJsonFetch(
      `/api/admin/inventory/${pumpHand.id}/adjust`,
      'POST',
      { mode: 'Export', quantity: 4, autoSyncSaleStatus: true, note: 'Xuất mẫu' },
      { cookie },
    );
    expect(zeroExportRes.status).toBe(200);
    const zeroItem = (await zeroExportRes.json()) as AdminInventoryItemDto;
    expect(zeroItem.stockQuantity).toBe(0);
    expect(zeroItem.saleStatus).toBe('OutOfStock');
    expect(zeroItem.stockState).toBe('OutOfStock');

    // Adjustment setting stock to 12 with autoSyncSaleStatus=true -> flips OutOfStock -> Available
    const adjRes = await adminJsonFetch(
      `/api/admin/inventory/${pumpHand.id}/adjust`,
      'POST',
      { mode: 'Adjustment', quantity: 12, lowStockThreshold: 15, autoSyncSaleStatus: true },
      { cookie },
    );
    expect(adjRes.status).toBe(200);
    const adjItem = (await adjRes.json()) as AdminInventoryItemDto;
    expect(adjItem.stockQuantity).toBe(12);
    expect(adjItem.lowStockThreshold).toBe(15);
    expect(adjItem.saleStatus).toBe('Available');
    expect(adjItem.stockState).toBe('LowStock');

    // 3. POST /api/admin/inventory/receipts rejects Combo line atomically (no partial updates!)
    const badReceiptRes = await adminJsonFetch(
      '/api/admin/inventory/receipts',
      'POST',
      {
        lines: [
          { productId: bag60.id, quantity: 10 },
          { productId: comboDuLich.id, quantity: 5 },
        ],
      },
      { cookie },
    );
    await assertProblemResponse(badReceiptRes, 409, 'COMBO_STOCK_IS_DERIVED');
    expect((await getProductBySku('BAG-60X40')).stock_quantity).toBe(30); // untouched!

    // Valid multi-line receipt (merges duplicate productId lines & auto-generates PN-YYYYMMDD-XXXX)
    const receiptRes = await adminJsonFetch(
      '/api/admin/inventory/receipts',
      'POST',
      {
        lines: [
          { productId: bag60.id, quantity: 10 },
          { productId: bag60.id, quantity: 5 },
          { productId: bag70.id, quantity: 25, lowStockThreshold: 15 },
        ],
        note: 'Nhập lô hàng tháng 12',
      },
      { cookie },
    );
    expect(receiptRes.status).toBe(201);
    expect(receiptRes.headers.get('location')).toContain('/api/admin/inventory/movements?search=');
    const receipt = (await receiptRes.json()) as AdminInventoryReceiptResponse;
    expect(receipt.referenceCode).toMatch(/^PN-\d{8}-[0-9A-F]{4}$/);
    expect(receipt.totalLines).toBe(2);
    expect(receipt.totalUnitsImported).toBe(40);
    expect((await getProductBySku('BAG-60X40')).stock_quantity).toBe(45);
    expect((await getProductBySku('BAG-70X50')).stock_quantity).toBe(45);
    expect((await getProductBySku('BAG-70X50')).low_stock_threshold).toBe(15);

    // 4. GET /api/admin/inventory/movements filters by receipt reference code & paginates
    const movRes = await adminFetch(
      `/api/admin/inventory/movements?search=${encodeURIComponent(receipt.referenceCode)}&page=1&pageSize=10`,
      { cookie },
    );
    expect(movRes.status).toBe(200);
    const movements = (await movRes.json()) as AdminInventoryMovementListResponse;
    expect(movements.totalCount).toBe(2);
    expect(movements.items.every((m) => m.movementType === 'Import')).toBe(true);
    expect(movements.items.every((m) => m.referenceCode === receipt.referenceCode)).toBe(true);

    // 5. GET /api/admin/inventory filters by type + stockState while keeping global summary intact
    const filteredInvRes = await adminFetch(
      '/api/admin/inventory?type=Pump&stockState=LowStock',
      { cookie },
    );
    expect(filteredInvRes.status).toBe(200);
    const filteredInv = (await filteredInvRes.json()) as AdminInventoryListResponse;
    expect(filteredInv.items.some((i) => i.sku === 'PUMP-HAND')).toBe(true);
    expect(filteredInv.items.every((i) => i.type === 'Pump' && i.stockState === 'LowStock')).toBe(
      true,
    );
    expect(filteredInv.summary.totalSkus).toBeGreaterThan(filteredInv.items.length);
  });

  it('recovers existing waybill via Nhanh.vn lookup before createWaybill, blocks double-cancel, and handles ReturnIncurred COD reconciliation', async () => {
    const { cookie } = await loginAsAdmin();

    // Test Nhanh.vn lost-response lookup recovery when live credentials are configured
    const { id: orderId, publicOrderCode } = await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-20261218-RECV',
      paymentMethod: 'Cod',
      operationalStatus: 'Confirmed',
      paymentStatus: 'PendingCod',
      subtotalVnd: 169_000,
      shippingFeeVnd: 30_000,
      totalVnd: 199_000,
      paidAmountVnd: 0,
    });

    fetchMock.activate();
    fetchMock.disableNetConnect();
    try {
      const nhanhOrigin = fetchMock.get('https://open.nhanh.vn');
      nhanhOrigin
        .intercept({ path: '/api/order/index', method: 'POST' })
        .reply(
          200,
          JSON.stringify({
            code: 1,
            data: {
              orders: {
                '99001122': {
                  id: 'NH99001122',
                  carrierCode: 'GHN55443322VN',
                  carrierName: 'Giao Hàng Nhanh (GHN)',
                  carrierId: 2,
                  serviceName: 'Nhanh',
                  shipFee: 29_000,
                  statusCode: 'Confirmed',
                },
              },
            },
          }),
          { headers: { 'content-type': 'application/json' } },
        );

      const { app } = await import('../../src/index.ts');
      const liveNhanhEnv = {
        ...getTestEnv(),
        NHANH_ENABLED: 'true',
        NHANH_APP_ID: 'app-test',
        NHANH_BUSINESS_ID: 'biz-test',
        NHANH_ACCESS_TOKEN: 'tok-test',
        NHANH_USE_SANDBOX_SIMULATION: 'false',
      };

      const req = new Request(`http://admin.localhost/api/admin/orders/${orderId}/waybill`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
        },
        body: JSON.stringify({
          carrierId: 2,
          carrierName: 'Giao Hàng Nhanh (GHN)',
          weightGrams: 600,
          lengthCm: 25,
          widthCm: 20,
          heightCm: 10,
        }),
      });

      const wbRes = await app.fetch(req, liveNhanhEnv);
      expect(wbRes.status).toBe(200);
      const wb = (await wbRes.json()) as CreateNhanhWaybillResponse;
      expect(wb.isIdempotentReplay).toBe(false);
      expect(wb.recoveredFromNhanhLookup).toBe(true);
      expect(wb.isSimulated).toBe(false);
      expect(wb.shipment.trackingNumber).toBe('GHN55443322VN');
      expect(wb.shipment.nhanhOrderId).toBe('NH99001122');
      expect(wb.shipment.externalOrderId).toBe(`${publicOrderCode}-P1`);
      expect(wb.order.operationalStatus).toBe('HandedToCarrier');

      // Test ReturnIncurred COD reconciliation leaves order as PendingCod (NOT Paid)
      const returnRes = await adminJsonFetch(
        `/api/admin/orders/${orderId}/shipments/${wb.shipment.id}/cod-reconciliation`,
        'PATCH',
        { nextStage: 'ReturnIncurred', returnFeeVnd: 18_000, note: 'Khách không nhận' },
        { cookie },
      );
      expect(returnRes.status).toBe(200);
      const returnedOrder = (await returnRes.json()) as AdminOrderDetailDto;
      expect(returnedOrder.paymentStatus).toBe('PendingCod');
      expect(returnedOrder.shipments[0].codReconciliationStatus).toBe('ReturnIncurred');
      expect(returnedOrder.shipments[0].returnFeeVnd).toBe(18_000);
    } finally {
      fetchMock.deactivate();
    }

    // Test double-cancel guard: cancelling a Cancelled order returns 409 and does NOT restore stock twice
    const bag70Before = await getProductBySku('BAG-70X50');
    const orderCancel = await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-20261218-DBL1',
      paymentMethod: 'Cod',
      operationalStatus: 'New',
      items: [
        {
          productSku: 'BAG-70X50',
          productNameSnapshot: 'Túi hút chân không 70×50 cm',
          unitPriceVnd: 24_400,
          quantity: 3,
          lineType: 'Purchase',
          lineTotalVnd: 73_200,
        },
      ],
    });

    const firstCancel = await adminJsonFetch(
      `/api/admin/orders/${orderCancel.id}/status`,
      'PATCH',
      { nextStatus: 'Cancelled' },
      { cookie },
    );
    expect(firstCancel.status).toBe(200);
    expect((await getProductBySku('BAG-70X50')).stock_quantity).toBe(bag70Before.stock_quantity + 3);

    const secondCancel = await adminJsonFetch(
      `/api/admin/orders/${orderCancel.id}/status`,
      'PATCH',
      { nextStatus: 'Cancelled' },
      { cookie },
    );
    await assertProblemResponse(secondCancel, 409, 'INVALID_ORDER_STATUS_TRANSITION');
    expect((await getProductBySku('BAG-70X50')).stock_quantity).toBe(bag70Before.stock_quantity + 3);
  });

  it('blocks order cancellation while Nhanh.vn waybill creation is in flight, guards commit against concurrent cancellation, and releases lock on upstream failure', async () => {
    const { cookie } = await loginAsAdmin();
    const { app } = await import('../../src/index.ts');
    const bag70 = await getProductBySku('BAG-70X50');

    const liveNhanhEnv = {
      ...getTestEnv(),
      NHANH_ENABLED: 'true',
      NHANH_APP_ID: 'app-test',
      NHANH_BUSINESS_ID: 'biz-test',
      NHANH_ACCESS_TOKEN: 'tok-test',
      NHANH_USE_SANDBOX_SIMULATION: 'false',
    };

    // Scenario A: Cancellation attempted via API while Nhanh.vn is in flight -> blocked by WaybillPending lock,
    // stock is NOT restored, and waybill commits cleanly to HandedToCarrier.
    await getTestDb()
      .prepare('UPDATE products SET stock_quantity = 50 WHERE id = ?')
      .bind(bag70.id)
      .run();

    const orderA = await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-20261218-RAC1',
      paymentMethod: 'Cod',
      operationalStatus: 'Confirmed',
      paymentStatus: 'PendingCod',
      items: [
        {
          productSku: 'BAG-70X50',
          productNameSnapshot: 'Túi hút chân không 70×50 cm',
          unitPriceVnd: 24_400,
          quantity: 3,
          lineType: 'Purchase',
          lineTotalVnd: 73_200,
        },
      ],
      deductions: [
        {
          productId: bag70.id,
          productSku: 'BAG-70X50',
          quantityDeducted: 3,
          stockBefore: 53,
          stockAfter: 50,
        },
      ],
    });

    const originalFetch = globalThis.fetch;
    let cancelDuringFlightStatus = 0;
    let cancelDuringFlightErrorCode = '';
    let duplicateWaybillDuringFlightStatus = 0;

    const fetchSpyA = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('open.nhanh.vn/api/order/index')) {
        return new Response(JSON.stringify({ code: 1, data: { orders: {} } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('open.nhanh.vn/api/order/add')) {
        // While Nhanh.vn is in flight, intermediate WaybillPending shipment must already be persisted
        const pendingRow = await getTestDb()
          .prepare('SELECT delivery_status, is_active FROM shipments WHERE order_id = ?')
          .bind(orderA.id)
          .first<{ delivery_status: string; is_active: number }>();
        expect(pendingRow?.delivery_status).toBe('WaybillPending');
        expect(pendingRow?.is_active).toBe(1);

        // Concurrent cancel MUST be rejected with 409 WAYBILL_CREATION_IN_PROGRESS
        const cancelRes = await app.fetch(
          new Request(`http://admin.localhost/api/admin/orders/${orderA.id}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Cookie: cookie },
            body: JSON.stringify({ nextStatus: 'Cancelled', note: 'Hủy khi đang tạo vận đơn' }),
          }),
          liveNhanhEnv,
        );
        cancelDuringFlightStatus = cancelRes.status;
        const cancelProblem = (await cancelRes.json()) as { errorCode?: string };
        cancelDuringFlightErrorCode = cancelProblem.errorCode ?? '';

        // Concurrent duplicate waybill MUST also be rejected with 409 WAYBILL_CREATION_IN_PROGRESS
        const dupRes = await app.fetch(
          new Request(`http://admin.localhost/api/admin/orders/${orderA.id}/waybill`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: cookie },
            body: JSON.stringify({
              carrierId: 2,
              carrierName: 'Giao Hàng Nhanh (GHN)',
              weightGrams: 500,
              lengthCm: 25,
              widthCm: 20,
              heightCm: 10,
            }),
          }),
          liveNhanhEnv,
        );
        duplicateWaybillDuringFlightStatus = dupRes.status;

        return new Response(
          JSON.stringify({
            code: 1,
            data: {
              orderId: 'NH-RACE-001',
              carrierCode: 'GHN11112222VN',
              carrierName: 'Giao Hàng Nhanh (GHN)',
              carrierId: 2,
              shipFee: 28_000,
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return originalFetch(input, init);
    });

    try {
      const wbResA = await app.fetch(
        new Request(`http://admin.localhost/api/admin/orders/${orderA.id}/waybill`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({
            carrierId: 2,
            carrierName: 'Giao Hàng Nhanh (GHN)',
            weightGrams: 500,
            lengthCm: 25,
            widthCm: 20,
            heightCm: 10,
          }),
        }),
        liveNhanhEnv,
      );
      expect(wbResA.status).toBe(200);
      expect(cancelDuringFlightStatus).toBe(409);
      expect(cancelDuringFlightErrorCode).toBe('WAYBILL_CREATION_IN_PROGRESS');
      expect(duplicateWaybillDuringFlightStatus).toBe(409);

      const wbA = (await wbResA.json()) as CreateNhanhWaybillResponse;
      expect(wbA.order.operationalStatus).toBe('HandedToCarrier');
      expect(wbA.shipment.deliveryStatus).toBe('WaybillCreated');
      expect(wbA.shipment.trackingNumber).toBe('GHN11112222VN');
      // Stock must NOT have been restored because cancellation was blocked
      expect((await getProductBySku('BAG-70X50')).stock_quantity).toBe(50);
    } finally {
      fetchSpyA.mockRestore();
    }

    // Scenario B: Order transitions to Cancelled in DB while waiting for Nhanh.vn ->
    // final atomic transaction MUST reject commit (409 ORDER_CANCELLED), keep order Cancelled,
    // leave NO active shipment, and append NO HandedToCarrier history.
    const orderB = await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-20261218-RAC2',
      paymentMethod: 'Cod',
      operationalStatus: 'Packing',
      paymentStatus: 'PendingCod',
    });

    const fetchSpyB = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('open.nhanh.vn/api/order/index')) {
        return new Response(JSON.stringify({ code: 1, data: { orders: {} } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('open.nhanh.vn/api/order/add')) {
        // Simulate the order becoming Cancelled while waiting on Nhanh.vn
        await getTestDb()
          .prepare("UPDATE orders SET operational_status = 'Cancelled' WHERE id = ?")
          .bind(orderB.id)
          .run();

        return new Response(
          JSON.stringify({
            code: 1,
            data: {
              orderId: 'NH-RACE-002',
              carrierCode: 'GHN33334444VN',
              carrierName: 'Giao Hàng Nhanh (GHN)',
              carrierId: 2,
              shipFee: 28_000,
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return originalFetch(input, init);
    });

    try {
      const wbResB = await app.fetch(
        new Request(`http://admin.localhost/api/admin/orders/${orderB.id}/waybill`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({
            carrierId: 2,
            carrierName: 'Giao Hàng Nhanh (GHN)',
            weightGrams: 500,
            lengthCm: 25,
            widthCm: 20,
            heightCm: 10,
          }),
        }),
        liveNhanhEnv,
      );
      await assertProblemResponse(wbResB, 409, 'ORDER_CANCELLED');

      const orderBRow = await getTestDb()
        .prepare('SELECT operational_status FROM orders WHERE id = ?')
        .bind(orderB.id)
        .first<{ operational_status: string }>();
      expect(orderBRow?.operational_status).toBe('Cancelled');

      const shipmentsB = await getTestDb()
        .prepare('SELECT id, delivery_status, is_active FROM shipments WHERE order_id = ?')
        .bind(orderB.id)
        .all<{ id: string; delivery_status: string; is_active: number }>();
      expect(shipmentsB.results).toHaveLength(0);

      const historyB = await getTestDb()
        .prepare('SELECT status FROM order_status_history WHERE order_id = ?')
        .bind(orderB.id)
        .all<{ status: string }>();
      expect(historyB.results.some((h) => h.status === 'HandedToCarrier')).toBe(false);
    } finally {
      fetchSpyB.mockRestore();
    }

    // Scenario C: Nhanh.vn returns failure -> releases WaybillPending lock so order can be cancelled cleanly
    const orderC = await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-20261218-RAC3',
      paymentMethod: 'Cod',
      operationalStatus: 'Confirmed',
      paymentStatus: 'PendingCod',
    });

    const fetchSpyC = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('open.nhanh.vn/api/order/index')) {
        return new Response(JSON.stringify({ code: 1, data: { orders: {} } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('open.nhanh.vn/api/order/add')) {
        return new Response(JSON.stringify({ code: 0, messages: ['Hãng tạm ngưng nhận đơn'] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return originalFetch(input, init);
    });

    try {
      const failedWbRes = await app.fetch(
        new Request(`http://admin.localhost/api/admin/orders/${orderC.id}/waybill`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({
            carrierId: 2,
            carrierName: 'Giao Hàng Nhanh (GHN)',
            weightGrams: 500,
            lengthCm: 25,
            widthCm: 20,
            heightCm: 10,
          }),
        }),
        liveNhanhEnv,
      );
      await assertProblemResponse(failedWbRes, 502, 'NHANHVN_CREATE_WAYBILL_FAILED');

      const cancelAfterFailure = await adminJsonFetch(
        `/api/admin/orders/${orderC.id}/status`,
        'PATCH',
        { nextStatus: 'Cancelled', note: 'Hủy sau khi tạo vận đơn thất bại' },
        { cookie },
      );
      expect(cancelAfterFailure.status).toBe(200);
    } finally {
      fetchSpyC.mockRestore();
    }
  });

  it('records accurate chained stock_before -> stock_after in inventory_movements during overlapping exports and adjustments', async () => {
    const { cookie } = await loginAsAdmin();
    const { app } = await import('../../src/index.ts');
    const bag60 = await getProductBySku('BAG-60X40');

    await getTestDb()
      .prepare('UPDATE products SET stock_quantity = 10 WHERE id = ?')
      .bind(bag60.id)
      .run();

    // Force BOTH concurrent Export requests to finish reading initial stock=10 BEFORE either commits its batch.
    const realDb = getTestDb();
    let readsCompleted = 0;
    let releaseBarrier!: () => void;
    const bothReadsDone = new Promise<void>((resolve) => {
      releaseBarrier = resolve;
    });

    const synchronizedDb = new Proxy(realDb, {
      get(target, prop, receiver) {
        if (prop === 'batch') {
          return async (stmts: D1PreparedStatement[]) => {
            readsCompleted += 1;
            if (readsCompleted >= 2) {
              releaseBarrier();
            } else {
              await bothReadsDone;
            }
            return target.batch(stmts);
          };
        }
        const value = Reflect.get(target, prop, receiver);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });

    const envWithSyncDb = { ...getTestEnv(), DB: synchronizedDb };

    const makeExportReq = (ref: string) =>
      app.fetch(
        new Request(`http://admin.localhost/api/admin/inventory/${bag60.id}/adjust`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({ mode: 'Export', quantity: 2, referenceCode: ref }),
        }),
        envWithSyncDb,
      );

    const [res1, res2] = await Promise.all([makeExportReq('EXP-CONC-1'), makeExportReq('EXP-CONC-2')]);
    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);

    // Final stock must be 6
    expect((await getProductBySku('BAG-60X40')).stock_quantity).toBe(6);

    // Movements MUST chain 10 -> 8 and 8 -> 6 (never two 10 -> 8 records!)
    const exportLogs = await realDb
      .prepare(
        `SELECT stock_before, stock_after, quantity_delta
         FROM inventory_movements
         WHERE product_id = ? AND reference_code IN ('EXP-CONC-1', 'EXP-CONC-2')
         ORDER BY rowid ASC`,
      )
      .bind(bag60.id)
      .all<{ stock_before: number; stock_after: number; quantity_delta: number }>();

    expect(exportLogs.results).toEqual([
      { stock_before: 10, stock_after: 8, quantity_delta: -2 },
      { stock_before: 8, stock_after: 6, quantity_delta: -2 },
    ]);

    // Also verify Adjustment computes stock_before & quantity_delta from live DB state even if stock changed after pre-read
    const adjDb = new Proxy(realDb, {
      get(target, prop, receiver) {
        if (prop === 'batch') {
          return async (stmts: D1PreparedStatement[]) => {
            // Intervening deduction drops stock from 6 -> 4 before Adjustment batch runs
            await target
              .prepare('UPDATE products SET stock_quantity = 4 WHERE id = ?')
              .bind(bag60.id)
              .run();
            return target.batch(stmts);
          };
        }
        const value = Reflect.get(target, prop, receiver);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });

    const adjRes = await app.fetch(
      new Request(`http://admin.localhost/api/admin/inventory/${bag60.id}/adjust`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ mode: 'Adjustment', quantity: 9, referenceCode: 'ADJ-LIVE-1' }),
      }),
      { ...getTestEnv(), DB: adjDb },
    );
    expect(adjRes.status).toBe(200);
    const adjBody = (await adjRes.json()) as AdminInventoryItemDto;
    expect(adjBody.stockQuantity).toBe(9);

    const adjLog = await realDb
      .prepare(
        `SELECT stock_before, stock_after, quantity_delta, note
         FROM inventory_movements
         WHERE reference_code = 'ADJ-LIVE-1'`,
      )
      .first<{ stock_before: number; stock_after: number; quantity_delta: number; note: string }>();

    expect(adjLog).toEqual({
      stock_before: 4,
      stock_after: 9,
      quantity_delta: 5,
      note: 'Kiểm kê điều chỉnh tồn kho (4 → 9)',
    });
  });
});
