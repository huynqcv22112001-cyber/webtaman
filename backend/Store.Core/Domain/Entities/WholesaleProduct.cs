namespace Store.Core.Domain.Entities;

public sealed class WholesaleProduct
{
    public Guid Id { get; set; }
    public string Sku { get; set; } = string.Empty;
    public string GroupId { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Unit { get; set; } = string.Empty;
    public string ImageUrl { get; set; } = string.Empty;
    public long DefaultPriceVnd { get; set; }
    public string TierPricesJson { get; set; } = "{}";
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}
