import type { MiddlewareHandler } from 'hono';
import {
  DomainError,
  buildSetSessionCookieHeader,
  createSessionToken,
  isHttpsRequest,
  parseSessionCookie,
  sessionPayloadToPrincipal,
  shouldRenewSliding,
  verifySessionToken,
  type AdminAppEnv,
} from '@taman/core';
import { getAdminRuntimeConfig } from '../config.ts';

export const ADMIN_DEFAULT_ROLE = 'Admin';

export const requireAdmin: MiddlewareHandler<AdminAppEnv> = async (c, next) => {
  const config = getAdminRuntimeConfig(c.env);
  const { cookieName, sessionHours, sessionSecret } = config.adminAuth;

  const token = parseSessionCookie(c.req.header('cookie'), cookieName);
  const payload = sessionSecret ? await verifySessionToken(token, sessionSecret) : null;

  if (!payload) {
    throw new DomainError({
      status: 401,
      errorCode: 'ADMIN_UNAUTHORIZED',
      title: 'Yêu cầu đăng nhập quản trị',
      detail: 'Phiên đăng nhập quản trị không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
      type: 'https://taman.vn/errors/admin-unauthorized',
    });
  }

  if (payload.role !== ADMIN_DEFAULT_ROLE) {
    throw new DomainError({
      status: 403,
      errorCode: 'ADMIN_FORBIDDEN',
      title: 'Không có quyền truy cập',
      detail: 'Tài khoản hiện tại không có quyền thực hiện thao tác quản trị này.',
      type: 'https://taman.vn/errors/admin-forbidden',
    });
  }

  const principal = sessionPayloadToPrincipal(payload);
  c.set('adminUser', principal);

  await next();

  if (
    !c.error &&
    c.res.status < 400 &&
    c.req.path !== '/api/admin/auth/logout' &&
    shouldRenewSliding(payload, sessionHours)
  ) {
    const renewedToken = await createSessionToken(principal, sessionSecret, sessionHours);
    const cookieHeader = buildSetSessionCookieHeader({
      token: renewedToken,
      cookieName,
      sessionHours,
      secure: isHttpsRequest(c.req.raw),
    });
    c.header('Set-Cookie', cookieHeader, { append: true });
  }
};
