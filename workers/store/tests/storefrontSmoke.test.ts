import { env, fetchMock, SELF } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  KvMediaStorage,
  type CheckoutQuoteResponse,
  type ProductDetailDto,
  type ProductListResponse,
  type PublicStorefrontContentResponse,
  type StorefrontContentDocument,
} from '@taman/core';
import { createDefaultStorefrontContent } from '@taman/core/seed';
import {
  assertProblemDetails,
  fetchStoreWorker,
  postJson,
  resetAndSeedDatabase,
} from './testHelpers.ts';

describe('Storefront Worker — Smoke, Catalog, Checkout, CMS, Wholesale, Meta & Uploads', () => {
  beforeEach(async () => {
    await resetAndSeedDatabase(env.DB);
  });

  afterEach(() => {
    fetchMock.deactivate();
  });

  describe('Health endpoints', () => {
    it('GET /api/health/live returns 200 Live', async () => {
      const res = await SELF.fetch('https://baobitaman.asia/api/health/live');
      expect(res.status).toBe(200);
      const body = (await res.json()) as Record<string, unknown>;
      expect(body.status).toBe('Live');
      expect(body.service).toBe('Store.Api');
      expect(typeof body.utcNow).toBe('string');
      expect(Number.isNaN(Date.parse(body.utcNow as string))).toBe(false);
    });

    it('GET /api/health/ready verifies D1 SELECT 1 connectivity', async () => {
      const res = await SELF.fetch('https://baobitaman.asia/api/health/ready');
      expect(res.status).toBe(200);
      const body = (await res.json()) as Record<string, unknown>;
      expect(body.status).toBe('Ready');
      expect(body.service).toBe('Store.Api');
      expect(body.database).toBe('Connected');
    });
  });

  describe('Admin isolation on Storefront Worker', () => {
    it.each([
      ['GET', '/api/admin/orders'],
      ['GET', '/api/admin/inventory'],
      ['POST', '/api/admin/auth/login'],
      ['GET', '/api/admin/storefront'],
      ['GET', '/api/admin/info-pages'],
      ['GET', '/api/admin/wholesale'],
    ])('%s %s returns 404 RFC 7807 ENDPOINT_NOT_FOUND', async (method, path) => {
      const res = await SELF.fetch(`https://baobitaman.asia${path}`, {
        method,
        headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
        body: method === 'POST' ? JSON.stringify({ username: 'admin', password: 'x' }) : undefined,
      });
      await assertProblemDetails(res, 404, 'ENDPOINT_NOT_FOUND');
    });
  });

  describe('Catalog endpoints', () => {
    it('GET /api/products lists seeded products, excludes Discontinued, and computes BOM combo stock', async () => {
      const allRes = await fetchStoreWorker('/api/products');
      expect(allRes.status).toBe(200);
      const allBody = (await allRes.json()) as ProductListResponse;
      expect(allBody.totalCount).toBe(16);
      expect(allBody.items).toHaveLength(16);

      // Filter by type=Combo
      const comboRes = await fetchStoreWorker('/api/products?type=Combo');
      expect(comboRes.status).toBe(200);
      const comboBody = (await comboRes.json()) as ProductListResponse;
      expect(comboBody.items.length).toBeGreaterThan(0);
      expect(comboBody.items.every((p) => p.type === 'Combo')).toBe(true);

      const travelCombo = comboBody.items.find((p) => p.sku === 'COMBO-DU-LICH');
      expect(travelCombo).toBeDefined();
      expect(travelCombo!.comboComponents?.length).toBeGreaterThan(0);
      const initialComboStock = travelCombo!.stockQuantity;
      expect(initialComboStock).toBeGreaterThan(0);

      // Reduce component stock to bottleneck the combo dynamically (COMBO-DU-LICH needs 3x BAG-60X40)
      await env.DB.prepare("UPDATE products SET stock_quantity = 8 WHERE sku = 'BAG-60X40'").run();
      const updatedComboRes = await fetchStoreWorker('/api/products?type=Combo');
      const updatedComboBody = (await updatedComboRes.json()) as ProductListResponse;
      const updatedTravel = updatedComboBody.items.find((p) => p.sku === 'COMBO-DU-LICH');
      // floor(8 / 3) = 2
      expect(updatedTravel!.stockQuantity).toBe(2);

      // Mark one product Discontinued and ensure it is excluded
      await env.DB.prepare("UPDATE products SET sale_status = 'Discontinued' WHERE sku = 'ACC-TUI-THOM'").run();
      const afterDiscontinue = (await (await fetchStoreWorker('/api/products')).json()) as ProductListResponse;
      expect(afterDiscontinue.totalCount).toBe(15);
      expect(afterDiscontinue.items.find((p) => p.sku === 'ACC-TUI-THOM')).toBeUndefined();

      // Filter by usage need
      const beddingRes = await fetchStoreWorker('/api/products?type=SingleBag&need=bedding');
      const beddingBody = (await beddingRes.json()) as ProductListResponse;
      expect(beddingBody.items.length).toBeGreaterThan(0);
      expect(beddingBody.items.every((p) => p.type === 'SingleBag' && p.usageNeeds.includes('bedding'))).toBe(true);

      // Invalid type returns 400
      const invalidRes = await fetchStoreWorker('/api/products?type=NotAType');
      await assertProblemDetails(invalidRes, 400, 'INVALID_PRODUCT_TYPE');
    });

    it('GET /api/products/:slug returns full detail with images, comboComponents, relatedProducts, suitableItems & detailTabs', async () => {
      const detailRes = await fetchStoreWorker('/api/products/COMBO-DU-LICH-GON-NHE');
      expect(detailRes.status).toBe(200);
      const detail = (await detailRes.json()) as ProductDetailDto;
      expect(detail.sku).toBe('COMBO-DU-LICH');
      expect(detail.slug).toBe('combo-du-lich-gon-nhe');
      expect(detail.images.length).toBeGreaterThan(0);
      expect(detail.comboComponents.length).toBeGreaterThan(0);
      expect(detail.relatedProducts).toBeDefined();
      expect(detail.relatedProducts!.length).toBe(4);
      expect(detail.relatedProducts!.every((p) => p.sku !== 'COMBO-DU-LICH')).toBe(true);
      expect(Array.isArray(detail.suitableItems)).toBe(true);
      expect(Array.isArray(detail.detailTabs)).toBe(true);

      // Unknown slug returns 404
      const missingRes = await fetchStoreWorker('/api/products/khong-ton-tai-123');
      await assertProblemDetails(missingRes, 404, 'PRODUCT_NOT_FOUND');
    });
  });

  describe('Checkout quote & live gift policy', () => {
    it('POST /api/checkout/quote returns 400 CART_EMPTY for empty items', async () => {
      const res = await postJson('/api/checkout/quote', { items: [] });
      await assertProblemDetails(res, 400, 'CART_EMPTY');
    });

    it('awards 1 free PUMP-HAND at 6 standalone SingleBags, never counts bags inside Combo, and respects live CMS gift threshold', async () => {
      // 5 single bags -> no gift
      const fiveRes = await postJson('/api/checkout/quote', {
        items: [{ sku: 'BAG-60X40', quantity: 5 }],
      });
      expect(fiveRes.status).toBe(200);
      const fiveQuote = (await fiveRes.json()) as CheckoutQuoteResponse;
      expect(fiveQuote.qualifyingSingleBagCount).toBe(5);
      expect(fiveQuote.giftThresholdSingleBags).toBe(6);
      expect(fiveQuote.giftLines).toHaveLength(0);
      expect(fiveQuote.shippingFeeVnd).toBeNull();
      expect(fiveQuote.totalVnd).toBeNull();
      expect(fiveQuote.availablePaymentMethods).toHaveLength(2);

      // 6 single bags + full address -> 1 free PUMP-HAND + flat 30,000 VND shipping
      const sixRes = await postJson('/api/checkout/quote', {
        items: [
          { sku: 'BAG-60X40', quantity: 4 },
          { sku: 'BAG-70X50', quantity: 2 },
        ],
        shippingAddress: {
          provinceCode: '79',
          provinceName: 'TP. Hồ Chí Minh',
          districtCode: '760',
          districtName: 'Quận 1',
          wardCode: '26734',
          wardName: 'Phường Bến Nghé',
          streetAddress: '123 Lê Lợi',
        },
      });
      expect(sixRes.status).toBe(200);
      const sixQuote = (await sixRes.json()) as CheckoutQuoteResponse;
      expect(sixQuote.qualifyingSingleBagCount).toBe(6);
      expect(sixQuote.giftLines).toHaveLength(1);
      expect(sixQuote.giftLines[0].sku).toBe('PUMP-HAND');
      expect(sixQuote.giftLines[0].unitPriceVnd).toBe(0);
      expect(sixQuote.giftLines[0].lineType).toBe('Gift');
      expect(sixQuote.shippingFeeVnd).toBe(30_000);
      expect(sixQuote.totalVnd).toBe(sixQuote.subtotalVnd + 30_000);

      // Combo containing >= 6 bags does NOT qualify as standalone single bags
      const comboQuoteRes = await postJson('/api/checkout/quote', {
        items: [{ sku: 'COMBO-DU-LICH', quantity: 2 }],
      });
      expect(comboQuoteRes.status).toBe(200);
      const comboQuote = (await comboQuoteRes.json()) as CheckoutQuoteResponse;
      expect(comboQuote.qualifyingSingleBagCount).toBe(0);
      expect(comboQuote.giftLines).toHaveLength(0);

      // Update storefront_settings live gift threshold from 6 -> 4
      const liveDoc = createDefaultStorefrontContent();
      liveDoc.home.singleBagSection.giftThresholdSingleBags = 4;
      await env.DB.prepare("UPDATE storefront_settings SET content_json = ? WHERE id = 'default'")
        .bind(JSON.stringify(liveDoc))
        .run();

      const fourRes = await postJson('/api/checkout/quote', {
        items: [{ sku: 'BAG-60X40', quantity: 4 }],
      });
      const fourQuote = (await fourRes.json()) as CheckoutQuoteResponse;
      expect(fourQuote.giftThresholdSingleBags).toBe(4);
      expect(fourQuote.giftLines).toHaveLength(1);
      expect(fourQuote.giftLines[0].sku).toBe('PUMP-HAND');
    });
  });

  describe('CMS content & Info pages', () => {
    it('GET /api/storefront/content filters out unpublished reviews', async () => {
      const doc: StorefrontContentDocument = createDefaultStorefrontContent();
      doc.home.reviewsSection.reviews = [
        {
          id: 'rev-pub',
          customer: 'Chị Lan',
          product: 'Combo Du lịch',
          text: 'Túi dày, hút rất kín.',
          imageUrl: '/images/home/bag-model-40x60.webp',
          isPublished: true,
        },
        {
          id: 'rev-draft',
          customer: 'Anh Nam',
          product: 'Bơm điện',
          text: 'Bản nháp chưa duyệt.',
          imageUrl: '',
          isPublished: false,
        },
      ];

      await env.DB.prepare(
        "UPDATE storefront_settings SET content_json = ?, updated_at_utc = ? WHERE id = 'default'",
      )
        .bind(JSON.stringify(doc), '2026-12-18T00:00:00.000Z')
        .run();

      const res = await fetchStoreWorker('/api/storefront/content');
      expect(res.status).toBe(200);
      const body = (await res.json()) as PublicStorefrontContentResponse;
      expect(body.updatedAtUtc).toBe('2026-12-18T00:00:00.000Z');
      expect(body.content.home.reviewsSection.reviews).toHaveLength(1);
      expect(body.content.home.reviewsSection.reviews[0].id).toBe('rev-pub');
    });

    it('GET /api/info-pages and GET /api/info-pages/:slug return only published pages', async () => {
      // Unpublish one info page
      await env.DB.prepare("UPDATE info_pages SET is_published = 0 WHERE slug = 'bao-mat'").run();

      const listRes = await fetchStoreWorker('/api/info-pages');
      expect(listRes.status).toBe(200);
      const listBody = (await listRes.json()) as { items: Array<{ slug: string }> };
      expect(listBody.items.length).toBe(6);
      expect(listBody.items.find((p) => p.slug === 'bao-mat')).toBeUndefined();

      // Published page detail works
      const detailRes = await fetchStoreWorker('/api/info-pages/giao-hang');
      expect(detailRes.status).toBe(200);
      const detail = (await detailRes.json()) as { slug: string; sections: unknown[] };
      expect(detail.slug).toBe('giao-hang');
      expect(Array.isArray(detail.sections)).toBe(true);
      expect(detail.sections.length).toBeGreaterThan(0);

      // Unpublished page returns 404
      const hiddenRes = await fetchStoreWorker('/api/info-pages/bao-mat');
      await assertProblemDetails(hiddenRes, 404, 'INFO_PAGE_NOT_FOUND');
    });
  });

  describe('Wholesale config & sample orders', () => {
    it('GET /api/wholesale/config returns settings, tiers, and active products', async () => {
      const res = await fetchStoreWorker('/api/wholesale/config');
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        settings: { paymentBadges: string[]; groups: unknown[] };
        tiers: Array<{ tierKey: string; minQuantity: number }>;
        products: Array<{ sku: string; tierPrices: Record<string, number> }>;
      };
      expect(body.settings.paymentBadges).toContain('VietQR');
      expect(body.settings.groups.length).toBe(3);
      expect(body.tiers).toHaveLength(2);
      expect(body.tiers[0].tierKey).toBe('tier-1');
      expect(body.products).toHaveLength(11);
      expect(body.products[0].tierPrices['tier-1']).toBeGreaterThan(0);
    });

    it('POST /api/wholesale/sample-orders enforces idempotency and server-side price validation', async () => {
      const sampleKey = '11111111-1111-4111-8111-111111111111';
      // 10x BAG-60X40 @ tier-1 = 15,000 * 10 = 150,000 + shipping 25,000 = 175,000
      const payload = {
        key: sampleKey,
        shop: 'Tiệm Giặt Sạch Tâm An',
        phone: '0901234567',
        address: '45 Nguyễn Huệ, Quận 1, TP.HCM',
        note: 'Giao giờ hành chính',
        method: 'COD',
        total: 175_000,
        items: [{ sku: 'BAG-60X40', quantity: 10, price: 15_000 }],
      };

      const firstRes = await postJson('/api/wholesale/sample-orders', payload);
      expect(firstRes.status).toBe(200);
      const firstBody = (await firstRes.json()) as { code: string; total: number; method: string };
      expect(firstBody.code).toMatch(/^SI-MAU-/);
      expect(firstBody.total).toBe(175_000);
      expect(firstBody.method).toBe('COD');

      // Exact replay returns same code
      const replayRes = await postJson('/api/wholesale/sample-orders', payload);
      expect(replayRes.status).toBe(200);
      const replayBody = (await replayRes.json()) as { code: string; total: number; method: string };
      expect(replayBody.code).toBe(firstBody.code);

      // Same key with changed payload -> 409 conflict
      const conflictRes = await postJson('/api/wholesale/sample-orders', {
        ...payload,
        note: 'Đổi ghi chú',
      });
      await assertProblemDetails(conflictRes, 409, 'WHOLESALE_IDEMPOTENCY_CONFLICT');

      // Wrong unit price -> 409
      const badPriceRes = await postJson('/api/wholesale/sample-orders', {
        ...payload,
        key: '22222222-2222-4222-8222-222222222222',
        items: [{ sku: 'BAG-60X40', quantity: 10, price: 14_000 }],
      });
      await assertProblemDetails(badPriceRes, 409, 'WHOLESALE_PRICE_CHANGED');

      // Wrong total -> 409
      const badTotalRes = await postJson('/api/wholesale/sample-orders', {
        ...payload,
        key: '33333333-3333-4333-8333-333333333333',
        total: 170_000,
      });
      await assertProblemDetails(badTotalRes, 409, 'WHOLESALE_TOTAL_CHANGED');
    });
  });

  describe('Meta browser events & /uploads/* media delivery', () => {
    it('POST /api/meta/events validates input, returns 204 when disabled or ok, and 502 on upstream failure', async () => {
      // Disallowed event name -> 400
      const invalidRes = await postJson('/api/meta/events', {
        name: 'Purchase',
        id: '44444444-4444-4444-8444-444444444444',
        data: { value: 100_000, currency: 'VND' },
      });
      await assertProblemDetails(invalidRes, 400, 'INVALID_META_EVENT');

      // Valid event when Meta CAPI disabled -> 204
      const disabledRes = await postJson('/api/meta/events', {
        name: 'AddToCart',
        id: '44444444-4444-4444-8444-444444444444',
        data: { content_ids: ['BAG-60X40'], value: 25_000, currency: 'VND' },
        sourceUrl: 'https://baobitaman.asia/san-pham/tui-60x40',
      });
      expect(disabledRes.status).toBe(204);

      // Valid event when Meta CAPI enabled -> relays to Graph API
      fetchMock.activate();
      fetchMock.disableNetConnect();
      fetchMock
        .get('https://graph.facebook.com')
        .intercept({ path: '/v25.0/123456789/events', method: 'POST' })
        .reply(200, JSON.stringify({ events_received: 1 }));

      const okRes = await postJson(
        '/api/meta/events',
        {
          name: 'ViewContent',
          id: '55555555-5555-4555-8555-555555555555',
          data: { content_ids: ['BAG-60X40'], value: 25_000, currency: 'VND' },
        },
        {
          META_PIXEL_ID: '123456789',
          META_CAPI_ACCESS_TOKEN: 'meta-secret-token',
          META_GRAPH_VERSION: 'v25.0',
        },
      );
      expect(okRes.status).toBe(204);

      // Upstream error -> 502
      fetchMock
        .get('https://graph.facebook.com')
        .intercept({ path: '/v25.0/123456789/events', method: 'POST' })
        .reply(500, 'upstream error');

      const failRes = await postJson(
        '/api/meta/events',
        {
          name: 'PageView',
          id: '66666666-6666-4666-8666-666666666666',
          data: {},
        },
        {
          META_PIXEL_ID: '123456789',
          META_CAPI_ACCESS_TOKEN: 'meta-secret-token',
          META_GRAPH_VERSION: 'v25.0',
        },
      );
      await assertProblemDetails(failRes, 502, 'META_UPSTREAM_FAILED');
    });

    it('GET /uploads/* serves KV media with Cache-Control & ETag and returns 404 when missing', async () => {
      const storage = new KvMediaStorage(env.MEDIA_KV);
      const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
      await storage.put('uploads/products/smoke-test.png', bytes.buffer, 'image/png');

      const okRes = await fetchStoreWorker('/uploads/products/smoke-test.png');
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get('content-type')).toBe('image/png');
      expect(okRes.headers.get('cache-control')).toBe('public, max-age=604800');
      const etag = okRes.headers.get('etag');
      expect(etag).toBeTruthy();
      const responseBytes = new Uint8Array(await okRes.arrayBuffer());
      expect(Array.from(responseBytes)).toEqual(Array.from(bytes));

      // Missing key returns 404
      const missingRes = await fetchStoreWorker('/uploads/products/does-not-exist.png');
      expect(missingRes.status).toBe(404);

      // Encoded path traversal within /uploads/* rejected with 404
      const traversalRes = await fetchStoreWorker('/uploads/products/%2e%2e%2fsecret.png');
      expect(traversalRes.status).toBe(404);
    });
  });
});
