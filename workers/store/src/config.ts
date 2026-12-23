import type { StoreRuntimeConfig, StoreWorkerEnv } from '@taman/core';

function parseBooleanEnv(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === null) {
    return fallback;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') {
    return true;
  }
  if (normalized === 'false' || normalized === '0' || normalized === 'no') {
    return false;
  }
  return fallback;
}

function parseNonNegativeIntEnv(value: string | undefined, fallback: number): number {
  if (value === undefined || value === null) {
    return fallback;
  }
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    return fallback;
  }
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

function readTrimmedString(value: string | undefined, fallback = ''): string {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : fallback;
}

export function parseStoreRuntimeConfig(env: StoreWorkerEnv): StoreRuntimeConfig {
  return {
    environment: readTrimmedString(env.ENVIRONMENT, 'production'),
    giftRule: {
      singleBagThreshold: parseNonNegativeIntEnv(env.STORE_GIFT_SINGLE_BAG_THRESHOLD, 6),
      giftProductSku: readTrimmedString(env.STORE_GIFT_PRODUCT_SKU, 'PUMP-HAND'),
      allowMultipleGifts: parseBooleanEnv(env.STORE_GIFT_ALLOW_MULTIPLE, false),
    },
    shipping: {
      flatFeeVnd: parseNonNegativeIntEnv(env.STORE_SHIPPING_FLAT_FEE_VND, 30_000),
      isSampleFee: parseBooleanEnv(env.STORE_SHIPPING_IS_SAMPLE_FEE, true),
    },
    payments: {
      enableCod: parseBooleanEnv(env.STORE_PAYMENTS_ENABLE_COD, true),
      enableVietQr: parseBooleanEnv(env.STORE_PAYMENTS_ENABLE_VIETQR, true),
    },
    vietQr: {
      bankBin: readTrimmedString(env.VIETQR_BANK_BIN),
      bankName: readTrimmedString(env.VIETQR_BANK_NAME),
      accountNumber: readTrimmedString(env.VIETQR_ACCOUNT_NUMBER),
      accountName: readTrimmedString(env.VIETQR_ACCOUNT_NAME),
      imageBaseUrl: readTrimmedString(env.VIETQR_IMAGE_BASE_URL, 'https://img.vietqr.io/image'),
      template: readTrimmedString(env.VIETQR_TEMPLATE, 'compact2'),
    },
    payOs: {
      enabled: parseBooleanEnv(env.PAYOS_ENABLED, false),
      clientId: readTrimmedString(env.PAYOS_CLIENT_ID),
      apiKey: readTrimmedString(env.PAYOS_API_KEY),
      checksumKey: readTrimmedString(env.PAYOS_CHECKSUM_KEY),
      baseUrl: readTrimmedString(env.PAYOS_BASE_URL, 'https://api-merchant.payos.vn'),
      returnUrl: readTrimmedString(env.PAYOS_RETURN_URL, 'https://baobitaman.asia/tra-cuu-don'),
      cancelUrl: readTrimmedString(env.PAYOS_CANCEL_URL, 'https://baobitaman.asia/tra-cuu-don'),
    },
    nhanhVn: {
      enabled: parseBooleanEnv(env.NHANH_ENABLED, true),
      appId: readTrimmedString(env.NHANH_APP_ID),
      businessId: readTrimmedString(env.NHANH_BUSINESS_ID),
      accessToken: readTrimmedString(env.NHANH_ACCESS_TOKEN),
      secretKey: readTrimmedString(env.NHANH_SECRET_KEY),
      depotId: readTrimmedString(env.NHANH_DEPOT_ID),
      baseUrl: readTrimmedString(env.NHANH_BASE_URL, 'https://open.nhanh.vn'),
      apiVersion: readTrimmedString(env.NHANH_API_VERSION, '2.0'),
      useSandboxSimulation: parseBooleanEnv(env.NHANH_USE_SANDBOX_SIMULATION, true),
      defaultReconciliationSource: 'NhanhVn',
    },
    meta: {
      pixelId: readTrimmedString(env.META_PIXEL_ID),
      accessToken: readTrimmedString(env.META_CAPI_ACCESS_TOKEN),
      testEventCode: readTrimmedString(env.META_TEST_EVENT_CODE),
      graphVersion: readTrimmedString(env.META_GRAPH_VERSION, 'v25.0'),
    },
  };
}
