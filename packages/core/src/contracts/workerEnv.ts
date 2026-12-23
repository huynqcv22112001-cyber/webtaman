import type { AdminSessionPrincipal } from './env.ts';

export interface SharedWorkerBindings {
  DB: D1Database;
  MEDIA_KV: KVNamespace;
  ASSETS?: Fetcher;
  ENVIRONMENT?: string;
}

export interface StoreWorkerEnv extends SharedWorkerBindings {
  STORE_GIFT_SINGLE_BAG_THRESHOLD?: string;
  STORE_GIFT_PRODUCT_SKU?: string;
  STORE_GIFT_ALLOW_MULTIPLE?: string;
  STORE_SHIPPING_FLAT_FEE_VND?: string;
  STORE_SHIPPING_IS_SAMPLE_FEE?: string;
  STORE_PAYMENTS_ENABLE_COD?: string;
  STORE_PAYMENTS_ENABLE_VIETQR?: string;
  VIETQR_BANK_BIN?: string;
  VIETQR_BANK_NAME?: string;
  VIETQR_ACCOUNT_NUMBER?: string;
  VIETQR_ACCOUNT_NAME?: string;
  VIETQR_IMAGE_BASE_URL?: string;
  VIETQR_TEMPLATE?: string;
  PAYOS_ENABLED?: string;
  PAYOS_CLIENT_ID?: string;
  PAYOS_API_KEY?: string;
  PAYOS_CHECKSUM_KEY?: string;
  PAYOS_BASE_URL?: string;
  PAYOS_RETURN_URL?: string;
  PAYOS_CANCEL_URL?: string;
  NHANH_ENABLED?: string;
  NHANH_APP_ID?: string;
  NHANH_BUSINESS_ID?: string;
  NHANH_ACCESS_TOKEN?: string;
  NHANH_SECRET_KEY?: string;
  NHANH_DEPOT_ID?: string;
  NHANH_BASE_URL?: string;
  NHANH_API_VERSION?: string;
  NHANH_USE_SANDBOX_SIMULATION?: string;
  META_PIXEL_ID?: string;
  META_CAPI_ACCESS_TOKEN?: string;
  META_TEST_EVENT_CODE?: string;
  META_GRAPH_VERSION?: string;
}

export interface AdminWorkerEnv extends SharedWorkerBindings {
  ADMIN_COOKIE_NAME?: string;
  ADMIN_SESSION_HOURS?: string;
  ADMIN_SESSION_SECRET?: string;
  ADMIN_SEED_USERNAME?: string;
  ADMIN_SEED_DISPLAY_NAME?: string;
  ADMIN_SEED_PASSWORD?: string;
  NHANH_ENABLED?: string;
  NHANH_APP_ID?: string;
  NHANH_BUSINESS_ID?: string;
  NHANH_ACCESS_TOKEN?: string;
  NHANH_SECRET_KEY?: string;
  NHANH_DEPOT_ID?: string;
  NHANH_BASE_URL?: string;
  NHANH_API_VERSION?: string;
  NHANH_USE_SANDBOX_SIMULATION?: string;
  STOREFRONT_ORIGIN?: string;
}

export interface AdminHonoVariables {
  adminUser: AdminSessionPrincipal;
}

export interface AdminAppEnv {
  Bindings: AdminWorkerEnv;
  Variables: AdminHonoVariables;
}

export interface StoreAppEnv {
  Bindings: StoreWorkerEnv;
}
