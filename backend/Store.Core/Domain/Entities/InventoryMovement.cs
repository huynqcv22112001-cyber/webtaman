using Store.Core.Domain.Enums;

namespace Store.Core.Domain.Entities;

public sealed class InventoryMovement
{
    public Guid Id { get; set; }
    public Guid ProductId { get; set; }
    public string ProductSku { get; set; } = string.Empty;
    public InventoryMovementType MovementType { get; set; }

    /// <summary>
    /// Positive for inbound/restock/restore; negative for outbound/deduction.
    /// </summary>
    public int QuantityDelta { get; set; }

    public int StockBefore { get; set; }
    public int StockAfter { get; set; }
    public string? ReferenceCode { get; set; }
    public string? Note { get; set; }
    public string CreatedBySource { get; set; } = "system";
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;

    public Product Product { get; set; } = null!;
}
