import type {
  CodReconciliationStatus,
  OrderItemLineType,
  OrderOperationalStatus,
  PaymentMethod,
  PaymentStatus,
  ProductSaleStatus,
  ProductType,
  ShipmentDeliveryStatus,
  UsageNeed,
} from './enums.ts';
import type {
  InfoPageSectionData,
  ProductDetailTabDto,
  ProductSuitableItemDto,
  StorefrontContentDocument,
  WholesaleGroupData,
} from './cmsAndWholesaleDtos.ts';

export interface HealthCheckResponse {
  status: string;
  service?: string;
  database?: string;
  utcNow: string;
}

export interface ProductImageDto {
  imageUrl: string;
  altText: string;
  sortOrder: number;
  isPrimary: boolean;
}

export interface ComboComponentDto {
  sku: string;
  slug: string;
  name: string;
  type: ProductType;
  dimensionsLabel: string | null;
  quantity: number;
  sortOrder?: number;
  stockQuantity?: number;
}

export interface ProductSummaryDto {
  id: string;
  sku: string;
  slug: string;
  name: string;
  type: ProductType;
  usageNeeds: UsageNeed[];
  dimensionsLabel: string | null;
  shortDescription: string | null;
  priceVnd: number | null;
  isSamplePrice: boolean;
  saleStatus: ProductSaleStatus;
  isPurchasable: boolean;
  stockQuantity: number;
  displayOrder: number;
  soldCount: number;
  ratingAverage: number;
  reviewCount: number;
  primaryImage: ProductImageDto | null;
  comboComponents?: ComboComponentDto[];
  suitableItems?: ProductSuitableItemDto[];
}

export interface ProductDetailDto extends ProductSummaryDto {
  description: string | null;
  usageGuide: string | null;
  warrantyInfo: string | null;
  images: ProductImageDto[];
  comboComponents: ComboComponentDto[];
  relatedProducts?: ProductSummaryDto[];
  detailTabs?: ProductDetailTabDto[];
}

export interface ProductListResponse {
  items: ProductSummaryDto[];
  totalCount: number;
}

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
  lineType: OrderItemLineType;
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

export interface OrderLineItemDto {
  sku: string;
  productSlug?: string | null;
  productName: string;
  unitPriceVnd: number;
  quantity: number;
  lineType: OrderItemLineType;
  lineTotalVnd: number;
}

export interface OrderStatusHistoryDto {
  status: OrderOperationalStatus;
  recordedAtUtc: string;
  updatedBySource: string;
  note: string | null;
}

export interface PublicShipmentDto {
  carrierName: string;
  trackingNumber: string;
  createdAtUtc: string;
  updatedAtUtc?: string;
  deliveryStatus?: ShipmentDeliveryStatus;
  carrierStatusCode?: string | null;
  carrierStatusLabel?: string | null;
  carrierUpdatedAtUtc?: string | null;
  codAmountVnd?: number;
  codReconciliationStatus?: CodReconciliationStatus;
  returnFeeVnd?: number;
  isActive?: boolean;
}

export interface OrderLookupRequest {
  publicOrderCode: string;
  recipientPhone: string;
}

export interface OrderLookupResponse {
  publicOrderCode: string;
  recipientName: string;
  shippingAddressSummary: string;
  paymentMethod: PaymentMethod;
  operationalStatus: OrderOperationalStatus;
  paymentStatus: PaymentStatus;
  subtotalVnd: number;
  shippingFeeVnd: number;
  totalVnd: number;
  createdAtUtc: string;
  items: OrderLineItemDto[];
  statusHistory: OrderStatusHistoryDto[];
  shipments: PublicShipmentDto[];
  vietQr?: VietQrInstructionDto | null;
  paidAmountVnd?: number;
  packageWeightGrams?: number | null;
  packageLengthCm?: number | null;
  packageWidthCm?: number | null;
  packageHeightCm?: number | null;
}

export interface PublicStorefrontContentResponse {
  content: StorefrontContentDocument;
  updatedAtUtc: string;
}

