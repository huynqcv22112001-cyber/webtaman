using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Store.Core.Domain.Entities;

namespace Store.Core.Infrastructure.Persistence.Configurations;

public sealed class ComboItemConfiguration : IEntityTypeConfiguration<ComboItem>
{
    public void Configure(EntityTypeBuilder<ComboItem> builder)
    {
        builder.ToTable("combo_items", t =>
        {
            t.HasCheckConstraint(
                "ck_combo_items_quantity_positive",
                "quantity > 0");
        });

        builder.HasKey(c => new { c.ComboSku, c.ComponentSku })
            .HasName("pk_combo_items");

        builder.Property(c => c.ComboSku)
            .HasColumnName("combo_sku")
            .HasMaxLength(64)
            .IsRequired();

        builder.Property(c => c.ComponentSku)
            .HasColumnName("component_sku")
            .HasMaxLength(64)
            .IsRequired();

        builder.Property(c => c.Quantity)
            .HasColumnName("quantity")
            .IsRequired();

        builder.Property(c => c.SortOrder)
            .HasColumnName("sort_order")
            .IsRequired();

        builder.HasOne(c => c.ComboProduct)
            .WithMany(p => p.ComboComponents)
            .HasForeignKey(c => c.ComboSku)
            .HasPrincipalKey(p => p.Sku)
            .OnDelete(DeleteBehavior.Cascade)
            .HasConstraintName("fk_combo_items_products_combo_sku");

        builder.HasOne(c => c.ComponentProduct)
            .WithMany(p => p.UsedInCombos)
            .HasForeignKey(c => c.ComponentSku)
            .HasPrincipalKey(p => p.Sku)
            .OnDelete(DeleteBehavior.Restrict)
            .HasConstraintName("fk_combo_items_products_component_sku");

        builder.HasIndex(c => c.ComponentSku)
            .HasDatabaseName("ix_combo_items_component_sku");
    }
}
