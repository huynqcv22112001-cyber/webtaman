using Store.Core.Domain.Enums;

namespace Store.Core.Domain.Entities;

public sealed class Product
{
    public Guid Id { get; set; }
    public string Sku { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public ProductType Type { get; set; }

    /// <summary>
    /// Usage tags for home/category filtering: "bedding", "wardrobe", "travel".
    /// </summary>
    public string[] UsageNeeds { get; set; } = [];

    public string? DimensionsLabel { get; set; }
    public string? ShortDescription { get; set; }
    public string? Description { get; set; }
    public string? UsageGuide { get; set; }
    public string? WarrantyInfo { get; set; }

    /// <summary>
    /// JSON array of suitable items [{ icon, label }] shown on SingleBag cards and product detail.
    /// </summary>
    public string SuitableItemsJson { get; set; } = "[]";

    /// <summary>
    /// JSON array of custom extra detail tabs [{ id, title, content }] shown on the product detail page.
    /// </summary>
    public string DetailTabsJson { get; set; } = "[]";

    /// <summary>
    /// Integer price in VND. Null means price is pending approval and product cannot be purchased.
    /// </summary>
    public long? PriceVnd { get; set; }

    /// <summary>
    /// Distinguishes mockup/sample prices from merchant-approved launch prices.
    /// </summary>
    public bool IsSamplePrice { get; set; } = true;

    public ProductSaleStatus SaleStatus { get; set; } = ProductSaleStatus.Available;

    /// <summary>
    /// Current available stock quantity in warehouse. Must be >= 0.
    /// </summary>
    public int StockQuantity { get; set; }

    /// <summary>
    /// Threshold at or below which the SKU is flagged as low stock in Admin Inventory.
    /// </summary>
    public int LowStockThreshold { get; set; } = 10;

    public int DisplayOrder { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;

    public ICollection<ProductImage> Images { get; set; } = [];
    public ICollection<ComboItem> ComboComponents { get; set; } = [];
    public ICollection<ComboItem> UsedInCombos { get; set; } = [];
    public ICollection<InventoryMovement> InventoryMovements { get; set; } = [];

    public bool IsPurchasable =>
        SaleStatus == ProductSaleStatus.Available
        && PriceVnd is > 0
        && StockQuantity > 0;
}
