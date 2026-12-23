import type { Hono } from 'hono';
import {
  buildShippingDestination,
  calculateOrderPricing,
  createDb,
  DomainError,
  readJsonBody,
  type CheckoutQuoteRequest,
  type CheckoutQuoteResponse,
  type PaymentMethodInfoDto,
  type QuoteItemInput,
  type StoreAppEnv,
} from '@taman/core';
import { parseStoreRuntimeConfig } from '../config.ts';
import { loadCatalogProducts, tryLoadLiveStorefrontContentForGiftRule } from '../helpers.ts';

function extractRequestedItems(raw: unknown): QuoteItemInput[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new DomainError({
      status: 400,
      errorCode: 'INVALID_REQUEST',
      title: 'Dữ liệu yêu cầu không hợp lệ',
      detail: 'Nội dung yêu cầu tính giá phải là đối tượng JSON hợp lệ.',
    });
  }

  const body = raw as Partial<CheckoutQuoteRequest>;
  if (body.items !== undefined && !Array.isArray(body.items)) {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Danh sách sản phẩm không hợp lệ',
      detail: 'Trường items phải là mảng sản phẩm.',
    });
  }

  const rawItems = body.items ?? [];
  return rawItems.map((item) => {
    if (!item || typeof item !== 'object') {
      throw new DomainError({
        status: 400,
        errorCode: 'VALIDATION_ERROR',
        title: 'Dòng sản phẩm không hợp lệ',
        detail: 'Mỗi dòng sản phẩm phải chứa sku và quantity hợp lệ.',
      });
    }
    const sku = typeof item.sku === 'string' ? item.sku : '';
    const quantity = typeof item.quantity === 'number' ? item.quantity : Number.NaN;
    return { sku, quantity };
  });
}

export function registerCheckoutRoutes(app: Hono<StoreAppEnv>): void {
  app.post('/api/checkout/quote', async (c) => {
    const rawBody = await readJsonBody(c);
    const requestedItems = extractRequestedItems(rawBody);

    if (requestedItems.length === 0) {
      throw new DomainError({
        status: 400,
        errorCode: 'CART_EMPTY',
        title: 'Giỏ hàng đang trống',
        detail: 'Vui lòng chọn ít nhất một sản phẩm để tính giá hoặc đặt hàng.',
      });
    }

    const body = rawBody as Partial<CheckoutQuoteRequest>;
    const config = parseStoreRuntimeConfig(c.env);
    const db = createDb(c.env.DB);

    const [{ catalogBySku }, storefrontContent] = await Promise.all([
      loadCatalogProducts(db),
      tryLoadLiveStorefrontContentForGiftRule(db),
    ]);

    const destination = buildShippingDestination(body.shippingAddress ?? null);
    const pricing = calculateOrderPricing(requestedItems, catalogBySku, destination, {
      storefrontContent,
      giftRule: config.giftRule,
      shipping: config.shipping,
    });

    const availablePaymentMethods: PaymentMethodInfoDto[] = [
      {
        method: 'Cod',
        label: 'Thanh toán khi nhận hàng (COD)',
        description:
          'Kiểm tra kiện hàng và thanh toán trực tiếp cho đơn vị vận chuyển theo đúng tổng tiền đã xác nhận.',
        isEnabled: config.payments.enableCod,
      },
      {
        method: 'VietQr',
        label: 'Chuyển khoản VietQR',
        description:
          'Hiển thị mã QR cùng số tiền và mã đơn làm nội dung chuyển khoản sau khi đặt. Trạng thái sẽ chuyển sang Đã thanh toán sau khi cửa hàng đối soát.',
        isEnabled: config.payments.enableVietQr,
      },
    ];

    const response: CheckoutQuoteResponse = {
      purchaseLines: pricing.purchaseLines.map((line) => ({
        sku: line.sku,
        productName: line.productName,
        unitPriceVnd: line.unitPriceVnd,
        quantity: line.quantity,
        lineType: line.lineType,
        lineTotalVnd: line.lineTotalVnd,
        isSamplePrice: line.isSamplePrice,
        availableStock: line.availableStock,
      })),
      giftLines: pricing.giftLines.map((line) => ({
        sku: line.sku,
        productName: line.productName,
        unitPriceVnd: line.unitPriceVnd,
        quantity: line.quantity,
        lineType: line.lineType,
        lineTotalVnd: line.lineTotalVnd,
        isSamplePrice: line.isSamplePrice,
        availableStock: line.availableStock,
      })),
      qualifyingSingleBagCount: pricing.qualifyingSingleBagCount,
      giftThresholdSingleBags: pricing.giftThresholdSingleBags,
      subtotalVnd: pricing.subtotalVnd,
      shippingFeeVnd: pricing.shippingFeeVnd,
      isShippingFeeSample: pricing.isShippingFeeSample,
      totalVnd: pricing.totalVnd,
      availablePaymentMethods,
    };

    return c.json(response, 200);
  });
}
