export type ProductType = 'Combo' | 'SingleBag' | 'Pump' | 'Accessory';

export type UsageNeed = string;

export type ProductSaleStatus =
  | 'Available'
  | 'OutOfStock'
  | 'PendingPrice'
  | 'Discontinued';

export type PaymentMethod = 'Cod' | 'VietQr';

export type OrderOperationalStatus =
  | 'New'
  | 'Confirmed'
  | 'Packing'
  | 'HandedToCarrier'
  | 'Completed'
  | 'Cancelled'
  | 'Returned';

export type PaymentStatus =
  | 'PendingCod'
  | 'PendingTransferConfirmation'
  | 'Paid'
  | 'CodCollectedPendingReconciliation';

export type ShipmentDeliveryStatus =
  | 'WaybillCreated'
  | 'PickedUp'
  | 'InTransit'
  | 'OutForDelivery'
  | 'Delivered'
  | 'DeliveryFailed'
  | 'Returning'
  | 'Returned'
  | 'Cancelled';

export type CodReconciliationStatus =
  | 'NotApplicable'
  | 'PendingCollection'
  | 'CollectedByCarrier'
  | 'PendingReconciliation'
  | 'Settled'
  | 'ReturnIncurred';

export type ReconciliationSource = 'None' | 'NhanhVn' | 'DirectCarrier';

export type OrderItemLineType = 'Purchase' | 'Gift';

export type InventoryMovementType =
  | 'InitialSeed'
  | 'Import'
  | 'Export'
  | 'Adjustment'
  | 'OrderDeduction'
  | 'OrderCancellationRestore';

export type StockState = 'InStock' | 'LowStock' | 'OutOfStock';

/**
 * RFC 7807 ProblemDetails returned by Store.Admin.Api on 4xx / 5xx responses.
 */
export interface ProblemDetailsResponse {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  errorCode?: string;
  feature?: string;
  traceId?: string;
  errors?: Record<string, string[]>;
  [key: string]: unknown;
}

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

export interface ShippingAddressInput {
  provinceCode: string;
  provinceName: string;
  districtCode: string;
  districtName: string;
  wardCode: string;
  wardName: string;
  streetAddress: string;
}

