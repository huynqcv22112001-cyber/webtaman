using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Store.Core.Domain.Entities;

namespace Store.Core.Infrastructure.Persistence.Configurations;

public sealed class InventoryMovementConfiguration : IEntityTypeConfiguration<InventoryMovement>
{
    public void Configure(EntityTypeBuilder<InventoryMovement> builder)
    {
        builder.ToTable("inventory_movements", t =>
        {
            t.HasCheckConstraint(
                "ck_inventory_movements_stock_before_non_negative",
                "stock_before >= 0");
            t.HasCheckConstraint(
                "ck_inventory_movements_stock_after_non_negative",
                "stock_after >= 0");
        });

        builder.HasKey(m => m.Id)
            .HasName("pk_inventory_movements");

        builder.Property(m => m.Id)
            .HasColumnName("id");

        builder.Property(m => m.ProductId)
            .HasColumnName("product_id")
            .IsRequired();

        builder.Property(m => m.ProductSku)
            .HasColumnName("product_sku")
            .HasMaxLength(64)
            .IsRequired();

        builder.Property(m => m.MovementType)
            .HasColumnName("movement_type")
            .HasConversion<string>()
            .HasMaxLength(40)
            .IsRequired();

        builder.Property(m => m.QuantityDelta)
            .HasColumnName("quantity_delta")
            .IsRequired();

        builder.Property(m => m.StockBefore)
            .HasColumnName("stock_before")
            .IsRequired();

        builder.Property(m => m.StockAfter)
            .HasColumnName("stock_after")
            .IsRequired();

        builder.Property(m => m.ReferenceCode)
            .HasColumnName("reference_code")
            .HasMaxLength(64);

        builder.Property(m => m.Note)
            .HasColumnName("note")
            .HasMaxLength(500);

        builder.Property(m => m.CreatedBySource)
            .HasColumnName("created_by_source")
            .HasMaxLength(64)
            .IsRequired();

        builder.Property(m => m.CreatedAtUtc)
            .HasColumnName("created_at_utc")
            .IsRequired();

        builder.HasOne(m => m.Product)
            .WithMany(p => p.InventoryMovements)
            .HasForeignKey(m => m.ProductId)
            .OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("fk_inventory_movements_products_product_id");

        builder.HasIndex(m => new { m.ProductId, m.CreatedAtUtc })
            .HasDatabaseName("ix_inventory_movements_product_id_created_at_utc");

        builder.HasIndex(m => m.CreatedAtUtc)
            .HasDatabaseName("ix_inventory_movements_created_at_utc");
    }
}
