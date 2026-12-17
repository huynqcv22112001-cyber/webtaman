using Store.Core.Domain.Enums;

namespace Store.Admin.Api.Features.Admin;

public sealed record AdminDailyRevenueChannelDto(
    PaymentMethod PaymentMethod,
    int OrdersCount,
    int PaidOrdersCount,
    int PendingOrdersCount,
    long RevenueVnd,
    long PaidRevenueVnd);

public sealed record AdminTodayRevenueSummaryDto(
    string DateLabel,
    DateTimeOffset FromUtc,
    DateTimeOffset ToUtc,
    int TotalOrdersCount,
    int ValidOrdersCount,
    int PendingOrdersCount,
    int HandedToCarrierCount,
    int CompletedOrdersCount,
    int CancelledOrdersCount,
    long GrossRevenueVnd,
    long SubtotalRevenueVnd,
    long ShippingFeeRevenueVnd,
    long PaidRevenueVnd,
    long UnpaidRevenueVnd,
    long CancelledValueVnd,
    long AverageOrderValueVnd,
    int TotalItemsSold,
    IReadOnlyList<AdminDailyRevenueChannelDto> PaymentBreakdown);

public sealed record AdminTodayOrderItemDto(
    Guid Id,
    string PublicOrderCode,
    string RecipientName,
    string RecipientPhone,
    PaymentMethod PaymentMethod,
    OrderOperationalStatus OperationalStatus,
    PaymentStatus PaymentStatus,
    long SubtotalVnd,
    long ShippingFeeVnd,
    long TotalVnd,
    int ItemsCount,
    string ItemsPreview,
    string? TrackingNumber,
    DateTimeOffset CreatedAtUtc);

public sealed record AdminTopTodayItemDto(
    int Rank,
    Guid? ProductId,
    string Sku,
    string ProductName,
    ProductType? Type,
    string? DimensionsLabel,
    string? PrimaryImageUrl,
    int QuantitySold,
    int OrdersCount,
    long RevenueVnd,
    decimal RevenueSharePercent,
    int? CurrentStockQuantity,
    int? LowStockThreshold,
    ProductSaleStatus? SaleStatus);

public sealed record AdminStockAlertItemDto(
    Guid ProductId,
    string Sku,
    string Slug,
    string Name,
    ProductType Type,
    string? DimensionsLabel,
    string? PrimaryImageUrl,
    long? PriceVnd,
    bool IsSamplePrice,
    ProductSaleStatus SaleStatus,
    bool IsPurchasable,
    int StockQuantity,
    int LowStockThreshold,
    int SoldToday,
    int SoldLast7Days,
    long EstimatedStockValueVnd,
    string AlertGroup,
    string AlertType,
    string RecommendedAction,
    int SuggestedRestockQuantity,
    string Reason,
    DateTimeOffset UpdatedAtUtc);

public sealed record AdminStockAlertsSummaryDto(
    int OutOfStockCount,
    int LowStockCount,
    int ShortageCount,
    int OverstockCount,
    int OverstockUnits,
    long OverstockValueVnd,
    int TotalAttentionCount,
    IReadOnlyList<AdminStockAlertItemDto> Items);

public sealed record AdminDailyOperationsDto(
    AdminTodayRevenueSummaryDto Revenue,
    IReadOnlyList<AdminTodayOrderItemDto> TodayOrders,
    IReadOnlyList<AdminTopTodayItemDto> TopItemsToday,
    AdminStockAlertsSummaryDto StockAlerts);

public sealed record QuickUpdateProductPricingStatusRequest(
    long? PriceVnd,
    bool IsSamplePrice,
    ProductSaleStatus SaleStatus);
