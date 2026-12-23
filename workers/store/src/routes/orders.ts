import { eq } from 'drizzle-orm';
import type { Hono } from 'hono';
import {
  assertSufficientPhysicalStock,
  buildPurchasePayload,
  buildVietQrInstruction,
  calculateOrderPricing,
  createDb,
  createPaymentLink,
  DomainError,
  executeAtomicStockBatch,
  expandPhysicalDemand,
  extractMetaRequestContext,
  formatVietnamDateYyyyMmDd,
  formatVndNumber,
  generatePayOsOrderCode,
  generatePublicOrderCode,
  getInitialPaymentStatus,
  isMetaCapiEnabled,
  isSqliteUniqueConstraintError,
  normalizeVietnamesePhone,
  orderItems,
  orders,
  PAYMENT_METHODS,
  randomUuidCompact,
  readJsonBody,
  sanitizeMetaAttribution,
  sha256Hex,
  type CreateOrderRequest,
  type CreateOrderResponse,
  type OrderItemRow,
  type OrderRow,
  type PaymentMethod,
  type QuoteItemInput,
  type QuoteLineItemDto,
  type StoreAppEnv,
  type VietQrConfig,
  type VietQrInstructionDto,
} from '@taman/core';
import { parseStoreRuntimeConfig } from '../config.ts';
import {
  loadCatalogProducts,
  scheduleBackgroundTask,
  tryLoadLiveStorefrontContentForGiftRule,
} from '../helpers.ts';
import { dispatchImmediateMetaPurchase } from '../jobs/purchaseDispatcher.ts';

function normalizeRequired(value: unknown, maxLength: number, fieldLabel: string): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Thiếu thông tin bắt buộc',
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

function normalizeCode(code: unknown, fallbackName: string, maxLength: number): string {
  const raw =
    typeof code === 'string' && code.trim().length > 0 ? code.trim() : fallbackName.trim();
  let slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!slug) {
    slug = 'vn';
  }
  return slug.length <= maxLength ? slug : slug.slice(0, maxLength);
}

function parsePaymentMethod(raw: unknown): PaymentMethod {
  if (typeof raw !== 'string') {
    throw new DomainError({
      status: 400,
      errorCode: 'INVALID_PAYMENT_METHOD',
      title: 'Phương thức thanh toán không hợp lệ',
      detail: 'Chỉ hỗ trợ thanh toán COD hoặc chuyển khoản VietQR.',
    });
  }
  const normalized = raw.trim().toLowerCase();
  const matched = PAYMENT_METHODS.find((m) => m.toLowerCase() === normalized);
  if (!matched) {
    throw new DomainError({
      status: 400,
      errorCode: 'INVALID_PAYMENT_METHOD',
      title: 'Phương thức thanh toán không hợp lệ',
      detail: 'Chỉ hỗ trợ thanh toán COD hoặc chuyển khoản VietQR.',
    });
  }
  return matched;
}

async function computeOrderRequestHash(params: {
  items: readonly QuoteItemInput[];
  recipientName: string;
  recipientPhone: string;
  provinceCode: string;
  provinceName: string;
  districtCode: string;
  districtName: string;
  wardCode: string;
  wardName: string;
  streetAddress: string;
  note: string | null;
  paymentMethod: PaymentMethod;
  confirmedTotalVnd: number;
}): Promise<string> {
  const grouped = new Map<string, number>();
  for (const item of params.items) {
    const key = item.sku.trim().toUpperCase();
    grouped.set(key, (grouped.get(key) ?? 0) + item.quantity);
  }

  const canonicalItems = Array.from(grouped.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([sku, quantity]) => ({ sku, quantity }));

  const canonical = {
    items: canonicalItems,
    recipientName: params.recipientName,
    recipientPhone: params.recipientPhone,
    provinceCode: params.provinceCode,
    provinceName: params.provinceName,
    districtCode: params.districtCode,
    districtName: params.districtName,
    wardCode: params.wardCode,
    wardName: params.wardName,
    streetAddress: params.streetAddress,
    note: params.note ?? '',
    paymentMethod: params.paymentMethod,
    confirmedTotalVnd: params.confirmedTotalVnd,
  };

  return sha256Hex(JSON.stringify(canonical));
}

