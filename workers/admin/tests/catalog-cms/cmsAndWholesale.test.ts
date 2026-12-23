import { beforeEach, describe, expect, it } from 'vitest';
import type {
  AdminInfoPageDto,
  AdminInfoPageListResponse,
  AdminMediaUploadResponse,
  AdminStorefrontContentDto,
  AdminWholesaleOrderListResponse,
  AdminWholesaleOverviewDto,
  AdminWholesaleProductDto,
  AdminWholesaleSettingsDto,
  AdminWholesaleTierDto,
  ProblemDetailsBody,
} from '@taman/core';
import {
  createAdminCookieHeader,
  createSamplePngBytes,
  fetchAdmin,
  getTestEnv,
  resetAndSeedDatabase,
} from './testHelpers.ts';

describe('Wave 2 / Track C3 — Storefront CMS, Info Pages, Wholesale & Media Upload APIs', () => {
  let adminCookie: string;

  beforeEach(async () => {
    await resetAndSeedDatabase();
    adminCookie = await createAdminCookieHeader();
  });

  it('gets and updates storefront CMS content while retaining unpublished reviews and sanitizing fields', async () => {
    const getRes = await fetchAdmin('/api/admin/storefront', { cookie: adminCookie });
    expect(getRes.status).toBe(200);
    const initial = (await getRes.json()) as AdminStorefrontContentDto;
    expect(initial.content.siteMeta.brandName).toBe('Tâm An');

    // Empty body rejected with 400
    const badPut = await fetchAdmin('/api/admin/storefront', {
      method: 'PUT',
      cookie: adminCookie,
      json: { content: null },
    });
    expect(badPut.status).toBe(400);
    expect(((await badPut.json()) as ProblemDetailsBody).errorCode).toBe('VALIDATION_ERROR');

    // Update with both published & unpublished reviews + values requiring sanitization
    const updatedDoc = structuredClone(initial.content);
    updatedDoc.siteMeta.brandName = '  Tâm An Premium  ';
    updatedDoc.home.singleBagSection.giftThresholdSingleBags = 1500; // clamped to 999
    updatedDoc.home.reviewsSection.reviews = [
      {
        id: 'rev-pub',
        customer: 'Chị Lan',
        product: 'Combo Gia Đình',
        text: 'Hút rất kín, gọn tủ.',
        imageUrl: '/uploads/reviews/lan.webp',
        isPublished: true,
      },
      {
        id: '',
        customer: 'Anh Minh',
        product: 'Túi 80x100',
        text: 'Đánh giá nháp chưa duyệt.',
        imageUrl: '',
        isPublished: false,
      },
    ];
    updatedDoc.showcase.heroAnnotations = [
      {
        id: '',
        label: 'Van 1 chiều kín khí',
        position: 'invalidPos' as (typeof updatedDoc.showcase.heroAnnotations)[number]['position'],
        delayMs: 9999,
      },
    ];

    const putRes = await fetchAdmin('/api/admin/storefront', {
      method: 'PUT',
      cookie: adminCookie,
      json: { content: updatedDoc },
    });
    expect(putRes.status).toBe(200);
    const saved = (await putRes.json()) as AdminStorefrontContentDto;
    expect(saved.content.siteMeta.brandName).toBe('Tâm An Premium');
    expect(saved.content.home.singleBagSection.giftThresholdSingleBags).toBe(999);
    expect(saved.content.home.reviewsSection.reviews).toHaveLength(2);
    expect(saved.content.home.reviewsSection.reviews[1].isPublished).toBe(false);
    expect(saved.content.home.reviewsSection.reviews[1].id).toMatch(/^rev-2-[a-f0-9]{32}$/);
    expect(saved.content.showcase.heroAnnotations[0].position).toBe('rightTop');
    expect(saved.content.showcase.heroAnnotations[0].delayMs).toBe(2000);

    // Re-read via GET — must still include unpublished review!
    const getAgain = (await (
      await fetchAdmin('/api/admin/storefront', { cookie: adminCookie })
    ).json()) as AdminStorefrontContentDto;
    expect(getAgain.content.home.reviewsSection.reviews).toHaveLength(2);
    expect(
      getAgain.content.home.reviewsSection.reviews.some(
        (r) => r.customer === 'Anh Minh' && r.isPublished === false,
      ),
    ).toBe(true);
  });

  it('performs full Info Pages CRUD including drafts and 409 INFO_PAGE_SLUG_CONFLICT', async () => {
    const listRes = await fetchAdmin('/api/admin/info-pages', { cookie: adminCookie });
    expect(listRes.status).toBe(200);
    const initialList = (await listRes.json()) as AdminInfoPageListResponse;
    expect(initialList.totalCount).toBe(7);

    // Create draft info page
    const createRes = await fetchAdmin('/api/admin/info-pages', {
      method: 'POST',
      cookie: adminCookie,
      json: {
        slug: '  Huong-Dan-Bao-Quan! ',
        navLabel: 'Bảo quản',
        title: 'Hướng dẫn bảo quản túi hút chân không',
        eyebrow: 'HƯỚNG DẪN',
        lead: 'Mẹo giúp túi bền nhiều mùa.',
        approvalNotice: 'Bản nháp nội bộ',
        sections: [
          {
            id: '',
            heading: 'Tránh vật sắc nhọn',
            summary: 'Kiểm tra khóa áo trước khi cho vào túi.',
            outlinePoints: ['Gấp nút áo vào trong', '   '],
            pendingMerchantCopy: false,
            badgeLabel: 'Quan trọng',
          },
        ],
        sortOrder: 8,
        isPublished: false,
      },
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as AdminInfoPageDto;
    expect(created.slug).toBe('huong-dan-bao-quan');
    expect(created.isPublished).toBe(false);
    expect(created.sections).toHaveLength(1);
    expect(created.sections[0].id).toBe('muc-1');
    expect(created.sections[0].outlinePoints).toEqual(['Gấp nút áo vào trong']);

    // Duplicate slug on POST -> 409 INFO_PAGE_SLUG_CONFLICT
    const dupRes = await fetchAdmin('/api/admin/info-pages', {
      method: 'POST',
      cookie: adminCookie,
      json: {
        slug: 'huong-dan-bao-quan',
        navLabel: 'Dup',
        title: 'Dup',
        eyebrow: '',
        lead: '',
        approvalNotice: null,
        sections: [],
        sortOrder: 9,
        isPublished: true,
      },
    });
    expect(dupRes.status).toBe(409);
    expect(((await dupRes.json()) as ProblemDetailsBody).errorCode).toBe('INFO_PAGE_SLUG_CONFLICT');

    // Update page to conflict with existing seeded slug 'giao-hang' -> 409
    const conflictUpdate = await fetchAdmin(`/api/admin/info-pages/${created.id}`, {
      method: 'PUT',
      cookie: adminCookie,
      json: {
        slug: 'giao-hang',
        navLabel: 'Bảo quản',
        title: 'Updated',
        eyebrow: '',
        lead: '',
        approvalNotice: null,
        sections: [],
        sortOrder: 8,
        isPublished: true,
      },
    });
    expect(conflictUpdate.status).toBe(409);
    expect(((await conflictUpdate.json()) as ProblemDetailsBody).errorCode).toBe(
      'INFO_PAGE_SLUG_CONFLICT',
    );

    // Valid update publishes the page
    const okUpdate = await fetchAdmin(`/api/admin/info-pages/${created.id}`, {
      method: 'PUT',
      cookie: adminCookie,
      json: {
        slug: 'huong-dan-bao-quan',
        navLabel: 'Bảo quản túi',
        title: 'Hướng dẫn bảo quản chuẩn',
        eyebrow: 'HƯỚNG DẪN',
        lead: 'Cập nhật mới.',
        approvalNotice: null,
        sections: created.sections,
        sortOrder: 8,
        isPublished: true,
      },
    });
    expect(okUpdate.status).toBe(200);
    const updated = (await okUpdate.json()) as AdminInfoPageDto;
    expect(updated.isPublished).toBe(true);
    expect(updated.title).toBe('Hướng dẫn bảo quản chuẩn');

    // Delete page -> 204, second delete -> 404
    const delRes = await fetchAdmin(`/api/admin/info-pages/${created.id}`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    expect(delRes.status).toBe(204);

    const delAgain = await fetchAdmin(`/api/admin/info-pages/${created.id}`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    expect(delAgain.status).toBe(404);
    expect(((await delAgain.json()) as ProblemDetailsBody).errorCode).toBe('INFO_PAGE_NOT_FOUND');
  });

  it('manages wholesale settings, tiers (with rename migration + last-active guard), products & orders', async () => {
    const { DB } = getTestEnv();

    // 1. Overview
    const overviewRes = await fetchAdmin('/api/admin/wholesale', { cookie: adminCookie });
    expect(overviewRes.status).toBe(200);
    const overview = (await overviewRes.json()) as AdminWholesaleOverviewDto;
    expect(overview.tiers).toHaveLength(2);
    expect(overview.products).toHaveLength(11);
    expect(overview.ordersCount).toBe(0);

    // 2. Settings validation (empty groups -> 400) & valid update
    const badSettings = await fetchAdmin('/api/admin/wholesale/settings', {
      method: 'PUT',
      cookie: adminCookie,
      json: {
        ...overview.settings,
        groups: [],
      },
    });
    expect(badSettings.status).toBe(400);
    expect(((await badSettings.json()) as ProblemDetailsBody).errorCode).toBe('VALIDATION_ERROR');

    const okSettings = await fetchAdmin('/api/admin/wholesale/settings', {
      method: 'PUT',
      cookie: adminCookie,
      json: {
        ...overview.settings,
        heroTitle: 'Bảng giá sỉ đại lý 2026',
        paymentBadges: [], // falls back to ["VietQR", "COD"]
      },
    });
    expect(okSettings.status).toBe(200);
    const savedSettings = (await okSettings.json()) as AdminWholesaleSettingsDto;
    expect(savedSettings.heroTitle).toBe('Bảng giá sỉ đại lý 2026');
    expect(savedSettings.paymentBadges).toEqual(['VietQR', 'COD']);

    // 3. Create wholesale tier (tier-3) + conflict guards
    const createTierRes = await fetchAdmin('/api/admin/wholesale/tiers', {
      method: 'POST',
      cookie: adminCookie,
      json: {
        tierKey: 'Tier-3',
        label: 'Mốc 3',
        rangeLabel: 'Từ 60 sản phẩm',
        description: 'Mốc đại lý lớn',
        minQuantity: 60,
        shippingFeeVnd: 50_000, // forced to 0 because isFreeShipping = true
        isFreeShipping: true,
        noticeReached: 'Miễn phí vận chuyển toàn quốc.',
        sortOrder: 3,
        isActive: true,
      },
    });
    expect(createTierRes.status).toBe(201);
    const tier3 = (await createTierRes.json()) as AdminWholesaleTierDto;
    expect(tier3.tierKey).toBe('tier-3');
    expect(tier3.shippingFeeVnd).toBe(0);

    // Duplicate tierKey -> 409 WHOLESALE_TIER_KEY_CONFLICT
    const dupTierKey = await fetchAdmin('/api/admin/wholesale/tiers', {
      method: 'POST',
      cookie: adminCookie,
      json: {
        tierKey: 'tier-3',
        label: 'Dup Key',
        rangeLabel: '',
        description: '',
        minQuantity: 100,
        shippingFeeVnd: 0,
        isFreeShipping: true,
        noticeReached: null,
        sortOrder: 4,
        isActive: true,
      },
    });
    expect(dupTierKey.status).toBe(409);
    expect(((await dupTierKey.json()) as ProblemDetailsBody).errorCode).toBe(
      'WHOLESALE_TIER_KEY_CONFLICT',
    );

    // Duplicate active minQuantity -> 409 WHOLESALE_TIER_QUANTITY_CONFLICT
    const dupTierQty = await fetchAdmin('/api/admin/wholesale/tiers', {
      method: 'POST',
      cookie: adminCookie,
      json: {
        tierKey: 'tier-dup-qty',
        label: 'Dup Qty',
        rangeLabel: '',
        description: '',
        minQuantity: 60,
        shippingFeeVnd: 0,
        isFreeShipping: true,
        noticeReached: null,
        sortOrder: 4,
        isActive: true,
      },
    });
    expect(dupTierQty.status).toBe(409);
    expect(((await dupTierQty.json()) as ProblemDetailsBody).errorCode).toBe(
      'WHOLESALE_TIER_QUANTITY_CONFLICT',
    );

    // 4. Rename tier-1 -> moc-co-ban and verify automatic migration in wholesale_products.tier_prices_json!
    const tier1 = overview.tiers.find((t) => t.tierKey === 'tier-1')!;
    const tier2 = overview.tiers.find((t) => t.tierKey === 'tier-2')!;

    const renameTierRes = await fetchAdmin(`/api/admin/wholesale/tiers/${tier1.id}`, {
      method: 'PUT',
      cookie: adminCookie,
      json: {
        tierKey: 'moc-co-ban',
        label: tier1.label,
        rangeLabel: tier1.rangeLabel,
        description: tier1.description,
        minQuantity: tier1.minQuantity,
        shippingFeeVnd: tier1.shippingFeeVnd,
        isFreeShipping: tier1.isFreeShipping,
        noticeReached: tier1.noticeReached,
        sortOrder: tier1.sortOrder,
        isActive: true,
      },
    });
    expect(renameTierRes.status).toBe(200);
    expect(((await renameTierRes.json()) as AdminWholesaleTierDto).tierKey).toBe('moc-co-ban');

    const overviewAfterRename = (await (
      await fetchAdmin('/api/admin/wholesale', { cookie: adminCookie })
    ).json()) as AdminWholesaleOverviewDto;
    const bag60x40Wholesale = overviewAfterRename.products.find((p) => p.sku === 'BAG-60X40')!;
    expect(bag60x40Wholesale.tierPrices['tier-1']).toBeUndefined();
    expect(bag60x40Wholesale.tierPrices['moc-co-ban']).toBe(15_000);
    expect(bag60x40Wholesale.tierPrices['tier-2']).toBe(13_000);

    // 5. Last active tier protection: delete tier3 and disable tier2, leaving only tier1 active
    expect(
      (
        await fetchAdmin(`/api/admin/wholesale/tiers/${tier3.id}`, {
          method: 'DELETE',
          cookie: adminCookie,
        })
      ).status,
    ).toBe(204);

    expect(
      (
        await fetchAdmin(`/api/admin/wholesale/tiers/${tier2.id}`, {
          method: 'PUT',
          cookie: adminCookie,
          json: {
            ...tier2,
            isActive: false,
          },
        })
      ).status,
    ).toBe(200);

    // Attempt to disable the LAST active tier (tier1) -> 409 WHOLESALE_LAST_ACTIVE_TIER
    const disableLast = await fetchAdmin(`/api/admin/wholesale/tiers/${tier1.id}`, {
      method: 'PUT',
      cookie: adminCookie,
      json: {
        ...tier1,
        tierKey: 'moc-co-ban',
        isActive: false,
      },
    });
    expect(disableLast.status).toBe(409);
    expect(((await disableLast.json()) as ProblemDetailsBody).errorCode).toBe(
      'WHOLESALE_LAST_ACTIVE_TIER',
    );

    // Attempt to delete the LAST active tier (tier1) -> 409 WHOLESALE_LAST_ACTIVE_TIER
    const deleteLast = await fetchAdmin(`/api/admin/wholesale/tiers/${tier1.id}`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    expect(deleteLast.status).toBe(409);
    expect(((await deleteLast.json()) as ProblemDetailsBody).errorCode).toBe(
      'WHOLESALE_LAST_ACTIVE_TIER',
    );

    // Deleting an INACTIVE tier (tier2) is allowed -> 204
    const deleteInactive = await fetchAdmin(`/api/admin/wholesale/tiers/${tier2.id}`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    expect(deleteInactive.status).toBe(204);

    // 6. Wholesale Products CRUD
    const createWpRes = await fetchAdmin('/api/admin/wholesale/products', {
      method: 'POST',
      cookie: adminCookie,
      json: {
        sku: 'ws-new-sku',
        groupId: 'zip',
        name: 'Túi sỉ mới 120×100',
        unit: 'Tính theo túi',
        imageUrl: '/images/home/bag-model-80x100.webp',
        defaultPriceVnd: 35_000,
        tierPrices: { 'moc-co-ban': 33_000 },
        sortOrder: 20,
        isActive: true,
      },
    });
    expect(createWpRes.status).toBe(201);
    const createdWp = (await createWpRes.json()) as AdminWholesaleProductDto;
    expect(createdWp.sku).toBe('WS-NEW-SKU');
    expect(createdWp.tierPrices).toEqual({ 'moc-co-ban': 33_000 });

    // Duplicate SKU -> 409
    const dupWp = await fetchAdmin('/api/admin/wholesale/products', {
      method: 'POST',
      cookie: adminCookie,
      json: {
        sku: 'WS-NEW-SKU',
        groupId: 'zip',
        name: 'Dup',
        unit: 'túi',
        imageUrl: '',
        defaultPriceVnd: 10_000,
        tierPrices: {},
        sortOrder: 21,
        isActive: true,
      },
    });
    expect(dupWp.status).toBe(409);
    expect(((await dupWp.json()) as ProblemDetailsBody).errorCode).toBe(
      'WHOLESALE_PRODUCT_SKU_CONFLICT',
    );

    // Update wholesale product
    const updateWp = await fetchAdmin(`/api/admin/wholesale/products/${createdWp.id}`, {
      method: 'PUT',
      cookie: adminCookie,
      json: {
        sku: 'WS-UPDATED-SKU',
        groupId: 'hanging',
        name: 'Túi sỉ cập nhật',
        unit: 'Cái',
        imageUrl: '/images/home/bag-hanging.webp',
        defaultPriceVnd: 38_000,
        tierPrices: { 'moc-co-ban': 36_000 },
        sortOrder: 22,
        isActive: false,
      },
    });
    expect(updateWp.status).toBe(200);
    const updatedWp = (await updateWp.json()) as AdminWholesaleProductDto;
    expect(updatedWp.sku).toBe('WS-UPDATED-SKU');
    expect(updatedWp.isActive).toBe(false);

    // Delete wholesale product
    expect(
      (
        await fetchAdmin(`/api/admin/wholesale/products/${createdWp.id}`, {
          method: 'DELETE',
          cookie: adminCookie,
        })
      ).status,
    ).toBe(204);

    // 7. Wholesale sample orders listing (parsed snapshot + latest first + malformed JSON fallback)
    await DB.batch([
      DB.prepare(
        `INSERT INTO wholesale_sample_orders (id, code, request_hash, snapshot_json, method, total_vnd, created_at_utc)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        crypto.randomUUID(),
        'WS-001',
        'h1',
        JSON.stringify({ shopName: 'Tiệm Giặt A', totalQty: 15 }),
        'Cod',
        250_000,
        '2026-12-10T08:00:00.000Z',
      ),
      DB.prepare(
        `INSERT INTO wholesale_sample_orders (id, code, request_hash, snapshot_json, method, total_vnd, created_at_utc)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        crypto.randomUUID(),
        'WS-002',
        'h2',
        '{broken-json',
        'VietQr',
        620_000,
        '2026-12-11T09:00:00.000Z',
      ),
    ]);

    const ordersRes = await fetchAdmin('/api/admin/wholesale/orders', { cookie: adminCookie });
    expect(ordersRes.status).toBe(200);
    const ordersList = (await ordersRes.json()) as AdminWholesaleOrderListResponse;
    expect(ordersList.totalCount).toBe(2);
    expect(ordersList.items[0].code).toBe('WS-002');
    expect(ordersList.items[0].total).toBe(620_000);
    expect(ordersList.items[0].snapshot).toEqual({});
    expect(ordersList.items[1].code).toBe('WS-001');
    expect(ordersList.items[1].snapshot).toEqual({ shopName: 'Tiệm Giặt A', totalQty: 15 });
  });

  it('uploads generic media to allowed folders, falls back invalid folders to cms, and serves anonymously via /uploads/*', async () => {
    const pngBytes = createSamplePngBytes();

    // 1. Valid 'reviews' folder
    const reviewsForm = new FormData();
    reviewsForm.append('file', new File([pngBytes], 'Customer Photo 01.png', { type: 'image/png' }));
    reviewsForm.append('folder', 'reviews');

    const reviewsRes = await fetchAdmin('/api/admin/media/upload', {
      method: 'POST',
      cookie: adminCookie,
      body: reviewsForm,
    });
    expect(reviewsRes.status).toBe(201);
    const reviewsData = (await reviewsRes.json()) as AdminMediaUploadResponse;
    expect(reviewsData.folder).toBe('reviews');
    expect(reviewsData.imageUrl).toMatch(/^\/uploads\/reviews\/customer-photo-01-[a-f0-9]{32}\.png$/);
    expect(reviewsRes.headers.get('location')).toBe(reviewsData.imageUrl);

    // Anonymous GET serves the uploaded image
    const serveRes = await fetchAdmin(reviewsData.imageUrl);
    expect(serveRes.status).toBe(200);
    expect(serveRes.headers.get('content-type')).toBe('image/png');
    expect(Array.from(new Uint8Array(await serveRes.arrayBuffer()))).toEqual(Array.from(pngBytes));

    // 2. Invalid/unlisted folder falls back safely to 'cms'
    const fallbackForm = new FormData();
    fallbackForm.append(
      'file',
      new File(
        [pngBytes],
        'super-long-banner-filename-that-exceeds-forty-characters-in-length.webp',
        { type: 'image/webp' },
      ),
    );
    fallbackForm.append('folder', '../secret-admin-folder');

    const fallbackRes = await fetchAdmin('/api/admin/media/upload', {
      method: 'POST',
      cookie: adminCookie,
      body: fallbackForm,
    });
    expect(fallbackRes.status).toBe(201);
    const fallbackData = (await fallbackRes.json()) as AdminMediaUploadResponse;
    expect(fallbackData.folder).toBe('cms');
    expect(fallbackData.imageUrl.startsWith('/uploads/cms/')).toBe(true);
    // safeBase <= 40 chars + '-' + 32 hex + '.webp' => total fileName length <= 78
    expect(fallbackData.fileName.length).toBeLessThanOrEqual(40 + 1 + 32 + 5);

    // 3. Reject empty file
    const emptyForm = new FormData();
    emptyForm.append('file', new File([], 'empty.png', { type: 'image/png' }));
    const emptyRes = await fetchAdmin('/api/admin/media/upload', {
      method: 'POST',
      cookie: adminCookie,
      body: emptyForm,
    });
    expect(emptyRes.status).toBe(400);
    expect(((await emptyRes.json()) as ProblemDetailsBody).errorCode).toBe('EMPTY_IMAGE_FILE');

    // 4. Path traversal & missing upload under /uploads/* return 404
    const nestedTraversalRes = await fetchAdmin('/uploads/cms/%2e%2e%2fsecret.png');
    expect(nestedTraversalRes.status).toBe(404);
    const dotDotSegmentRes = await fetchAdmin('/uploads/cms/..secret.png');
    expect(dotDotSegmentRes.status).toBe(404);
    const missingUploadRes = await fetchAdmin('/uploads/cms/non-existent-file.png');
    expect(missingUploadRes.status).toBe(404);

    // 5. Unauthenticated media upload rejected with 401
    const unauthMedia = await fetchAdmin('/api/admin/media/upload', {
      method: 'POST',
      body: new FormData(),
    });
    expect(unauthMedia.status).toBe(401);
  });

  it('falls back to StorefrontDefaults for empty storefront_settings, info_pages, and wholesale tables', async () => {
    const { DB } = getTestEnv();
    await DB.batch([
      DB.prepare('DELETE FROM storefront_settings'),
      DB.prepare('DELETE FROM info_pages'),
      DB.prepare('DELETE FROM wholesale_products'),
      DB.prepare('DELETE FROM wholesale_tiers'),
      DB.prepare('DELETE FROM wholesale_settings'),
    ]);

    const sfRes = await fetchAdmin('/api/admin/storefront', { cookie: adminCookie });
    expect(sfRes.status).toBe(200);
    const sf = (await sfRes.json()) as AdminStorefrontContentDto;
    expect(sf.content.siteMeta.brandName).toBe('Tâm An');

    const ipRes = await fetchAdmin('/api/admin/info-pages', { cookie: adminCookie });
    expect(ipRes.status).toBe(200);
    const ip = (await ipRes.json()) as AdminInfoPageListResponse;
    expect(ip.totalCount).toBe(7);

    const wsRes = await fetchAdmin('/api/admin/wholesale', { cookie: adminCookie });
    expect(wsRes.status).toBe(200);
    const ws = (await wsRes.json()) as AdminWholesaleOverviewDto;
    expect(ws.tiers).toHaveLength(2);
    expect(ws.products).toHaveLength(11);
    expect(ws.settings.groups).toHaveLength(3);
  });
});
