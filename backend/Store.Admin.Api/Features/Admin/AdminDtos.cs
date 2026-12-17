using Store.Core.Domain.Enums;
using Store.Core.Domain.Models;

namespace Store.Admin.Api.Features.Admin;

public sealed record AdminLoginRequest(
    string Username,
    string Password);

public sealed record AdminProfileDto(
    Guid Id,
    string Username,
    string DisplayName,
    string Role,
    DateTimeOffset? LastLoginAtUtc);

public sealed record AdminDashboardSummaryDto(
    int NewOrdersCount,
    int PendingTransferCount,
    int PackingOrdersCount,
    int OutOfStockProductsCount,
    int PendingPriceProductsCount,
    long TodayRevenueVnd,
    long MonthRevenueVnd,
    int LowStockProductsCount = 0,
    int TotalStockUnits = 0);

public sealed record AdminShippingAddressDto(
    string? ProvinceCode,
    string? ProvinceName,
    string? DistrictCode,
    string? DistrictName,
    string? WardCode,
    string? WardName,
    string? StreetAddress);

public sealed record AdminOrderLineItemDto(
    string Sku,
    string ProductName,
    long UnitPriceVnd,
    int Quantity,
    OrderItemLineType LineType,
    long LineTotalVnd);

public sealed record AdminOrderStatusHistoryDto(
    OrderOperationalStatus Status,
    DateTimeOffset RecordedAtUtc,
    string UpdatedBySource,
    string? Note);

public sealed record AdminShipmentDto(
    Guid Id,
    string CarrierName,
    string TrackingNumber,
    DateTimeOffset CreatedAtUtc,
    int? CarrierId = null,
    string? CarrierServiceName = null,
    string? NhanhOrderId = null,
    string? ExternalOrderId = null,
    bool IsActive = true,
    int WeightGrams = 0,
    int LengthCm = 0,
    int WidthCm = 0,
    int HeightCm = 0,
    long CodAmountVnd = 0,
    ShipmentDeliveryStatus DeliveryStatus = ShipmentDeliveryStatus.WaybillCreated,
    string? CarrierStatusCode = null,
    string? CarrierStatusLabel = null,
    DateTimeOffset? CarrierUpdatedAtUtc = null,
    long CodCollectedAmountVnd = 0,
    long CarrierShippingFeeVnd = 0,
    long CarrierCodFeeVnd = 0,
    long ReturnFeeVnd = 0,
    long NetCodReceivableVnd = 0,
    CodReconciliationStatus CodReconciliationStatus = CodReconciliationStatus.NotApplicable,
    ReconciliationSource ReconciliationSource = ReconciliationSource.None,
    string? BankStatementReference = null,
    string? ReconciliationNote = null,
    DateTimeOffset? CodCollectedAtUtc = null,
    DateTimeOffset? ReconciledAtUtc = null,
    DateTimeOffset? SettledAtUtc = null,
    string? LabelPrintUrl = null);

public sealed record AdminOrderSummaryDto(
    Guid Id,
    string PublicOrderCode,
    string RecipientName,
    string RecipientPhone,
    PaymentMethod PaymentMethod,
    OrderOperationalStatus OperationalStatus,
    PaymentStatus PaymentStatus,
    long TotalVnd,
    string? TrackingNumber,
    DateTimeOffset CreatedAtUtc,
    ShipmentDeliveryStatus? DeliveryStatus = null,
    CodReconciliationStatus? CodReconciliationStatus = null);

public sealed record AdminOrderListResponse(
    IReadOnlyList<AdminOrderSummaryDto> Items,
    int TotalCount,
    int Page,
    int PageSize);

public sealed record AdminOrderDetailDto(
    Guid Id,
    string PublicOrderCode,
    string RecipientName,
    string RecipientPhone,
    AdminShippingAddressDto ShippingAddress,
    string? Note,
    PaymentMethod PaymentMethod,
    OrderOperationalStatus OperationalStatus,
    PaymentStatus PaymentStatus,
    long SubtotalVnd,
    long ShippingFeeVnd,
    long TotalVnd,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset UpdatedAtUtc,
    IReadOnlyList<AdminOrderLineItemDto> Items,
    IReadOnlyList<AdminOrderStatusHistoryDto> StatusHistory,
    IReadOnlyList<AdminShipmentDto> Shipments,
    long PaidAmountVnd = 0,
    long CodRemainingVnd = 0,
    long? PayOsOrderCode = null,
    string? PayOsCheckoutUrl = null,
    DateTimeOffset? PaymentConfirmedAtUtc = null,
    string? PaymentTransactionReference = null,
    int? PackageWeightGrams = null,
    int? PackageLengthCm = null,
    int? PackageWidthCm = null,
    int? PackageHeightCm = null,
    DateTimeOffset? PackageConfirmedAtUtc = null);

