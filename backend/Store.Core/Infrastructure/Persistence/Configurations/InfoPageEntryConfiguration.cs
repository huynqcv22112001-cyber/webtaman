using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Store.Core.Domain.Entities;

namespace Store.Core.Infrastructure.Persistence.Configurations;

public sealed class InfoPageEntryConfiguration : IEntityTypeConfiguration<InfoPageEntry>
{
    public void Configure(EntityTypeBuilder<InfoPageEntry> builder)
    {
        builder.ToTable("info_pages");

        builder.HasKey(p => p.Id)
            .HasName("pk_info_pages");

        builder.Property(p => p.Id)
            .HasColumnName("id");

        builder.Property(p => p.Slug)
            .HasColumnName("slug")
            .HasMaxLength(128)
            .IsRequired();

        builder.Property(p => p.NavLabel)
            .HasColumnName("nav_label")
            .HasMaxLength(120)
            .IsRequired();

        builder.Property(p => p.Title)
            .HasColumnName("title")
            .HasMaxLength(200)
            .IsRequired();

        builder.Property(p => p.Eyebrow)
            .HasColumnName("eyebrow")
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(p => p.Lead)
            .HasColumnName("lead")
            .HasMaxLength(1000)
            .IsRequired();

        builder.Property(p => p.ApprovalNotice)
            .HasColumnName("approval_notice")
            .HasMaxLength(1000);

        builder.Property(p => p.SectionsJson)
            .HasColumnName("sections_json")
            .HasColumnType("jsonb")
            .HasDefaultValue("[]")
            .IsRequired();

        builder.Property(p => p.SortOrder)
            .HasColumnName("sort_order")
            .IsRequired();

        builder.Property(p => p.IsPublished)
            .HasColumnName("is_published")
            .HasDefaultValue(true)
            .IsRequired();

        builder.Property(p => p.CreatedAtUtc)
            .HasColumnName("created_at_utc")
            .IsRequired();

        builder.Property(p => p.UpdatedAtUtc)
            .HasColumnName("updated_at_utc")
            .IsRequired();

        builder.HasIndex(p => p.Slug)
            .IsUnique()
            .HasDatabaseName("ux_info_pages_slug");

        builder.HasIndex(p => p.SortOrder)
            .HasDatabaseName("ix_info_pages_sort_order");
    }
}
