using Store.Core.Domain.Enums;

namespace Store.Core.Domain.Entities;

public sealed class Shipment
{
    public Guid Id { get; set; }
    public Guid OrderId { get; set; }

    public int? CarrierId { get; set; }
    public string CarrierName { get; set; } = string.Empty;
    public int? CarrierServiceId { get; set; }
    public string? CarrierServiceName { get; set; }

    /// <summary>
    /// Carrier waybill code (carrierCode returned by Nhanh.vn / carrier).
    /// </summary>
    public string TrackingNumber { get; set; } = string.Empty;

    public string? NhanhOrderId { get; set; }
    public string? ExternalOrderId { get; set; }
    public string? IdempotencyKey { get; set; }
    public bool IsActive { get; set; } = true;

    public int WeightGrams { get; set; }
    public int LengthCm { get; set; }
    public int WidthCm { get; set; }
    public int HeightCm { get; set; }

    /// <summary>
    /// COD amount sent to Nhanh.vn / carrier (0 VND for paid VietQR, remaining receivable for COD).
    /// </summary>
    public long CodAmountVnd { get; set; }

    public ShipmentDeliveryStatus DeliveryStatus { get; set; } = ShipmentDeliveryStatus.WaybillCreated;
    public string? CarrierStatusCode { get; set; }
    public string? CarrierStatusLabel { get; set; }
    public DateTimeOffset? CarrierUpdatedAtUtc { get; set; }

    public long CodCollectedAmountVnd { get; set; }
    public long CarrierShippingFeeVnd { get; set; }
    public long CarrierCodFeeVnd { get; set; }
    public long ReturnFeeVnd { get; set; }

    public CodReconciliationStatus CodReconciliationStatus { get; set; } = CodReconciliationStatus.NotApplicable;
    public ReconciliationSource ReconciliationSource { get; set; } = ReconciliationSource.None;
    public string? BankStatementReference { get; set; }
    public string? ReconciliationNote { get; set; }
    public DateTimeOffset? CodCollectedAtUtc { get; set; }
    public DateTimeOffset? ReconciledAtUtc { get; set; }
    public DateTimeOffset? SettledAtUtc { get; set; }

    public string? LabelPrintUrl { get; set; }

    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;

    public Order Order { get; set; } = null!;
}
