import type {
  AddProductImageByUrlRequest,
  AdjustInventoryRequest,
  AdminDashboardSummaryDto,
  AdminInfoPageDto,
  AdminInfoPageListResponse,
  AdminInventoryItemDto,
  AdminInventoryListResponse,
  AdminInventoryMovementListResponse,
  AdminInventoryMovementsQuery,
  AdminInventoryQuery,
  AdminInventoryReceiptResponse,
  AdminLoginRequest,
  AdminMediaUploadResponse,
  AdminOrderDetailDto,
  AdminOrderListResponse,
  AdminOrdersQuery,
  AdminProductDetailDto,
  AdminProductImageDto,
  AdminProductListResponse,
  AdminProductReviewDto,
  AdminProductReviewListResponse,
  AdminProductsQuery,
  AdminProductSummaryDto,
  AdminProfileDto,
  AdminReportsOverviewDto,
  AdminReportsQuery,
  AdminReviewsQuery,
  AdminStorefrontContentDto,
  AdminWholesaleOrderListResponse,
  AdminWholesaleOverviewDto,
  AdminWholesaleProductDto,
  AdminWholesaleSettingsDto,
  AdminWholesaleTierDto,
  ConfirmOrderPackageRequest,
  ConfirmOrderPaymentRequest,
  CreateAdminProductReviewRequest,
  CreateInventoryReceiptRequest,
  CreateNhanhWaybillRequest,
  CreateNhanhWaybillResponse,
  ReorderProductsRequest,
  ReplyAdminProductReviewRequest,
  ShipmentDto,
  StorefrontContentDocument,
  UpdateAdminProductReviewRequest,
  UpdateCodReconciliationRequest,
  UpdateOrderStatusRequest,
  UpdateProductImageRequest,
  UpdateWholesaleSettingsRequest,
  UpsertAdminProductRequest,
  UpsertInfoPageRequest,
  UpsertShipmentRequest,
  UpsertWholesaleProductRequest,
  UpsertWholesaleTierRequest,
  WaybillLabelDto,
} from '@/shared/types';
import { buildQueryString } from '@/shared/utils';
import { httpClient, type HttpRequestOptions } from './httpClient';