async function generateUniquePublicOrderCode(d1: D1Database, now: Date): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = generatePublicOrderCode(now);
    const existing = await d1
      .prepare('SELECT 1 FROM orders WHERE public_order_code = ? LIMIT 1')
      .bind(candidate)
      .first();
    if (!existing) {
      return candidate;
    }
  }

  const datePrefix = formatVietnamDateYyyyMmDd(now);
  return `TA-${datePrefix}-${randomUuidCompact()}`.slice(0, 20).toUpperCase();
}

function buildCreateOrderResponse(
  order: Pick<
    OrderRow,
    | 'id'
    | 'publicOrderCode'
    | 'paymentMethod'
    | 'operationalStatus'
    | 'paymentStatus'
    | 'subtotalVnd'
    | 'shippingFeeVnd'
    | 'totalVnd'
    | 'payOsOrderCode'
    | 'payOsCheckoutUrl'
    | 'payOsQrCode'
    | 'createdAtUtc'
  >,
  items: readonly Pick<
    OrderItemRow,
    'productSku' | 'productNameSnapshot' | 'unitPriceVnd' | 'quantity' | 'lineType' | 'lineTotalVnd'
  >[],
  vietQrConfig: VietQrConfig,
  isIdempotentReplay: boolean,
): CreateOrderResponse {
  const purchaseLines: QuoteLineItemDto[] = items
    .filter((i) => i.lineType === 'Purchase')
    .map((i) => ({
      sku: i.productSku,
      productName: i.productNameSnapshot,
      unitPriceVnd: i.unitPriceVnd,
      quantity: i.quantity,
      lineType: i.lineType,
      lineTotalVnd: i.lineTotalVnd,
      isSamplePrice: false,
    }));

  const giftLines: QuoteLineItemDto[] = items
    .filter((i) => i.lineType === 'Gift')
    .map((i) => ({
      sku: i.productSku,
      productName: i.productNameSnapshot,
      unitPriceVnd: i.unitPriceVnd,
      quantity: i.quantity,
      lineType: i.lineType,
      lineTotalVnd: i.lineTotalVnd,
      isSamplePrice: false,
    }));

  let vietQr: VietQrInstructionDto | null = null;
  if (order.paymentMethod === 'VietQr') {
    const instruction = buildVietQrInstruction(
      vietQrConfig,
      order.publicOrderCode,
      order.totalVnd,
    );
    vietQr = {
      ...instruction,
      payOsOrderCode: order.payOsOrderCode ?? null,
      payOsCheckoutUrl: order.payOsCheckoutUrl ?? null,
      payOsQrCode: order.payOsQrCode ?? null,
    };
  }

  return {
    publicOrderCode: order.publicOrderCode,
    paymentMethod: order.paymentMethod,
    operationalStatus: order.operationalStatus,
    paymentStatus: order.paymentStatus,
    subtotalVnd: order.subtotalVnd,
    shippingFeeVnd: order.shippingFeeVnd,
    totalVnd: order.totalVnd,
    purchaseLines,
    giftLines,
    vietQr,
    createdAtUtc: order.createdAtUtc,
    isIdempotentReplay,
    purchaseEventId: order.id,
  };
}

async function findExistingOrderWithItems(
  d1: D1Database,
  idempotencyKey: string,
): Promise<{ order: OrderRow; items: OrderItemRow[] } | null> {
  const db = createDb(d1);
  const existingRows = await db
    .select()
    .from(orders)
    .where(eq(orders.idempotencyKey, idempotencyKey))
    .limit(1);

  const existing = existingRows[0];
  if (!existing) {
    return null;
  }

  const itemRows = await db.select().from(orderItems).where(eq(orderItems.orderId, existing.id));
  return { order: existing, items: itemRows };
}

function assertIdempotencyMatchOrThrow(existing: OrderRow, requestHash: string): void {
  if (existing.requestHash !== requestHash) {
    throw new DomainError({
      status: 409,
      errorCode: 'IDEMPOTENCY_CONFLICT',
      title: 'Xung đột khóa chống gửi trùng',
      detail:
        'Đơn hàng vừa có thay đổi so với lần gửi trước. Vui lòng xem lại giỏ hàng và xác nhận lại.',
    });
  }
}

