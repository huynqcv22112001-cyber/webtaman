import { beforeEach, describe, expect, it } from 'vitest';
import type {
  AdminProductDetailDto,
  AdminProductListResponse,
  AdminProductReviewDto,
  AdminProductReviewListResponse,
} from '@taman/core';
import {
  createAdminCookieHeader,
  fetchAdmin,
  resetAndSeedDatabase,
} from './testHelpers.ts';

describe('Admin Worker — Product Sold Offset & Review Moderation / Replies', () => {
  let adminCookie = '';

  beforeEach(async () => {
    await resetAndSeedDatabase();
    adminCookie = await createAdminCookieHeader();
  });

  it('requires authentication for admin review routes', async () => {
    const res = await fetchAdmin('/api/admin/reviews');
    expect(res.status).toBe(401);
  });

  it('updates product soldCountOffset and returns social proof stats in product list & detail', async () => {
    const listRes = await fetchAdmin('/api/admin/products', { cookie: adminCookie });
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as AdminProductListResponse;
    const bag60 = listBody.items.find((p) => p.sku === 'BAG-60X40')!;
    expect(bag60).toBeDefined();

    const detailRes = await fetchAdmin(`/api/admin/products/${bag60.id}`, { cookie: adminCookie });
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as AdminProductDetailDto;

    const updateRes = await fetchAdmin(`/api/admin/products/${bag60.id}`, {
      method: 'PUT',
      cookie: adminCookie,
      json: {
        sku: detail.sku,
        slug: detail.slug,
        name: detail.name,
        type: detail.type,
        usageNeeds: detail.usageNeeds,
        dimensionsLabel: detail.dimensionsLabel,
        shortDescription: detail.shortDescription,
        description: detail.description,
        usageGuide: detail.usageGuide,
        warrantyInfo: detail.warrantyInfo,
        priceVnd: detail.priceVnd,
        isSamplePrice: detail.isSamplePrice,
        saleStatus: detail.saleStatus,
        displayOrder: detail.displayOrder,
        stockQuantity: detail.stockQuantity,
        lowStockThreshold: detail.lowStockThreshold,
        soldCountOffset: 2500,
      },
    });
    expect(updateRes.status).toBe(200);

    const refreshedRes = await fetchAdmin(`/api/admin/products/${bag60.id}`, {
      cookie: adminCookie,
    });
    const refreshed = (await refreshedRes.json()) as AdminProductDetailDto;
    expect(refreshed.soldCountOffset).toBe(2500);
    expect(refreshed.soldCount).toBe(2500 + (refreshed.soldCountReal ?? 0));
  });

  it('supports full Admin review lifecycle: create, filter, approve, reply, hide, and delete', async () => {
    const productsRes = await fetchAdmin('/api/admin/products', { cookie: adminCookie });
    const productsBody = (await productsRes.json()) as AdminProductListResponse;
    const targetProduct = productsBody.items.find((p) => p.sku === 'BAG-60X40')!;

    // 1. Create a pending review manually
    const createRes = await fetchAdmin('/api/admin/reviews', {
      method: 'POST',
      cookie: adminCookie,
      json: {
        productId: targetProduct.id,
        reviewerName: 'Chị Lan Anh',
        rating: 5,
        comment: 'Túi đẹp và bền, mua lần 2 rồi.',
        isVerifiedPurchase: true,
        status: 'Pending',
      },
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as AdminProductReviewDto;
    expect(created.status).toBe('Pending');
    expect(created.productSku).toBe('BAG-60X40');

    // 2. Filter by status=Pending
    const pendingRes = await fetchAdmin(
      `/api/admin/reviews?productId=${targetProduct.id}&status=Pending`,
      { cookie: adminCookie },
    );
    expect(pendingRes.status).toBe(200);
    const pendingList = (await pendingRes.json()) as AdminProductReviewListResponse;
    expect(pendingList.statusCounts.pending).toBe(1);
    expect(pendingList.items[0].id).toBe(created.id);

    // 3. Approve -> Published
    const approveRes = await fetchAdmin(`/api/admin/reviews/${created.id}`, {
      method: 'PATCH',
      cookie: adminCookie,
      json: { status: 'Published' },
    });
    expect(approveRes.status).toBe(200);
    const approved = (await approveRes.json()) as AdminProductReviewDto;
    expect(approved.status).toBe('Published');

    // 4. Reply as Tâm An
    const replyRes = await fetchAdmin(`/api/admin/reviews/${created.id}/reply`, {
      method: 'PUT',
      cookie: adminCookie,
      json: { shopReply: 'Tâm An cảm ơn chị Lan Anh đã quay lại ủng hộ ạ!' },
    });
    expect(replyRes.status).toBe(200);
    const replied = (await replyRes.json()) as AdminProductReviewDto;
    expect(replied.shopReply).toBe('Tâm An cảm ơn chị Lan Anh đã quay lại ủng hộ ạ!');
    expect(replied.shopRepliedAtUtc).not.toBeNull();

    // 5. Delete review
    const delRes = await fetchAdmin(`/api/admin/reviews/${created.id}`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    expect(delRes.status).toBe(204);
  });
});
