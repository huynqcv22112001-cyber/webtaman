import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createSessionToken,
  getVietnamDayWindowUtc,
  hashPassword,
  type AdminDashboardSummaryDto,
  type AdminProfileDto,
  type AdminReportsOverviewDto,
  type HealthCheckResponse,
} from '@taman/core';
import {
  TEST_ADMIN_PASSWORD,
  TEST_ADMIN_USERNAME,
  adminFetch,
  adminJsonFetch,
  assertProblemResponse,
  getTestDb,
  getTestEnv,
  insertTestOrder,
  loginAsAdmin,
  setupFreshSeededDb,
} from './testHelpers.ts';

describe('Admin Core Ops — Health, Auth, Dashboard & Reports', () => {
  beforeEach(async () => {
    await setupFreshSeededDb(getTestDb());
  });

  it('GET /api/health/live and /api/health/ready return Store.Admin.Api health responses', async () => {
    const liveRes = await adminFetch('/api/health/live');
    expect(liveRes.status).toBe(200);
    const live = (await liveRes.json()) as HealthCheckResponse;
    expect(live.status).toBe('Live');
    expect(live.service).toBe('Store.Admin.Api');
    expect(Number.isNaN(Date.parse(live.utcNow))).toBe(false);

    const readyRes = await adminFetch('/api/health/ready');
    expect(readyRes.status).toBe(200);
    const ready = (await readyRes.json()) as HealthCheckResponse;
    expect(ready.status).toBe('Ready');
    expect(ready.service).toBe('Store.Admin.Api');
    expect(ready.database).toBe('Connected');
    expect(Number.isNaN(Date.parse(ready.utcNow))).toBe(false);
  });

  it('returns 401 application/problem+json (ADMIN_UNAUTHORIZED) without redirect on unauthenticated admin routes', async () => {
    const getPaths = [
      '/api/admin/auth/me',
      '/api/admin/dashboard/summary',
      '/api/admin/dashboard/daily-operations',
      '/api/admin/reports/overview',
      '/api/admin/orders',
      '/api/admin/orders/00000000-0000-0000-0000-000000000001',
      '/api/admin/orders/00000000-0000-0000-0000-000000000001/waybill/label',
      '/api/admin/inventory',
      '/api/admin/inventory/movements',
    ];

    for (const path of getPaths) {
      const res = await adminFetch(path);
      await assertProblemResponse(res, 401, 'ADMIN_UNAUTHORIZED');
    }

    const mutations: Array<{ method: string; path: string; body?: unknown }> = [
      { method: 'POST', path: '/api/admin/auth/logout' },
      {
        method: 'PATCH',
        path: '/api/admin/orders/00000000-0000-0000-0000-000000000001/status',
        body: { nextStatus: 'Confirmed' },
      },
      {
        method: 'PATCH',
        path: '/api/admin/orders/00000000-0000-0000-0000-000000000001/payment',
        body: { nextPaymentStatus: 'Paid' },
      },
      {
        method: 'POST',
        path: '/api/admin/orders/00000000-0000-0000-0000-000000000001/shipments',
        body: { carrierName: 'GHN', trackingNumber: 'GHN123' },
      },
      {
        method: 'PATCH',
        path: '/api/admin/orders/00000000-0000-0000-0000-000000000001/package',
        body: { weightGrams: 800, lengthCm: 30, widthCm: 20, heightCm: 12 },
      },
      {
        method: 'POST',
        path: '/api/admin/orders/00000000-0000-0000-0000-000000000001/waybill',
        body: { carrierName: 'GHN' },
      },
      {
        method: 'PATCH',
        path: '/api/admin/orders/00000000-0000-0000-0000-000000000001/shipments/00000000-0000-0000-0000-000000000002/cod-reconciliation',
        body: { nextStage: 'PendingReconciliation' },
      },
      {
        method: 'POST',
        path: '/api/admin/inventory/10000000-0000-0000-0000-000000000001/adjust',
        body: { mode: 'Import', quantity: 5 },
      },
      {
        method: 'POST',
        path: '/api/admin/inventory/receipts',
        body: { lines: [{ productId: '10000000-0000-0000-0000-000000000001', quantity: 5 }] },
      },
    ];

    for (const mut of mutations) {
      const res = await adminJsonFetch(mut.path, mut.method, mut.body);
      await assertProblemResponse(res, 401, 'ADMIN_UNAUTHORIZED');
    }
  });

  it('handles full auth lifecycle: login validation, cookie flags, /me verification, deactivation, sliding renewal & logout', async () => {
    // 1. Empty login input -> 400 INVALID_LOGIN_INPUT
    const emptyRes = await adminJsonFetch('/api/admin/auth/login', 'POST', {
      username: '  ',
      password: '',
    });
    await assertProblemResponse(emptyRes, 400, 'INVALID_LOGIN_INPUT');

    // 2. Wrong password -> 401 INVALID_CREDENTIALS
    const badRes = await adminJsonFetch('/api/admin/auth/login', 'POST', {
      username: TEST_ADMIN_USERNAME,
      password: 'WrongPassword!',
    });
    await assertProblemResponse(badRes, 401, 'INVALID_CREDENTIALS');

    // 3. Valid login with uppercase username over HTTPS -> 200 + HttpOnly; SameSite=Lax; Secure
    const httpsLogin = await loginAsAdmin(
      '  ADMIN  ',
      TEST_ADMIN_PASSWORD,
      'https://admin.baobitaman.asia',
    );
    expect(httpsLogin.profile.username).toBe('admin');
    expect(httpsLogin.profile.role).toBe('Admin');
    expect(httpsLogin.profile.lastLoginAtUtc).not.toBeNull();
    expect(httpsLogin.setCookieHeader).toContain('HttpOnly');
    expect(httpsLogin.setCookieHeader).toContain('SameSite=Lax');
    expect(httpsLogin.setCookieHeader).toContain('Secure');

    // 4. GET /api/admin/auth/me with cookie -> 200
    const meRes = await adminFetch('/api/admin/auth/me', { cookie: httpsLogin.cookie });
    expect(meRes.status).toBe(200);
    const me = (await meRes.json()) as AdminProfileDto;
    expect(me.id).toBe(httpsLogin.profile.id);
    expect(me.username).toBe('admin');

    // 5. Non-Admin role signed cookie -> 403 ADMIN_FORBIDDEN
    const secret =
      getTestEnv().ADMIN_SESSION_SECRET ?? 'test-admin-session-secret-at-least-32-bytes-long';
    const viewerToken = await createSessionToken(
      { id: me.id, username: 'viewer', displayName: 'Viewer', role: 'Viewer' },
      secret,
      12,
    );
    const forbiddenRes = await adminFetch('/api/admin/orders', {
      cookie: `taman_admin_session=${viewerToken}`,
    });
    await assertProblemResponse(forbiddenRes, 403, 'ADMIN_FORBIDDEN');

    // 6. Sliding expiration: token issued 7 hours ago (>50% of 12h) triggers renewed Set-Cookie on 200
    const sevenHoursAgoMs = Date.now() - 7 * 60 * 60 * 1000;
    const oldToken = await createSessionToken(
      { id: me.id, username: me.username, displayName: me.displayName, role: 'Admin' },
      secret,
      12,
      sevenHoursAgoMs,
    );
    const slidingRes = await adminFetch('/api/admin/auth/me', {
      cookie: `taman_admin_session=${oldToken}`,
    });
    expect(slidingRes.status).toBe(200);
    const renewedSetCookie = slidingRes.headers.get('set-cookie') ?? '';
    expect(renewedSetCookie).toContain('taman_admin_session=');
    expect(renewedSetCookie).not.toContain('Max-Age=0');

    // 7. Logout with >50% elapsed token clears cookie and does NOT append a renewed cookie
    const logoutRes = await adminJsonFetch('/api/admin/auth/logout', 'POST', undefined, {
      cookie: `taman_admin_session=${oldToken}`,
    });
    expect(logoutRes.status).toBe(204);
    const logoutCookie = logoutRes.headers.get('set-cookie') ?? '';
    expect(logoutCookie).toContain('taman_admin_session=;');
    expect(logoutCookie).toContain('Max-Age=0');

    // 8. Deactivating admin user in D1 causes /auth/me to return 401 AND clear cookie
    await getTestDb()
      .prepare('UPDATE admin_users SET is_active = 0 WHERE id = ?')
      .bind(me.id)
      .run();

    const deactivatedMeRes = await adminFetch('/api/admin/auth/me', {
      cookie: httpsLogin.cookie,
    });
    const clearedOnDeactivated = deactivatedMeRes.headers.get('set-cookie') ?? '';
    expect(clearedOnDeactivated).toContain('Max-Age=0');
    await assertProblemResponse(deactivatedMeRes, 401, 'ADMIN_UNAUTHORIZED');
  });

  it('verifies ASP.NET Core Identity v3 password hashes on login', async () => {
    const aspNetHash = await hashPassword('LegacyPass#2026', {
      iterations: 1000,
      format: 'aspnet-v3',
    });
    const nowUtc = new Date().toISOString();
    await getTestDb()
      .prepare(
        `INSERT INTO admin_users (
        id, username, display_name, password_hash, role, is_active, created_at_utc, updated_at_utc
      ) VALUES (?, 'legacy_admin', 'Legacy Admin', ?, 'Admin', 1, ?, ?)`,
      )
      .bind(crypto.randomUUID(), aspNetHash, nowUtc, nowUtc)
      .run();

    const login = await loginAsAdmin('legacy_admin', 'LegacyPass#2026');
    expect(login.profile.username).toBe('legacy_admin');
  });

  it('GET /api/admin/dashboard/summary computes KPIs with Vietnam UTC+7 day/month windows', async () => {
    const { cookie } = await loginAsAdmin();

    const todayWindow = getVietnamDayWindowUtc();
    const todayStartMs = Date.parse(todayWindow.fromUtc);
    const fiveMinAfterTodayStart = new Date(todayStartMs + 5 * 60 * 1000).toISOString();
    const tenMinBeforeTodayStart = new Date(todayStartMs - 10 * 60 * 1000).toISOString();

    // Order 1: Today (VN), New, VietQR PendingTransferConfirmation -> 250,000
    await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-TODAY-01',
      paymentMethod: 'VietQr',
      operationalStatus: 'New',
      paymentStatus: 'PendingTransferConfirmation',
      subtotalVnd: 220_000,
      shippingFeeVnd: 30_000,
      totalVnd: 250_000,
      createdAtUtc: fiveMinAfterTodayStart,
    });

    // Order 2: Today (VN), Packing, COD -> 180,000
    await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-TODAY-02',
      paymentMethod: 'Cod',
      operationalStatus: 'Packing',
      paymentStatus: 'PendingCod',
      subtotalVnd: 150_000,
      shippingFeeVnd: 30_000,
      totalVnd: 180_000,
      createdAtUtc: fiveMinAfterTodayStart,
    });

    // Order 3: Today (VN), Cancelled, VietQR PendingTransferConfirmation -> MUST be excluded from revenue and pendingTransferCount
    await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-TODAY-03',
      paymentMethod: 'VietQr',
      operationalStatus: 'Cancelled',
      paymentStatus: 'PendingTransferConfirmation',
      subtotalVnd: 500_000,
      shippingFeeVnd: 30_000,
      totalVnd: 530_000,
      createdAtUtc: fiveMinAfterTodayStart,
    });

    // Order 4: Yesterday (VN: 23:50 VN yesterday) -> NOT in todayRevenueVnd
    await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-YEST-01',
      paymentMethod: 'Cod',
      operationalStatus: 'Completed',
      paymentStatus: 'Paid',
      subtotalVnd: 300_000,
      shippingFeeVnd: 30_000,
      totalVnd: 330_000,
      createdAtUtc: tenMinBeforeTodayStart,
    });

    const res = await adminFetch('/api/admin/dashboard/summary', { cookie });
    expect(res.status).toBe(200);
    const summary = (await res.json()) as AdminDashboardSummaryDto;

    expect(summary.newOrdersCount).toBe(1);
    expect(summary.pendingTransferCount).toBe(1);
    expect(summary.packingOrdersCount).toBe(1);
    expect(summary.todayRevenueVnd).toBe(430_000);
    // Month revenue is >= todayRevenueVnd (includes yesterday unless today is VN day 1)
    expect(summary.monthRevenueVnd).toBeGreaterThanOrEqual(430_000);
    expect(summary.pendingPriceProductsCount).toBeGreaterThanOrEqual(1);
    expect(summary.totalStockUnits).toBeGreaterThan(0);
  });

  it('GET /api/admin/reports/overview aggregates range totals, payment splits, top 10 SKUs and rejects invalid range', async () => {
    const { cookie } = await loginAsAdmin();

    // Invalid date range (fromUtc > toUtc) -> 400 INVALID_DATE_RANGE
    const invalidRes = await adminFetch(
      '/api/admin/reports/overview?fromUtc=2026-12-20T00:00:00Z&toUtc=2026-12-10T00:00:00Z',
      { cookie },
    );
    await assertProblemResponse(invalidRes, 400, 'INVALID_DATE_RANGE');

    // Insert orders inside [2026-12-01, 2026-12-15]
    await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-REP-01',
      paymentMethod: 'VietQr',
      operationalStatus: 'Completed',
      paymentStatus: 'Paid',
      subtotalVnd: 238_000,
      shippingFeeVnd: 30_000,
      totalVnd: 268_000,
      createdAtUtc: '2026-12-05T10:00:00.000Z',
      items: [
        {
          productSku: 'COMBO-DU-LICH',
          productNameSnapshot: 'Combo Du Lịch Gọn Nhẹ',
          unitPriceVnd: 119_000,
          quantity: 2,
          lineType: 'Purchase',
          lineTotalVnd: 238_000,
        },
        {
          productSku: 'PUMP-HAND',
          productNameSnapshot: 'Bơm tay quà tặng',
          unitPriceVnd: 0,
          quantity: 1,
          lineType: 'Gift',
          lineTotalVnd: 0,
        },
      ],
    });

    await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-REP-02',
      paymentMethod: 'Cod',
      operationalStatus: 'Confirmed',
      paymentStatus: 'PendingCod',
      subtotalVnd: 122_000,
      shippingFeeVnd: 30_000,
      totalVnd: 152_000,
      createdAtUtc: '2026-12-10T10:00:00.000Z',
      items: [
        {
          productSku: 'BAG-70X50',
          productNameSnapshot: 'Túi hút chân không 70×50 cm',
          unitPriceVnd: 24_400,
          quantity: 5,
          lineType: 'Purchase',
          lineTotalVnd: 122_000,
        },
      ],
    });

    await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-REP-03',
      paymentMethod: 'Cod',
      operationalStatus: 'Cancelled',
      paymentStatus: 'PendingCod',
      subtotalVnd: 500_000,
      shippingFeeVnd: 30_000,
      totalVnd: 530_000,
      createdAtUtc: '2026-12-11T10:00:00.000Z',
      items: [
        {
          productSku: 'BAG-70X50',
          productNameSnapshot: 'Túi hút chân không 70×50 cm',
          unitPriceVnd: 24_400,
          quantity: 20,
          lineType: 'Purchase',
          lineTotalVnd: 488_000,
        },
      ],
    });

    // Out-of-range order
    await insertTestOrder(getTestDb(), {
      publicOrderCode: 'TA-REP-OLD',
      paymentMethod: 'VietQr',
      operationalStatus: 'Completed',
      paymentStatus: 'Paid',
      totalVnd: 999_000,
      createdAtUtc: '2026-11-01T10:00:00.000Z',
    });

    const res = await adminFetch(
      '/api/admin/reports/overview?fromUtc=2026-12-01T00:00:00Z&toUtc=2026-12-15T23:59:59Z',
      { cookie },
    );
    expect(res.status).toBe(200);
    const report = (await res.json()) as AdminReportsOverviewDto;

    expect(report.totalOrders).toBe(3);
    expect(report.completedOrders).toBe(1);
    expect(report.cancelledOrders).toBe(1);
    expect(report.grossRevenueVnd).toBe(420_000);
    expect(report.codOrdersCount).toBe(2);
    expect(report.vietQrOrdersCount).toBe(1);
    expect(report.topSkus).toHaveLength(2);
    expect(report.topSkus[0]).toEqual({
      sku: 'COMBO-DU-LICH',
      productName: 'Combo Du Lịch Gọn Nhẹ',
      quantitySold: 2,
      revenueVnd: 238_000,
    });
    expect(report.topSkus[1]).toEqual({
      sku: 'BAG-70X50',
      productName: 'Túi hút chân không 70×50 cm',
      quantitySold: 5,
      revenueVnd: 122_000,
    });

    // Default range (no query params -> last 30 days) returns 200 with valid ISO bounds
    const defaultRes = await adminFetch('/api/admin/reports/overview', { cookie });
    expect(defaultRes.status).toBe(200);
    const defaultReport = (await defaultRes.json()) as AdminReportsOverviewDto;
    expect(Date.parse(defaultReport.toUtc) - Date.parse(defaultReport.fromUtc)).toBe(
      30 * 24 * 60 * 60 * 1000,
    );
  });

  it('GET /api/health/ready returns 503 NotReady when D1 fails', async () => {
    const spy = vi.spyOn(getTestDb(), 'prepare').mockImplementationOnce(() => {
      throw new Error('D1 connection lost');
    });

    try {
      const res = await adminFetch('/api/health/ready');
      expect(res.status).toBe(503);
      const body = (await res.json()) as HealthCheckResponse;
      expect(body.status).toBe('NotReady');
      expect(body.service).toBe('Store.Admin.Api');
      expect(body.database).toBe('Unavailable');
    } finally {
      spy.mockRestore();
    }
  });
});
