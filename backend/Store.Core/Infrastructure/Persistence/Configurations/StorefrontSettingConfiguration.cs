using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Store.Core.Domain.Entities;

namespace Store.Core.Infrastructure.Persistence.Configurations;

public sealed class StorefrontSettingConfiguration : IEntityTypeConfiguration<StorefrontSetting>
{
    public void Configure(EntityTypeBuilder<StorefrontSetting> builder)
    {
        builder.ToTable("storefront_settings");

        builder.HasKey(s => s.Id)
            .HasName("pk_storefront_settings");

        builder.Property(s => s.Id)
            .HasColumnName("id")
            .HasMaxLength(32)
            .IsRequired();

        builder.Property(s => s.ContentJson)
            .HasColumnName("content_json")
            .HasColumnType("jsonb")
            .IsRequired();

        builder.Property(s => s.UpdatedAtUtc)
            .HasColumnName("updated_at_utc")
            .IsRequired();
    }
}
