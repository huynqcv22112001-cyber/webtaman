using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Store.Core.Domain.Entities;

namespace Store.Core.Infrastructure.Persistence.Configurations;

public sealed class WholesaleProductConfiguration : IEntityTypeConfiguration<WholesaleProduct>
{
    public void Configure(EntityTypeBuilder<WholesaleProduct> builder)
    {
        builder.ToTable("wholesale_products", t =>
        {
            t.HasCheckConstraint("ck_wholesale_products_default_price_non_negative", "default_price_vnd >= 0");
        });

        builder.HasKey(p => p.Id)
            .HasName("pk_wholesale_products");

        builder.Property(p => p.Id)
            .HasColumnName("id");

        builder.Property(p => p.Sku)
            .HasColumnName("sku")
            .HasMaxLength(64)
            .IsRequired();

        builder.Property(p => p.GroupId)
            .HasColumnName("group_id")
            .HasMaxLength(64)
            .IsRequired();

        builder.Property(p => p.Name)
            .HasColumnName("name")
            .HasMaxLength(200)
            .IsRequired();

        builder.Property(p => p.Unit)
            .HasColumnName("unit")
            .HasMaxLength(80)
            .IsRequired();

        builder.Property(p => p.ImageUrl)
            .HasColumnName("image_url")
            .HasMaxLength(512)
            .IsRequired();

        builder.Property(p => p.DefaultPriceVnd)
            .HasColumnName("default_price_vnd")
            .IsRequired();

        builder.Property(p => p.TierPricesJson)
            .HasColumnName("tier_prices_json")
            .HasColumnType("jsonb")
            .HasDefaultValue("{}")
            .IsRequired();

        builder.Property(p => p.SortOrder)
            .HasColumnName("sort_order")
            .IsRequired();

        builder.Property(p => p.IsActive)
            .HasColumnName("is_active")
            .HasDefaultValue(true)
            .IsRequired();

        builder.Property(p => p.UpdatedAtUtc)
            .HasColumnName("updated_at_utc")
            .IsRequired();

        builder.HasIndex(p => p.Sku)
            .IsUnique()
            .HasDatabaseName("ux_wholesale_products_sku");

        builder.HasIndex(p => new { p.GroupId, p.SortOrder })
            .HasDatabaseName("ix_wholesale_products_group_sort_order");
    }
}
