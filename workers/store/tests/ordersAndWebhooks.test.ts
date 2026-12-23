import {
  createExecutionContext,
  createScheduledController,
  env,
  fetchMock,
  waitOnExecutionContext,
} from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  computePayOsWebhookDataSignature,
  type CheckoutQuoteResponse,
  type CreateOrderResponse,
  type NhanhWebhookAckResponse,
  type OrderLookupResponse,
  type PayOsWebhookAckResponse,
  type PayOsWebhookData,
} from '@taman/core';
import worker from '../src/index.ts';
import {
  assertProblemDetails,
  buildWorkerEnv,
  postJson,
  resetAndSeedDatabase,
} from './testHelpers.ts';

const SAMPLE_ADDRESS = {
  provinceCode: '79',
  provinceName: 'TP. Hồ Chí Minh',
  districtCode: '760',
  districtName: 'Quận 1',
  wardCode: '26734',
  wardName: 'Phường Bến Nghé',
  streetAddress: '123 Lê Lợi',
};

describe('Storefront Worker — Orders, Lookup, PayOS/Nhanh Webhooks & Scheduled PurchaseDispatcher', () => {
  beforeEach(async () => {
    await resetAndSeedDatabase(env.DB);
  });

  afterEach(() => {
    fetchMock.deactivate();
  });

  describe('POST /api/orders & POST /api/orders/lookup', () => {
    it('validates Vietnamese phone before hitting database', async () => {
      const res = await postJson('/api/orders', {
        idempotencyKey: 'order-bad-phone-001',
        items: [{ sku: 'COMBO-DU-LICH', quantity: 1 }],
        recipientName: 'Nguyễn Minh An',
        recipientPhone: '123',
        shippingAddress: SAMPLE_ADDRESS,
        note: 'Test phone',
        paymentMethod: 'Cod',
        confirmedTotalVnd: 179_000,
      });

      await assertProblemDetails(res, 400, 'INVALID_PHONE_NUMBER');
    });

    it('rejects stale confirmedTotalVnd with 409 ORDER_TOTAL_CHANGED and expectedTotalVnd', async () => {
      const quoteRes = await postJson('/api/checkout/quote', {
        items: [{ sku: 'COMBO-DU-LICH', quantity: 1 }],
        shippingAddress: SAMPLE_ADDRESS,
      });
      const quote = (await quoteRes.json()) as CheckoutQuoteResponse;
      expect(quote.totalVnd).not.toBeNull();

      const res = await postJson('/api/orders', {
        idempotencyKey: 'order-total-drift-001',
        items: [{ sku: 'COMBO-DU-LICH', quantity: 1 }],
        recipientName: 'Nguyễn Minh An',
        recipientPhone: '0901234567',
        shippingAddress: SAMPLE_ADDRESS,
        paymentMethod: 'Cod',
        confirmedTotalVnd: quote.totalVnd! - 1_000,
      });

      const problem = await assertProblemDetails(res, 409, 'ORDER_TOTAL_CHANGED');
      expect(problem.expectedTotalVnd).toBe(quote.totalVnd);
      expect(problem.subtotalVnd).toBe(quote.subtotalVnd);
      expect(problem.shippingFeeVnd).toBe(quote.shippingFeeVnd);
    });

    it('creates order with atomic BOM + gift stock deduction, idempotency replay 200, conflict 409, and order lookup', async () => {
      const bagBefore = await env.DB.prepare(
        "SELECT stock_quantity FROM products WHERE sku = 'BAG-60X40'",
      ).first<{ stock_quantity: number }>();
      const bag70Before = await env.DB.prepare(
        "SELECT stock_quantity FROM products WHERE sku = 'BAG-70X50'",
      ).first<{ stock_quantity: number }>();
      const pumpBefore = await env.DB.prepare(
        "SELECT stock_quantity FROM products WHERE sku = 'PUMP-HAND'",
      ).first<{ stock_quantity: number }>();

      // COMBO-DU-LICH (3x BAG-60X40 + 2x BAG-70X50 + 1x PUMP-HAND) + 6x BAG-60X40 (triggers 1 free PUMP-HAND gift!)
      const items = [
        { sku: 'COMBO-DU-LICH', quantity: 1 },
        { sku: 'BAG-60X40', quantity: 6 },
      ];
      const quote = (await (
        await postJson('/api/checkout/quote', {
          items,
          shippingAddress: SAMPLE_ADDRESS,
        })
      ).json()) as CheckoutQuoteResponse;

      expect(quote.giftLines).toHaveLength(1);
      expect(quote.giftLines[0].sku).toBe('PUMP-HAND');

      const createPayload = {
        idempotencyKey: 'order-bom-gift-001',
        items,
        recipientName: 'Trần Thị Thu',
        recipientPhone: '+84 901 234 567',
        shippingAddress: SAMPLE_ADDRESS,
        note: 'Gọi trước khi giao',
        paymentMethod: 'Cod',
        confirmedTotalVnd: quote.totalVnd!,
      };

      const createRes = await postJson('/api/orders', createPayload);
      expect(createRes.status).toBe(201);
      expect(createRes.headers.get('location')).toMatch(/^\/api\/orders\/TA-/);
      const created = (await createRes.json()) as CreateOrderResponse;
      expect(created.publicOrderCode).toMatch(/^TA-\d{8}-[A-Z0-9]{4,}$/);
      expect(created.paymentMethod).toBe('Cod');
      expect(created.operationalStatus).toBe('New');
      expect(created.paymentStatus).toBe('PendingCod');
      expect(created.isIdempotentReplay).toBe(false);
      expect(created.vietQr).toBeNull();
      expect(created.giftLines).toHaveLength(1);
      expect(created.purchaseEventId).toBeTruthy();

      // Verify BOM physical stock deduction:
      // BAG-60X40: -3 (combo) - 6 (single) = -9
      // BAG-70X50: -2 (combo)
      // PUMP-HAND: -1 (combo) - 1 (gift) = -2
      const bagAfter = await env.DB.prepare(
        "SELECT stock_quantity FROM products WHERE sku = 'BAG-60X40'",
      ).first<{ stock_quantity: number }>();
      const bag70After = await env.DB.prepare(
        "SELECT stock_quantity FROM products WHERE sku = 'BAG-70X50'",
      ).first<{ stock_quantity: number }>();
      const pumpAfter = await env.DB.prepare(
        "SELECT stock_quantity FROM products WHERE sku = 'PUMP-HAND'",
      ).first<{ stock_quantity: number }>();

      expect(bagAfter!.stock_quantity).toBe(bagBefore!.stock_quantity - 9);
      expect(bag70After!.stock_quantity).toBe(bag70Before!.stock_quantity - 2);
      expect(pumpAfter!.stock_quantity).toBe(pumpBefore!.stock_quantity - 2);

      // Verify inventory_movements recorded OrderDeduction
      const movements = await env.DB.prepare(
        "SELECT product_sku, quantity_delta, movement_type FROM inventory_movements WHERE reference_code = ? AND movement_type = 'OrderDeduction'",
      )
        .bind(created.publicOrderCode)
        .all<{ product_sku: string; quantity_delta: number; movement_type: string }>();
      expect(movements.results).toHaveLength(3);

      // Replay with same key & same payload -> 200 OK with isIdempotentReplay: true and NO extra stock deduction
      const replayRes = await postJson('/api/orders', createPayload);
      expect(replayRes.status).toBe(200);
      const replayed = (await replayRes.json()) as CreateOrderResponse;
      expect(replayed.isIdempotentReplay).toBe(true);
      expect(replayed.publicOrderCode).toBe(created.publicOrderCode);
      expect(replayed.purchaseEventId).toBe(created.purchaseEventId);

      const bagAfterReplay = await env.DB.prepare(
        "SELECT stock_quantity FROM products WHERE sku = 'BAG-60X40'",
      ).first<{ stock_quantity: number }>();
      expect(bagAfterReplay!.stock_quantity).toBe(bagAfter!.stock_quantity);

      // Replay with same key & DIFFERENT payload -> 409 IDEMPOTENCY_CONFLICT
      const conflictRes = await postJson('/api/orders', {
        ...createPayload,
        note: 'Sửa ghi chú gây xung đột',
      });
      await assertProblemDetails(conflictRes, 409, 'IDEMPOTENCY_CONFLICT');

      // Lookup order with matching normalized phone -> 200
      const lookupRes = await postJson('/api/orders/lookup', {
        publicOrderCode: created.publicOrderCode.toLowerCase(),
        recipientPhone: '0901.234.567',
      });
      expect(lookupRes.status).toBe(200);
      const lookup = (await lookupRes.json()) as OrderLookupResponse;
      expect(lookup.publicOrderCode).toBe(created.publicOrderCode);
      expect(lookup.recipientName).toBe('Trần Thị Thu');
      expect(lookup.items.length).toBe(3);
      expect(lookup.statusHistory).toHaveLength(1);
      expect(lookup.statusHistory[0].updatedBySource).toBe('storefront');

      // Lookup with wrong phone -> unified 404 ORDER_LOOKUP_NOT_FOUND
      const wrongPhoneRes = await postJson('/api/orders/lookup', {
        publicOrderCode: created.publicOrderCode,
        recipientPhone: '0988777666',
      });
      const wrongPhoneProblem = await assertProblemDetails(
        wrongPhoneRes,
        404,
        'ORDER_LOOKUP_NOT_FOUND',
      );

      // Lookup with nonexistent code -> exact same 404 ORDER_LOOKUP_NOT_FOUND message
      const wrongCodeRes = await postJson('/api/orders/lookup', {
        publicOrderCode: 'TA-20261218-ZZZZ',
        recipientPhone: '0901234567',
      });
      const wrongCodeProblem = await assertProblemDetails(
        wrongCodeRes,
        404,
        'ORDER_LOOKUP_NOT_FOUND',
      );
      expect(wrongPhoneProblem.detail).toBe(wrongCodeProblem.detail);

      // Lookup with invalid phone -> 400 INVALID_PHONE_NUMBER
      const invalidLookupPhone = await postJson('/api/orders/lookup', {
        publicOrderCode: created.publicOrderCode,
        recipientPhone: '12345',
      });
      await assertProblemDetails(invalidLookupPhone, 400, 'INVALID_PHONE_NUMBER');
    });

    it('creates VietQr order with static VietQR + live PayOS payment link outside batch', async () => {
      const quote = (await (
        await postJson('/api/checkout/quote', {
          items: [{ sku: 'BAG-60X40', quantity: 2 }],
          shippingAddress: SAMPLE_ADDRESS,
        })
      ).json()) as CheckoutQuoteResponse;

      fetchMock.activate();
      fetchMock.disableNetConnect();
      fetchMock
        .get('https://api-merchant.payos.vn')
        .intercept({ path: '/v2/payment-requests', method: 'POST' })
        .reply(
          200,
          JSON.stringify({
            code: '00',
            data: {
              paymentLinkId: 'plink_123456',
              checkoutUrl: 'https://pay.payos.vn/web/plink_123456',
              qrCode: '00020101021238570010A000000727',
            },
          }),
        );

      const res = await postJson(
        '/api/orders',
        {
          idempotencyKey: 'order-vietqr-payos-001',
          items: [{ sku: 'BAG-60X40', quantity: 2 }],
          recipientName: 'Lê Hoàng Minh',
          recipientPhone: '0912345678',
          shippingAddress: SAMPLE_ADDRESS,
          paymentMethod: 'VietQr',
          confirmedTotalVnd: quote.totalVnd!,
        },
        {
          VIETQR_BANK_BIN: '970436',
          VIETQR_BANK_NAME: 'Vietcombank',
          VIETQR_ACCOUNT_NUMBER: '0123456789',
          VIETQR_ACCOUNT_NAME: 'CONG TY TAM AN',
          PAYOS_ENABLED: 'true',
          PAYOS_CLIENT_ID: 'payos-client-id',
          PAYOS_API_KEY: 'payos-api-key',
          PAYOS_CHECKSUM_KEY: 'payos-checksum-secret',
        },
      );

      expect(res.status).toBe(201);
      const created = (await res.json()) as CreateOrderResponse;
      expect(created.paymentMethod).toBe('VietQr');
      expect(created.paymentStatus).toBe('PendingTransferConfirmation');
      expect(created.vietQr).not.toBeNull();
      expect(created.vietQr!.isConfigured).toBe(true);
      expect(created.vietQr!.qrImageUrl).toContain('970436-0123456789-compact2.png');
      expect(created.vietQr!.payOsOrderCode).toBeGreaterThan(0);
      expect(created.vietQr!.payOsCheckoutUrl).toBe('https://pay.payos.vn/web/plink_123456');
      expect(created.vietQr!.payOsQrCode).toBe('00020101021238570010A000000727');
    });

    it('marks physical SKU OutOfStock when last units are sold and rejects subsequent oversell with 409', async () => {
      await env.DB.prepare("UPDATE products SET stock_quantity = 2 WHERE sku = 'BAG-100X80'").run();

      const quote = (await (
        await postJson('/api/checkout/quote', {
          items: [{ sku: 'BAG-100X80', quantity: 2 }],
          shippingAddress: SAMPLE_ADDRESS,
        })
      ).json()) as CheckoutQuoteResponse;

      const buyLastRes = await postJson('/api/orders', {
        idempotencyKey: 'order-buy-last-001',
        items: [{ sku: 'BAG-100X80', quantity: 2 }],
        recipientName: 'Đặng Gia Huy',
        recipientPhone: '0909111222',
        shippingAddress: SAMPLE_ADDRESS,
        paymentMethod: 'Cod',
        confirmedTotalVnd: quote.totalVnd!,
      });
      expect(buyLastRes.status).toBe(201);

      const skuRow = await env.DB.prepare(
        "SELECT stock_quantity, sale_status FROM products WHERE sku = 'BAG-100X80'",
      ).first<{ stock_quantity: number; sale_status: string }>();
      expect(skuRow!.stock_quantity).toBe(0);
      expect(skuRow!.sale_status).toBe('OutOfStock');

      const oversellRes = await postJson('/api/orders', {
        idempotencyKey: 'order-oversell-002',
        items: [{ sku: 'BAG-100X80', quantity: 1 }],
        recipientName: 'Đặng Gia Huy',
        recipientPhone: '0909111222',
        shippingAddress: SAMPLE_ADDRESS,
        paymentMethod: 'Cod',
        confirmedTotalVnd: 72_000,
      });
      await assertProblemDetails(oversellRes, 409, 'PRODUCT_OUT_OF_STOCK');
    });

    it('records chained live stock_before -> stock_after in inventory_movements for overlapping orders', async () => {
      await env.DB.prepare("UPDATE products SET stock_quantity = 10 WHERE sku = 'BAG-100X80'").run();

      const quote = (await (
        await postJson('/api/checkout/quote', {
          items: [{ sku: 'BAG-100X80', quantity: 2 }],
          shippingAddress: SAMPLE_ADDRESS,
        })
      ).json()) as CheckoutQuoteResponse;

      // Barrier ensures BOTH concurrent order requests finish reading stock=10 BEFORE either executes d1.batch
      let batchesReached = 0;
      let releaseBarrier!: () => void;
      const bothReached = new Promise<void>((resolve) => {
        releaseBarrier = resolve;
      });

      const realDb = env.DB;
      const syncedDb = new Proxy(realDb, {
        get(target, prop, receiver) {
          if (prop === 'batch') {
            return async (stmts: D1PreparedStatement[]) => {
              batchesReached += 1;
              if (batchesReached >= 2) {
                releaseBarrier();
              } else {
                await bothReached;
              }
              return target.batch(stmts);
            };
          }
          const value = Reflect.get(target, prop, receiver);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });

      const placeConcurrentOrder = (idemKey: string) =>
        postJson(
          '/api/orders',
          {
            idempotencyKey: idemKey,
            items: [{ sku: 'BAG-100X80', quantity: 2 }],
            recipientName: 'Nguyễn Đồng Thời',
            recipientPhone: '0909333444',
            shippingAddress: SAMPLE_ADDRESS,
            paymentMethod: 'Cod',
            confirmedTotalVnd: quote.totalVnd!,
          },
          { DB: syncedDb },
        );

      const [res1, res2] = await Promise.all([
        placeConcurrentOrder('order-concurrent-stock-001'),
        placeConcurrentOrder('order-concurrent-stock-002'),
      ]);
      expect(res1.status).toBe(201);
      expect(res2.status).toBe(201);

      const o1 = (await res1.json()) as CreateOrderResponse;
      const o2 = (await res2.json()) as CreateOrderResponse;

      const finalRow = await realDb
        .prepare("SELECT stock_quantity FROM products WHERE sku = 'BAG-100X80'")
        .first<{ stock_quantity: number }>();
      expect(finalRow?.stock_quantity).toBe(6);

      const movements = await realDb
        .prepare(
          `SELECT stock_before, stock_after, quantity_delta
           FROM inventory_movements
           WHERE product_sku = 'BAG-100X80'
             AND reference_code IN (?, ?)
             AND movement_type = 'OrderDeduction'
           ORDER BY rowid ASC`,
        )
        .bind(o1.publicOrderCode, o2.publicOrderCode)
        .all<{ stock_before: number; stock_after: number; quantity_delta: number }>();

      expect(movements.results).toEqual([
        { stock_before: 10, stock_after: 8, quantity_delta: -2 },
        { stock_before: 8, stock_after: 6, quantity_delta: -2 },
      ]);
    });

    it('dispatches immediate best-effort Meta Purchase CAPI event via waitUntil when enabled', async () => {
      const quote = (await (
        await postJson('/api/checkout/quote', {
          items: [{ sku: 'BAG-60X40', quantity: 1 }],
          shippingAddress: SAMPLE_ADDRESS,
        })
      ).json()) as CheckoutQuoteResponse;

      fetchMock.activate();
      fetchMock.disableNetConnect();
      fetchMock
        .get('https://graph.facebook.com')
        .intercept({ path: '/v25.0/555666777/events', method: 'POST' })
        .reply(200, JSON.stringify({ events_received: 1 }));

      const res = await postJson(
        '/api/orders',
        {
          idempotencyKey: 'order-meta-immediate-001',
          items: [{ sku: 'BAG-60X40', quantity: 1 }],
          recipientName: 'Nguyễn Thị Hoa',
          recipientPhone: '0908112233',
          shippingAddress: SAMPLE_ADDRESS,
          paymentMethod: 'Cod',
          confirmedTotalVnd: quote.totalVnd!,
          campaign: { utm_source: 'facebook', fbclid: 'fb-click-123' },
          browserMatch: { sourceUrl: 'https://baobitaman.asia/thanh-toan', fbp: 'fb.1.123.456' },
        },
        {
          META_PIXEL_ID: '555666777',
          META_CAPI_ACCESS_TOKEN: 'meta-live-token',
          META_GRAPH_VERSION: 'v25.0',
        },
      );

      expect(res.status).toBe(201);
      const created = (await res.json()) as CreateOrderResponse;

      // Because fetchStoreWorker awaits waitOnExecutionContext(ctx), the waitUntil task has completed
      const row = await env.DB.prepare(
        'SELECT ad_attribution_json, meta_purchase_payload, meta_next_attempt_utc FROM orders WHERE id = ?',
      )
        .bind(created.purchaseEventId)
        .first<{
          ad_attribution_json: string | null;
          meta_purchase_payload: string | null;
          meta_next_attempt_utc: string | null;
        }>();
      expect(row!.ad_attribution_json).toContain('fb-click-123');
      expect(row!.meta_purchase_payload).toBeNull();
      expect(row!.meta_next_attempt_utc).toBeNull();
    });
  });

  describe('POST /api/webhooks/payos', () => {
    const checksumKey = 'test_payos_checksum_key_2026';

    it('rejects invalid signature with 401 PAYOS_INVALID_SIGNATURE, keeps partial payment PendingTransferConfirmation, and marks Paid + Confirmed on full payment', async () => {
      // Create a VietQR order first
      const quote = (await (
        await postJson('/api/checkout/quote', {
          items: [{ sku: 'COMBO-DU-LICH', quantity: 1 }],
          shippingAddress: SAMPLE_ADDRESS,
        })
      ).json()) as CheckoutQuoteResponse;

      const orderRes = await postJson('/api/orders', {
        idempotencyKey: 'order-payos-webhook-001',
        items: [{ sku: 'COMBO-DU-LICH', quantity: 1 }],
        recipientName: 'Phạm Quốc Bảo',
        recipientPhone: '0933445566',
        shippingAddress: SAMPLE_ADDRESS,
        paymentMethod: 'VietQr',
        confirmedTotalVnd: quote.totalVnd!,
      });
      const order = (await orderRes.json()) as CreateOrderResponse;
      const payOsOrderCode = order.vietQr!.payOsOrderCode!;
      expect(payOsOrderCode).toBeGreaterThan(0);

      // 1. Invalid signature -> 401 PAYOS_INVALID_SIGNATURE
      const forgedRes = await postJson(
        '/api/webhooks/payos',
        {
          code: '00',
          desc: 'success',
          success: true,
          data: {
            orderCode: payOsOrderCode,
            amount: order.totalVnd,
            description: order.publicOrderCode,
          },
          signature: 'forged_signature',
        },
        { PAYOS_CHECKSUM_KEY: checksumKey },
      );
      await assertProblemDetails(forgedRes, 401, 'PAYOS_INVALID_SIGNATURE');

      // 2. Partial payment (100,000 VND) -> stays PendingTransferConfirmation & New
      const partialAmount = 100_000;
      const partialData: PayOsWebhookData = {
        orderCode: payOsOrderCode,
        amount: partialAmount,
        description: `Thanh toan ${order.publicOrderCode}`,
        accountNumber: '0123456789',
        reference: 'FT-PARTIAL-001',
        transactionDateTime: '2026-12-18 10:00:00',
        currency: 'VND',
        paymentLinkId: 'plink-1',
        code: '00',
        desc: 'Thanh cong',
      };
      const partialSig = await computePayOsWebhookDataSignature(partialData, checksumKey);

      const partialRes = await postJson(
        '/api/webhooks/payos',
        {
          code: '00',
          desc: 'success',
          success: true,
          data: partialData,
          signature: partialSig,
        },
        { PAYOS_CHECKSUM_KEY: checksumKey },
      );
      expect(partialRes.status).toBe(200);
      const partialAck = (await partialRes.json()) as PayOsWebhookAckResponse;
      expect(partialAck.success).toBe(true);
      expect(partialAck.paymentStatus).toBe('PendingTransferConfirmation');
      expect(partialAck.paidAmountVnd).toBe(partialAmount);
      expect(partialAck.codAmountToSendVnd).toBeNull();

      // 3. Remaining balance matched by TA-... regex in description -> Paid + Confirmed + codAmountToSendVnd = 0
      const remainingAmount = order.totalVnd - partialAmount;
      const finalData: PayOsWebhookData = {
        orderCode: 999999999, // intentionally non-matching numeric code to test description regex fallback
        amount: remainingAmount,
        description: `CK not ${order.publicOrderCode} dot 2`,
        accountNumber: '0123456789',
        reference: 'FT-FINAL-002',
        transactionDateTime: '2026-12-18 10:05:00',
        currency: 'VND',
        paymentLinkId: 'plink-1',
        code: '00',
        desc: 'Thanh cong',
      };
      const finalSig = await computePayOsWebhookDataSignature(finalData, checksumKey);

      const finalRes = await postJson(
        '/api/webhooks/payos',
        {
          code: '00',
          desc: 'success',
          success: true,
          data: finalData,
          signature: finalSig,
        },
        { PAYOS_CHECKSUM_KEY: checksumKey },
      );
      expect(finalRes.status).toBe(200);
      const finalAck = (await finalRes.json()) as PayOsWebhookAckResponse;
      expect(finalAck.success).toBe(true);
      expect(finalAck.publicOrderCode).toBe(order.publicOrderCode);
      expect(finalAck.paymentStatus).toBe('Paid');
      expect(finalAck.paidAmountVnd).toBe(order.totalVnd);
      expect(finalAck.codAmountToSendVnd).toBe(0);

      // Verify DB order auto-confirmed to 'Confirmed' and history logged 'webhook:payos'
      const lookupRes = await postJson('/api/orders/lookup', {
        publicOrderCode: order.publicOrderCode,
        recipientPhone: '0933445566',
      });
      const lookup = (await lookupRes.json()) as OrderLookupResponse;
      expect(lookup.operationalStatus).toBe('Confirmed');
      expect(lookup.paymentStatus).toBe('Paid');
      expect(lookup.paidAmountVnd).toBe(order.totalVnd);
      const payosHistory = lookup.statusHistory.filter((h) => h.updatedBySource === 'webhook:payos');
      expect(payosHistory).toHaveLength(2);
    });
  });

  describe('POST /api/webhooks/nhanhvn', () => {
    const nhanhSecret = 'nhanh_secret_verify_token_2026';

    it('rejects invalid token (401), updates delivery status, and moves COD Delivered to CodCollectedPendingReconciliation (NOT Paid)', async () => {
      // Create a COD order
      const quote = (await (
        await postJson('/api/checkout/quote', {
          items: [{ sku: 'BAG-80X60', quantity: 2 }],
          shippingAddress: SAMPLE_ADDRESS,
        })
      ).json()) as CheckoutQuoteResponse;

      const order = (await (
        await postJson('/api/orders', {
          idempotencyKey: 'order-nhanh-webhook-001',
          items: [{ sku: 'BAG-80X60', quantity: 2 }],
          recipientName: 'Võ Minh Khôi',
          recipientPhone: '0977888999',
          shippingAddress: SAMPLE_ADDRESS,
          paymentMethod: 'Cod',
          confirmedTotalVnd: quote.totalVnd!,
        })
      ).json()) as CreateOrderResponse;

      // Move order to HandedToCarrier and create an active shipment row
      const orderRow = await env.DB.prepare(
        'SELECT id, total_vnd FROM orders WHERE public_order_code = ?',
      )
        .bind(order.publicOrderCode)
        .first<{ id: string; total_vnd: number }>();
      const nowIso = new Date().toISOString();

      await env.DB.batch([
        env.DB.prepare("UPDATE orders SET operational_status = 'HandedToCarrier' WHERE id = ?").bind(
          orderRow!.id,
        ),
        env.DB.prepare(
          `INSERT INTO shipments (
            id, order_id, carrier_id, carrier_name, tracking_number, nhanh_order_id, external_order_id,
            is_active, weight_grams, length_cm, width_cm, height_cm, cod_amount_vnd,
            delivery_status, cod_reconciliation_status, reconciliation_source, created_at_utc, updated_at_utc
          ) VALUES (?, ?, 2, 'Giao Hàng Nhanh', 'GHN12345678VN', 'NH9988776', ?, 1, 500, 30, 20, 10, ?, 'WaybillCreated', 'PendingCollection', 'NhanhVn', ?, ?)`,
        ).bind(
          crypto.randomUUID(),
          orderRow!.id,
          `${order.publicOrderCode}-P1`,
          orderRow!.total_vnd,
          nowIso,
          nowIso,
        ),
      ]);

      // 1. Invalid token -> 401
      const badTokenRes = await postJson(
        '/api/webhooks/nhanhvn',
        {
          event: 'orderUpdate',
          webhooksVerifyToken: 'wrong-token',
          data: { carrierCode: 'GHN12345678VN', status: 'Shipping' },
        },
        { NHANH_SECRET_KEY: nhanhSecret },
      );
      await assertProblemDetails(badTokenRes, 401, 'NHANHVN_INVALID_WEBHOOK_TOKEN');

      // 2. Missing data -> 400
      const missingDataRes = await postJson(
        '/api/webhooks/nhanhvn',
        {
          event: 'orderUpdate',
          webhooksVerifyToken: nhanhSecret,
          data: null,
        },
        { NHANH_SECRET_KEY: nhanhSecret },
      );
      await assertProblemDetails(missingDataRes, 400, 'NHANHVN_INVALID_PAYLOAD');

      // 3. InTransit update matched by carrierCode
      const transitRes = await postJson(
        '/api/webhooks/nhanhvn',
        {
          event: 'orderUpdate',
          webhooksVerifyToken: nhanhSecret,
          data: {
            carrierCode: 'GHN12345678VN',
            status: 'Shipping',
            statusName: 'Đang giao liên tỉnh',
            shipFee: 28_000,
          },
        },
        { NHANH_SECRET_KEY: nhanhSecret },
      );
      expect(transitRes.status).toBe(200);
      const transitAck = (await transitRes.json()) as NhanhWebhookAckResponse;
      expect(transitAck.deliveryStatus).toBe('InTransit');
      expect(transitAck.operationalStatus).toBe('HandedToCarrier');

      // 4. Delivered update matched by shopOrderId -> Completed + CodCollectedPendingReconciliation (NOT Paid!)
      const deliveredRes = await postJson(
        '/api/webhooks/nhanhvn',
        {
          event: 'orderUpdate',
          webhooksVerifyToken: nhanhSecret,
          data: {
            shopOrderId: `${order.publicOrderCode}-P1`,
            status: 'Success',
            statusName: 'Giao thành công',
            moneyCollected: orderRow!.total_vnd,
            shipFee: 28_000,
            codFee: 3_000,
          },
        },
        { NHANH_SECRET_KEY: nhanhSecret },
      );
      expect(deliveredRes.status).toBe(200);
      const deliveredAck = (await deliveredRes.json()) as NhanhWebhookAckResponse;
      expect(deliveredAck.deliveryStatus).toBe('Delivered');
      expect(deliveredAck.operationalStatus).toBe('Completed');
      expect(deliveredAck.paymentStatus).toBe('CodCollectedPendingReconciliation');
      expect(deliveredAck.paymentStatus).not.toBe('Paid');
      expect(deliveredAck.codReconciliationStatus).toBe('PendingReconciliation');

      // Verify order_status_history logged webhook:nhanhvn
      const lookup = (await (
        await postJson('/api/orders/lookup', {
          publicOrderCode: order.publicOrderCode,
          recipientPhone: '0977888999',
        })
      ).json()) as OrderLookupResponse;
      expect(lookup.paymentStatus).toBe('CodCollectedPendingReconciliation');
      expect(
        lookup.statusHistory.filter((h) => h.updatedBySource === 'webhook:nhanhvn'),
      ).toHaveLength(2);
    });
  });

  describe('Cron scheduled() — PurchaseDispatcher', () => {
    it('dispatches pending Meta Purchase events via mocked fetch, clears payload/nextAttempt on success, and expires >7d orders', async () => {
      const now = new Date();
      const freshId = crypto.randomUUID();
      const expiredId = crypto.randomUUID();
      const freshCreated = new Date(now.getTime() - 60_000).toISOString();
      const expiredCreated = new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000).toISOString();
      const dueAttempt = new Date(now.getTime() - 5_000).toISOString();

      const freshPayload = JSON.stringify({
        event_name: 'Purchase',
        event_id: freshId,
        event_time: Math.floor(now.getTime() / 1000),
        action_source: 'website',
        event_source_url: 'https://baobitaman.asia/',
        user_data: { country: 'test-hash' },
        custom_data: { order_id: 'TA-20261218-META', value: 199_000, currency: 'VND' },
      });

      const insertOrderSql = `INSERT INTO orders (
        id, public_order_code, idempotency_key, request_hash,
        recipient_name, recipient_phone,
        province_code, province_name, district_code, district_name, ward_code, ward_name, street_address,
        meta_purchase_payload, meta_next_attempt_utc,
        payment_method, subtotal_vnd, shipping_fee_vnd, total_vnd, paid_amount_vnd,
        operational_status, payment_status, created_at_utc, updated_at_utc
      ) VALUES (?, ?, ?, ?, 'Khách Meta', '0901234567', '79', 'TP. HCM', '760', 'Q1', '26734', 'P1', '1 Le Loi', ?, ?, 'Cod', 169000, 30000, 199000, 0, 'New', 'PendingCod', ?, ?)`;

      await env.DB.batch([
        env.DB.prepare(insertOrderSql).bind(
          freshId,
          'TA-20261218-META',
          'idem-meta-fresh',
          'hash-fresh',
          freshPayload,
          dueAttempt,
          freshCreated,
          freshCreated,
        ),
        env.DB.prepare(insertOrderSql).bind(
          expiredId,
          'TA-20261210-OLD1',
          'idem-meta-expired',
          'hash-expired',
          freshPayload,
          dueAttempt,
          expiredCreated,
          expiredCreated,
        ),
      ]);

      fetchMock.activate();
      fetchMock.disableNetConnect();
      fetchMock
        .get('https://graph.facebook.com')
        .intercept({ path: '/v25.0/987654321/events', method: 'POST' })
        .reply(200, JSON.stringify({ events_received: 1 }));

      const controller = createScheduledController({
        cron: '*/2 * * * *',
        scheduledTime: now.getTime(),
      });
      const ctx = createExecutionContext();
      const metaEnv = buildWorkerEnv({
        META_PIXEL_ID: '987654321',
        META_CAPI_ACCESS_TOKEN: 'meta-capi-secret-token',
        META_GRAPH_VERSION: 'v25.0',
      });

      await worker.scheduled(controller, metaEnv, ctx);
      await waitOnExecutionContext(ctx);

      const freshRow = await env.DB.prepare(
        'SELECT meta_purchase_payload, meta_next_attempt_utc FROM orders WHERE id = ?',
      )
        .bind(freshId)
        .first<{ meta_purchase_payload: string | null; meta_next_attempt_utc: string | null }>();
      expect(freshRow!.meta_purchase_payload).toBeNull();
      expect(freshRow!.meta_next_attempt_utc).toBeNull();

      const expiredRow = await env.DB.prepare(
        'SELECT meta_purchase_payload, meta_next_attempt_utc FROM orders WHERE id = ?',
      )
        .bind(expiredId)
        .first<{ meta_purchase_payload: string | null; meta_next_attempt_utc: string | null }>();
      expect(expiredRow!.meta_purchase_payload).toBeNull();
      expect(expiredRow!.meta_next_attempt_utc).toBeNull();
    });

    it('keeps payload and advances lease by 2 minutes when Meta Graph API returns failure', async () => {
      const now = new Date();
      const failedId = crypto.randomUUID();
      const createdIso = new Date(now.getTime() - 30_000).toISOString();
      const dueAttempt = new Date(now.getTime() - 5_000).toISOString();
      const payload = JSON.stringify({ event_name: 'Purchase', event_id: failedId });

      await env.DB.prepare(
        `INSERT INTO orders (
          id, public_order_code, idempotency_key, request_hash,
          recipient_name, recipient_phone,
          province_code, province_name, district_code, district_name, ward_code, ward_name, street_address,
          meta_purchase_payload, meta_next_attempt_utc,
          payment_method, subtotal_vnd, shipping_fee_vnd, total_vnd, paid_amount_vnd,
          operational_status, payment_status, created_at_utc, updated_at_utc
        ) VALUES (?, 'TA-20261218-FAIL', 'idem-meta-fail', 'hash-fail', 'Khách Meta', '0901234567', '79', 'TP. HCM', '760', 'Q1', '26734', 'P1', '1 Le Loi', ?, ?, 'Cod', 169000, 30000, 199000, 0, 'New', 'PendingCod', ?, ?)`,
      )
        .bind(failedId, payload, dueAttempt, createdIso, createdIso)
        .run();

      fetchMock.activate();
      fetchMock.disableNetConnect();
      fetchMock
        .get('https://graph.facebook.com')
        .intercept({ path: '/v25.0/987654321/events', method: 'POST' })
        .reply(500, 'meta down');

      const controller = createScheduledController({
        cron: '*/2 * * * *',
        scheduledTime: now.getTime(),
      });
      const ctx = createExecutionContext();
      const metaEnv = buildWorkerEnv({
        META_PIXEL_ID: '987654321',
        META_CAPI_ACCESS_TOKEN: 'meta-capi-secret-token',
        META_GRAPH_VERSION: 'v25.0',
      });

      await worker.scheduled(controller, metaEnv, ctx);
      await waitOnExecutionContext(ctx);

      const row = await env.DB.prepare(
        'SELECT meta_purchase_payload, meta_next_attempt_utc FROM orders WHERE id = ?',
      )
        .bind(failedId)
        .first<{ meta_purchase_payload: string | null; meta_next_attempt_utc: string | null }>();
      expect(row!.meta_purchase_payload).toBe(payload);
      expect(row!.meta_next_attempt_utc).not.toBeNull();
      expect(Date.parse(row!.meta_next_attempt_utc!)).toBeGreaterThan(now.getTime() + 60_000);
    });
  });
});