export interface PublicInfoPageSummaryDto {
  slug: string;
  navLabel: string;
  title: string;
  eyebrow: string;
  lead: string;
  sortOrder: number;
}

export interface PublicInfoPageDetailDto extends PublicInfoPageSummaryDto {
  approvalNotice: string | null;
  sections: InfoPageSectionData[];
  updatedAtUtc: string;
}

export interface PublicWholesaleTierDto {
  tierKey: string;
  label: string;
  rangeLabel: string;
  description: string;
  minQuantity: number;
  shippingFeeVnd: number;
  isFreeShipping: boolean;
  noticeReached: string | null;
  sortOrder: number;
}

export interface PublicWholesaleProductDto {
  sku: string;
  groupId: string;
  name: string;
  unit: string;
  imageUrl: string;
  defaultPriceVnd: number;
  tierPrices: Record<string, number>;
  sortOrder: number;
}

export interface PublicWholesaleSettingsDto {
  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  catalogHeading: string;
  catalogSubtitle: string;
  priceColumnLabel: string;
  cartEyebrow: string;
  cartTitle: string;
  shippingFeeLabel: string;
  totalSubLabel: string;
  footnote: string;
  checkoutEyebrow: string;
  checkoutNotice: string;
  paymentBadges: string[];
  groups: WholesaleGroupData[];
}

export interface WholesaleConfigResponse {
  settings: PublicWholesaleSettingsDto;
  tiers: PublicWholesaleTierDto[];
  products: PublicWholesaleProductDto[];
  updatedAtUtc: string;
}

export interface CreateWholesaleSampleOrderRequest {
  key: string;
  shop: string;
  phone: string;
  address: string;
  note?: string | null;
  method: 'COD' | 'VietQR';
  total: number;
  items: Array<{ sku: string; quantity: number; price: number }>;
}

export interface CreateWholesaleSampleOrderResponse {
  code: string;
  total: number;
  method: string;
}

export interface PayOsWebhookAckResponse {
  success: boolean;
  message: string;
  publicOrderCode?: string | null;
  paymentStatus?: PaymentStatus | null;
  paidAmountVnd?: number | null;
  codAmountToSendVnd?: number | null;
}

export interface NhanhWebhookAckResponse {
  success: boolean;
  message: string;
  publicOrderCode?: string | null;
  trackingNumber?: string | null;
  deliveryStatus?: ShipmentDeliveryStatus | null;
  operationalStatus?: OrderOperationalStatus | null;
  paymentStatus?: PaymentStatus | null;
  codReconciliationStatus?: CodReconciliationStatus | null;
}

export interface ProductReviewDto {
  id: string;
  productId: string;
  reviewerName: string;
  rating: number;
  variantLabel: string | null;
  comment: string;
  images: string[];
  isVerifiedPurchase: boolean;
  helpfulCount: number;
  shopReply: string | null;
  shopRepliedAtUtc: string | null;
  createdAtUtc: string;
}

export interface ProductReviewRatingCountsDto {
  1: number;
  2: number;
  3: number;
  4: number;
  5: number;
}

export interface ProductReviewSummaryDto {
  averageRating: number;
  totalCount: number;
  ratingCounts: ProductReviewRatingCountsDto;
  withCommentCount: number;
  withImagesCount: number;
}

export interface ProductReviewListResponse {
  summary: ProductReviewSummaryDto;
  items: ProductReviewDto[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

export interface CreateProductReviewRequest {
  reviewerName: string;
  rating: number;
  comment?: string | null;
  variantLabel?: string | null;
  images?: string[];
  publicOrderCode?: string | null;
  recipientPhone?: string | null;
}

export interface CreateProductReviewResponse {
  review: ProductReviewDto;
  isPendingModeration: boolean;
  message: string;
}

export interface MarkReviewHelpfulResponse {
  id: string;
  helpfulCount: number;
}

export interface PublicReviewUploadResponse {
  imageUrl: string;
  fileName: string;
  folder: string;
}
