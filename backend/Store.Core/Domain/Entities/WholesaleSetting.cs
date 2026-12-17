namespace Store.Core.Domain.Entities;

public sealed class WholesaleSetting
{
    public const string DefaultId = "default";

    public string Id { get; set; } = DefaultId;
    public string HeroEyebrow { get; set; } = string.Empty;
    public string HeroTitle { get; set; } = string.Empty;
    public string HeroSubtitle { get; set; } = string.Empty;
    public string CatalogHeading { get; set; } = string.Empty;
    public string CatalogSubtitle { get; set; } = string.Empty;
    public string PriceColumnLabel { get; set; } = string.Empty;
    public string CartEyebrow { get; set; } = string.Empty;
    public string CartTitle { get; set; } = string.Empty;
    public string ShippingFeeLabel { get; set; } = string.Empty;
    public string TotalSubLabel { get; set; } = string.Empty;
    public string Footnote { get; set; } = string.Empty;
    public string CheckoutEyebrow { get; set; } = string.Empty;
    public string CheckoutNotice { get; set; } = string.Empty;
    public string PaymentBadgesJson { get; set; } = "[\"VietQR\",\"COD\"]";
    public string GroupsJson { get; set; } = "[]";
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}
