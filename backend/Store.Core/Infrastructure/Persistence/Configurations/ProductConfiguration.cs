using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Store.Core.Domain.Entities;

namespace Store.Core.Infrastructure.Persistence.Configurations;

public sealed class ProductConfiguration : IEntityTypeConfiguration<Product>
{
    public void Configure(EntityTypeBuilder<Product> builder)
    {
        builder.ToTable("products", t =>
        {
            t.HasCheckConstraint(
                "ck_products_price_vnd_non_negative",
                "price_vnd IS NULL OR price_vnd >= 0");
            t.HasCheckConstraint(
                "ck_products_stock_quantity_non_negative",
                "stock_quantity >= 0");
            t.HasCheckConstraint(
                "ck_products_low_stock_threshold_non_negative",
                "low_stock_threshold >= 0");
        });

        builder.HasKey(p => p.Id)
            .HasName("pk_products");

        builder.HasAlternateKey(p => p.Sku)
            .HasName("ak_products_sku");

        builder.Property(p => p.Id)
            .HasColumnName("id");

        builder.Property(p => p.Sku)
            .HasColumnName("sku")
            .HasMaxLength(64)
            .IsRequired();

        builder.Property(p => p.Slug)
            .HasColumnName("slug")
            .HasMaxLength(128)
            .IsRequired();

        builder.Property(p => p.Name)
            .HasColumnName("name")
            .HasMaxLength(200)
            .IsRequired();

        builder.Property(p => p.Type)
            .HasColumnName("type")
            .HasConversion<string>()
            .HasMaxLength(32)
            .IsRequired();

        builder.Property(p => p.UsageNeeds)
            .HasColumnName("usage_needs")
            .HasColumnType("text[]")
            .IsRequired();

        builder.Property(p => p.DimensionsLabel)
            .HasColumnName("dimensions_label")
            .HasMaxLength(64);

        builder.Property(p => p.ShortDescription)
            .HasColumnName("short_description")
            .HasMaxLength(500);

        builder.Property(p => p.Description)
            .HasColumnName("description");

        builder.Property(p => p.UsageGuide)
            .HasColumnName("usage_guide");

        builder.Property(p => p.WarrantyInfo)
            .HasColumnName("warranty_info");

        builder.Property(p => p.SuitableItemsJson)
            .HasColumnName("suitable_items_json")
            .HasColumnType("jsonb")
            .HasDefaultValue("[]")
            .IsRequired();

        builder.Property(p => p.DetailTabsJson)
            .HasColumnName("detail_tabs_json")
            .HasColumnType("jsonb")
            .HasDefaultValue("[]")
            .IsRequired();

        builder.Property(p => p.PriceVnd)
            .HasColumnName("price_vnd");

        builder.Property(p => p.IsSamplePrice)
            .HasColumnName("is_sample_price")
            .IsRequired();

        builder.Property(p => p.SaleStatus)
            .HasColumnName("sale_status")
            .HasConversion<string>()
            .HasMaxLength(32)
            .IsRequired();

        builder.Property(p => p.StockQuantity)
            .HasColumnName("stock_quantity")
            .HasDefaultValue(0)
            .IsRequired();

        builder.Property(p => p.LowStockThreshold)
            .HasColumnName("low_stock_threshold")
            .HasDefaultValue(10)
            .IsRequired();

        builder.Property(p => p.DisplayOrder)
            .HasColumnName("display_order")
            .IsRequired();

        builder.Property(p => p.CreatedAtUtc)
            .HasColumnName("created_at_utc")
            .IsRequired();

        builder.Property(p => p.UpdatedAtUtc)
            .HasColumnName("updated_at_utc")
            .IsRequired();

        builder.Ignore(p => p.IsPurchasable);

        builder.HasIndex(p => p.Sku)
            .IsUnique()
            .HasDatabaseName("ux_products_sku");

        builder.HasIndex(p => p.Slug)
            .IsUnique()
            .HasDatabaseName("ux_products_slug");

        builder.HasIndex(p => new { p.Type, p.DisplayOrder })
            .HasDatabaseName("ix_products_type_display_order");
    }
}
