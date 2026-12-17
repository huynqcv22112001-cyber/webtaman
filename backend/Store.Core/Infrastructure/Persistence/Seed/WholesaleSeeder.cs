using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Store.Core.Domain.Entities;

namespace Store.Core.Infrastructure.Persistence.Seed;

public sealed class WholesaleSeeder : IDataSeeder
{
    private readonly StoreDbContext _dbContext;
    private readonly ILogger<WholesaleSeeder> _logger;

    public WholesaleSeeder(StoreDbContext dbContext, ILogger<WholesaleSeeder>? logger = null)
    {
        _dbContext = dbContext;
        _logger = logger ?? NullLogger<WholesaleSeeder>.Instance;
    }

    public async Task SeedAsync(CancellationToken cancellationToken = default)
    {
        var hasChanged = false;

        var settingExists = await _dbContext.WholesaleSettings
            .AsNoTracking()
            .AnyAsync(s => s.Id == WholesaleSetting.DefaultId, cancellationToken);

        if (!settingExists)
        {
            _dbContext.WholesaleSettings.Add(StorefrontDefaults.CreateDefaultWholesaleSetting());
            hasChanged = true;
        }

        var anyTierExists = await _dbContext.WholesaleTiers
            .AsNoTracking()
            .AnyAsync(cancellationToken);

        if (!anyTierExists)
        {
            await _dbContext.WholesaleTiers.AddRangeAsync(
                StorefrontDefaults.CreateDefaultWholesaleTiers(),
                cancellationToken);
            hasChanged = true;
        }

        var anyProductExists = await _dbContext.WholesaleProducts
            .AsNoTracking()
            .AnyAsync(cancellationToken);

        if (!anyProductExists)
        {
            await _dbContext.WholesaleProducts.AddRangeAsync(
                StorefrontDefaults.CreateDefaultWholesaleProducts(),
                cancellationToken);
            hasChanged = true;
        }

        if (hasChanged)
        {
            await _dbContext.SaveChangesAsync(cancellationToken);
            _logger.LogInformation("Wholesale seed completed.");
        }
    }
}
