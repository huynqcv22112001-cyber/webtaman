using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Store.Core.Domain.Entities;

namespace Store.Core.Infrastructure.Persistence.Configurations;

public sealed class WholesaleTierConfiguration : IEntityTypeConfiguration<WholesaleTier>
{
    public void Configure(EntityTypeBuilder<WholesaleTier> builder)
    {
        builder.ToTable("wholesale_tiers", t =>
        {
            t.HasCheckConstraint("ck_wholesale_tiers_min_quantity_positive", "min_quantity >= 1");
            t.HasCheckConstraint("ck_wholesale_tiers_shipping_fee_non_negative", "shipping_fee_vnd >= 0");
        });

        builder.HasKey(t => t.Id)
            .HasName("pk_wholesale_tiers");

        builder.Property(t => t.Id)
            .HasColumnName("id");

        builder.Property(t => t.TierKey)
            .HasColumnName("tier_key")
            .HasMaxLength(64)
            .IsRequired();

        builder.Property(t => t.Label)
            .HasColumnName("label")
            .HasMaxLength(80)
            .IsRequired();

        builder.Property(t => t.RangeLabel)
            .HasColumnName("range_label")
            .HasMaxLength(120)
            .IsRequired();

        builder.Property(t => t.Description)
            .HasColumnName("description")
            .HasMaxLength(240)
            .IsRequired();

        builder.Property(t => t.MinQuantity)
            .HasColumnName("min_quantity")
            .IsRequired();

        builder.Property(t => t.ShippingFeeVnd)
            .HasColumnName("shipping_fee_vnd")
            .IsRequired();

        builder.Property(t => t.IsFreeShipping)
            .HasColumnName("is_free_shipping")
            .IsRequired();

        builder.Property(t => t.NoticeReached)
            .HasColumnName("notice_reached")
            .HasMaxLength(240);

        builder.Property(t => t.SortOrder)
            .HasColumnName("sort_order")
            .IsRequired();

        builder.Property(t => t.IsActive)
            .HasColumnName("is_active")
            .HasDefaultValue(true)
            .IsRequired();

        builder.Property(t => t.UpdatedAtUtc)
            .HasColumnName("updated_at_utc")
            .IsRequired();

        builder.HasIndex(t => t.TierKey)
            .IsUnique()
            .HasDatabaseName("ux_wholesale_tiers_tier_key");

        builder.HasIndex(t => new { t.IsActive, t.MinQuantity })
            .HasDatabaseName("ix_wholesale_tiers_active_min_quantity");
    }
}
