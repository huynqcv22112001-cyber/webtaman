using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Store.Core.Domain.Entities;

namespace Store.Core.Infrastructure.Persistence.Configurations;

public sealed class OrderConfiguration : IEntityTypeConfiguration<Order>
{
    public void Configure(EntityTypeBuilder<Order> builder)
    {
        builder.ToTable("orders", t =>
        {
            t.HasCheckConstraint(
                "ck_orders_subtotal_vnd_non_negative",
                "subtotal_vnd >= 0");
            t.HasCheckConstraint(
                "ck_orders_shipping_fee_vnd_non_negative",
                "shipping_fee_vnd >= 0");
            t.HasCheckConstraint(
                "ck_orders_total_vnd_non_negative",
                "total_vnd >= 0");
            t.HasCheckConstraint(
                "ck_orders_paid_amount_vnd_non_negative",
                "paid_amount_vnd >= 0");
        });

        builder.Property(o => o.AdAttributionJson).HasColumnName("ad_attribution_json");
        builder.Property(o => o.MetaPurchasePayload).HasColumnName("meta_purchase_payload");
        builder.Property(o => o.MetaNextAttemptUtc).HasColumnName("meta_next_attempt_utc");
        builder.HasIndex(o => o.MetaNextAttemptUtc);

        builder.HasKey(o => o.Id)
            .HasName("pk_orders");

        builder.Property(o => o.Id)
            .HasColumnName("id");

        builder.Property(o => o.PublicOrderCode)
            .HasColumnName("public_order_code")
            .HasMaxLength(32)
            .IsRequired();

        builder.Property(o => o.IdempotencyKey)
            .HasColumnName("idempotency_key")
            .HasMaxLength(128)
            .IsRequired();

        builder.Property(o => o.RequestHash)
            .HasColumnName("request_hash")
            .HasMaxLength(128)
            .IsRequired();

        builder.Property(o => o.RecipientName)
            .HasColumnName("recipient_name")
            .HasMaxLength(150)
            .IsRequired();

        builder.Property(o => o.RecipientPhone)
            .HasColumnName("recipient_phone")
            .HasMaxLength(20)
            .IsRequired();

        builder.Property(o => o.ProvinceCode)
            .HasColumnName("province_code")
            .HasMaxLength(32)
            .IsRequired();

        builder.Property(o => o.ProvinceName)
            .HasColumnName("province_name")
            .HasMaxLength(120)
            .IsRequired();

        builder.Property(o => o.DistrictCode)
            .HasColumnName("district_code")
            .HasMaxLength(32)
            .IsRequired();

        builder.Property(o => o.DistrictName)
            .HasColumnName("district_name")
            .HasMaxLength(120)
            .IsRequired();

        builder.Property(o => o.WardCode)
            .HasColumnName("ward_code")
            .HasMaxLength(32)
            .IsRequired();

        builder.Property(o => o.WardName)
            .HasColumnName("ward_name")
            .HasMaxLength(120)
            .IsRequired();

        builder.Property(o => o.StreetAddress)
            .HasColumnName("street_address")
            .HasMaxLength(300)
            .IsRequired();

        builder.Property(o => o.Note)
            .HasColumnName("note")
            .HasMaxLength(1000);

        builder.Property(o => o.PaymentMethod)
            .HasColumnName("payment_method")
            .HasConversion<string>()
            .HasMaxLength(32)
            .IsRequired();

        builder.Property(o => o.SubtotalVnd)
            .HasColumnName("subtotal_vnd")
            .IsRequired();

        builder.Property(o => o.ShippingFeeVnd)
            .HasColumnName("shipping_fee_vnd")
            .IsRequired();

        builder.Property(o => o.TotalVnd)
            .HasColumnName("total_vnd")
            .IsRequired();

        builder.Property(o => o.PaidAmountVnd)
            .HasColumnName("paid_amount_vnd")
            .HasDefaultValue(0L)
            .IsRequired();

        builder.Property(o => o.PayOsOrderCode)
            .HasColumnName("payos_order_code");

        builder.Property(o => o.PayOsPaymentLinkId)
            .HasColumnName("payos_payment_link_id")
            .HasMaxLength(128);

        builder.Property(o => o.PayOsCheckoutUrl)
            .HasColumnName("payos_checkout_url")
            .HasMaxLength(500);

        builder.Property(o => o.PayOsQrCode)
            .HasColumnName("payos_qr_code")
            .HasMaxLength(1000);

        builder.Property(o => o.PaymentConfirmedAtUtc)
            .HasColumnName("payment_confirmed_at_utc");

        builder.Property(o => o.PaymentTransactionReference)
            .HasColumnName("payment_transaction_reference")
            .HasMaxLength(128);

        builder.Property(o => o.PackageWeightGrams)
            .HasColumnName("package_weight_grams");

        builder.Property(o => o.PackageLengthCm)
            .HasColumnName("package_length_cm");

        builder.Property(o => o.PackageWidthCm)
            .HasColumnName("package_width_cm");

        builder.Property(o => o.PackageHeightCm)
            .HasColumnName("package_height_cm");

        builder.Property(o => o.PackageConfirmedAtUtc)
            .HasColumnName("package_confirmed_at_utc");

        builder.Property(o => o.OperationalStatus)
            .HasColumnName("operational_status")
            .HasConversion<string>()
            .HasMaxLength(32)
            .IsRequired();

        builder.Property(o => o.PaymentStatus)
            .HasColumnName("payment_status")
            .HasConversion<string>()
            .HasMaxLength(48)
            .IsRequired();

        builder.Property(o => o.CreatedAtUtc)
            .HasColumnName("created_at_utc")
            .IsRequired();

        builder.Property(o => o.UpdatedAtUtc)
            .HasColumnName("updated_at_utc")
            .IsRequired();

        builder.HasIndex(o => o.PublicOrderCode)
            .IsUnique()
            .HasDatabaseName("ux_orders_public_order_code");

        builder.HasIndex(o => o.IdempotencyKey)
            .IsUnique()
            .HasDatabaseName("ux_orders_idempotency_key");

        builder.HasIndex(o => o.CreatedAtUtc)
            .HasDatabaseName("ix_orders_created_at_utc");

        builder.HasIndex(o => o.PayOsOrderCode)
            .IsUnique()
            .HasFilter("payos_order_code IS NOT NULL")
            .HasDatabaseName("ux_orders_payos_order_code");
    }
}