export interface OrderLineItemDto {
  sku: string;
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

export interface ShipmentDto {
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
  shipments: ShipmentDto[];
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
  shipment: ShipmentDto;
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
  shortDescription?: string | null;
  usageNeeds?: UsageNeed[];
  comboComponents?: AdminComboComponentDto[] | null;
}

export interface ProductDisplayOrderItem {
  id: string;
  displayOrder: number;
}

export interface ReorderProductsRequest {
  items: ProductDisplayOrderItem[];
}

export interface AdminProductImageDto {
  id: string;
  imageUrl: string;
  altText: string;
  sortOrder: number;
  isPrimary: boolean;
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

export interface ProductSuitableItemDto {
  icon: string;
  label: string;
}

export interface ProductDetailTabDto {
  id: string;
  title: string;
  content: string;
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
  suitableItems?: ProductSuitableItemDto[];
  detailTabs?: ProductDetailTabDto[];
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

export interface InventoryReceiptLineRequest {
  productId: string;
  quantity: number;
  lowStockThreshold?: number | null;
}

export interface CreateInventoryReceiptRequest {
  lines: InventoryReceiptLineRequest[];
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

export interface AdjustInventoryRequest {
  mode: 'Import' | 'Export' | 'Adjustment';
  quantity: number;
  lowStockThreshold?: number | null;
  autoSyncSaleStatus?: boolean;
  referenceCode?: string | null;
  note?: string | null;
}

export interface AdminInventoryQuery {
  type?: ProductType | '';
  stockState?: StockState | '';
  search?: string;
}

export interface AdminInventoryMovementsQuery {
  productId?: string;
  movementType?: InventoryMovementType | '';
  search?: string;
  page?: number;
  pageSize?: number;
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

export interface AdminOrdersQuery {
  status?: OrderOperationalStatus | '';
  paymentStatus?: PaymentStatus | '';
  paymentMethod?: PaymentMethod | '';
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface AdminProductsQuery {
  type?: ProductType | '';
  saleStatus?: ProductSaleStatus | '';
  search?: string;
}

export interface AdminReportsQuery {
  fromUtc?: string;
  toUtc?: string;
}

// ---------------------------------------------------------------------------
// Storefront CMS, Info/Guide Pages & Wholesale Config
// ---------------------------------------------------------------------------

export interface NavLinkContent {
  label: string;
  to: string;
  isHome?: boolean;
  isHashAnchor?: boolean;
}

export interface FooterLinkContent {
  label: string;
  to: string;
}

export interface SiteMetaContent {
  brandName: string;
  headerLogoUrl: string;
  footerDescription: string;
  footerCopyright: string;
  zaloOaUrl: string;
  deliveryEstimate: string;
  headerNavLinks: NavLinkContent[];
  footerLinks: FooterLinkContent[];
}

export interface HomeHeroContent {
  eyebrow: string;
  titleLines: string[];
  leadLines: string[];
  backgroundImageUrl: string;
  primaryCtaLabel: string;
  primaryCtaHref: string;
  secondaryCtaLabel: string;
  secondaryCtaHref: string;
}

export interface HomeWarrantyContent {
  title: string;
  description: string;
}

export interface HomeComboSectionContent {
  titleTemplate: string;
  subtitle: string;
}

export interface HomeNeedChipContent {
  id: string;
  title: string;
  sizeSummary: string;
}

export interface HomeSingleBagSectionContent {
  title: string;
  needFilterLabel: string;
  needChips: HomeNeedChipContent[];
  giftThresholdSingleBags: number;
  giftProductSku: string;
  giftProgressPendingTemplate: string;
  giftProgressReachedText: string;
}

export interface HomeAccessorySectionContent {
  title: string;
}

export interface HomeUsageGuideStepContent {
  stepNumber: number;
  title: string;
  description: string;
  imageUrl: string;
  imageAlt: string;
}

export interface HomeUsageGuideSectionContent {
  title: string;
  steps: HomeUsageGuideStepContent[];
}

export interface CustomerReviewContent {
  id: string;
  customer: string;
  product: string;
  text: string;
  imageUrl: string;
  isPublished: boolean;
}

export interface HomeReviewsSectionContent {
  title: string;
  emptyText: string;
  reviews: CustomerReviewContent[];
}

export interface HomePageContent {
  hero: HomeHeroContent;
  warranty: HomeWarrantyContent;
  comboSection: HomeComboSectionContent;
  singleBagSection: HomeSingleBagSectionContent;
  accessorySection: HomeAccessorySectionContent;
  usageGuideSection: HomeUsageGuideSectionContent;
  reviewsSection: HomeReviewsSectionContent;
}

export interface ProductDetailConfigContent {
  suitableTabLabel: string;
  usageTabLabel: string;
  warrantyTabLabel: string;
  singleBagPromoTemplate: string;
  defaultUsageGuide: string;
  defaultWarrantyInfo: string;
  warrantyPolicyLinkLabel: string;
  warrantyPolicyLinkTo: string;
}

export interface ShowcaseAnnotationContent {
  id: string;
  label: string;
  position: 'leftTop' | 'leftBottom' | 'rightTop' | 'rightMid' | 'rightBottom';
  delayMs: number;
}

export interface ShowcaseFeaturedItemContent {
  sku: string;
  slug: string;
  displayTitle: string;
  subtitle: string;
  dimensionsLabel: string;
  imageUrl: string;
  imageAlt: string;
  glowColor: string;
  titleColor: string;
  scaleFactor: number;
}

export interface ShowcaseMetricContent {
  value: string;
  label: string;
}

export interface ShowcaseEditorialContent {
  eyebrow: string;
  heading: string;
  body: string;
  backgroundImageUrl: string;
  metrics: ShowcaseMetricContent[];
  primaryCtaLabel: string;
  primaryCtaTo: string;
  secondaryCtaLabel: string;
  secondaryCtaTo: string;
}

export interface ShowcasePageContent {
  heroTitle: string;
  heroSubtitle: string;
  heroImageUrl: string;
  heroImageAlt: string;
  heroCtaLabel: string;
  heroAnnotations: ShowcaseAnnotationContent[];
  carouselEyebrow: string;
  carouselSubheading: string;
  featuredItems: ShowcaseFeaturedItemContent[];
  editorial: ShowcaseEditorialContent;
}

export interface StorefrontContentDocument {
  siteMeta: SiteMetaContent;
  home: HomePageContent;
  productDetail: ProductDetailConfigContent;
  showcase: ShowcasePageContent;
}

export interface AdminStorefrontContentDto {
  content: StorefrontContentDocument;
  updatedAtUtc: string;
}

export interface InfoPageSectionData {
  id: string;
  heading: string;
  summary: string;
  outlinePoints: string[];
  pendingMerchantCopy: boolean;
  badgeLabel?: string | null;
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

export interface WholesaleGroupData {
  id: string;
  label: string;
  title: string;
  sortOrder: number;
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