export function registerOrderRoutes(app: Hono<StoreAppEnv>): void {
  app.post('/api/orders', async (c) => {
    const rawBody = await readJsonBody(c);
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_REQUEST',
        title: 'Dữ liệu yêu cầu không hợp lệ',
        detail: 'Nội dung yêu cầu đặt hàng phải là đối tượng JSON hợp lệ.',
      });
    }

    const request = rawBody as Partial<CreateOrderRequest>;
    const config = parseStoreRuntimeConfig(c.env);

    // 1. Validate request inputs before hitting DB (exact C# validation order)
    const idempotencyKey = normalizeRequired(
      request.idempotencyKey,
      128,
      'Khóa chống gửi trùng (idempotencyKey)',
    );
    const recipientName = normalizeRequired(request.recipientName, 150, 'Họ và tên người nhận');
    const normalizedPhone = normalizeVietnamesePhone(
      typeof request.recipientPhone === 'string' ? request.recipientPhone : '',
    );

    if (
      !request.shippingAddress ||
      typeof request.shippingAddress !== 'object' ||
      Array.isArray(request.shippingAddress)
    ) {
      throw new DomainError({
        status: 400,
        errorCode: 'SHIPPING_ADDRESS_REQUIRED',
        title: 'Thiếu địa chỉ nhận hàng',
        detail: 'Vui lòng nhập đầy đủ địa chỉ nhận hàng trước khi đặt đơn.',
      });
    }

    const provinceName = normalizeRequired(
      request.shippingAddress.provinceName,
      120,
      'Tỉnh / Thành phố',
    );
    const districtName = normalizeRequired(
      request.shippingAddress.districtName,
      120,
      'Quận / Huyện',
    );
    const wardName = normalizeRequired(request.shippingAddress.wardName, 120, 'Phường / Xã');
    const streetAddress = normalizeRequired(
      request.shippingAddress.streetAddress,
      300,
      'Số nhà, tên đường',
    );

    const provinceCode = normalizeCode(request.shippingAddress.provinceCode, provinceName, 32);
    const districtCode = normalizeCode(request.shippingAddress.districtCode, districtName, 32);
    const wardCode = normalizeCode(request.shippingAddress.wardCode, wardName, 32);

    const rawNote = typeof request.note === 'string' ? request.note.trim() : '';
    const note = rawNote.length > 0 ? rawNote : null;
    if (note && note.length > 1000) {
      throw new DomainError({
        status: 400,
        errorCode: 'VALIDATION_ERROR',
        title: 'Ghi chú quá dài',
        detail: 'Ghi chú đơn hàng tối đa 1000 ký tự.',
      });
    }

    const paymentMethod = parsePaymentMethod(request.paymentMethod);

    if (
      (paymentMethod === 'Cod' && !config.payments.enableCod) ||
      (paymentMethod === 'VietQr' && !config.payments.enableVietQr)
    ) {
      throw new DomainError({
        status: 400,
        errorCode: 'PAYMENT_METHOD_DISABLED',
        title: 'Phương thức thanh toán đang tạm khóa',
        detail: 'Phương thức thanh toán bạn chọn hiện chưa mở. Vui lòng chọn phương thức khác.',
      });
    }

    if (
      typeof request.confirmedTotalVnd !== 'number' ||
      !Number.isSafeInteger(request.confirmedTotalVnd)
    ) {
      throw new DomainError({
        status: 400,
        errorCode: 'VALIDATION_ERROR',
        title: 'Tổng tiền xác nhận không hợp lệ',
        detail: 'Tổng tiền xác nhận phải là số nguyên hợp lệ.',
      });
    }
    const confirmedTotalVnd = request.confirmedTotalVnd;

    if (!Array.isArray(request.items) || request.items.length === 0) {
      throw new DomainError({
        status: 400,
        errorCode: 'CART_EMPTY',
        title: 'Giỏ hàng đang trống',
        detail: 'Vui lòng chọn ít nhất một sản phẩm để đặt hàng.',
      });
    }

    const requestedItems: QuoteItemInput[] = request.items.map((item) => {
      if (!item || typeof item !== 'object') {
        throw new DomainError({
          status: 400,
          errorCode: 'VALIDATION_ERROR',
          title: 'Dòng sản phẩm không hợp lệ',
          detail: 'Mỗi dòng sản phẩm phải chứa sku và quantity hợp lệ.',
        });
      }
      return {
        sku: typeof item.sku === 'string' ? item.sku : '',
        quantity: typeof item.quantity === 'number' ? item.quantity : Number.NaN,
      };
    });

    // 2. Compute canonical SHA-256 requestHash & check idempotency replay
    const requestHash = await computeOrderRequestHash({
      items: requestedItems,
      recipientName,
      recipientPhone: normalizedPhone,
      provinceCode,
      provinceName,
      districtCode,
      districtName,
      wardCode,
      wardName,
      streetAddress,
      note,
      paymentMethod,
      confirmedTotalVnd,
    });

    const existing = await findExistingOrderWithItems(c.env.DB, idempotencyKey);
    if (existing) {
      assertIdempotencyMatchOrThrow(existing.order, requestHash);
      return c.json(
        buildCreateOrderResponse(existing.order, existing.items, config.vietQr, true),
        200,
      );
    }

    // 3. Load catalog + live gift rule and reprice server-side
    const db = createDb(c.env.DB);
    const [{ catalogBySku }, storefrontContent] = await Promise.all([
      loadCatalogProducts(db),
      tryLoadLiveStorefrontContentForGiftRule(db),
    ]);

    const destination = { provinceCode, districtCode, wardCode };
    const pricing = calculateOrderPricing(requestedItems, catalogBySku, destination, {
      storefrontContent,
      giftRule: config.giftRule,
      shipping: config.shipping,
    });

    if (pricing.shippingFeeVnd === null || pricing.totalVnd === null) {
      throw new DomainError({
        status: 400,
        errorCode: 'SHIPPING_FEE_UNAVAILABLE',
        title: 'Chưa thể tính phí giao hàng',
        detail: 'Vui lòng cung cấp đầy đủ Tỉnh/Thành phố, Quận/Huyện và Phường/Xã.',
      });
    }

    if (pricing.totalVnd !== confirmedTotalVnd) {
      throw new DomainError({
        status: 409,
        errorCode: 'ORDER_TOTAL_CHANGED',
        title: 'Tổng tiền đơn hàng vừa thay đổi',
        detail: `Tổng tiền mới là ${formatVndNumber(pricing.totalVnd)} ₫ (trước đó: ${formatVndNumber(confirmedTotalVnd)} ₫). Vui lòng xem lại và xác nhận trước khi đặt hàng.`,
        extensions: {
          expectedTotalVnd: pricing.totalVnd,
          subtotalVnd: pricing.subtotalVnd,
          shippingFeeVnd: pricing.shippingFeeVnd,
        },
      });
    }

    // 4. Expand BOM physical stock demand & verify available stock
    const allPricingLines = [...pricing.purchaseLines, ...pricing.giftLines];
    const physicalDemands = expandPhysicalDemand(
      allPricingLines.map((line) => ({
        product: catalogBySku.get(line.sku.trim().toUpperCase())!,
        quantity: line.quantity,
        lineType: line.lineType,
      })),
      catalogBySku,
    );
    assertSufficientPhysicalStock(physicalDemands);

    // 5. Generate order identifiers, Meta CAPI payload, and deterministic PayOS orderCode
    const utcNow = new Date();
    const utcNowIso = utcNow.toISOString();
    const orderId = crypto.randomUUID();
    const publicOrderCode = await generateUniquePublicOrderCode(c.env.DB, utcNow);
    const initialPaymentStatus = getInitialPaymentStatus(paymentMethod);

    const orderItemRecords: OrderItemRow[] = allPricingLines.map((line) => ({
      id: crypto.randomUUID(),
      orderId,
      productSku: line.sku,
      productNameSnapshot: line.productName,
      unitPriceVnd: line.unitPriceVnd,
      quantity: line.quantity,
      lineType: line.lineType,
      lineTotalVnd: line.lineTotalVnd,
    }));

    const adAttributionJson = sanitizeMetaAttribution(request.campaign ?? null);
    let metaPurchasePayload: string | null = null;
    let metaNextAttemptUtc: string | null = null;

    if (isMetaCapiEnabled(config.meta)) {
      const purchaseEvent = await buildPurchasePayload(
        {
          order: {
            id: orderId,
            publicOrderCode,
            recipientName,
            recipientPhone: normalizedPhone,
            provinceName,
            totalVnd: pricing.totalVnd,
            items: orderItemRecords.map((item) => ({
              productSku: item.productSku,
              quantity: item.quantity,
              lineType: item.lineType,
            })),
          },
          browserMatch: request.browserMatch ?? null,
          requestContext: extractMetaRequestContext(c.req.raw),
        },
        utcNow.getTime(),
      );
      metaPurchasePayload = JSON.stringify(purchaseEvent);
      metaNextAttemptUtc = utcNowIso;
    }

    let payOsOrderCode: number | null = null;
    if (paymentMethod === 'VietQr') {
      payOsOrderCode = await generatePayOsOrderCode({
        publicOrderCode,
        createdAtUtc: utcNowIso,
      });
    }

    // 6. Execute atomic D1 batch: BOM stock deduction + order + order_items + history + inventory_movements
    const sortedDemands = Array.from(physicalDemands.values()).sort((a, b) =>
      a.physicalProduct.sku.localeCompare(b.physicalProduct.sku),
    );

    const statements: D1PreparedStatement[] = [];
    const stockUpdateIndices: number[] = [];

    for (const demand of sortedDemands) {
      const product = demand.physicalProduct;
      const idx = statements.length;
      stockUpdateIndices.push(idx);
      statements.push(
        c.env.DB.prepare(
          `UPDATE products
           SET stock_quantity = stock_quantity - ?,
               sale_status = CASE
                 WHEN stock_quantity - ? = 0 AND sale_status = 'Available' THEN 'OutOfStock'
                 ELSE sale_status
               END,
               updated_at_utc = ?
           WHERE id = ?`,
        ).bind(
          demand.totalRequiredQuantity,
          demand.totalRequiredQuantity,
          utcNowIso,
          product.id,
        ),
      );
    }

    statements.push(
      c.env.DB.prepare(
        `INSERT INTO orders (
          id, public_order_code, idempotency_key, request_hash,
          recipient_name, recipient_phone,
          province_code, province_name, district_code, district_name, ward_code, ward_name, street_address,
          note, ad_attribution_json, meta_purchase_payload, meta_next_attempt_utc,
          payment_method, subtotal_vnd, shipping_fee_vnd, total_vnd, paid_amount_vnd,
          payos_order_code, payos_payment_link_id, payos_checkout_url, payos_qr_code,
          payment_confirmed_at_utc, payment_transaction_reference,
          package_weight_grams, package_length_cm, package_width_cm, package_height_cm, package_confirmed_at_utc,
          operational_status, payment_status, created_at_utc, updated_at_utc
        ) VALUES (
          ?, ?, ?, ?,
          ?, ?,
          ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?, ?, 0,
          ?, NULL, NULL, NULL,
          NULL, NULL,
          NULL, NULL, NULL, NULL, NULL,
          'New', ?, ?, ?
        )`,
      ).bind(
        orderId,
        publicOrderCode,
        idempotencyKey,
        requestHash,
        recipientName,
        normalizedPhone,
        provinceCode,
        provinceName,
        districtCode,
        districtName,
        wardCode,
        wardName,
        streetAddress,
        note,
        adAttributionJson,
        metaPurchasePayload,
        metaNextAttemptUtc,
        paymentMethod,
        pricing.subtotalVnd,
        pricing.shippingFeeVnd,
        pricing.totalVnd,
        payOsOrderCode,
        initialPaymentStatus,
        utcNowIso,
        utcNowIso,
      ),
    );

    for (const item of orderItemRecords) {
      statements.push(
        c.env.DB.prepare(
          `INSERT INTO order_items (
            id, order_id, product_sku, product_name_snapshot,
            unit_price_vnd, quantity, line_type, line_total_vnd
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          item.id,
          item.orderId,
          item.productSku,
          item.productNameSnapshot,
          item.unitPriceVnd,
          item.quantity,
          item.lineType,
          item.lineTotalVnd,
        ),
      );
    }

    const initialHistoryNote =
      paymentMethod === 'VietQr'
        ? 'Khách hàng tạo đơn trực tuyến (chờ xác nhận chuyển khoản VietQR)'
        : 'Khách hàng tạo đơn trực tuyến (COD)';

    statements.push(
      c.env.DB.prepare(
        `INSERT INTO order_status_history (
          id, order_id, status, recorded_at_utc, updated_by_source, note
        ) VALUES (?, ?, 'New', ?, 'storefront', ?)`,
      ).bind(crypto.randomUUID(), orderId, utcNowIso, initialHistoryNote),
    );

    for (const demand of sortedDemands) {
      const product = demand.physicalProduct;
      const sourceSummary = demand.sources
        .map((s) =>
          s.lineType === 'Gift'
            ? `${s.sourceQuantity} × ${s.sourceSku} (Quà tặng)`
            : `${s.sourceQuantity} × ${s.sourceSku}`,
        )
        .join(' + ');
      const rawMovementNote = `Trừ kho đơn ${publicOrderCode} (${sourceSummary})`;
      const movementNote =
        rawMovementNote.length <= 500 ? rawMovementNote : rawMovementNote.slice(0, 500);

      // Compute stock_before / stock_after from live post-deduction row state inside the same atomic transaction
      statements.push(
        c.env.DB.prepare(
          `INSERT INTO inventory_movements (
            id, product_id, product_sku, movement_type, quantity_delta,
            stock_before, stock_after, reference_code, note, created_by_source, created_at_utc
          )
          SELECT
            ?, p.id, p.sku, 'OrderDeduction', ?,
            p.stock_quantity + ?, p.stock_quantity, ?, ?, 'storefront', ?
          FROM products p
          WHERE p.id = ?`,
        ).bind(
          crypto.randomUUID(),
          -demand.totalRequiredQuantity,
          demand.totalRequiredQuantity,
          publicOrderCode,
          movementNote,
          utcNowIso,
          product.id,
        ),
      );
    }

    try {
      await executeAtomicStockBatch(c.env.DB, statements, { stockUpdateIndices });
    } catch (err) {
      if (
        isSqliteUniqueConstraintError(err, 'idempotency_key') ||
        isSqliteUniqueConstraintError(err, 'ux_orders_idempotency_key')
      ) {
        const replay = await findExistingOrderWithItems(c.env.DB, idempotencyKey);
        if (replay) {
          assertIdempotencyMatchOrThrow(replay.order, requestHash);
          return c.json(
            buildCreateOrderResponse(replay.order, replay.items, config.vietQr, true),
            200,
          );
        }
      }
      throw err;
    }

    // 7. Create PayOS payment link OUTSIDE atomic batch so external latency never blocks DB
    let payOsCheckoutUrl: string | null = null;
    let payOsQrCode: string | null = null;

    if (paymentMethod === 'VietQr') {
      const payOsLink = await createPaymentLink(
        {
          publicOrderCode,
          totalVnd: pricing.totalVnd,
          recipientName,
          recipientPhone: normalizedPhone,
          streetAddress,
          wardName,
          districtName,
          provinceName,
          createdAtUtc: utcNowIso,
          payOsOrderCode,
        },
        config.payOs,
      );

      if (payOsLink.isLivePayOs) {
        payOsOrderCode = payOsLink.orderCode;
        payOsCheckoutUrl = payOsLink.checkoutUrl;
        payOsQrCode = payOsLink.qrCode;

        await c.env.DB.prepare(
          `UPDATE orders
           SET payos_order_code = ?,
               payos_payment_link_id = ?,
               payos_checkout_url = ?,
               payos_qr_code = ?,
               updated_at_utc = ?
           WHERE id = ?`,
        )
          .bind(
            payOsLink.orderCode,
            payOsLink.paymentLinkId,
            payOsLink.checkoutUrl,
            payOsLink.qrCode,
            new Date().toISOString(),
            orderId,
          )
          .run();
      }
    }

    // 8. Best-effort immediate Meta Purchase CAPI dispatch via ExecutionContext.waitUntil
    if (metaPurchasePayload !== null) {
      scheduleBackgroundTask(
        c,
        dispatchImmediateMetaPurchase(
          c.env.DB,
          orderId,
          publicOrderCode,
          metaPurchasePayload,
          config.meta,
        ),
      );
    }

    const responseBody = buildCreateOrderResponse(
      {
        id: orderId,
        publicOrderCode,
        paymentMethod,
        operationalStatus: 'New',
        paymentStatus: initialPaymentStatus,
        subtotalVnd: pricing.subtotalVnd,
        shippingFeeVnd: pricing.shippingFeeVnd,
        totalVnd: pricing.totalVnd,
        payOsOrderCode,
        payOsCheckoutUrl,
        payOsQrCode,
        createdAtUtc: utcNowIso,
      },
      orderItemRecords,
      config.vietQr,
      false,
    );

    c.header('Location', `/api/orders/${publicOrderCode}`);
    return c.json(responseBody, 201);
  });
}
