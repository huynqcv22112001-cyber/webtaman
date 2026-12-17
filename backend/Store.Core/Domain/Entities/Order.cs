using Store.Core.Domain.Enums;

namespace Store.Core.Domain.Entities;

public sealed class Order
{
    public Guid Id { get; set; }
    public string PublicOrderCode { get; set; } = string.Empty;
    public string IdempotencyKey { get; set; } = string.Empty;
    public string RequestHash { get; set; } = string.Empty;

    public string RecipientName { get; set; } = string.Empty;

    /// <summary>
    /// Stored as string to preserve leading zero in Vietnamese phone numbers.
    /// </summary>
    public string RecipientPhone { get; set; } = string.Empty;

    public string ProvinceCode { get; set; } = string.Empty;
    public string ProvinceName { get; set; } = string.Empty;
    public string DistrictCode { get; set; } = string.Empty;
    public string DistrictName { get; set; } = string.Empty;
    public string WardCode { get; set; } = string.Empty;
    public string WardName { get; set; } = string.Empty;
    public string StreetAddress { get; set; } = string.Empty;
    public string? AdAttributionJson { get; set; }
    public string? MetaPurchasePayload { get; set; }
    public DateTimeOffset? MetaNextAttemptUtc { get; set; }
    public string? Note { get; set; }

    public PaymentMethod PaymentMethod { get; set; }
    public long SubtotalVnd { get; set; }
    public long ShippingFeeVnd { get; set; }
    public long TotalVnd { get; set; }
    public long PaidAmountVnd { get; set; }

    public long? PayOsOrderCode { get; set; }
    public string? PayOsPaymentLinkId { get; set; }
    public string? PayOsCheckoutUrl { get; set; }
    public string? PayOsQrCode { get; set; }
    public DateTimeOffset? PaymentConfirmedAtUtc { get; set; }
    public string? PaymentTransactionReference { get; set; }

    public int? PackageWeightGrams { get; set; }
    public int? PackageLengthCm { get; set; }
    public int? PackageWidthCm { get; set; }
    public int? PackageHeightCm { get; set; }
    public DateTimeOffset? PackageConfirmedAtUtc { get; set; }

    public OrderOperationalStatus OperationalStatus { get; set; } = OrderOperationalStatus.New;
    public PaymentStatus PaymentStatus { get; set; }

    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;

    public ICollection<OrderItem> Items { get; set; } = [];
    public ICollection<OrderStatusHistory> StatusHistory { get; set; } = [];
    public ICollection<Shipment> Shipments { get; set; } = [];
}