export const adminApi = {
  // Authentication & Session
  login(payload: AdminLoginRequest, options?: HttpRequestOptions): Promise<AdminProfileDto> {
    return httpClient.post<AdminProfileDto, AdminLoginRequest>(
      '/api/admin/auth/login',
      payload,
      options,
    );
  },

  logout(options?: HttpRequestOptions): Promise<void> {
    return httpClient.post<void>('/api/admin/auth/logout', undefined, options);
  },

  getMe(options?: HttpRequestOptions): Promise<AdminProfileDto> {
    return httpClient.get<AdminProfileDto>('/api/admin/auth/me', options);
  },

  // Dashboard
  getDashboardSummary(options?: HttpRequestOptions): Promise<AdminDashboardSummaryDto> {
    return httpClient.get<AdminDashboardSummaryDto>('/api/admin/dashboard/summary', options);
  },

  // Orders
  listOrders(
    query?: AdminOrdersQuery,
    options?: HttpRequestOptions,
  ): Promise<AdminOrderListResponse> {
    const qs = buildQueryString({
      status: query?.status,
      paymentStatus: query?.paymentStatus,
      paymentMethod: query?.paymentMethod,
      search: query?.search?.trim(),
      page: query?.page,
      pageSize: query?.pageSize,
    });
    return httpClient.get<AdminOrderListResponse>(`/api/admin/orders${qs}`, options);
  },

  getOrderById(id: string, options?: HttpRequestOptions): Promise<AdminOrderDetailDto> {
    return httpClient.get<AdminOrderDetailDto>(
      `/api/admin/orders/${encodeURIComponent(id)}`,
      options,
    );
  },

  updateOrderStatus(
    id: string,
    payload: UpdateOrderStatusRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminOrderDetailDto> {
    return httpClient.patch<AdminOrderDetailDto, UpdateOrderStatusRequest>(
      `/api/admin/orders/${encodeURIComponent(id)}/status`,
      payload,
      options,
    );
  },

  confirmOrderPayment(
    id: string,
    payload: ConfirmOrderPaymentRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminOrderDetailDto> {
    return httpClient.patch<AdminOrderDetailDto, ConfirmOrderPaymentRequest>(
      `/api/admin/orders/${encodeURIComponent(id)}/payment`,
      payload,
      options,
    );
  },

  upsertOrderShipment(
    id: string,
    payload: UpsertShipmentRequest,
    options?: HttpRequestOptions,
  ): Promise<ShipmentDto> {
    return httpClient.post<ShipmentDto, UpsertShipmentRequest>(
      `/api/admin/orders/${encodeURIComponent(id)}/shipments`,
      payload,
      options,
    );
  },

  confirmOrderPackage(
    id: string,
    payload: ConfirmOrderPackageRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminOrderDetailDto> {
    return httpClient.patch<AdminOrderDetailDto, ConfirmOrderPackageRequest>(
      `/api/admin/orders/${encodeURIComponent(id)}/package`,
      payload,
      options,
    );
  },

  createNhanhWaybill(
    id: string,
    payload: CreateNhanhWaybillRequest,
    options?: HttpRequestOptions,
  ): Promise<CreateNhanhWaybillResponse> {
    return httpClient.post<CreateNhanhWaybillResponse, CreateNhanhWaybillRequest>(
      `/api/admin/orders/${encodeURIComponent(id)}/waybill`,
      payload,
      options,
    );
  },

  getWaybillLabel(
    id: string,
    options?: HttpRequestOptions,
  ): Promise<WaybillLabelDto> {
    return httpClient.get<WaybillLabelDto>(
      `/api/admin/orders/${encodeURIComponent(id)}/waybill/label`,
      options,
    );
  },

  updateCodReconciliation(
    id: string,
    shipmentId: string,
    payload: UpdateCodReconciliationRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminOrderDetailDto> {
    return httpClient.patch<AdminOrderDetailDto, UpdateCodReconciliationRequest>(
      `/api/admin/orders/${encodeURIComponent(id)}/shipments/${encodeURIComponent(shipmentId)}/cod-reconciliation`,
      payload,
      options,
    );
  },

  // Catalog Products
  listProducts(
    query?: AdminProductsQuery,
    options?: HttpRequestOptions,
  ): Promise<AdminProductListResponse> {
    const qs = buildQueryString({
      type: query?.type,
      saleStatus: query?.saleStatus,
      search: query?.search?.trim(),
    });
    return httpClient.get<AdminProductListResponse>(`/api/admin/products${qs}`, options);
  },

  getProductById(id: string, options?: HttpRequestOptions): Promise<AdminProductDetailDto> {
    return httpClient.get<AdminProductDetailDto>(
      `/api/admin/products/${encodeURIComponent(id)}`,
      options,
    );
  },

  createProduct(
    payload: UpsertAdminProductRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminProductSummaryDto> {
    return httpClient.post<AdminProductSummaryDto, UpsertAdminProductRequest>(
      '/api/admin/products',
      payload,
      options,
    );
  },

  updateProduct(
    id: string,
    payload: UpsertAdminProductRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminProductSummaryDto> {
    return httpClient.put<AdminProductSummaryDto, UpsertAdminProductRequest>(
      `/api/admin/products/${encodeURIComponent(id)}`,
      payload,
      options,
    );
  },

  deleteProduct(id: string, options?: HttpRequestOptions): Promise<void> {
    return httpClient.delete<void>(`/api/admin/products/${encodeURIComponent(id)}`, options);
  },

  reorderProducts(
    payload: ReorderProductsRequest,
    options?: HttpRequestOptions,
  ): Promise<void> {
    return httpClient.patch<void, ReorderProductsRequest>(
      '/api/admin/products/reorder',
      payload,
      options,
    );
  },

  uploadProductImage(
    productId: string,
    file: File,
    meta?: { altText?: string; isPrimary?: boolean },
    options?: HttpRequestOptions,
  ): Promise<AdminProductImageDto> {
    const formData = new FormData();
    formData.append('file', file);
    if (meta?.altText?.trim()) {
      formData.append('altText', meta.altText.trim());
    }
    if (meta?.isPrimary !== undefined) {
      formData.append('isPrimary', String(meta.isPrimary));
    }
    return httpClient.post<AdminProductImageDto, FormData>(
      `/api/admin/products/${encodeURIComponent(productId)}/images`,
      formData,
      options,
    );
  },

  addProductImageByUrl(
    productId: string,
    payload: AddProductImageByUrlRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminProductImageDto> {
    return httpClient.post<AdminProductImageDto, AddProductImageByUrlRequest>(
      `/api/admin/products/${encodeURIComponent(productId)}/images/url`,
      payload,
      options,
    );
  },

  updateProductImage(
    productId: string,
    imageId: string,
    payload: UpdateProductImageRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminProductImageDto[]> {
    return httpClient.patch<AdminProductImageDto[], UpdateProductImageRequest>(
      `/api/admin/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}`,
      payload,
      options,
    );
  },

  setPrimaryProductImage(
    productId: string,
    imageId: string,
    options?: HttpRequestOptions,
  ): Promise<AdminProductImageDto[]> {
    return httpClient.patch<AdminProductImageDto[]>(
      `/api/admin/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}/primary`,
      undefined,
      options,
    );
  },

  deleteProductImage(
    productId: string,
    imageId: string,
    options?: HttpRequestOptions,
  ): Promise<void> {
    return httpClient.delete<void>(
      `/api/admin/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}`,
      options,
    );
  },

  // Inventory / Warehouse
  listInventory(
    query?: AdminInventoryQuery,
    options?: HttpRequestOptions,
  ): Promise<AdminInventoryListResponse> {
    const qs = buildQueryString({
      type: query?.type,
      stockState: query?.stockState,
      search: query?.search?.trim(),
    });
    return httpClient.get<AdminInventoryListResponse>(`/api/admin/inventory${qs}`, options);
  },

  adjustInventory(
    productId: string,
    payload: AdjustInventoryRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminInventoryItemDto> {
    return httpClient.post<AdminInventoryItemDto, AdjustInventoryRequest>(
      `/api/admin/inventory/${encodeURIComponent(productId)}/adjust`,
      payload,
      options,
    );
  },

  createInventoryReceipt(
    payload: CreateInventoryReceiptRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminInventoryReceiptResponse> {
    return httpClient.post<AdminInventoryReceiptResponse, CreateInventoryReceiptRequest>(
      '/api/admin/inventory/receipts',
      payload,
      options,
    );
  },

  listInventoryMovements(
    query?: AdminInventoryMovementsQuery,
    options?: HttpRequestOptions,
  ): Promise<AdminInventoryMovementListResponse> {
    const qs = buildQueryString({
      productId: query?.productId,
      movementType: query?.movementType,
      search: query?.search?.trim(),
      page: query?.page,
      pageSize: query?.pageSize,
    });
    return httpClient.get<AdminInventoryMovementListResponse>(
      `/api/admin/inventory/movements${qs}`,
      options,
    );
  },

  // Reports
  getReportsOverview(
    query?: AdminReportsQuery,
    options?: HttpRequestOptions,
  ): Promise<AdminReportsOverviewDto> {
    const qs = buildQueryString({
      fromUtc: query?.fromUtc,
      toUtc: query?.toUtc,
    });
    return httpClient.get<AdminReportsOverviewDto>(`/api/admin/reports/overview${qs}`, options);
  },

  // Storefront CMS Content
  getStorefrontContent(options?: HttpRequestOptions): Promise<AdminStorefrontContentDto> {
    return httpClient.get<AdminStorefrontContentDto>('/api/admin/storefront', options);
  },

  updateStorefrontContent(
    content: StorefrontContentDocument,
    options?: HttpRequestOptions,
  ): Promise<AdminStorefrontContentDto> {
    return httpClient.put<AdminStorefrontContentDto, { content: StorefrontContentDocument }>(
      '/api/admin/storefront',
      { content },
      options,
    );
  },

  // Info / Guide Pages (/thong-tin/:slug)
  listInfoPages(options?: HttpRequestOptions): Promise<AdminInfoPageListResponse> {
    return httpClient.get<AdminInfoPageListResponse>('/api/admin/info-pages', options);
  },

  createInfoPage(
    payload: UpsertInfoPageRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminInfoPageDto> {
    return httpClient.post<AdminInfoPageDto, UpsertInfoPageRequest>(
      '/api/admin/info-pages',
      payload,
      options,
    );
  },

  updateInfoPage(
    id: string,
    payload: UpsertInfoPageRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminInfoPageDto> {
    return httpClient.put<AdminInfoPageDto, UpsertInfoPageRequest>(
      `/api/admin/info-pages/${encodeURIComponent(id)}`,
      payload,
      options,
    );
  },

  deleteInfoPage(id: string, options?: HttpRequestOptions): Promise<void> {
    return httpClient.delete<void>(`/api/admin/info-pages/${encodeURIComponent(id)}`, options);
  },

  // Wholesale Settings, Milestones (Tiers), Products & Orders
  getWholesaleOverview(options?: HttpRequestOptions): Promise<AdminWholesaleOverviewDto> {
    return httpClient.get<AdminWholesaleOverviewDto>('/api/admin/wholesale', options);
  },

  updateWholesaleSettings(
    payload: UpdateWholesaleSettingsRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminWholesaleSettingsDto> {
    return httpClient.put<AdminWholesaleSettingsDto, UpdateWholesaleSettingsRequest>(
      '/api/admin/wholesale/settings',
      payload,
      options,
    );
  },

  createWholesaleTier(
    payload: UpsertWholesaleTierRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminWholesaleTierDto> {
    return httpClient.post<AdminWholesaleTierDto, UpsertWholesaleTierRequest>(
      '/api/admin/wholesale/tiers',
      payload,
      options,
    );
  },

  updateWholesaleTier(
    id: string,
    payload: UpsertWholesaleTierRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminWholesaleTierDto> {
    return httpClient.put<AdminWholesaleTierDto, UpsertWholesaleTierRequest>(
      `/api/admin/wholesale/tiers/${encodeURIComponent(id)}`,
      payload,
      options,
    );
  },

  deleteWholesaleTier(id: string, options?: HttpRequestOptions): Promise<void> {
    return httpClient.delete<void>(
      `/api/admin/wholesale/tiers/${encodeURIComponent(id)}`,
      options,
    );
  },

  createWholesaleProduct(
    payload: UpsertWholesaleProductRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminWholesaleProductDto> {
    return httpClient.post<AdminWholesaleProductDto, UpsertWholesaleProductRequest>(
      '/api/admin/wholesale/products',
      payload,
      options,
    );
  },

  updateWholesaleProduct(
    id: string,
    payload: UpsertWholesaleProductRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminWholesaleProductDto> {
    return httpClient.put<AdminWholesaleProductDto, UpsertWholesaleProductRequest>(
      `/api/admin/wholesale/products/${encodeURIComponent(id)}`,
      payload,
      options,
    );
  },

  deleteWholesaleProduct(id: string, options?: HttpRequestOptions): Promise<void> {
    return httpClient.delete<void>(
      `/api/admin/wholesale/products/${encodeURIComponent(id)}`,
      options,
    );
  },

  listWholesaleOrders(options?: HttpRequestOptions): Promise<AdminWholesaleOrderListResponse> {
    return httpClient.get<AdminWholesaleOrderListResponse>('/api/admin/wholesale/orders', options);
  },

  // Generic Media Upload
  uploadMedia(
    file: File,
    folder: 'cms' | 'guides' | 'reviews' | 'wholesale' | 'showcase' | 'products' = 'cms',
    options?: HttpRequestOptions,
  ): Promise<AdminMediaUploadResponse> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', folder);
    return httpClient.post<AdminMediaUploadResponse, FormData>(
      '/api/admin/media/upload',
      formData,
      options,
    );
  },

  // Product Reviews
  listReviews(
    query?: AdminReviewsQuery,
    options?: HttpRequestOptions,
  ): Promise<AdminProductReviewListResponse> {
    const qs = buildQueryString({
      productId: query?.productId,
      status: query?.status && query.status !== 'all' ? query.status : undefined,
      rating: query?.rating,
      search: query?.search?.trim(),
      page: query?.page,
      pageSize: query?.pageSize,
    });
    return httpClient.get<AdminProductReviewListResponse>(`/api/admin/reviews${qs}`, options);
  },

  createReview(
    payload: CreateAdminProductReviewRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminProductReviewDto> {
    return httpClient.post<AdminProductReviewDto, CreateAdminProductReviewRequest>(
      '/api/admin/reviews',
      payload,
      options,
    );
  },

  updateReview(
    id: string,
    payload: UpdateAdminProductReviewRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminProductReviewDto> {
    return httpClient.patch<AdminProductReviewDto, UpdateAdminProductReviewRequest>(
      `/api/admin/reviews/${encodeURIComponent(id)}`,
      payload,
      options,
    );
  },

  replyReview(
    id: string,
    payload: ReplyAdminProductReviewRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminProductReviewDto> {
    return httpClient.put<AdminProductReviewDto, ReplyAdminProductReviewRequest>(
      `/api/admin/reviews/${encodeURIComponent(id)}/reply`,
      payload,
      options,
    );
  },

  deleteReview(id: string, options?: HttpRequestOptions): Promise<void> {
    return httpClient.delete<void>(`/api/admin/reviews/${encodeURIComponent(id)}`, options);
  },
};
