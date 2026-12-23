export interface GiftRuleConfig {
  singleBagThreshold: number;
  giftProductSku: string;
  allowMultipleGifts: boolean;
}

export interface ShippingConfig {
  flatFeeVnd: number;
  isSampleFee: boolean;
}

export interface PaymentMethodsConfig {
  enableCod: boolean;
  enableVietQr: boolean;
}

export interface VietQrConfig {
  bankBin: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  imageBaseUrl: string;
  template: string;
}

export interface PayOsConfig {
  enabled: boolean;
  clientId: string;
  apiKey: string;
  checksumKey: string;
  baseUrl: string;
  returnUrl: string;
  cancelUrl: string;
}

export interface NhanhVnConfig {
  enabled: boolean;
  appId: string;
  businessId: string;
  accessToken: string;
  secretKey: string;
  depotId: string;
  baseUrl: string;
  apiVersion: string;
  useSandboxSimulation: boolean;
  defaultReconciliationSource: 'None' | 'NhanhVn' | 'DirectCarrier';
}

export interface MetaCapiConfig {
  pixelId: string;
  accessToken: string;
  testEventCode: string;
  graphVersion: string;
}

export interface AdminAuthConfig {
  cookieName: string;
  sessionHours: number;
  sessionSecret: string;
  seedUsername?: string;
  seedDisplayName?: string;
  seedPassword?: string;
}

export interface StoreRuntimeConfig {
  environment: string;
  giftRule: GiftRuleConfig;
  shipping: ShippingConfig;
  payments: PaymentMethodsConfig;
  vietQr: VietQrConfig;
  payOs: PayOsConfig;
  nhanhVn: NhanhVnConfig;
  meta: MetaCapiConfig;
}

export interface AdminRuntimeConfig {
  environment: string;
  adminAuth: AdminAuthConfig;
  nhanhVn: NhanhVnConfig;
}

export interface AdminSessionPrincipal {
  id: string;
  username: string;
  displayName: string;
  role: string;
}
