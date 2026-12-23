import { beforeEach, describe, expect, it } from 'vitest';
import type {
  AdminProductDetailDto,
  AdminProductImageDto,
  AdminProductListResponse,
  AdminProductSummaryDto,
  ProblemDetailsBody,
} from '@taman/core';
import {
  createAdminCookieHeader,
  createSamplePngBytes,
  fetchAdmin,
  getTestEnv,
  resetAndSeedDatabase,
} from './testHelpers.ts';

describe('Wave 2 / Track C3 — Admin Products & Product Images APIs', () => {
  let adminCookie: string;

  beforeEach(async () => {
    await resetAndSeedDatabase();
    adminCookie = await createAdminCookieHeader();
  });

  it('requires valid Admin session cookie on /api/admin/products and rejects non-Admin roles', async () => {
    const unauth = await fetchAdmin('/api/admin/products');
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get('content-type')).toContain('application/problem+json');
    const unauthBody = (await unauth.json()) as ProblemDetailsBody;
    expect(unauthBody.errorCode).toBe('ADMIN_UNAUTHORIZED');

    const staffCookie = await createAdminCookieHeader({ role: 'Viewer' });
    const forbidden = await fetchAdmin('/api/admin/products', { cookie: staffCookie });
    expect(forbidden.status).toBe(403);
    const forbiddenBody = (await forbidden.json()) as ProblemDetailsBody;
    expect(forbiddenBody.errorCode).toBe('ADMIN_FORBIDDEN');
  });

  it('lists all seeded products with BOM effective combo stock, filters by type/saleStatus/search, and loads detail', async () => {
    const res = await fetchAdmin('/api/admin/products', { cookie: adminCookie });
    expect(res.status).toBe(200);
    const list = (await res.json()) as AdminProductListResponse;
    expect(list.totalCount).toBe(16);
    expect(list.items).toHaveLength(16);

    const combo = list.items.find((p) => p.sku === 'COMBO-DU-LICH');
    expect(combo).toBeDefined();
    expect(combo!.type).toBe('Combo');
    expect(combo!.stockQuantity).toBeGreaterThan(0);
    expect(combo!.isPurchasable).toBe(true);
    expect(combo!.comboComponents).toBeTruthy();
    expect(combo!.comboComponents!.length).toBe(3);

    const bag = list.items.find((p) => p.sku === 'BAG-60X40');
    expect(bag).toBeDefined();
    expect(bag!.comboComponents).toBeNull();
    expect(bag!.stockQuantity).toBe(120);

    // Filter by type=Combo
    const comboOnlyRes = await fetchAdmin('/api/admin/products?type=Combo', {
      cookie: adminCookie,
    });
    expect(comboOnlyRes.status).toBe(200);
    const comboOnly = (await comboOnlyRes.json()) as AdminProductListResponse;
    expect(comboOnly.items.length).toBeGreaterThan(0);
    expect(comboOnly.items.every((p) => p.type === 'Combo')).toBe(true);
    // Effective stock must still be computed using full catalog even when filtered to Combos
    expect(comboOnly.items.find((p) => p.sku === 'COMBO-DU-LICH')!.stockQuantity).toBe(
      combo!.stockQuantity,
    );

    // Filter by saleStatus=PendingPrice
    const pendingRes = await fetchAdmin('/api/admin/products?saleStatus=PendingPrice', {
      cookie: adminCookie,
    });
    expect(pendingRes.status).toBe(200);
    const pendingList = (await pendingRes.json()) as AdminProductListResponse;
    expect(pendingList.items.some((p) => p.sku === 'BAG-100X120')).toBe(true);
    expect(pendingList.items.every((p) => p.saleStatus === 'PendingPrice')).toBe(true);

    // Filter by search
    const searchRes = await fetchAdmin('/api/admin/products?search=60x40', {
      cookie: adminCookie,
    });
    expect(searchRes.status).toBe(200);
    const searchList = (await searchRes.json()) as AdminProductListResponse;
    expect(searchList.items.some((p) => p.sku === 'BAG-60X40')).toBe(true);

    // Product detail
    const detailRes = await fetchAdmin(`/api/admin/products/${combo!.id}`, {
      cookie: adminCookie,
    });
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as AdminProductDetailDto & { createdAtUtc: string };
    expect(detail.sku).toBe('COMBO-DU-LICH');
    expect(detail.createdAtUtc).toBeTruthy();
    expect(detail.images?.length).toBe(2);
    expect(detail.comboComponents?.length).toBe(3);
    expect(detail.stockQuantity).toBe(combo!.stockQuantity);

    // Unknown product ID -> 404
    const notFoundRes = await fetchAdmin(
      '/api/admin/products/99999999-9999-9999-9999-999999999999',
      { cookie: adminCookie },
    );
    expect(notFoundRes.status).toBe(404);
    expect(((await notFoundRes.json()) as ProblemDetailsBody).errorCode).toBe('PRODUCT_NOT_FOUND');
  });

  it('creates SingleBag (logging Import movement) and Combo (syncing BOM), updates with immutable SKU guard & Adjustment movement', async () => {
    const { DB } = getTestEnv();

    // 1. Create physical SingleBag with initial stock 35
    const createRes = await fetchAdmin('/api/admin/products', {
      method: 'POST',
      cookie: adminCookie,
      json: {
        sku: 'bag-test-90x70',
        slug: 'tui-test-90x70',
        name: 'Túi hút thử nghiệm 90×70',
        type: 'SingleBag',
        usageNeeds: ['Travel', 'wardrobe', 'travel'],
        dimensionsLabel: '90×70 cm',
        shortDescription: 'Mô tả ngắn test',
        description: 'Mô tả đầy đủ test',
        usageGuide: 'Hướng dẫn test',
        warrantyInfo: 'Bảo hành 30 ngày',
        priceVnd: 32_000,
        isSamplePrice: false,
        saleStatus: 'Available',
        displayOrder: 50,
        stockQuantity: 35,
        lowStockThreshold: 8,
        suitableItems: [{ icon: 'jeans', label: 'Quần jean dày' }],
        detailTabs: [{ id: 'spec', title: 'Thông số', content: 'Độ dày 90 micron' }],
      },
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as AdminProductSummaryDto;
    expect(createRes.headers.get('location')).toBe(`/api/admin/products/${created.id}`);
    expect(created.sku).toBe('BAG-TEST-90X70');
    expect(created.slug).toBe('tui-test-90x70');
    expect(created.stockQuantity).toBe(35);
    expect(created.usageNeeds).toEqual(['travel', 'wardrobe']);
    expect(created.isPurchasable).toBe(true);

    // Verify initial Import movement recorded
    const initialMove = await DB.prepare(
      `SELECT movement_type, quantity_delta, stock_before, stock_after, reference_code, created_by_source
       FROM inventory_movements WHERE product_id = ?`,
    )
      .bind(created.id)
      .first<Record<string, unknown>>();
    expect(initialMove).toEqual({
      movement_type: 'Import',
      quantity_delta: 35,
      stock_before: 0,
      stock_after: 35,
      reference_code: 'CREATE-SKU',
      created_by_source: 'admin:tester',
    });

    // Duplicate SKU -> 409 PRODUCT_SKU_CONFLICT
    const dupSkuRes = await fetchAdmin('/api/admin/products', {
      method: 'POST',
      cookie: adminCookie,
      json: {
        sku: 'BAG-TEST-90X70',
        slug: 'tui-test-khac',
        name: 'Dup SKU',
        type: 'SingleBag',
        usageNeeds: [],
        dimensionsLabel: null,
        shortDescription: null,
        description: null,
        usageGuide: null,
        warrantyInfo: null,
        priceVnd: 20_000,
        isSamplePrice: true,
        saleStatus: 'Available',
        displayOrder: 51,
      },
    });
    expect(dupSkuRes.status).toBe(409);
    expect(((await dupSkuRes.json()) as ProblemDetailsBody).errorCode).toBe('PRODUCT_SKU_CONFLICT');

    // 2. Create Combo referencing BAG-TEST-90X70 (stock 35) x 2 + PUMP-HAND (stock 90) x 1
    // Effective combo stock should be min(floor(35/2)=17, floor(90/1)=90) = 17
    const createComboRes = await fetchAdmin('/api/admin/products', {
      method: 'POST',
      cookie: adminCookie,
      json: {
        sku: 'COMBO-TEST-PACK',
        slug: 'combo-test-pack',
        name: 'Combo Thử Nghiệm',
        type: 'Combo',
        usageNeeds: ['travel'],
        dimensionsLabel: '2 túi + 1 bơm',
        shortDescription: 'Combo test',
        description: null,
        usageGuide: null,
        warrantyInfo: null,
        priceVnd: 79_000,
        isSamplePrice: false,
        saleStatus: 'Available',
        displayOrder: 52,
        stockQuantity: 99, // ignored for combos
        comboComponents: [
          { componentSku: 'BAG-TEST-90X70', quantity: 1 },
          { componentSku: 'bag-test-90x70', quantity: 1 }, // merged to qty 2!
          { componentSku: 'PUMP-HAND', quantity: 1 },
        ],
      },
    });
    expect(createComboRes.status).toBe(201);
    const createdCombo = (await createComboRes.json()) as AdminProductSummaryDto;
    expect(createdCombo.stockQuantity).toBe(17);
    expect(createdCombo.comboComponents).toHaveLength(2);
    expect(createdCombo.comboComponents![0].quantity).toBe(2);

    // Combo must not log any Import movement
    const comboMove = await DB.prepare(
      'SELECT COUNT(*) AS cnt FROM inventory_movements WHERE product_id = ?',
    )
      .bind(createdCombo.id)
      .first<{ cnt: number }>();
    expect(comboMove?.cnt).toBe(0);

    // 3. PUT attempting to rename SKU -> 409 PRODUCT_SKU_IMMUTABLE
    const renameSkuRes = await fetchAdmin(`/api/admin/products/${created.id}`, {
      method: 'PUT',
      cookie: adminCookie,
      json: {
        sku: 'BAG-RENAMED',
        slug: 'tui-test-90x70',
        name: 'Renamed',
        type: 'SingleBag',
        usageNeeds: [],
        dimensionsLabel: null,
        shortDescription: null,
        description: null,
        usageGuide: null,
        warrantyInfo: null,
        priceVnd: 32_000,
        isSamplePrice: false,
        saleStatus: 'Available',
        displayOrder: 50,
      },
    });
    expect(renameSkuRes.status).toBe(409);
    expect(((await renameSkuRes.json()) as ProblemDetailsBody).errorCode).toBe(
      'PRODUCT_SKU_IMMUTABLE',
    );

    // 4. PUT updating physical stock 35 -> 50 logs Adjustment movement (+15) and preserves suitableItems when omitted
    const updateRes = await fetchAdmin(`/api/admin/products/${created.id}`, {
      method: 'PUT',
      cookie: adminCookie,
      json: {
        sku: 'BAG-TEST-90X70',
        slug: 'tui-test-90x70-v2',
        name: 'Túi hút thử nghiệm 90×70 v2',
        type: 'SingleBag',
        usageNeeds: ['bedding'],
        dimensionsLabel: '90×70 cm',
        shortDescription: 'Mô tả mới',
        description: 'Chi tiết mới',
        usageGuide: null,
        warrantyInfo: null,
        priceVnd: 35_000,
        isSamplePrice: false,
        saleStatus: 'Available',
        displayOrder: 50,
        stockQuantity: 50,
      },
    });
    expect(updateRes.status).toBe(200);
    const updated = (await updateRes.json()) as AdminProductSummaryDto;
    expect(updated.stockQuantity).toBe(50);
    expect(updated.slug).toBe('tui-test-90x70-v2');

    const adjMove = await DB.prepare(
      `SELECT movement_type, quantity_delta, stock_before, stock_after, reference_code
       FROM inventory_movements WHERE product_id = ? AND movement_type = 'Adjustment'`,
    )
      .bind(created.id)
      .first<Record<string, unknown>>();
    expect(adjMove).toEqual({
      movement_type: 'Adjustment',
      quantity_delta: 15,
      stock_before: 35,
      stock_after: 50,
      reference_code: 'PRODUCT-EDIT',
    });

    // Verify suitableItems were preserved when omitted on PUT
    const detailAfterUpdate = (await (
      await fetchAdmin(`/api/admin/products/${created.id}`, { cookie: adminCookie })
    ).json()) as AdminProductDetailDto;
    expect(detailAfterUpdate.suitableItems).toEqual([{ icon: 'jeans', label: 'Quần jean dày' }]);
  });

  it('blocks deleting SKU used in Combo (409) or Orders (409), and deletes standalone SKU + KV images (204)', async () => {
    const { DB, MEDIA_KV } = getTestEnv();

    // 1. BAG-60X40 is used in seeded combos -> 409 PRODUCT_USED_IN_COMBO
    const usedInComboRes = await fetchAdmin(
      '/api/admin/products/10000000-0000-0000-0000-000000000001',
      { method: 'DELETE', cookie: adminCookie },
    );
    expect(usedInComboRes.status).toBe(409);
    expect(((await usedInComboRes.json()) as ProblemDetailsBody).errorCode).toBe(
      'PRODUCT_USED_IN_COMBO',
    );

    // 2. Create standalone SKU and attach an order_item -> 409 PRODUCT_USED_IN_ORDERS
    const orderedSku = (await (
      await fetchAdmin('/api/admin/products', {
        method: 'POST',
        cookie: adminCookie,
        json: {
          sku: 'ACC-ORDERED-SKU',
          slug: 'acc-ordered-sku',
          name: 'Phụ kiện đã bán',
          type: 'Accessory',
          usageNeeds: [],
          dimensionsLabel: null,
          shortDescription: null,
          description: null,
          usageGuide: null,
          warrantyInfo: null,
          priceVnd: 15_000,
          isSamplePrice: false,
          saleStatus: 'Available',
          displayOrder: 80,
          stockQuantity: 10,
        },
      })
    ).json()) as AdminProductSummaryDto;

    const orderId = crypto.randomUUID();
    const now = new Date().toISOString();
    await DB.batch([
      DB.prepare(
        `INSERT INTO orders (
          id, public_order_code, idempotency_key, request_hash,
          recipient_name, recipient_phone,
          province_code, province_name, district_code, district_name, ward_code, ward_name, street_address,
          payment_method, subtotal_vnd, shipping_fee_vnd, total_vnd, paid_amount_vnd,
          operational_status, payment_status, created_at_utc, updated_at_utc
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        orderId,
        'TA-TEST-0001',
        crypto.randomUUID(),
        'hash-order',
        'Khách Test',
        '0901234567',
        '01',
        'Hà Nội',
        '001',
        'Ba Đình',
        '00001',
        'Phúc Xá',
        '1 Đường A',
        'Cod',
        15_000,
        30_000,
        45_000,
        0,
        'New',
        'PendingCod',
        now,
        now,
      ),
      DB.prepare(
        `INSERT INTO order_items (
          id, order_id, product_sku, product_name_snapshot,
          unit_price_vnd, quantity, line_type, line_total_vnd
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(crypto.randomUUID(), orderId, orderedSku.sku, orderedSku.name, 15_000, 1, 'Purchase', 15_000),
    ]);

    const usedInOrderRes = await fetchAdmin(`/api/admin/products/${orderedSku.id}`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    expect(usedInOrderRes.status).toBe(409);
    expect(((await usedInOrderRes.json()) as ProblemDetailsBody).errorCode).toBe(
      'PRODUCT_USED_IN_ORDERS',
    );

    // 3. Create disposable SKU, upload an image to KV, then delete SKU -> 204 & KV key removed
    const disposable = (await (
      await fetchAdmin('/api/admin/products', {
        method: 'POST',
        cookie: adminCookie,
        json: {
          sku: 'ACC-DISPOSABLE',
          slug: 'acc-disposable',
          name: 'Phụ kiện tạm',
          type: 'Accessory',
          usageNeeds: [],
          dimensionsLabel: null,
          shortDescription: null,
          description: null,
          usageGuide: null,
          warrantyInfo: null,
          priceVnd: 10_000,
          isSamplePrice: false,
          saleStatus: 'Available',
          displayOrder: 99,
          stockQuantity: 5,
        },
      })
    ).json()) as AdminProductSummaryDto;

    const formData = new FormData();
    formData.append(
      'file',
      new File([createSamplePngBytes()], 'disposable.png', { type: 'image/png' }),
    );
    const uploadRes = await fetchAdmin(`/api/admin/products/${disposable.id}/images`, {
      method: 'POST',
      cookie: adminCookie,
      body: formData,
    });
    expect(uploadRes.status).toBe(201);
    const uploadedImg = (await uploadRes.json()) as AdminProductImageDto;
    const kvKey = uploadedImg.imageUrl.replace(/^\//, '');
    expect(await MEDIA_KV.get(kvKey, 'arrayBuffer')).not.toBeNull();

    const deleteRes = await fetchAdmin(`/api/admin/products/${disposable.id}`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    expect(deleteRes.status).toBe(204);

    // KV entry and product record should both be gone
    expect(await MEDIA_KV.get(kvKey, 'arrayBuffer')).toBeNull();
    const afterDelete = await fetchAdmin(`/api/admin/products/${disposable.id}`, {
      cookie: adminCookie,
    });
    expect(afterDelete.status).toBe(404);
  });

  it('reorders products in batch and supports quick pricing-status updates', async () => {
    const listBefore = (await (
      await fetchAdmin('/api/admin/products', { cookie: adminCookie })
    ).json()) as AdminProductListResponse;
    const first = listBefore.items[0];
    const second = listBefore.items[1];

    // Empty reorder list -> 400
    const badReorder = await fetchAdmin('/api/admin/products/reorder', {
      method: 'PATCH',
      cookie: adminCookie,
      json: { items: [] },
    });
    expect(badReorder.status).toBe(400);
    expect(((await badReorder.json()) as ProblemDetailsBody).errorCode).toBe(
      'INVALID_REORDER_INPUT',
    );

    // Swap first & second displayOrder
    const reorderRes = await fetchAdmin('/api/admin/products/reorder', {
      method: 'PATCH',
      cookie: adminCookie,
      json: {
        items: [
          { id: first.id, displayOrder: 999 },
          { id: second.id, displayOrder: -10 },
        ],
      },
    });
    expect(reorderRes.status).toBe(204);

    const listAfter = (await (
      await fetchAdmin('/api/admin/products', { cookie: adminCookie })
    ).json()) as AdminProductListResponse;
    expect(listAfter.items[0].id).toBe(second.id);
    expect(listAfter.items[listAfter.items.length - 1].id).toBe(first.id);

    // Quick pricing-status on BAG-100X120 (initially PendingPrice / priceVnd: null)
    const bag100x120 = listAfter.items.find((p) => p.sku === 'BAG-100X120')!;
    expect(bag100x120.saleStatus).toBe('PendingPrice');
    expect(bag100x120.isPurchasable).toBe(false);

    // Reject Available without price
    const badPricing = await fetchAdmin(`/api/admin/products/${bag100x120.id}/pricing-status`, {
      method: 'PATCH',
      cookie: adminCookie,
      json: { priceVnd: null, isSamplePrice: false, saleStatus: 'Available' },
    });
    expect(badPricing.status).toBe(400);
    expect(((await badPricing.json()) as ProblemDetailsBody).errorCode).toBe(
      'AVAILABLE_PRODUCT_REQUIRES_PRICE',
    );

    // Valid quick pricing update opens sale immediately
    const okPricing = await fetchAdmin(`/api/admin/products/${bag100x120.id}/pricing-status`, {
      method: 'PATCH',
      cookie: adminCookie,
      json: { priceVnd: 49_000, isSamplePrice: false, saleStatus: 'Available' },
    });
    expect(okPricing.status).toBe(200);
    const updatedPricing = (await okPricing.json()) as AdminProductSummaryDto;
    expect(updatedPricing.priceVnd).toBe(49_000);
    expect(updatedPricing.isSamplePrice).toBe(false);
    expect(updatedPricing.saleStatus).toBe('Available');
    expect(updatedPricing.isPurchasable).toBe(true);
  });

  it('handles full product image lifecycle: multipart upload -> anonymous GET /uploads/* -> URL image -> patch -> primary -> delete with primary promotion & KV cleanup', async () => {
    const { MEDIA_KV } = getTestEnv();

    // Create a clean product with 0 images
    const product = (await (
      await fetchAdmin('/api/admin/products', {
        method: 'POST',
        cookie: adminCookie,
        json: {
          sku: 'BAG-IMG-TEST',
          slug: 'bag-img-test',
          name: 'Túi Test Ảnh',
          type: 'SingleBag',
          usageNeeds: [],
          dimensionsLabel: null,
          shortDescription: null,
          description: null,
          usageGuide: null,
          warrantyInfo: null,
          priceVnd: 25_000,
          isSamplePrice: false,
          saleStatus: 'Available',
          displayOrder: 70,
          stockQuantity: 10,
        },
      })
    ).json()) as AdminProductSummaryDto;

    // 1. Multipart upload (first image automatically becomes primary)
    const pngBytes = createSamplePngBytes();
    const form1 = new FormData();
    form1.append('file', new File([pngBytes], 'front-view.png', { type: 'image/png' }));
    form1.append('altText', 'Ảnh mặt trước');

    const uploadRes = await fetchAdmin(`/api/admin/products/${product.id}/images`, {
      method: 'POST',
      cookie: adminCookie,
      body: form1,
    });
    expect(uploadRes.status).toBe(201);
    const img1 = (await uploadRes.json()) as AdminProductImageDto;
    expect(img1.imageUrl).toMatch(/^\/uploads\/products\/bag-img-test-[a-f0-9]{32}\.png$/);
    expect(img1.altText).toBe('Ảnh mặt trước');
    expect(img1.sortOrder).toBe(1);
    expect(img1.isPrimary).toBe(true);

    // 2. Anonymous GET /uploads/products/... works without cookie!
    const getUploadRes = await fetchAdmin(img1.imageUrl);
    expect(getUploadRes.status).toBe(200);
    expect(getUploadRes.headers.get('content-type')).toBe('image/png');
    expect(getUploadRes.headers.get('cache-control')).toBe('public, max-age=604800');
    expect(getUploadRes.headers.get('x-content-type-options')).toBe('nosniff');
    const etag = getUploadRes.headers.get('etag');
    expect(etag).toBeTruthy();
    const fetchedBytes = new Uint8Array(await getUploadRes.arrayBuffer());
    expect(Array.from(fetchedBytes)).toEqual(Array.from(pngBytes));

    // Conditional ETag -> 304 Not Modified
    const notModRes = await fetchAdmin(img1.imageUrl, {
      headers: { 'If-None-Match': etag! },
    });
    expect(notModRes.status).toBe(304);

    // HEAD /uploads/products/... -> 200 with empty body
    const headRes = await fetchAdmin(img1.imageUrl, { method: 'HEAD' });
    expect(headRes.status).toBe(200);
    expect((await headRes.arrayBuffer()).byteLength).toBe(0);

    // Reject disallowed file extension (.svg / .exe)
    const badForm = new FormData();
    badForm.append('file', new File([new Uint8Array([1, 2, 3])], 'evil.exe', { type: 'image/png' }));
    const badUploadRes = await fetchAdmin(`/api/admin/products/${product.id}/images`, {
      method: 'POST',
      cookie: adminCookie,
      body: badForm,
    });
    expect(badUploadRes.status).toBe(400);
    expect(((await badUploadRes.json()) as ProblemDetailsBody).errorCode).toBe(
      'UNSUPPORTED_IMAGE_FORMAT',
    );

    // 3. Add image by URL — reject javascript: scheme
    const badUrlRes = await fetchAdmin(`/api/admin/products/${product.id}/images/url`, {
      method: 'POST',
      cookie: adminCookie,
      json: { imageUrl: 'javascript:alert(1)' },
    });
    expect(badUrlRes.status).toBe(400);
    expect(((await badUrlRes.json()) as ProblemDetailsBody).errorCode).toBe('INVALID_IMAGE_URL');

    // Add valid URL images (img2 sortOrder=2, img3 sortOrder=3)
    const urlRes2 = await fetchAdmin(`/api/admin/products/${product.id}/images/url`, {
      method: 'POST',
      cookie: adminCookie,
      json: {
        imageUrl: 'https://cdn.baobitaman.asia/sample-2.webp',
        altText: 'Ảnh phụ 2',
        isPrimary: false,
      },
    });
    expect(urlRes2.status).toBe(201);
    const img2 = (await urlRes2.json()) as AdminProductImageDto;
    expect(img2.isPrimary).toBe(false);
    expect(img2.sortOrder).toBe(2);

    const urlRes3 = await fetchAdmin(`/api/admin/products/${product.id}/images/url`, {
      method: 'POST',
      cookie: adminCookie,
      json: {
        imageUrl: '/images/home/bag-model-40x60.webp',
        altText: 'Ảnh phụ 3',
        isPrimary: false,
      },
    });
    expect(urlRes3.status).toBe(201);
    const img3 = (await urlRes3.json()) as AdminProductImageDto;
    expect(img3.sortOrder).toBe(3);

    // 4. PATCH image altText and sortOrder (move img3 to sortOrder 0 so it sits first)
    const patchImgRes = await fetchAdmin(`/api/admin/products/${product.id}/images/${img3.id}`, {
      method: 'PATCH',
      cookie: adminCookie,
      json: { altText: 'Ảnh ưu tiên', sortOrder: 0 },
    });
    expect(patchImgRes.status).toBe(200);
    const reordered = (await patchImgRes.json()) as AdminProductImageDto[];
    expect(reordered.map((i) => i.id)).toEqual([img3.id, img1.id, img2.id]);
    expect(reordered[0].altText).toBe('Ảnh ưu tiên');

    // 5. PATCH primary -> set img2 as primary, then set img1 back as primary
    const primaryRes2 = await fetchAdmin(
      `/api/admin/products/${product.id}/images/${img2.id}/primary`,
      { method: 'PATCH', cookie: adminCookie },
    );
    expect(primaryRes2.status).toBe(200);
    const afterPrimary2 = (await primaryRes2.json()) as AdminProductImageDto[];
    expect(afterPrimary2.find((i) => i.id === img2.id)?.isPrimary).toBe(true);
    expect(afterPrimary2.find((i) => i.id === img1.id)?.isPrimary).toBe(false);

    const primaryRes1 = await fetchAdmin(
      `/api/admin/products/${product.id}/images/${img1.id}/primary`,
      { method: 'PATCH', cookie: adminCookie },
    );
    expect(primaryRes1.status).toBe(200);

    // 6. DELETE primary uploaded image (img1) -> promotes lowest sortOrder (img3, sortOrder 0) AND removes KV key!
    const kvKey = img1.imageUrl.replace(/^\//, '');
    expect(await MEDIA_KV.get(kvKey, 'arrayBuffer')).not.toBeNull();

    const delImgRes = await fetchAdmin(`/api/admin/products/${product.id}/images/${img1.id}`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    expect(delImgRes.status).toBe(204);

    // KV key removed & GET /uploads/... now returns 404
    expect(await MEDIA_KV.get(kvKey, 'arrayBuffer')).toBeNull();
    const afterDelUpload = await fetchAdmin(img1.imageUrl);
    expect(afterDelUpload.status).toBe(404);

    // Verify img3 (lowest sortOrder = 0) was automatically promoted to primary
    const detailRes = await fetchAdmin(`/api/admin/products/${product.id}`, {
      cookie: adminCookie,
    });
    const detail = (await detailRes.json()) as AdminProductDetailDto;
    expect(detail.images).toHaveLength(2);
    expect(detail.images![0].id).toBe(img3.id);
    expect(detail.images![0].isPrimary).toBe(true);
    expect(detail.images![1].id).toBe(img2.id);
    expect(detail.images![1].isPrimary).toBe(false);

    // 7. Uploading new image with explicit isPrimary=true unsets previous primary
    const formPrimary = new FormData();
    formPrimary.append('file', new File([pngBytes], 'hero-override.png', { type: 'image/png' }));
    formPrimary.append('isPrimary', 'true');
    const overrideRes = await fetchAdmin(`/api/admin/products/${product.id}/images`, {
      method: 'POST',
      cookie: adminCookie,
      body: formPrimary,
    });
    expect(overrideRes.status).toBe(201);
    const img4 = (await overrideRes.json()) as AdminProductImageDto;
    expect(img4.isPrimary).toBe(true);

    const detailAfterOverride = (await (
      await fetchAdmin(`/api/admin/products/${product.id}`, { cookie: adminCookie })
    ).json()) as AdminProductDetailDto;
    expect(detailAfterOverride.images!.filter((i) => i.isPrimary).map((i) => i.id)).toEqual([
      img4.id,
    ]);

    // 8. Disallowed MIME type with valid extension -> 400 UNSUPPORTED_IMAGE_CONTENT_TYPE
    const badMimeForm = new FormData();
    badMimeForm.append(
      'file',
      new File([new Uint8Array([60, 104, 116, 109, 108, 62])], 'spoofed.png', {
        type: 'text/html',
      }),
    );
    const badMimeRes = await fetchAdmin(`/api/admin/products/${product.id}/images`, {
      method: 'POST',
      cookie: adminCookie,
      body: badMimeForm,
    });
    expect(badMimeRes.status).toBe(400);
    expect(((await badMimeRes.json()) as ProblemDetailsBody).errorCode).toBe(
      'UNSUPPORTED_IMAGE_CONTENT_TYPE',
    );

    // 9. Unknown imageId -> 404 PRODUCT_IMAGE_NOT_FOUND
    const missingImgRes = await fetchAdmin(
      `/api/admin/products/${product.id}/images/99999999-9999-9999-9999-999999999999`,
      { method: 'DELETE', cookie: adminCookie },
    );
    expect(missingImgRes.status).toBe(404);
    expect(((await missingImgRes.json()) as ProblemDetailsBody).errorCode).toBe(
      'PRODUCT_IMAGE_NOT_FOUND',
    );
  });

  it('validates combo recipe constraints, syncs combo BOM updates, and includes Discontinued products in admin list', async () => {
    const { DB } = getTestEnv();

    // 1. Reject nesting a Combo inside a Combo -> 400 INVALID_COMBO_COMPONENT_TYPE
    const nestedRes = await fetchAdmin('/api/admin/products', {
      method: 'POST',
      cookie: adminCookie,
      json: {
        sku: 'COMBO-NESTED-BAD',
        slug: 'combo-nested-bad',
        name: 'Combo Lồng Nhau',
        type: 'Combo',
        usageNeeds: [],
        dimensionsLabel: null,
        shortDescription: null,
        description: null,
        usageGuide: null,
        warrantyInfo: null,
        priceVnd: 199_000,
        isSamplePrice: true,
        saleStatus: 'Available',
        displayOrder: 60,
        comboComponents: [{ componentSku: 'COMBO-DU-LICH', quantity: 1 }],
      },
    });
    expect(nestedRes.status).toBe(400);
    expect(((await nestedRes.json()) as ProblemDetailsBody).errorCode).toBe(
      'INVALID_COMBO_COMPONENT_TYPE',
    );

    // 2. Reject self-referencing Combo -> 400 INVALID_COMBO_COMPONENT
    const selfRefRes = await fetchAdmin('/api/admin/products', {
      method: 'POST',
      cookie: adminCookie,
      json: {
        sku: 'COMBO-SELF-BAD',
        slug: 'combo-self-bad',
        name: 'Combo Tự Trỏ',
        type: 'Combo',
        usageNeeds: [],
        dimensionsLabel: null,
        shortDescription: null,
        description: null,
        usageGuide: null,
        warrantyInfo: null,
        priceVnd: 199_000,
        isSamplePrice: true,
        saleStatus: 'Available',
        displayOrder: 61,
        comboComponents: [{ componentSku: 'COMBO-SELF-BAD', quantity: 1 }],
      },
    });
    expect(selfRefRes.status).toBe(400);
    expect(((await selfRefRes.json()) as ProblemDetailsBody).errorCode).toBe(
      'INVALID_COMBO_COMPONENT',
    );

    // 3. Reject missing component SKU -> 400 COMBO_COMPONENT_NOT_FOUND
    const missingCompRes = await fetchAdmin('/api/admin/products', {
      method: 'POST',
      cookie: adminCookie,
      json: {
        sku: 'COMBO-MISSING-COMP',
        slug: 'combo-missing-comp',
        name: 'Combo Thiếu Linh Kiện',
        type: 'Combo',
        usageNeeds: [],
        dimensionsLabel: null,
        shortDescription: null,
        description: null,
        usageGuide: null,
        warrantyInfo: null,
        priceVnd: 199_000,
        isSamplePrice: true,
        saleStatus: 'Available',
        displayOrder: 62,
        comboComponents: [{ componentSku: 'SKU-DOES-NOT-EXIST', quantity: 1 }],
      },
    });
    expect(missingCompRes.status).toBe(400);
    expect(((await missingCompRes.json()) as ProblemDetailsBody).errorCode).toBe(
      'COMBO_COMPONENT_NOT_FOUND',
    );

    // 4. Create valid Combo and then sync updated BOM recipe via PUT
    const combo = (await (
      await fetchAdmin('/api/admin/products', {
        method: 'POST',
        cookie: adminCookie,
        json: {
          sku: 'COMBO-SYNC-TEST',
          slug: 'combo-sync-test',
          name: 'Combo Sync BOM',
          type: 'Combo',
          usageNeeds: ['travel'],
          dimensionsLabel: null,
          shortDescription: null,
          description: null,
          usageGuide: null,
          warrantyInfo: null,
          priceVnd: 149_000,
          isSamplePrice: false,
          saleStatus: 'Available',
          displayOrder: 63,
          comboComponents: [{ componentSku: 'BAG-60X40', quantity: 10 }], // stock 120 / 10 = 12
        },
      })
    ).json()) as AdminProductSummaryDto;
    expect(combo.stockQuantity).toBe(12);

    const updatedCombo = (await (
      await fetchAdmin(`/api/admin/products/${combo.id}`, {
        method: 'PUT',
        cookie: adminCookie,
        json: {
          sku: 'COMBO-SYNC-TEST',
          slug: 'combo-sync-test',
          name: 'Combo Sync BOM v2',
          type: 'Combo',
          usageNeeds: ['travel'],
          dimensionsLabel: null,
          shortDescription: null,
          description: null,
          usageGuide: null,
          warrantyInfo: null,
          priceVnd: 159_000,
          isSamplePrice: false,
          saleStatus: 'Discontinued',
          displayOrder: 63,
          comboComponents: [
            { componentSku: 'BAG-60X40', quantity: 20 }, // floor(120/20) = 6
            { componentSku: 'PUMP-HAND', quantity: 1 }, // floor(90/1) = 90
          ],
        },
      })
    ).json()) as AdminProductSummaryDto;
    expect(updatedCombo.stockQuantity).toBe(6);
    expect(updatedCombo.saleStatus).toBe('Discontinued');
    expect(updatedCombo.isPurchasable).toBe(false);
    expect(updatedCombo.comboComponents).toHaveLength(2);

    // Verify combo_items table synced cleanly
    const countRow = await DB.prepare(
      'SELECT COUNT(*) AS cnt FROM combo_items WHERE combo_sku = ?',
    )
      .bind('COMBO-SYNC-TEST')
      .first<{ cnt: number }>();
    expect(countRow?.cnt).toBe(2);

    // Verify Discontinued product appears in default list AND ?saleStatus=Discontinued
    const discList = (await (
      await fetchAdmin('/api/admin/products?saleStatus=Discontinued', { cookie: adminCookie })
    ).json()) as AdminProductListResponse;
    expect(discList.items.some((p) => p.sku === 'COMBO-SYNC-TEST')).toBe(true);
  });
});
