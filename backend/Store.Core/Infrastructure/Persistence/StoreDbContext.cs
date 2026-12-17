using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Store.Core.Domain.Entities;

namespace Store.Core.Infrastructure.Persistence;

public class StoreDbContext : DbContext
{
    public StoreDbContext(DbContextOptions<StoreDbContext> options)
        : base(options)
    {
    }

    public DbSet<Product> Products => Set<Product>();
    public DbSet<ProductImage> ProductImages => Set<ProductImage>();
    public DbSet<ComboItem> ComboItems => Set<ComboItem>();
    public DbSet<InventoryMovement> InventoryMovements => Set<InventoryMovement>();
    public DbSet<WholesaleSampleOrder> WholesaleSampleOrders => Set<WholesaleSampleOrder>();
    public DbSet<Order> Orders => Set<Order>();
    public DbSet<OrderItem> OrderItems => Set<OrderItem>();
    public DbSet<OrderStatusHistory> OrderStatusHistories => Set<OrderStatusHistory>();
    public DbSet<Shipment> Shipments => Set<Shipment>();
    public DbSet<AdminUser> AdminUsers => Set<AdminUser>();
    public DbSet<StorefrontSetting> StorefrontSettings => Set<StorefrontSetting>();
    public DbSet<InfoPageEntry> InfoPages => Set<InfoPageEntry>();
    public DbSet<WholesaleSetting> WholesaleSettings => Set<WholesaleSetting>();
    public DbSet<WholesaleTier> WholesaleTiers => Set<WholesaleTier>();
    public DbSet<WholesaleProduct> WholesaleProducts => Set<WholesaleProduct>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(StoreDbContext).Assembly);

        if (Database.IsSqlite())
        {
            ApplySqliteCompatibility(modelBuilder);
        }
    }

    private static void ApplySqliteCompatibility(ModelBuilder modelBuilder)
    {
        var stringArrayConverter = new ValueConverter<string[], string>(
            v => JsonSerializer.Serialize(v ?? Array.Empty<string>(), (JsonSerializerOptions?)null),
            v => string.IsNullOrWhiteSpace(v)
                ? Array.Empty<string>()
                : (JsonSerializer.Deserialize<string[]>(v, (JsonSerializerOptions?)null) ?? Array.Empty<string>()));

        var stringArrayComparer = new ValueComparer<string[]>(
            (a, b) => a != null && b != null && a.SequenceEqual(b),
            v => v.Aggregate(0, (acc, item) => HashCode.Combine(acc, item.GetHashCode())),
            v => v.ToArray());

        var dtoConverter = new ValueConverter<DateTimeOffset, long>(
            v => v.UtcTicks,
            v => new DateTimeOffset(v, TimeSpan.Zero));

        var nullableDtoConverter = new ValueConverter<DateTimeOffset?, long?>(
            v => v.HasValue ? v.Value.UtcTicks : null,
            v => v.HasValue ? new DateTimeOffset(v.Value, TimeSpan.Zero) : null);

        foreach (var entityType in modelBuilder.Model.GetEntityTypes())
        {
            foreach (var property in entityType.GetProperties())
            {
                if (string.Equals(property.GetColumnType(), "jsonb", StringComparison.OrdinalIgnoreCase))
                {
                    property.SetColumnType("TEXT");
                }

                if (property.ClrType == typeof(string[]))
                {
                    property.SetColumnType("TEXT");
                    property.SetValueConverter(stringArrayConverter);
                    property.SetValueComparer(stringArrayComparer);
                }
                else if (property.ClrType == typeof(DateTimeOffset))
                {
                    property.SetValueConverter(dtoConverter);
                }
                else if (property.ClrType == typeof(DateTimeOffset?))
                {
                    property.SetValueConverter(nullableDtoConverter);
                }
            }
        }
    }
}
