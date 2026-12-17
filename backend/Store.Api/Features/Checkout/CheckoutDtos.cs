using Store.Core.Domain.Enums;

namespace Store.Api.Features.Checkout;

public sealed record ShippingAddressInput(
    string? ProvinceCode,
    string? ProvinceName,
    string? DistrictCode,
    string? DistrictName,
    string? WardCode,
    string? WardName,
    string? StreetAddress);

public sealed record QuoteItemInput(
    string Sku,
    int Quantity);

public sealed record CheckoutQuoteRequest(
    IReadOnlyList<QuoteItemInput> Items,
    ShippingAddressInput? ShippingAddress);

public sealed record QuoteLineItemDto(
    string Sku,
    string ProductName,
    long UnitPriceVnd,
    int Quantity,
    OrderItemLineType LineType,
    long LineTotalVnd,
    bool IsSamplePrice,
    int AvailableStock = 0);

public sealed record PaymentMethodInfoDto(
    PaymentMethod Method,
    string Label,
    string Description,
    bool IsEnabled);

public sealed record CheckoutQuoteResponse(
    IReadOnlyList<QuoteLineItemDto> PurchaseLines,
    IReadOnlyList<QuoteLineItemDto> GiftLines,
    int QualifyingSingleBagCount,
    int GiftThresholdSingleBags,
    long SubtotalVnd,
    long? ShippingFeeVnd,
    bool IsShippingFeeSample,
    long? TotalVnd,
    IReadOnlyList<PaymentMethodInfoDto> AvailablePaymentMethods);
