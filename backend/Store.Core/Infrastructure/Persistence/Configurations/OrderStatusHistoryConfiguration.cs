using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Store.Core.Domain.Entities;

namespace Store.Core.Infrastructure.Persistence.Configurations;

public sealed class OrderStatusHistoryConfiguration : IEntityTypeConfiguration<OrderStatusHistory>
{
    public void Configure(EntityTypeBuilder<OrderStatusHistory> builder)
    {
        builder.ToTable("order_status_history");

        builder.HasKey(h => h.Id)
            .HasName("pk_order_status_history");

        builder.Property(h => h.Id)
            .HasColumnName("id");

        builder.Property(h => h.OrderId)
            .HasColumnName("order_id")
            .IsRequired();

        builder.Property(h => h.Status)
            .HasColumnName("status")
            .HasConversion<string>()
            .HasMaxLength(32)
            .IsRequired();

        builder.Property(h => h.RecordedAtUtc)
            .HasColumnName("recorded_at_utc")
            .IsRequired();

        builder.Property(h => h.UpdatedBySource)
            .HasColumnName("updated_by_source")
            .HasMaxLength(64)
            .IsRequired();

        builder.Property(h => h.Note)
            .HasColumnName("note")
            .HasMaxLength(500);

        builder.HasOne(h => h.Order)
            .WithMany(o => o.StatusHistory)
            .HasForeignKey(h => h.OrderId)
            .OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("fk_order_status_history_orders_order_id");

        builder.HasIndex(h => new { h.OrderId, h.RecordedAtUtc })
            .HasDatabaseName("ix_order_status_history_order_id_recorded_at_utc");
    }
}
