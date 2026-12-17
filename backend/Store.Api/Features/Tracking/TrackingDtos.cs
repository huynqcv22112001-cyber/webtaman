using Store.Core.Domain.Enums;

namespace Store.Api.Features.Tracking;

public sealed record OrderLookupRequest(
    string PublicOrderCode,
    string RecipientPhone);

public sealed record OrderLineItemDto(
    string Sku,
    string ProductName,
    long UnitPriceVnd,
    int Quantity,
    OrderItemLineType LineType,
    long LineTotalVnd);

public sealed record OrderStatusHistoryDto(
    OrderOperationalStatus Status,
    DateTimeOffset RecordedAtUtc,
    string UpdatedBySource,
    string? Note);

public sealed record ShipmentDto(
    string CarrierName,
    string TrackingNumber,
    DateTimeOffset CreatedAtUtc,
    ShipmentDeliveryStatus DeliveryStatus = ShipmentDeliveryStatus.WaybillCreated,
    string? CarrierStatusCode = null,
    string? CarrierStatusLabel = null,
    DateTimeOffset? CarrierUpdatedAtUtc = null,
    long CodAmountVnd = 0,
    CodReconciliationStatus CodReconciliationStatus = CodReconciliationStatus.NotApplicable,
    long ReturnFeeVnd = 0,
    bool IsActive = true);

public sealed record OrderLookupResponse(
    string PublicOrderCode,
    string RecipientName,
    string ShippingAddressSummary,
    PaymentMethod PaymentMethod,
    OrderOperationalStatus OperationalStatus,
    PaymentStatus PaymentStatus,
    long SubtotalVnd,
    long ShippingFeeVnd,
    long TotalVnd,
    DateTimeOffset CreatedAtUtc,
    IReadOnlyList<OrderLineItemDto> Items,
    IReadOnlyList<OrderStatusHistoryDto> StatusHistory,
    IReadOnlyList<ShipmentDto> Shipments,
    long PaidAmountVnd = 0,
    int? PackageWeightGrams = null,
    int? PackageLengthCm = null,
    int? PackageWidthCm = null,
    int? PackageHeightCm = null);
