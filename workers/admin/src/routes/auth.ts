import type { Hono } from 'hono';
import { and, eq } from 'drizzle-orm';
import {
  DomainError,
  adminUsers,
  buildClearSessionCookieHeader,
  buildProblemFromError,
  buildSetSessionCookieHeader,
  createDb,
  createProblemDetailsResponse,
  createSessionToken,
  hashPassword,
  isHttpsRequest,
  readJsonBody,
  verifyPasswordDetailed,
  type AdminAppEnv,
  type AdminProfileDto,
} from '@taman/core';
import { getAdminRuntimeConfig } from '../config.ts';
import { requireAdmin } from '../middleware/auth.ts';

interface RawLoginPayload {
  username?: unknown;
  password?: unknown;
}

function normalizeAdminUsername(username: string): string {
  return username.trim().toLowerCase();
}

export function registerAuthRoutes(app: Hono<AdminAppEnv>): void {
  // POST /api/admin/auth/login (Anonymous)
  app.post('/api/admin/auth/login', async (c) => {
    const raw = await readJsonBody<RawLoginPayload>(c);
    const username = typeof raw?.username === 'string' ? raw.username : '';
    const password = typeof raw?.password === 'string' ? raw.password : '';

    if (!username.trim() || !password.trim()) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_LOGIN_INPUT',
        title: 'Thiếu thông tin đăng nhập',
        detail: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.',
      });
    }

    const normalizedUsername = normalizeAdminUsername(username);
    const db = createDb(c.env.DB);
    const adminUser = await db.query.adminUsers.findFirst({
      where: eq(adminUsers.username, normalizedUsername),
    });

    if (!adminUser || !adminUser.isActive) {
      throw new DomainError({
        status: 401,
        errorCode: 'INVALID_CREDENTIALS',
        title: 'Sai thông tin đăng nhập',
        detail: 'Tên đăng nhập hoặc mật khẩu không chính xác.',
      });
    }

    const verifyResult = await verifyPasswordDetailed(password, adminUser.passwordHash);
    if (!verifyResult.valid) {
      throw new DomainError({
        status: 401,
        errorCode: 'INVALID_CREDENTIALS',
        title: 'Sai thông tin đăng nhập',
        detail: 'Tên đăng nhập hoặc mật khẩu không chính xác.',
      });
    }

    const config = getAdminRuntimeConfig(c.env);
    const { cookieName, sessionHours, sessionSecret } = config.adminAuth;
    if (!sessionSecret) {
      throw new DomainError({
        status: 500,
        errorCode: 'ADMIN_AUTH_NOT_CONFIGURED',
        title: 'Chưa cấu hình khóa phiên quản trị',
        detail: 'Hệ thống chưa được cấu hình ADMIN_SESSION_SECRET.',
      });
    }

    const utcNow = new Date().toISOString();
    const updateValues: {
      lastLoginAtUtc: string;
      updatedAtUtc: string;
      passwordHash?: string;
    } = {
      lastLoginAtUtc: utcNow,
      updatedAtUtc: utcNow,
    };

    if (verifyResult.needsRehash) {
      updateValues.passwordHash = await hashPassword(password);
    }

    await db.update(adminUsers).set(updateValues).where(eq(adminUsers.id, adminUser.id));

    const token = await createSessionToken(
      {
        id: adminUser.id,
        username: adminUser.username,
        displayName: adminUser.displayName,
        role: adminUser.role,
      },
      sessionSecret,
      sessionHours,
    );

    const cookieHeader = buildSetSessionCookieHeader({
      token,
      cookieName,
      sessionHours,
      secure: isHttpsRequest(c.req.raw),
    });

    c.header('Set-Cookie', cookieHeader);

    const profile: AdminProfileDto = {
      id: adminUser.id,
      username: adminUser.username,
      displayName: adminUser.displayName,
      role: adminUser.role,
      lastLoginAtUtc: utcNow,
    };

    return c.json(profile, 200);
  });

  // POST /api/admin/auth/logout (Requires Admin auth)
  app.post('/api/admin/auth/logout', requireAdmin, (c) => {
    const config = getAdminRuntimeConfig(c.env);
    const clearCookieHeader = buildClearSessionCookieHeader({
      cookieName: config.adminAuth.cookieName,
      secure: isHttpsRequest(c.req.raw),
    });

    c.header('Set-Cookie', clearCookieHeader);
    return c.body(null, 204);
  });

  // GET /api/admin/auth/me (Requires Admin auth; re-verifies active user in D1)
  app.get('/api/admin/auth/me', requireAdmin, async (c) => {
    const principal = c.get('adminUser');
    const config = getAdminRuntimeConfig(c.env);
    const db = createDb(c.env.DB);

    const adminUser = await db.query.adminUsers.findFirst({
      where: and(eq(adminUsers.id, principal.id), eq(adminUsers.isActive, true)),
    });

    if (!adminUser) {
      const clearCookieHeader = buildClearSessionCookieHeader({
        cookieName: config.adminAuth.cookieName,
        secure: isHttpsRequest(c.req.raw),
      });
      const traceId = c.req.header('cf-ray') ?? crypto.randomUUID();
      const isDevelopment = config.environment.toLowerCase() === 'development';
      const problem = buildProblemFromError(
        new DomainError({
          status: 401,
          errorCode: 'ADMIN_UNAUTHORIZED',
          title: 'Tài khoản không khả dụng',
          detail: 'Tài khoản quản trị không tồn tại hoặc đã bị vô hiệu hóa.',
        }),
        c.req.path,
        traceId,
        isDevelopment,
      );

      return createProblemDetailsResponse(problem, { 'Set-Cookie': clearCookieHeader });
    }

    const profile: AdminProfileDto = {
      id: adminUser.id,
      username: adminUser.username,
      displayName: adminUser.displayName,
      role: adminUser.role,
      lastLoginAtUtc: adminUser.lastLoginAtUtc ?? null,
    };

    return c.json(profile, 200);
  });
}
