import type {
  CodReconciliationStatus,
  InventoryMovementType,
  OrderOperationalStatus,
  PaymentMethod,
  PaymentStatus,
  ProductReviewStatus,
  ProductSaleStatus,
  ProductType,
  ReconciliationSource,
  ShipmentDeliveryStatus,
  StockState,
  UsageNeed,
} from './enums.ts';
import type {
  InfoPageSectionData,
  ProductDetailTabDto,
  ProductSuitableItemDto,
  StorefrontContentDocument,
  WholesaleGroupData,
} from './cmsAndWholesaleDtos.ts';
import type {
  OrderLineItemDto,
  OrderStatusHistoryDto,
  ShippingAddressInput,
} from './storefrontDtos.ts';

export interface AdminLoginRequest {
  username: string;
  password: string;
}

export interface AdminProfileDto {
  id: string;
  username: string;
  displayName: string;
  role: string;
  lastLoginAtUtc: string | null;
}

export interface AdminDashboardSummaryDto {
  newOrdersCount: number;
  pendingTransferCount: number;
  packingOrdersCount: number;
  outOfStockProductsCount: number;
  pendingPriceProductsCount: number;
  todayRevenueVnd: number;
  monthRevenueVnd: number;
  lowStockProductsCount?: number;
  totalStockUnits?: number;
}

export interface AdminDailyRevenueChannelDto {
  paymentMethod: PaymentMethod;
  ordersCount: number;
  paidOrdersCount: number;
  pendingOrdersCount: number;
  revenueVnd: number;
  paidRevenueVnd: number;
}

export interface AdminTodayRevenueSummaryDto {
  dateLabel: string;
  fromUtc: string;
  toUtc: string;
  totalOrdersCount: number;
  validOrdersCount: number;
  pendingOrdersCount: number;
  handedToCarrierCount: number;
  completedOrdersCount: number;
  cancelledOrdersCount: number;
  grossRevenueVnd: number;
  subtotalRevenueVnd: number;
  shippingFeeRevenueVnd: number;
  paidRevenueVnd: number;
  unpaidRevenueVnd: number;
  cancelledValueVnd: number;
  averageOrderValueVnd: number;
  totalItemsSold: number;
  paymentBreakdown: AdminDailyRevenueChannelDto[];
}

export interface AdminTodayOrderItemDto {
  id: string;
  publicOrderCode: string;
  recipientName: string;
  recipientPhone: string;
  paymentMethod: PaymentMethod;
  operationalStatus: OrderOperationalStatus;
  paymentStatus: PaymentStatus;
  subtotalVnd: number;
  shippingFeeVnd: number;
  totalVnd: number;
  itemsCount: number;
  itemsPreview: string;
  trackingNumber: string | null;
  createdAtUtc: string;
}

export interface AdminTopTodayItemDto {
  rank: number;
  productId: string | null;
  sku: string;
  productName: string;
  type: ProductType | null;
  dimensionsLabel: string | null;
  primaryImageUrl: string | null;
  quantitySold: number;
  ordersCount: number;
  revenueVnd: number;
  revenueSharePercent: number;
  currentStockQuantity: number | null;
  lowStockThreshold: number | null;
  saleStatus: ProductSaleStatus | null;
}

export interface AdminStockAlertItemDto {
  productId: string;
  sku: string;
  slug: string;
  name: string;
  type: ProductType;
  dimensionsLabel: string | null;
  primaryImageUrl: string | null;
  priceVnd: number | null;
  isSamplePrice: boolean;
  saleStatus: ProductSaleStatus;
  isPurchasable: boolean;
  stockQuantity: number;
  lowStockThreshold: number;
  soldToday: number;
  soldLast7Days: number;
  estimatedStockValueVnd: number;
  alertGroup: string;
  alertType: string;
  recommendedAction: string;
  suggestedRestockQuantity: number;
  reason: string;
  updatedAtUtc: string;
}