public sealed record UpdateOrderStatusRequest(
    OrderOperationalStatus NextStatus,
    string? Note);

public sealed record ConfirmOrderPaymentRequest(
    PaymentStatus NextPaymentStatus,
    string? Note);

public sealed record UpsertShipmentRequest(
    string CarrierName,
    string TrackingNumber);

public sealed record ConfirmOrderPackageRequest(
    int WeightGrams,
    int LengthCm,
    int WidthCm,
    int HeightCm,
    string? Note = null);

public sealed record CreateNhanhWaybillRequest(
    string CarrierName,
    int? CarrierId = null,
    int? CarrierServiceId = null,
    string? CarrierServiceName = null,
    int? WeightGrams = null,
    int? LengthCm = null,
    int? WidthCm = null,
    int? HeightCm = null,
    ReconciliationSource? ReconciliationSource = null,
    string? IdempotencyKey = null,
    string? Note = null);

public sealed record WaybillLabelDto(
    string PublicOrderCode,
    string CarrierName,
    string CarrierCode,
    string? NhanhOrderId,
    string RecipientName,
    string RecipientPhone,
    string FullAddress,
    PaymentMethod PaymentMethod,
    long CodAmountVnd,
    int WeightGrams,
    int LengthCm,
    int WidthCm,
    int HeightCm,
    string? Note,
    string? LabelPrintUrl,
    DateTimeOffset CreatedAtUtc,
    IReadOnlyList<AdminOrderLineItemDto> Items);

public sealed record CreateNhanhWaybillResponse(
    AdminOrderDetailDto Order,
    AdminShipmentDto Shipment,
    WaybillLabelDto Label,
    bool IsIdempotentReplay,
    bool RecoveredFromNhanhLookup,
    bool IsSimulated);

public sealed record UpdateCodReconciliationRequest(
    CodReconciliationStatus NextStage,
    long? CodCollectedAmountVnd = null,
    long? CarrierShippingFeeVnd = null,
    long? CarrierCodFeeVnd = null,
    long? ReturnFeeVnd = null,
    ReconciliationSource? ReconciliationSource = null,
    string? BankStatementReference = null,
    string? Note = null);

public sealed record AdminProductSummaryDto(
    Guid Id,
    string Sku,
    string Slug,
    string Name,
    ProductType Type,
    string? DimensionsLabel,
    long? PriceVnd,
    bool IsSamplePrice,
    ProductSaleStatus SaleStatus,
    bool IsPurchasable,
    int DisplayOrder,
    DateTimeOffset UpdatedAtUtc,
    string? PrimaryImageUrl = null,
    int StockQuantity = 0,
    int LowStockThreshold = 10,
    string? ShortDescription = null,
    IReadOnlyList<string>? UsageNeeds = null,
    IReadOnlyList<AdminComboComponentDto>? ComboComponents = null);

public sealed record ProductDisplayOrderItem(
    Guid Id,
    int DisplayOrder);

public sealed record ReorderProductsRequest(
    IReadOnlyList<ProductDisplayOrderItem> Items);

public sealed record AdminProductImageDto(
    Guid Id,
    string ImageUrl,
    string AltText,
    int SortOrder,
    bool IsPrimary);

public sealed record AdminComboComponentDto(
    string Sku,
    string Slug,
    string Name,
    ProductType Type,
    string? DimensionsLabel,
    int Quantity,
    int SortOrder);

public sealed record AdminProductDetailDto(
    Guid Id,
    string Sku,
    string Slug,
    string Name,
    ProductType Type,
    IReadOnlyList<string> UsageNeeds,
    string? DimensionsLabel,
    string? ShortDescription,
    string? Description,
    string? UsageGuide,
    string? WarrantyInfo,
    long? PriceVnd,
    bool IsSamplePrice,
    ProductSaleStatus SaleStatus,
    bool IsPurchasable,
    int DisplayOrder,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset UpdatedAtUtc,
    IReadOnlyList<AdminProductImageDto> Images,
    IReadOnlyList<AdminComboComponentDto> ComboComponents,
    int StockQuantity = 0,
    int LowStockThreshold = 10,
    IReadOnlyList<ProductSuitableItemDto>? SuitableItems = null,
    IReadOnlyList<ProductDetailTabDto>? DetailTabs = null);

public sealed record AdminProductListResponse(
    IReadOnlyList<AdminProductSummaryDto> Items,
    int TotalCount);

public sealed record UpsertComboComponentRequest(
    string ComponentSku,
    int Quantity);

