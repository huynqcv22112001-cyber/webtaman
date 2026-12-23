import type { AdminRuntimeConfig, AdminWorkerEnv } from '@taman/core';
import { DEFAULT_ADMIN_COOKIE_NAME, DEFAULT_ADMIN_SESSION_HOURS } from '@taman/core';

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  return fallback;
}

function parsePositiveNumber(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function getAdminRuntimeConfig(env: AdminWorkerEnv): AdminRuntimeConfig {
  return {
    environment: env.ENVIRONMENT?.trim() || 'production',
    adminAuth: {
      cookieName: env.ADMIN_COOKIE_NAME?.trim() || DEFAULT_ADMIN_COOKIE_NAME,
      sessionHours: parsePositiveNumber(env.ADMIN_SESSION_HOURS, DEFAULT_ADMIN_SESSION_HOURS),
      sessionSecret: env.ADMIN_SESSION_SECRET?.trim() || '',
      seedUsername: env.ADMIN_SEED_USERNAME?.trim() || undefined,
      seedDisplayName: env.ADMIN_SEED_DISPLAY_NAME?.trim() || undefined,
      seedPassword: env.ADMIN_SEED_PASSWORD?.trim() || undefined,
    },
    nhanhVn: {
      enabled: parseBool(env.NHANH_ENABLED, true),
      appId: env.NHANH_APP_ID?.trim() || '',
      businessId: env.NHANH_BUSINESS_ID?.trim() || '',
      accessToken: env.NHANH_ACCESS_TOKEN?.trim() || '',
      secretKey: env.NHANH_SECRET_KEY?.trim() || '',
      depotId: env.NHANH_DEPOT_ID?.trim() || '',
      baseUrl: env.NHANH_BASE_URL?.trim() || 'https://open.nhanh.vn',
      apiVersion: env.NHANH_API_VERSION?.trim() || '2.0',
      useSandboxSimulation: parseBool(env.NHANH_USE_SANDBOX_SIMULATION, true),
      defaultReconciliationSource: 'NhanhVn',
    },
  };
}
