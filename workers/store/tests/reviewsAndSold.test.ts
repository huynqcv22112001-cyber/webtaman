import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import type {
  CreateProductReviewResponse,
  MarkReviewHelpfulResponse,
  ProductDetailDto,
  ProductListResponse,
  ProductReviewListResponse,
  PublicReviewUploadResponse,
} from '@taman/core';
import {
  assertProblemDetails,
  fetchStoreWorker,
  postJson,
  resetAndSeedDatabase,
} from './testHelpers.ts';

describe('Storefront Worker — Sold Count & Shopee-style Product Reviews', () => {
  beforeEach(async () => {
    await resetAndSeedDatabase();
  });

  it('exposes soldCount, ratingAverage, and reviewCount on product list & detail and increments soldCount on purchase orders', async () => {
    const listRes = await fetchStoreWorker('/api/products');
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as ProductListResponse;
    const bag70 = listBody.items.find((p) => p.sku === 'BAG-70X50');
    expect(bag70).toBeDefined();
    expect(bag70!.soldCount).toBeGreaterThan(0);
    expect(bag70!.reviewCount).toBeGreaterThanOrEqual(2);
    expect(bag70!.ratingAverage).toBeGreaterThanOrEqual(4);

    const beforeSold = bag70!.soldCount;

    // Place a valid COD order for 6 BAG-70X50 (triggers 1 free gift PUMP-HAND)
    const pumpBeforeRes = await fetchStoreWorker('/api/products/bom-tay-hut-chan-khong');
    const pumpBefore = (await pumpBeforeRes.json()) as ProductDetailDto;

    const quoteRes = await postJson('/api/checkout/quote', {
      items: [{ sku: 'BAG-70X50', quantity: 6 }],
      shippingAddress: {
        provinceCode: '01',
        provinceName: 'Hà Nội',
        districtCode: '001',
        districtName: 'Ba Đình',
        wardCode: '00001',
        wardName: 'Phúc Xá',
        streetAddress: '10 Hoàng Diệu',
      },
    });
    expect(quoteRes.status).toBe(200);
    const quote = (await quoteRes.json()) as { totalVnd: number; giftLines: unknown[] };
    expect(quote.giftLines.length).toBe(1);

    const orderRes = await postJson('/api/orders', {
      idempotencyKey: crypto.randomUUID(),
      items: [{ sku: 'BAG-70X50', quantity: 6 }],
      recipientName: 'Nguyễn Minh Thư',
      recipientPhone: '0912345678',
      shippingAddress: {
        provinceCode: '01',
        provinceName: 'Hà Nội',
        districtCode: '001',
        districtName: 'Ba Đình',
        wardCode: '00001',
        wardName: 'Phúc Xá',
        streetAddress: '10 Hoàng Diệu',
      },
      paymentMethod: 'Cod',
      confirmedTotalVnd: quote.totalVnd,
    });
    expect(orderRes.status).toBe(201);

    // BAG-70X50 soldCount increases by 6
    const afterRes = await fetchStoreWorker('/api/products/tui-hut-chan-khong-70x50');
    const afterDetail = (await afterRes.json()) as ProductDetailDto;
    expect(afterDetail.soldCount).toBe(beforeSold + 6);

    // Gift line PUMP-HAND does NOT inflate PUMP-HAND soldCount
    const pumpAfterRes = await fetchStoreWorker('/api/products/bom-tay-hut-chan-khong');
    const pumpAfter = (await pumpAfterRes.json()) as ProductDetailDto;
    expect(pumpAfter.soldCount).toBe(pumpBefore.soldCount);
  });

  it('filters reviews by rating, comment, and images while keeping summary accurate', async () => {
    const allRes = await fetchStoreWorker('/api/products/combo-cat-chan-ga-chuyen-mua/reviews');
    expect(allRes.status).toBe(200);
    const allBody = (await allRes.json()) as ProductReviewListResponse;

    expect(allBody.summary.totalCount).toBe(3);
    expect(allBody.summary.ratingCounts[5]).toBe(2);
    expect(allBody.summary.ratingCounts[4]).toBe(1);
    expect(allBody.summary.withImagesCount).toBe(2);
    expect(allBody.items).toHaveLength(3);
    // Ensure sensitive fields are never exposed publicly
    expect('reviewerPhone' in (allBody.items[0] as unknown as Record<string, unknown>)).toBe(false);

    // Filter by 4 stars
    const fourStarRes = await fetchStoreWorker(
      '/api/products/combo-cat-chan-ga-chuyen-mua/reviews?rating=4',
    );
    const fourStarBody = (await fourStarRes.json()) as ProductReviewListResponse;
    expect(fourStarBody.summary.totalCount).toBe(3);
    expect(fourStarBody.totalCount).toBe(1);
    expect(fourStarBody.items[0].rating).toBe(4);

    // Filter by hasImages
    const imgRes = await fetchStoreWorker(
      '/api/products/combo-cat-chan-ga-chuyen-mua/reviews?hasImages=true',
    );
    const imgBody = (await imgRes.json()) as ProductReviewListResponse;
    expect(imgBody.totalCount).toBe(2);
    expect(imgBody.items.every((r) => r.images.length > 0)).toBe(true);
  });

  it('submits customer reviews into Pending moderation, supports verified purchase lookup & blocks duplicate order reviews', async () => {
    // Place an order for BAG-60X40 first
    const quoteRes = await postJson('/api/checkout/quote', {
      items: [{ sku: 'BAG-60X40', quantity: 2 }],
      shippingAddress: {
        provinceCode: '01',
        provinceName: 'Hà Nội',
        districtCode: '001',
        districtName: 'Ba Đình',
        wardCode: '00001',
        wardName: 'Phúc Xá',
        streetAddress: '15 Phan Đình Phùng',
      },
    });
    const quote = (await quoteRes.json()) as { totalVnd: number };

    const orderRes = await postJson('/api/orders', {
      idempotencyKey: crypto.randomUUID(),
      items: [{ sku: 'BAG-60X40', quantity: 2 }],
      recipientName: 'Trần Thu Trang',
      recipientPhone: '0987654321',
      shippingAddress: {
        provinceCode: '01',
        provinceName: 'Hà Nội',
        districtCode: '001',
        districtName: 'Ba Đình',
        wardCode: '00001',
        wardName: 'Phúc Xá',
        streetAddress: '15 Phan Đình Phùng',
      },
      paymentMethod: 'Cod',
      confirmedTotalVnd: quote.totalVnd,
    });
    expect(orderRes.status).toBe(201);
    const createdOrder = (await orderRes.json()) as { publicOrderCode: string };

    // Submit verified review
    const reviewRes = await postJson('/api/products/tui-hut-chan-khong-60x40/reviews', {
      reviewerName: 'Trần Thu Trang',
      rating: 5,
      comment: 'Túi rất gọn và chắc chắn!',
      publicOrderCode: createdOrder.publicOrderCode,
      recipientPhone: '0987654321',
    });
    expect(reviewRes.status).toBe(201);
    const reviewBody = (await reviewRes.json()) as CreateProductReviewResponse;
    expect(reviewBody.isPendingModeration).toBe(true);
    expect(reviewBody.review.isVerifiedPurchase).toBe(true);

    // Pending review should NOT appear publicly yet
    const publicListRes = await fetchStoreWorker('/api/products/tui-hut-chan-khong-60x40/reviews');
    const publicList = (await publicListRes.json()) as ProductReviewListResponse;
    expect(publicList.items.some((r) => r.id === reviewBody.review.id)).toBe(false);

    // Duplicate review for same order + product is rejected with 409
    const dupRes = await postJson('/api/products/tui-hut-chan-khong-60x40/reviews', {
      reviewerName: 'Trần Thu Trang',
      rating: 5,
      comment: 'Gửi lại lần 2',
      publicOrderCode: createdOrder.publicOrderCode,
      recipientPhone: '0987654321',
    });
    await assertProblemDetails(dupRes, 409, 'REVIEW_ALREADY_SUBMITTED');

    // Order with mismatched product fails with 400 ORDER_PRODUCT_MISMATCH
    const mismatchRes = await postJson('/api/products/tui-hut-chan-khong-70x50/reviews', {
      reviewerName: 'Trần Thu Trang',
      rating: 5,
      comment: 'Đánh giá nhầm sản phẩm',
      publicOrderCode: createdOrder.publicOrderCode,
      recipientPhone: '0987654321',
    });
    await assertProblemDetails(mismatchRes, 400, 'ORDER_PRODUCT_MISMATCH');
  });

  it('maps concurrent duplicate verified review unique constraint violation to 409 REVIEW_ALREADY_SUBMITTED instead of 500', async () => {
    const quoteRes = await postJson('/api/checkout/quote', {
      items: [{ sku: 'BAG-60X40', quantity: 1 }],
      shippingAddress: {
        provinceCode: '01',
        provinceName: 'Hà Nội',
        districtCode: '001',
        districtName: 'Ba Đình',
        wardCode: '00001',
        wardName: 'Phúc Xá',
        streetAddress: '20 Lý Thường Kiệt',
      },
    });
    const quote = (await quoteRes.json()) as { totalVnd: number };

    const orderRes = await postJson('/api/orders', {
      idempotencyKey: crypto.randomUUID(),
      items: [{ sku: 'BAG-60X40', quantity: 1 }],
      recipientName: 'Phạm Hoàng Lan',
      recipientPhone: '0966555444',
      shippingAddress: {
        provinceCode: '01',
        provinceName: 'Hà Nội',
        districtCode: '001',
        districtName: 'Ba Đình',
        wardCode: '00001',
        wardName: 'Phúc Xá',
        streetAddress: '20 Lý Thường Kiệt',
      },
      paymentMethod: 'Cod',
      confirmedTotalVnd: quote.totalVnd,
    });
    expect(orderRes.status).toBe(201);
    const createdOrder = (await orderRes.json()) as { publicOrderCode: string };

    const payload = {
      reviewerName: 'Phạm Hoàng Lan',
      rating: 5,
      comment: 'Đóng gói chắc chắn, hút rất kín!',
      publicOrderCode: createdOrder.publicOrderCode,
      recipientPhone: '0966555444',
    };

    // 1. Concurrent Promise.all race: exactly one succeeds (201) and the other gets 409 REVIEW_ALREADY_SUBMITTED
    const [r1, r2] = await Promise.all([
      postJson('/api/products/tui-hut-chan-khong-60x40/reviews', payload),
      postJson('/api/products/tui-hut-chan-khong-60x40/reviews', payload),
    ]);
    const sorted = [r1, r2].sort((a, b) => a.status - b.status);
    expect(sorted[0].status).toBe(201);
    await assertProblemDetails(sorted[1], 409, 'REVIEW_ALREADY_SUBMITTED');

    // 2. Deterministic DB UNIQUE index collision: simulate pre-check passing while row already exists
    //    so db.insert(productReviews) directly hits ux_product_reviews_order_product in real SQLite/D1.
    const realDb = env.DB;
    const preCheckBypassDb = new Proxy(realDb, {
      get(target, prop, receiver) {
        if (prop === 'prepare') {
          return (query: string) => {
            const stmt = target.prepare(query);
            if (
              query.toLowerCase().includes('from "product_reviews"') &&
              query.toLowerCase().includes('order_id')
            ) {
              return new Proxy(stmt, {
                get(stmtTarget, stmtProp, stmtReceiver) {
                  if (stmtProp === 'bind') {
                    return (...args: unknown[]) => {
                      const bound = stmtTarget.bind(...args);
                      return new Proxy(bound, {
                        get(boundTarget, boundProp, boundReceiver) {
                          if (boundProp === 'raw') {
                            return async () => [];
                          }
                          if (boundProp === 'all') {
                            return async () => ({ success: true, results: [], meta: {} });
                          }
                          const bv = Reflect.get(boundTarget, boundProp, boundReceiver);
                          return typeof bv === 'function' ? bv.bind(boundTarget) : bv;
                        },
                      });
                    };
                  }
                  const sv = Reflect.get(stmtTarget, stmtProp, stmtReceiver);
                  return typeof sv === 'function' ? sv.bind(stmtTarget) : sv;
                },
              });
            }
            return stmt;
          };
        }
        const value = Reflect.get(target, prop, receiver);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });

    const raceInsertRes = await postJson(
      '/api/products/tui-hut-chan-khong-60x40/reviews',
      payload,
      { DB: preCheckBypassDb },
    );
    await assertProblemDetails(raceInsertRes, 409, 'REVIEW_ALREADY_SUBMITTED');
  });

  it('increments helpfulCount on published reviews and uploads public review photos', async () => {
    const listRes = await fetchStoreWorker('/api/products/combo-cat-chan-ga-chuyen-mua/reviews');
    const listBody = (await listRes.json()) as ProductReviewListResponse;
    const target = listBody.items[0];
    const initialHelpful = target.helpfulCount;

    const helpfulRes = await fetchStoreWorker(`/api/reviews/${target.id}/helpful`, {
      method: 'POST',
    });
    expect(helpfulRes.status).toBe(200);
    const helpfulBody = (await helpfulRes.json()) as MarkReviewHelpfulResponse;
    expect(helpfulBody.helpfulCount).toBe(initialHelpful + 1);

    // Upload a tiny PNG via /api/reviews/upload
    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
      0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f,
      0x15, 0xc4, 0x89,
    ]);
    const formData = new FormData();
    formData.append('file', new File([pngBytes], 'review-photo.png', { type: 'image/png' }));

    const uploadRes = await fetchStoreWorker('/api/reviews/upload', {
      method: 'POST',
      body: formData,
    });
    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as PublicReviewUploadResponse;
    expect(uploaded.folder).toBe('reviews');
    expect(uploaded.imageUrl).toMatch(/^\/uploads\/reviews\/.+\.png$/);
  });
});
