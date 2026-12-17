using Store.Core.Domain.Enums;

namespace Store.Core.Domain.Entities;

public sealed class OrderStatusHistory
{
    public Guid Id { get; set; }
    public Guid OrderId { get; set; }
    public OrderOperationalStatus Status { get; set; }
    public DateTimeOffset RecordedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public string UpdatedBySource { get; set; } = string.Empty;
    public string? Note { get; set; }

    public Order Order { get; set; } = null!;
}
