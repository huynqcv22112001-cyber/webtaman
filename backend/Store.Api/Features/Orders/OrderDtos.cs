using Store.Core.Domain.Enums;
using Store.Api.Features.Checkout;
using Store.Api.Features.Marketing;

namespace Store.Api.Features.Orders;

public sealed record CreateOrderRequest(
    string IdempotencyKey,
    IReadOnlyList<QuoteItemInput> Items,
    string RecipientName,
    string RecipientPhone,
    ShippingAddressInput ShippingAddress,
    string? Note,
    PaymentMethod PaymentMethod,
    long ConfirmedTotalVnd,
    Dictionary<string,string>? Campaign = null,
    BrowserMatch? BrowserMatch = null);

public sealed record VietQrInstructionDto(
    string BankBin,
    string BankName,
    string AccountNumber,
    string AccountName,
    long AmountVnd,
    string TransferContent,
    string? QrImageUrl,
    bool IsConfigured,
    long? PayOsOrderCode = null,
    string? PayOsCheckoutUrl = null,
    string? PayOsQrCode = null);

public sealed record CreateOrderResponse(
    string PublicOrderCode,
    PaymentMethod PaymentMethod,
    OrderOperationalStatus OperationalStatus,
    PaymentStatus PaymentStatus,
    long SubtotalVnd,
    long ShippingFeeVnd,
    long TotalVnd,
    IReadOnlyList<QuoteLineItemDto> PurchaseLines,
    IReadOnlyList<QuoteLineItemDto> GiftLines,
    VietQrInstructionDto? VietQr,
    DateTimeOffset CreatedAtUtc,
    bool IsIdempotentReplay,
    Guid PurchaseEventId);
