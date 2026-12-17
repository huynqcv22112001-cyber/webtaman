import type {
  OrderOperationalStatus,
  PaymentStatus,
} from './order';

export type PaymentMethod = 'Cod' | 'VietQr';

export interface ShippingAddressInput {
  provinceCode: string;
  provinceName: string;
  districtCode: string;
  districtName: string;
  wardCode: string;
  wardName: string;
  streetAddress: string;
}

export interface QuoteItemInput {
  sku: string;
  quantity: number;
}

export interface CheckoutQuoteRequest {
  items: QuoteItemInput[];
  shippingAddress?: Partial<ShippingAddressInput> | null;
}

export interface QuoteLineItemDto {
  sku: string;
  productName: string;
  unitPriceVnd: number;
  quantity: number;
  lineType: 'Purchase' | 'Gift';
  lineTotalVnd: number;
  isSamplePrice: boolean;
  availableStock?: number;
}

export interface PaymentMethodInfoDto {
  method: PaymentMethod;
  label: string;
  description: string;
  isEnabled: boolean;
}

export interface CheckoutQuoteResponse {
  purchaseLines: QuoteLineItemDto[];
  giftLines: QuoteLineItemDto[];
  qualifyingSingleBagCount: number;
  giftThresholdSingleBags: number;
  subtotalVnd: number;
  shippingFeeVnd: number | null;
  totalVnd: number | null;
  isShippingFeeSample: boolean;
  availablePaymentMethods: PaymentMethodInfoDto[];
}

export interface CreateOrderRequest {
  idempotencyKey: string;
  items: QuoteItemInput[];
  recipientName: string;
  recipientPhone: string;
  shippingAddress: ShippingAddressInput;
  note?: string | null;
  paymentMethod: PaymentMethod;
  confirmedTotalVnd: number;
  campaign?: Record<string, string>;
  browserMatch?: { sourceUrl: string; fbp?: string; fbc?: string };
}

export interface VietQrInstructionDto {
  bankBin: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  amountVnd: number;
  transferContent: string;
  qrImageUrl: string | null;
  isConfigured: boolean;
  payOsOrderCode?: number | null;
  payOsCheckoutUrl?: string | null;
  payOsQrCode?: string | null;
}

export interface CreateOrderResponse {
  publicOrderCode: string;
  paymentMethod: PaymentMethod;
  operationalStatus: OrderOperationalStatus;
  paymentStatus: PaymentStatus;
  subtotalVnd: number;
  shippingFeeVnd: number;
  totalVnd: number;
  purchaseLines: QuoteLineItemDto[];
  giftLines: QuoteLineItemDto[];
  vietQr: VietQrInstructionDto | null;
  createdAtUtc: string;
  isIdempotentReplay: boolean;
  purchaseEventId?: string;
}
