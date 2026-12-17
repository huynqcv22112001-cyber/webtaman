using Microsoft.EntityFrameworkCore;
using Store.Core.Infrastructure.Persistence;

namespace Store.Api.Tests.Domain;

public sealed class MigrationModelSnapshotTests
{
    [Fact]
    public void StoreDbContext_HasNoPendingModelChanges()
    {
        var options = new DbContextOptionsBuilder<StoreDbContext>()
            .UseNpgsql("Host=127.0.0.1;Port=5432;Database=taman_model_check;Username=taman;Password=check_only")
            .Options;

        using var dbContext = new StoreDbContext(options);

        Assert.False(dbContext.Database.HasPendingModelChanges());
    }
}
