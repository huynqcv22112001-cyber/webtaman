namespace Store.Core.Domain.Entities;

public sealed class WholesaleTier
{
    public Guid Id { get; set; }
    public string TierKey { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string RangeLabel { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public int MinQuantity { get; set; }
    public long ShippingFeeVnd { get; set; }
    public bool IsFreeShipping { get; set; }
    public string? NoticeReached { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}
