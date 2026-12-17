using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Store.Core.Domain.Entities;

namespace Store.Core.Infrastructure.Persistence.Configurations;

public sealed class WholesaleSettingConfiguration : IEntityTypeConfiguration<WholesaleSetting>
{
    public void Configure(EntityTypeBuilder<WholesaleSetting> builder)
    {
        builder.ToTable("wholesale_settings");

        builder.HasKey(w => w.Id)
            .HasName("pk_wholesale_settings");

        builder.Property(w => w.Id)
            .HasColumnName("id")
            .HasMaxLength(32)
            .IsRequired();

        builder.Property(w => w.HeroEyebrow)
            .HasColumnName("hero_eyebrow")
            .HasMaxLength(160)
            .IsRequired();

        builder.Property(w => w.HeroTitle)
            .HasColumnName("hero_title")
            .HasMaxLength(200)
            .IsRequired();

        builder.Property(w => w.HeroSubtitle)
            .HasColumnName("hero_subtitle")
            .HasMaxLength(500)
            .IsRequired();

        builder.Property(w => w.CatalogHeading)
            .HasColumnName("catalog_heading")
            .HasMaxLength(160)
            .IsRequired();

        builder.Property(w => w.CatalogSubtitle)
            .HasColumnName("catalog_subtitle")
            .HasMaxLength(500)
            .IsRequired();

        builder.Property(w => w.PriceColumnLabel)
            .HasColumnName("price_column_label")
            .HasMaxLength(120)
            .IsRequired();

        builder.Property(w => w.CartEyebrow)
            .HasColumnName("cart_eyebrow")
            .HasMaxLength(120)
            .IsRequired();

        builder.Property(w => w.CartTitle)
            .HasColumnName("cart_title")
            .HasMaxLength(120)
            .IsRequired();

        builder.Property(w => w.ShippingFeeLabel)
            .HasColumnName("shipping_fee_label")
            .HasMaxLength(120)
            .IsRequired();

        builder.Property(w => w.TotalSubLabel)
            .HasColumnName("total_sub_label")
            .HasMaxLength(120)
            .IsRequired();

        builder.Property(w => w.Footnote)
            .HasColumnName("footnote")
            .HasMaxLength(500)
            .IsRequired();

        builder.Property(w => w.CheckoutEyebrow)
            .HasColumnName("checkout_eyebrow")
            .HasMaxLength(120)
            .IsRequired();

        builder.Property(w => w.CheckoutNotice)
            .HasColumnName("checkout_notice")
            .HasMaxLength(500)
            .IsRequired();

        builder.Property(w => w.PaymentBadgesJson)
            .HasColumnName("payment_badges_json")
            .HasColumnType("jsonb")
            .HasDefaultValue("[\"VietQR\",\"COD\"]")
            .IsRequired();

        builder.Property(w => w.GroupsJson)
            .HasColumnName("groups_json")
            .HasColumnType("jsonb")
            .HasDefaultValue("[]")
            .IsRequired();

        builder.Property(w => w.UpdatedAtUtc)
            .HasColumnName("updated_at_utc")
            .IsRequired();
    }
}