export interface AdminStockAlertsSummaryDto {
  outOfStockCount: number;
  lowStockCount: number;
  shortageCount: number;
  overstockCount: number;
  overstockUnits: number;
  overstockValueVnd: number;
  totalAttentionCount: number;
  items: AdminStockAlertItemDto[];
}

export interface AdminDailyOperationsDto {
  revenue: AdminTodayRevenueSummaryDto;
  todayOrders: AdminTodayOrderItemDto[];
  topItemsToday: AdminTopTodayItemDto[];
  stockAlerts: AdminStockAlertsSummaryDto;
}

export interface QuickUpdateProductPricingStatusRequest {
  priceVnd: number | null;
  isSamplePrice: boolean;
  saleStatus: ProductSaleStatus;
}

export interface AdminOrderSummaryDto {
  id: string;
  publicOrderCode: string;
  recipientName: string;
  recipientPhone: string;
  paymentMethod: PaymentMethod;
  operationalStatus: OrderOperationalStatus;
  paymentStatus: PaymentStatus;
  totalVnd: number;
  trackingNumber: string | null;
  createdAtUtc: string;
  deliveryStatus?: ShipmentDeliveryStatus | null;
  codReconciliationStatus?: CodReconciliationStatus | null;
}

export interface AdminOrderListResponse {
  items: AdminOrderSummaryDto[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface AdminShipmentDto {
  id?: string;
  carrierName: string;
  trackingNumber: string;
  createdAtUtc: string;
  carrierId?: number | null;
  carrierServiceName?: string | null;
  nhanhOrderId?: string | null;
  externalOrderId?: string | null;
  isActive?: boolean;
  weightGrams?: number;
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  codAmountVnd?: number;
  deliveryStatus?: ShipmentDeliveryStatus;
  carrierStatusCode?: string | null;
  carrierStatusLabel?: string | null;
  carrierUpdatedAtUtc?: string | null;
  codCollectedAmountVnd?: number;
  carrierShippingFeeVnd?: number;
  carrierCodFeeVnd?: number;
  returnFeeVnd?: number;
  netCodReceivableVnd?: number;
  codReconciliationStatus?: CodReconciliationStatus;
  reconciliationSource?: ReconciliationSource;
  bankStatementReference?: string | null;
  reconciliationNote?: string | null;
  codCollectedAtUtc?: string | null;
  reconciledAtUtc?: string | null;
  settledAtUtc?: string | null;
  labelPrintUrl?: string | null;
}

export interface AdminOrderDetailDto {
  id: string;
  publicOrderCode: string;
  recipientName: string;
  recipientPhone: string;
  shippingAddress: ShippingAddressInput;
  note: string | null;
  paymentMethod: PaymentMethod;
  operationalStatus: OrderOperationalStatus;
  paymentStatus: PaymentStatus;
  subtotalVnd: number;
  shippingFeeVnd: number;
  totalVnd: number;
  createdAtUtc: string;
  updatedAtUtc: string;
  items: OrderLineItemDto[];
  statusHistory: OrderStatusHistoryDto[];
  shipments: AdminShipmentDto[];
  paidAmountVnd?: number;
  codRemainingVnd?: number;
  payOsOrderCode?: number | null;
  payOsCheckoutUrl?: string | null;
  paymentConfirmedAtUtc?: string | null;
  paymentTransactionReference?: string | null;
  packageWeightGrams?: number | null;
  packageLengthCm?: number | null;
  packageWidthCm?: number | null;
  packageHeightCm?: number | null;
  packageConfirmedAtUtc?: string | null;
}

export interface UpdateOrderStatusRequest {
  nextStatus: OrderOperationalStatus;
  note?: string | null;
}

export interface ConfirmOrderPaymentRequest {
  nextPaymentStatus: PaymentStatus;
  note?: string | null;
}

export interface UpsertShipmentRequest {
  carrierName: string;
  trackingNumber: string;
}

export interface ConfirmOrderPackageRequest {
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  note?: string | null;
}

export interface CreateNhanhWaybillRequest {
  carrierName: string;
  carrierId?: number | null;
  carrierServiceId?: number | null;
  carrierServiceName?: string | null;
  weightGrams?: number | null;
  lengthCm?: number | null;
  widthCm?: number | null;
  heightCm?: number | null;
  reconciliationSource?: ReconciliationSource | null;
  idempotencyKey?: string | null;
  note?: string | null;
}

export interface WaybillLabelDto {
  publicOrderCode: string;
  carrierName: string;
  carrierCode: string;
  nhanhOrderId: string | null;
  recipientName: string;
  recipientPhone: string;
  fullAddress: string;
  paymentMethod: PaymentMethod;
  codAmountVnd: number;
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  note: string | null;
  labelPrintUrl: string | null;
  createdAtUtc: string;
  items: OrderLineItemDto[];
}

export interface CreateNhanhWaybillResponse {
  order: AdminOrderDetailDto;
  shipment: AdminShipmentDto;
  label: WaybillLabelDto;
  isIdempotentReplay: boolean;
  recoveredFromNhanhLookup: boolean;
  isSimulated: boolean;
}

export interface UpdateCodReconciliationRequest {
  nextStage: CodReconciliationStatus;
  codCollectedAmountVnd?: number | null;
  carrierShippingFeeVnd?: number | null;
  carrierCodFeeVnd?: number | null;
  returnFeeVnd?: number | null;
  reconciliationSource?: ReconciliationSource | null;
  bankStatementReference?: string | null;
  note?: string | null;
}

export interface AdminComboComponentDto {
  sku: string;
  slug: string;
  name: string;
  type: ProductType;
  dimensionsLabel: string | null;
  quantity: number;
  sortOrder: number;
}

export interface AdminProductImageDto {
  id: string;
  imageUrl: string;
  altText: string;
  sortOrder: number;
  isPrimary: boolean;
}

export interface AdminProductSummaryDto {
  id: string;
  sku: string;
  slug: string;
  name: string;
  type: ProductType;
  dimensionsLabel: string | null;
  priceVnd: number | null;
  isSamplePrice: boolean;
  saleStatus: ProductSaleStatus;
  isPurchasable: boolean;
  displayOrder: number;
  updatedAtUtc: string;
  primaryImageUrl?: string | null;
  stockQuantity?: number;
  lowStockThreshold?: number;
  soldCountOffset?: number;
  soldCountReal?: number;
  soldCount?: number;
  ratingAverage?: number;
  reviewCount?: number;
  shortDescription?: string | null;
  usageNeeds?: UsageNeed[];
  comboComponents?: AdminComboComponentDto[] | null;
}

export interface AdminProductDetailDto extends AdminProductSummaryDto {
  usageNeeds: UsageNeed[];
  shortDescription: string | null;
  description: string | null;
  usageGuide: string | null;
  warrantyInfo: string | null;
  images?: AdminProductImageDto[];
  comboComponents?: AdminComboComponentDto[];
  suitableItems?: ProductSuitableItemDto[];
  detailTabs?: ProductDetailTabDto[];
}

export interface AdminProductListResponse {
  items: AdminProductSummaryDto[];
  totalCount: number;
}

export interface UpsertComboComponentRequest {
  componentSku: string;
  quantity: number;
}

export interface UpsertAdminProductRequest {
  sku: string;
  slug: string;
  name: string;
  type: ProductType;
  usageNeeds: UsageNeed[];
  dimensionsLabel: string | null;
  shortDescription: string | null;
  description: string | null;
  usageGuide: string | null;
  warrantyInfo: string | null;
  priceVnd: number | null;
  isSamplePrice: boolean;
  saleStatus: ProductSaleStatus;
  displayOrder: number;
  comboComponents?: UpsertComboComponentRequest[];
  stockQuantity?: number | null;
  lowStockThreshold?: number | null;
  soldCountOffset?: number | null;
  suitableItems?: ProductSuitableItemDto[];
  detailTabs?: ProductDetailTabDto[];
}

export interface ReorderProductsRequest {
  items: Array<{ id: string; displayOrder: number }>;
}

export interface AddProductImageByUrlRequest {
  imageUrl: string;
  altText?: string | null;
  isPrimary?: boolean;
}

export interface UpdateProductImageRequest {
  altText?: string | null;
  sortOrder?: number | null;
}

export interface AdminInventorySummaryDto {
  totalSkus: number;
  totalUnitsInStock: number;
  inStockSkusCount: number;
  lowStockSkusCount: number;
  outOfStockSkusCount: number;
  estimatedStockValueVnd: number;
  totalCombosCount?: number;
  availableCombosCount?: number;
  outOfStockCombosCount?: number;
}

export interface AdminInventoryItemDto {
  productId: string;
  sku: string;
  slug: string;
  name: string;
  type: ProductType;
  dimensionsLabel: string | null;
  priceVnd: number | null;
  saleStatus: ProductSaleStatus;
  isPurchasable: boolean;
  stockQuantity: number;
  lowStockThreshold: number;
  stockState: StockState;
  primaryImageUrl: string | null;
  updatedAtUtc: string;
}

export interface AdminComboComponentStockDto {
  componentProductId: string | null;
  componentSku: string;
  componentName: string;
  componentSlug: string;
  componentType: ProductType;
  dimensionsLabel: string | null;
  requiredPerCombo: number;
  componentStockQuantity: number;
  maxCombosFromComponent: number;
  isBottleneck: boolean;
}

export interface AdminComboInventoryItemDto {
  productId: string;
  sku: string;
  slug: string;
  name: string;
  dimensionsLabel: string | null;
  priceVnd: number | null;
  saleStatus: ProductSaleStatus;
  isPurchasable: boolean;
  availableStock: number;
  lowStockThreshold: number;
  stockState: StockState;
  limitingComponentSku: string | null;
  limitingComponentName: string | null;
  limitingComponentProductId: string | null;
  primaryImageUrl: string | null;
  components: AdminComboComponentStockDto[];
  updatedAtUtc: string;
}

export interface AdminInventoryListResponse {
  summary: AdminInventorySummaryDto;
  items: AdminInventoryItemDto[];
  totalCount: number;
  combos?: AdminComboInventoryItemDto[];
}

export interface AdjustInventoryRequest {
  mode: 'Import' | 'Export' | 'Adjustment';
  quantity: number;
  lowStockThreshold?: number | null;
  autoSyncSaleStatus?: boolean;
  referenceCode?: string | null;
  note?: string | null;
}

export interface CreateInventoryReceiptRequest {
  lines: Array<{
    productId: string;
    quantity: number;
    lowStockThreshold?: number | null;
  }>;
  referenceCode?: string | null;
  note?: string | null;
  autoSyncSaleStatus?: boolean;
}

export interface AdminInventoryReceiptResponse {
  referenceCode: string;
  totalLines: number;
  totalUnitsImported: number;
  updatedItems: AdminInventoryItemDto[];
  createdAtUtc: string;
}

export interface AdminInventoryMovementDto {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  movementType: InventoryMovementType;
  quantityDelta: number;
  stockBefore: number;
  stockAfter: number;
  referenceCode: string | null;
  note: string | null;
  createdBySource: string;
  createdAtUtc: string;
}

export interface AdminInventoryMovementListResponse {
  items: AdminInventoryMovementDto[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface AdminTopSkuReportItemDto {
  sku: string;
  productName: string;
  quantitySold: number;
  revenueVnd: number;
}

export interface AdminReportsOverviewDto {
  fromUtc: string;
  toUtc: string;
  totalOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  grossRevenueVnd: number;
  codOrdersCount: number;
  vietQrOrdersCount: number;
  topSkus: AdminTopSkuReportItemDto[];
}

export interface AdminStorefrontContentDto {
  content: StorefrontContentDocument;
  updatedAtUtc: string;
}

export interface AdminInfoPageDto {
  id: string;
  slug: string;
  navLabel: string;
  title: string;
  eyebrow: string;
  lead: string;
  approvalNotice: string | null;
  sections: InfoPageSectionData[];
  sortOrder: number;
  isPublished: boolean;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface AdminInfoPageListResponse {
  items: AdminInfoPageDto[];
  totalCount: number;
}

export interface UpsertInfoPageRequest {
  slug: string;
  navLabel: string;
  title: string;
  eyebrow: string;
  lead: string;
  approvalNotice: string | null;
  sections: InfoPageSectionData[];
  sortOrder: number;
  isPublished: boolean;
}

export interface AdminWholesaleSettingsDto {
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
  updatedAtUtc: string;
}

export type UpdateWholesaleSettingsRequest = Omit<AdminWholesaleSettingsDto, 'updatedAtUtc'>;

export interface AdminWholesaleTierDto {
  id: string;
  tierKey: string;
  label: string;
  rangeLabel: string;
  description: string;
  minQuantity: number;
  shippingFeeVnd: number;
  isFreeShipping: boolean;
  noticeReached: string | null;
  sortOrder: number;
  isActive: boolean;
  updatedAtUtc: string;
}

export interface UpsertWholesaleTierRequest {
  tierKey: string;
  label: string;
  rangeLabel: string | null;
  description: string;
  minQuantity: number;
  shippingFeeVnd: number;
  isFreeShipping: boolean;
  noticeReached: string | null;
  sortOrder: number;
  isActive: boolean;
}

export interface AdminWholesaleProductDto {
  id: string;
  sku: string;
  groupId: string;
  name: string;
  unit: string;
  imageUrl: string;
  defaultPriceVnd: number;
  tierPrices: Record<string, number>;
  sortOrder: number;
  isActive: boolean;
  updatedAtUtc: string;
}

export interface UpsertWholesaleProductRequest {
  sku: string;
  groupId: string;
  name: string;
  unit: string;
  imageUrl: string;
  defaultPriceVnd: number;
  tierPrices: Record<string, number>;
  sortOrder: number;
  isActive: boolean;
}

export interface AdminWholesaleOverviewDto {
  settings: AdminWholesaleSettingsDto;
  tiers: AdminWholesaleTierDto[];
  products: AdminWholesaleProductDto[];
  ordersCount: number;
}

export interface AdminWholesaleOrderDto {
  id: string;
  code: string;
  method: string;
  total: number;
  createdAtUtc: string;
  snapshot: Record<string, unknown>;
}

export interface AdminWholesaleOrderListResponse {
  items: AdminWholesaleOrderDto[];
  totalCount: number;
}

export interface AdminMediaUploadResponse {
  imageUrl: string;
  fileName: string;
  folder: string;
}

export interface AdminProductReviewDto {
  id: string;
  productId: string;
  productSku: string;
  productSlug: string;
  productName: string;
  orderId: string | null;
  orderCodeSnapshot: string | null;
  reviewerName: string;
  reviewerPhone: string | null;
  rating: number;
  variantLabel: string | null;
  comment: string;
  images: string[];
  isVerifiedPurchase: boolean;
  helpfulCount: number;
  status: ProductReviewStatus;
  shopReply: string | null;
  shopRepliedAtUtc: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface AdminProductReviewStatusCountsDto {
  all: number;
  pending: number;
  published: number;
  hidden: number;
}

export interface AdminProductReviewListResponse {
  items: AdminProductReviewDto[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  statusCounts: AdminProductReviewStatusCountsDto;
  averagePublishedRating: number;
}

export interface CreateAdminProductReviewRequest {
  productId: string;
  reviewerName: string;
  reviewerPhone?: string | null;
  rating: number;
  variantLabel?: string | null;
  comment?: string | null;
  images?: string[];
  isVerifiedPurchase?: boolean;
  helpfulCount?: number;
  status?: ProductReviewStatus;
  shopReply?: string | null;
  createdAtUtc?: string | null;
}

export interface UpdateAdminProductReviewRequest {
  status?: ProductReviewStatus;
  reviewerName?: string;
  rating?: number;
  variantLabel?: string | null;
  comment?: string;
  images?: string[];
  isVerifiedPurchase?: boolean;
  helpfulCount?: number;
  shopReply?: string | null;
}

export interface ReplyAdminProductReviewRequest {
  shopReply: string | null;
}