public sealed record UpsertAdminProductRequest(
    string Sku,
    string Slug,
    string Name,
    ProductType Type,
    IReadOnlyList<string> UsageNeeds,
    string? DimensionsLabel,
    string? ShortDescription,
    string? Description,
    string? UsageGuide,
    string? WarrantyInfo,
    long? PriceVnd,
    bool IsSamplePrice,
    ProductSaleStatus SaleStatus,
    int DisplayOrder,
    IReadOnlyList<UpsertComboComponentRequest>? ComboComponents = null,
    int? StockQuantity = null,
    int? LowStockThreshold = null,
    IReadOnlyList<ProductSuitableItemDto>? SuitableItems = null,
    IReadOnlyList<ProductDetailTabDto>? DetailTabs = null);

public sealed record AddProductImageByUrlRequest(
    string ImageUrl,
    string? AltText = null,
    bool IsPrimary = false);

public sealed record UpdateProductImageRequest(
    string? AltText = null,
    int? SortOrder = null);

public sealed record AdminInventorySummaryDto(
    int TotalSkus,
    int TotalUnitsInStock,
    int InStockSkusCount,
    int LowStockSkusCount,
    int OutOfStockSkusCount,
    long EstimatedStockValueVnd,
    int TotalCombosCount = 0,
    int AvailableCombosCount = 0,
    int OutOfStockCombosCount = 0);

public sealed record AdminInventoryItemDto(
    Guid ProductId,
    string Sku,
    string Slug,
    string Name,
    ProductType Type,
    string? DimensionsLabel,
    long? PriceVnd,
    ProductSaleStatus SaleStatus,
    bool IsPurchasable,
    int StockQuantity,
    int LowStockThreshold,
    string StockState,
    string? PrimaryImageUrl,
    DateTimeOffset UpdatedAtUtc);

public sealed record AdminComboComponentStockDto(
    Guid? ComponentProductId,
    string ComponentSku,
    string ComponentName,
    string ComponentSlug,
    ProductType ComponentType,
    string? DimensionsLabel,
    int RequiredPerCombo,
    int ComponentStockQuantity,
    int MaxCombosFromComponent,
    bool IsBottleneck);

public sealed record AdminComboInventoryItemDto(
    Guid ProductId,
    string Sku,
    string Slug,
    string Name,
    string? DimensionsLabel,
    long? PriceVnd,
    ProductSaleStatus SaleStatus,
    bool IsPurchasable,
    int AvailableStock,
    int LowStockThreshold,
    string StockState,
    string? LimitingComponentSku,
    string? LimitingComponentName,
    Guid? LimitingComponentProductId,
    string? PrimaryImageUrl,
    IReadOnlyList<AdminComboComponentStockDto> Components,
    DateTimeOffset UpdatedAtUtc);

public sealed record AdminInventoryListResponse(
    AdminInventorySummaryDto Summary,
    IReadOnlyList<AdminInventoryItemDto> Items,
    int TotalCount,
    IReadOnlyList<AdminComboInventoryItemDto> Combos);

public sealed record AdminInventoryMovementDto(
    Guid Id,
    Guid ProductId,
    string ProductSku,
    string ProductName,
    InventoryMovementType MovementType,
    int QuantityDelta,
    int StockBefore,
    int StockAfter,
    string? ReferenceCode,
    string? Note,
    string CreatedBySource,
    DateTimeOffset CreatedAtUtc);

public sealed record AdminInventoryMovementListResponse(
    IReadOnlyList<AdminInventoryMovementDto> Items,
    int TotalCount,
    int Page,
    int PageSize);

public sealed record AdjustInventoryRequest(
    InventoryMovementType Mode,
    int Quantity,
    int? LowStockThreshold = null,
    bool AutoSyncSaleStatus = true,
    string? ReferenceCode = null,
    string? Note = null);

public sealed record InventoryReceiptLineRequest(
    Guid ProductId,
    int Quantity,
    int? LowStockThreshold = null);

public sealed record CreateInventoryReceiptRequest(
    IReadOnlyList<InventoryReceiptLineRequest> Lines,
    string? ReferenceCode = null,
    string? Note = null,
    bool AutoSyncSaleStatus = true);

public sealed record AdminInventoryReceiptResponse(
    string ReferenceCode,
    int TotalLines,
    int TotalUnitsImported,
    IReadOnlyList<AdminInventoryItemDto> UpdatedItems,
    DateTimeOffset CreatedAtUtc);

public sealed record AdminTopSkuReportItemDto(
    string Sku,
    string ProductName,
    int QuantitySold,
    long RevenueVnd);

public sealed record AdminReportsOverviewDto(
    DateTimeOffset FromUtc,
    DateTimeOffset ToUtc,
    int TotalOrders,
    int CompletedOrders,
    int CancelledOrders,
    long GrossRevenueVnd,
    int CodOrdersCount,
    int VietQrOrdersCount,
    IReadOnlyList<AdminTopSkuReportItemDto> TopSkus);
