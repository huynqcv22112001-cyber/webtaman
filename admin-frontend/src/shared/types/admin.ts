import type {
  InventoryMovementType,
  OrderOperationalStatus,
  PaymentMethod,
  PaymentStatus,
  ProductReviewStatus,
  ProductSaleStatus,
  ProductType,
  StockState,
} from '@taman/core/contracts';

export type {
  AddProductImageByUrlRequest,
  AdjustInventoryRequest,
  AdminComboComponentDto,
  AdminComboComponentStockDto,
  AdminComboInventoryItemDto,
  AdminDashboardSummaryDto,
  AdminInfoPageDto,
  AdminInfoPageListResponse,
  AdminInventoryItemDto,
  AdminInventoryListResponse,
  AdminInventoryMovementDto,
  AdminInventoryMovementListResponse,
  AdminInventoryReceiptResponse,
  AdminInventorySummaryDto,
  AdminLoginRequest,
  AdminMediaUploadResponse,
  AdminOrderDetailDto,
  AdminOrderListResponse,
  AdminOrderSummaryDto,
  AdminProductDetailDto,
  AdminProductImageDto,
  AdminProductListResponse,
  AdminProductReviewDto,
  AdminProductReviewListResponse,
  AdminProductReviewStatusCountsDto,
  AdminProductSummaryDto,
  AdminProfileDto,
  AdminReportsOverviewDto,
  AdminShipmentDto as ShipmentDto,
  AdminStorefrontContentDto,
  AdminTopSkuReportItemDto,
  AdminWholesaleOrderDto,
  AdminWholesaleOrderListResponse,
  AdminWholesaleOverviewDto,
  AdminWholesaleProductDto,
  AdminWholesaleSettingsDto,
  AdminWholesaleTierDto,
  CodReconciliationStatus,
  ConfirmOrderPackageRequest,
  ConfirmOrderPaymentRequest,
  CreateAdminProductReviewRequest,
  CreateInventoryReceiptRequest,
  CreateNhanhWaybillRequest,
  CreateNhanhWaybillResponse,
  CustomerReviewContent,
  FooterLinkContent,
  HomeAccessorySectionContent,
  HomeComboSectionContent,
  HomeHeroContent,
  HomeNeedChipContent,
  HomePageContent,
  HomeReviewsSectionContent,
  HomeSingleBagSectionContent,
  HomeUsageGuideSectionContent,
  HomeUsageGuideStepContent,
  HomeWarrantyContent,
  InfoPageSectionData,
  InventoryMovementType,
  NavLinkContent,
  OrderItemLineType,
  OrderLineItemDto,
  OrderOperationalStatus,
  OrderStatusHistoryDto,
  PaymentMethod,
  PaymentStatus,
  ProductDetailConfigContent,
  ProductDetailTabDto,
  ProductReviewStatus,
  ProductSaleStatus,
  ProductSuitableItemDto,
  ProductType,
  ReconciliationSource,
  ReorderProductsRequest,
  ReplyAdminProductReviewRequest,
  ShipmentDeliveryStatus,
  ShippingAddressInput,
  ShowcaseAnnotationContent,
  ShowcaseAnnotationPosition,
  ShowcaseEditorialContent,
  ShowcaseFeaturedItemContent,
  ShowcaseMetricContent,
  ShowcasePageContent,
  SiteMetaContent,
  StockState,
  StorefrontContentDocument,
  UpdateAdminProductReviewRequest,
  UpdateCodReconciliationRequest,
  UpdateOrderStatusRequest,
  UpdateProductImageRequest,
  UpdateWholesaleSettingsRequest,
  UpsertAdminProductRequest,
  UpsertComboComponentRequest,
  UpsertInfoPageRequest,
  UpsertShipmentRequest,
  UpsertWholesaleProductRequest,
  UpsertWholesaleTierRequest,
  UsageNeed,
  WaybillLabelDto,
  WholesaleGroupData,
} from '@taman/core/contracts';

/**
 * RFC 7807 ProblemDetails returned by Admin API on 4xx / 5xx responses.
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

export interface ProductDisplayOrderItem {
  id: string;
  displayOrder: number;
}

export interface InventoryReceiptLineRequest {
  productId: string;
  quantity: number;
  lowStockThreshold?: number | null;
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

export interface AdminReviewsQuery {
  productId?: string;
  status?: ProductReviewStatus | 'all';
  rating?: number;
  search?: string;
  page?: number;
  pageSize?: number;
}
