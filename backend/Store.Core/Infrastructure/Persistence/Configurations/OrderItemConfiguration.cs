using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Store.Core.Domain.Entities;

namespace Store.Core.Infrastructure.Persistence.Configurations;

public sealed class OrderItemConfiguration : IEntityTypeConfiguration<OrderItem>
{
    public void Configure(EntityTypeBuilder<OrderItem> builder)
    {
        builder.ToTable("order_items", t =>
        {
            t.HasCheckConstraint(
                "ck_order_items_quantity_positive",
                "quantity > 0");
            t.HasCheckConstraint(
                "ck_order_items_unit_price_vnd_non_negative",
                "unit_price_vnd >= 0");
            t.HasCheckConstraint(
                "ck_order_items_line_total_vnd_non_negative",
                "line_total_vnd >= 0");
            t.HasCheckConstraint(
                "ck_order_items_gift_zero_price",
                "(line_type <> 'Gift' OR unit_price_vnd = 0)");
        });

        builder.HasKey(i => i.Id)
            .HasName("pk_order_items");

        builder.Property(i => i.Id)
            .HasColumnName("id");

        builder.Property(i => i.OrderId)
            .HasColumnName("order_id")
            .IsRequired();

        builder.Property(i => i.ProductSku)
            .HasColumnName("product_sku")
            .HasMaxLength(64)
            .IsRequired();

        builder.Property(i => i.ProductNameSnapshot)
            .HasColumnName("product_name_snapshot")
            .HasMaxLength(200)
            .IsRequired();

        builder.Property(i => i.UnitPriceVnd)
            .HasColumnName("unit_price_vnd")
            .IsRequired();

        builder.Property(i => i.Quantity)
            .HasColumnName("quantity")
            .IsRequired();

        builder.Property(i => i.LineType)
            .HasColumnName("line_type")
            .HasConversion<string>()
            .HasMaxLength(32)
            .IsRequired();

        builder.Property(i => i.LineTotalVnd)
            .HasColumnName("line_total_vnd")
            .IsRequired();

        builder.HasOne(i => i.Order)
            .WithMany(o => o.Items)
            .HasForeignKey(i => i.OrderId)
            .OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("fk_order_items_orders_order_id");

        builder.HasIndex(i => i.OrderId)
            .HasDatabaseName("ix_order_items_order_id");
    }
}
