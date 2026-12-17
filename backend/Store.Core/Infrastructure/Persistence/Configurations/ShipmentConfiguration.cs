using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Store.Core.Domain.Entities;
using Store.Core.Domain.Enums;

namespace Store.Core.Infrastructure.Persistence.Configurations;

public sealed class ShipmentConfiguration : IEntityTypeConfiguration<Shipment>
{
    public void Configure(EntityTypeBuilder<Shipment> builder)
    {
        builder.ToTable("shipments", t =>
        {
            t.HasCheckConstraint("ck_shipments_cod_amount_non_negative", "cod_amount_vnd >= 0");
            t.HasCheckConstraint("ck_shipments_cod_collected_non_negative", "cod_collected_amount_vnd >= 0");
            t.HasCheckConstraint("ck_shipments_carrier_shipping_fee_non_negative", "carrier_shipping_fee_vnd >= 0");
            t.HasCheckConstraint("ck_shipments_carrier_cod_fee_non_negative", "carrier_cod_fee_vnd >= 0");
            t.HasCheckConstraint("ck_shipments_return_fee_non_negative", "return_fee_vnd >= 0");
        });

        builder.HasKey(s => s.Id)
            .HasName("pk_shipments");

        builder.Property(s => s.Id)
            .HasColumnName("id");

        builder.Property(s => s.OrderId)
            .HasColumnName("order_id")
            .IsRequired();

        builder.Property(s => s.CarrierId)
            .HasColumnName("carrier_id");

        builder.Property(s => s.CarrierName)
            .HasColumnName("carrier_name")
            .HasMaxLength(120)
            .IsRequired();

        builder.Property(s => s.CarrierServiceId)
            .HasColumnName("carrier_service_id");

        builder.Property(s => s.CarrierServiceName)
            .HasColumnName("carrier_service_name")
            .HasMaxLength(120);

        builder.Property(s => s.TrackingNumber)
            .HasColumnName("tracking_number")
            .HasMaxLength(120)
            .IsRequired();

        builder.Property(s => s.NhanhOrderId)
            .HasColumnName("nhanh_order_id")
            .HasMaxLength(64);

        builder.Property(s => s.ExternalOrderId)
            .HasColumnName("external_order_id")
            .HasMaxLength(64);

        builder.Property(s => s.IdempotencyKey)
            .HasColumnName("idempotency_key")
            .HasMaxLength(128);

        builder.Property(s => s.IsActive)
            .HasColumnName("is_active")
            .HasDefaultValue(true)
            .IsRequired();

        builder.Property(s => s.WeightGrams)
            .HasColumnName("weight_grams")
            .HasDefaultValue(0)
            .IsRequired();

        builder.Property(s => s.LengthCm)
            .HasColumnName("length_cm")
            .HasDefaultValue(0)
            .IsRequired();

        builder.Property(s => s.WidthCm)
            .HasColumnName("width_cm")
            .HasDefaultValue(0)
            .IsRequired();

        builder.Property(s => s.HeightCm)
            .HasColumnName("height_cm")
            .HasDefaultValue(0)
            .IsRequired();

        builder.Property(s => s.CodAmountVnd)
            .HasColumnName("cod_amount_vnd")
            .HasDefaultValue(0L)
            .IsRequired();

        builder.Property(s => s.DeliveryStatus)
            .HasColumnName("delivery_status")
            .HasConversion<string>()
            .HasMaxLength(32)
            .HasDefaultValue(ShipmentDeliveryStatus.WaybillCreated)
            .IsRequired();

        builder.Property(s => s.CarrierStatusCode)
            .HasColumnName("carrier_status_code")
            .HasMaxLength(64);

        builder.Property(s => s.CarrierStatusLabel)
            .HasColumnName("carrier_status_label")
            .HasMaxLength(200);

        builder.Property(s => s.CarrierUpdatedAtUtc)
            .HasColumnName("carrier_updated_at_utc");

        builder.Property(s => s.CodCollectedAmountVnd)
            .HasColumnName("cod_collected_amount_vnd")
            .HasDefaultValue(0L)
            .IsRequired();

        builder.Property(s => s.CarrierShippingFeeVnd)
            .HasColumnName("carrier_shipping_fee_vnd")
            .HasDefaultValue(0L)
            .IsRequired();

        builder.Property(s => s.CarrierCodFeeVnd)
            .HasColumnName("carrier_cod_fee_vnd")
            .HasDefaultValue(0L)
            .IsRequired();

        builder.Property(s => s.ReturnFeeVnd)
            .HasColumnName("return_fee_vnd")
            .HasDefaultValue(0L)
            .IsRequired();

        builder.Property(s => s.CodReconciliationStatus)
            .HasColumnName("cod_reconciliation_status")
            .HasConversion<string>()
            .HasMaxLength(32)
            .HasDefaultValue(CodReconciliationStatus.NotApplicable)
            .IsRequired();

        builder.Property(s => s.ReconciliationSource)
            .HasColumnName("reconciliation_source")
            .HasConversion<string>()
            .HasMaxLength(32)
            .HasDefaultValue(ReconciliationSource.None)
            .IsRequired();

        builder.Property(s => s.BankStatementReference)
            .HasColumnName("bank_statement_reference")
            .HasMaxLength(128);

        builder.Property(s => s.ReconciliationNote)
            .HasColumnName("reconciliation_note")
            .HasMaxLength(500);

        builder.Property(s => s.CodCollectedAtUtc)
            .HasColumnName("cod_collected_at_utc");

        builder.Property(s => s.ReconciledAtUtc)
            .HasColumnName("reconciled_at_utc");

        builder.Property(s => s.SettledAtUtc)
            .HasColumnName("settled_at_utc");

        builder.Property(s => s.LabelPrintUrl)
            .HasColumnName("label_print_url")
            .HasMaxLength(500);

        builder.Property(s => s.CreatedAtUtc)
            .HasColumnName("created_at_utc")
            .IsRequired();

        builder.Property(s => s.UpdatedAtUtc)
            .HasColumnName("updated_at_utc")
            .IsRequired();

        builder.HasOne(s => s.Order)
            .WithMany(o => o.Shipments)
            .HasForeignKey(s => s.OrderId)
            .OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("fk_shipments_orders_order_id");

        builder.HasIndex(s => s.OrderId)
            .HasDatabaseName("ix_shipments_order_id");

        builder.HasIndex(s => s.OrderId)
            .IsUnique()
            .HasFilter("is_active = true")
            .HasDatabaseName("ux_shipments_order_id_active");

        builder.HasIndex(s => s.TrackingNumber)
            .HasDatabaseName("ix_shipments_tracking_number");

        builder.HasIndex(s => s.NhanhOrderId)
            .HasFilter("nhanh_order_id IS NOT NULL")
            .HasDatabaseName("ix_shipments_nhanh_order_id");

        builder.HasIndex(s => s.ExternalOrderId)
            .HasFilter("external_order_id IS NOT NULL")
            .HasDatabaseName("ix_shipments_external_order_id");
    }
}
