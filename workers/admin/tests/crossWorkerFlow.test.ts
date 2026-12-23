import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createSessionToken,
  type AdminWorkerEnv,
  type StoreWorkerEnv,
} from '@taman/core';
import { app as adminApp } from '../src/index.ts';
import { app as storeApp } from '../../store/src/index.ts';
import { setupFreshSeededDb } from './core-ops/testHelpers.ts';

function getAdminEnv(): AdminWorkerEnv {
  return env as unknown as AdminWorkerEnv;
}

function getStoreEnv(): StoreWorkerEnv {
  return {
    DB: getAdminEnv().DB,
    MEDIA_KV: getAdminEnv().MEDIA_KV,
    ENVIRONMENT: 'development',
    STORE_GIFT_SINGLE_BAG_THRESHOLD: '6',
    STORE_GIFT_PRODUCT_SKU: 'PUMP-HAND',
    STORE_GIFT_ALLOW_MULTIPLE: 'false',
    STORE_SHIPPING_FLAT_FEE_VND: '30000',
    STORE_SHIPPING_IS_SAMPLE_FEE: 'true',
    STORE_PAYMENTS_ENABLE_COD: 'true',
    STORE_PAYMENTS_ENABLE_VIETQR: 'true',
    PAYOS_ENABLED: 'false',
    NHANH_ENABLED: 'true',
    NHANH_USE_SANDBOX_SIMULATION: 'true',
  };
}

describe('Cross-Worker E2E Flow (taman-store <-> taman-admin sharing D1 & MEDIA_KV)', () => {
  let adminCookie = '';

  beforeEach(async () => {
    const adminEnv = getAdminEnv();
    await setupFreshSeededDb(adminEnv.DB);
    const token = await createSessionToken(
      {
        id: 'e2e-admin-id',
        username: 'admin',
        displayName: 'Quản trị viên E2E',
        role: 'Admin',
      },
      adminEnv.ADMIN_SESSION_SECRET!,
      12,
    );
    adminCookie = `taman_admin_session=${token}`;
  });

  it('syncs Storefront order -> BOM stock deduction -> Admin view & cancel -> Storefront stock restored', async () => {
    const storeEnv = getStoreEnv();
    const adminEnv = getAdminEnv();

    // 1. Read initial stock of BAG-60X40 on Storefront
    const beforeRes = await storeApp.fetch(
      new Request('https://baobitaman.asia/api/products/tui-hut-chan-khong-60x40'),
      storeEnv,
    );
    expect(beforeRes.status).toBe(200);
    const beforeProduct = (await beforeRes.json()) as {
      id: string;
      sku: string;
      priceVnd: number;
      stockQuantity: number;
    };
    const initialStock = beforeProduct.stockQuantity;
    expect(initialStock).toBeGreaterThanOrEqual(2);

    // 2. Customer places COD order on Storefront
    const qty = 2;
    const expectedTotal = beforeProduct.priceVnd * qty + 30000;
    const orderRes = await storeApp.fetch(
      new Request('https://baobitaman.asia/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: crypto.randomUUID(),
          items: [{ sku: beforeProduct.sku, quantity: qty }],
          recipientName: 'Nguyễn Văn E2E',
          recipientPhone: '0912345678',
          shippingAddress: {
            provinceCode: '01',
            provinceName: 'Hà Nội',
            districtCode: '001',
            districtName: 'Ba Đình',
            wardCode: '00001',
            wardName: 'Phúc Xá',
            streetAddress: '123 Đường Test',
          },
          paymentMethod: 'Cod',
          confirmedTotalVnd: expectedTotal,
        }),
      }),
      storeEnv,
    );
    expect(orderRes.status).toBe(201);
    const createdOrder = (await orderRes.json()) as { publicOrderCode: string };

    // 3. Verify Storefront sees reduced stock
    const midRes = await storeApp.fetch(
      new Request('https://baobitaman.asia/api/products/tui-hut-chan-khong-60x40'),
      storeEnv,
    );
    const midProduct = (await midRes.json()) as { stockQuantity: number };
    expect(midProduct.stockQuantity).toBe(initialStock - qty);

    // 4. Admin lists orders and finds the newly created order
    const listRes = await adminApp.fetch(
      new Request(
        `https://admin.baobitaman.asia/api/admin/orders?search=${encodeURIComponent(createdOrder.publicOrderCode)}`,
        { headers: { Cookie: adminCookie } },
      ),
      adminEnv,
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      items: Array<{ id: string; publicOrderCode: string }>;
    };
    const matched = listBody.items.find((o) => o.publicOrderCode === createdOrder.publicOrderCode);
    expect(matched).toBeDefined();

    // 5. Admin cancels the order -> stock must be restored atomically
    const cancelRes = await adminApp.fetch(
      new Request(`https://admin.baobitaman.asia/api/admin/orders/${matched!.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: adminCookie,
        },
        body: JSON.stringify({ nextStatus: 'Cancelled', note: 'Khách hủy đơn test E2E' }),
      }),
      adminEnv,
    );
    expect(cancelRes.status).toBe(200);

    // 6. Storefront immediately sees restored stock
    const afterRes = await storeApp.fetch(
      new Request('https://baobitaman.asia/api/products/tui-hut-chan-khong-60x40'),
      storeEnv,
    );
    const afterProduct = (await afterRes.json()) as { stockQuantity: number };
    expect(afterProduct.stockQuantity).toBe(initialStock);
  });

  it('serves an image uploaded on Admin Worker directly from Storefront Worker via shared MEDIA_KV', async () => {
    const storeEnv = getStoreEnv();
    const adminEnv = getAdminEnv();

    // 1. Find a product ID on Admin
    const prodRes = await adminApp.fetch(
      new Request('https://admin.baobitaman.asia/api/admin/products?search=BAG-60X40', {
        headers: { Cookie: adminCookie },
      }),
      adminEnv,
    );
    expect(prodRes.status).toBe(200);
    const prodBody = (await prodRes.json()) as { items: Array<{ id: string; sku: string }> };
    const product = prodBody.items.find((p) => p.sku === 'BAG-60X40')!;
    expect(product).toBeDefined();

    // 2. Upload minimal PNG via Admin Worker -> stored in shared MEDIA_KV
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
    const form = new FormData();
    form.append('file', new File([pngBytes], 'e2e-bag.png', { type: 'image/png' }));
    form.append('altText', 'Ảnh test E2E');

    const uploadRes = await adminApp.fetch(
      new Request(`https://admin.baobitaman.asia/api/admin/products/${product.id}/images`, {
        method: 'POST',
        headers: { Cookie: adminCookie },
        body: form,
      }),
      adminEnv,
    );
    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as { id: string; imageUrl: string };
    expect(uploaded.imageUrl).toMatch(/^\/uploads\/products\/.+\.png$/);

    // 3. Storefront Worker serves the uploaded image directly from MEDIA_KV
    const serveRes = await storeApp.fetch(
      new Request(`https://baobitaman.asia${uploaded.imageUrl}`),
      storeEnv,
    );
    expect(serveRes.status).toBe(200);
    expect(serveRes.headers.get('content-type')).toBe('image/png');
    const servedBytes = new Uint8Array(await serveRes.arrayBuffer());
    expect(Array.from(servedBytes)).toEqual(Array.from(pngBytes));
  });
});
