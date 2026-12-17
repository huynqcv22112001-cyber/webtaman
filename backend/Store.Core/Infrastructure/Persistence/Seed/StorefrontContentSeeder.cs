using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Store.Core.Domain.Entities;
using Store.Core.Domain.Models;

namespace Store.Core.Infrastructure.Persistence.Seed;

public sealed class StorefrontContentSeeder : IDataSeeder
{
    private readonly StoreDbContext _dbContext;
    private readonly ILogger<StorefrontContentSeeder> _logger;

    public StorefrontContentSeeder(StoreDbContext dbContext, ILogger<StorefrontContentSeeder>? logger = null)
    {
        _dbContext = dbContext;
        _logger = logger ?? NullLogger<StorefrontContentSeeder>.Instance;
    }

    public async Task SeedAsync(CancellationToken cancellationToken = default)
    {
        var hasChanged = false;

        var existingSetting = await _dbContext.StorefrontSettings
            .FirstOrDefaultAsync(s => s.Id == StorefrontSetting.DefaultId, cancellationToken);

        var settingInserted = false;
        if (existingSetting is null)
        {
            _dbContext.StorefrontSettings.Add(new StorefrontSetting
            {
                Id = StorefrontSetting.DefaultId,
                ContentJson = CmsJson.Serialize(StorefrontDefaults.CreateDefaultStorefrontContent()),
                UpdatedAtUtc = StorefrontDefaults.SeedTimestampUtc
            });
            settingInserted = true;
            hasChanged = true;
        }
        else if (existingSetting.UpdatedAtUtc == StorefrontDefaults.SeedTimestampUtc)
        {
            var current = CmsJson.DeserializeOrDefault(
                existingSetting.ContentJson,
                StorefrontDefaults.CreateDefaultStorefrontContent);

            var hasTrackingLink = (current.SiteMeta.HeaderNavLinks ?? [])
                .Any(link => string.Equals(link.To?.Trim(), "/tra-cuu-don", StringComparison.OrdinalIgnoreCase));

            if (!hasTrackingLink)
            {
                var updatedLinks = (current.SiteMeta.HeaderNavLinks ?? [])
                    .Append(new NavLinkContent("Tra cứu đơn hàng", "/tra-cuu-don", IsHome: false, IsHashAnchor: false))
                    .ToList();

                var updatedDoc = current with
                {
                    SiteMeta = current.SiteMeta with
                    {
                        HeaderNavLinks = updatedLinks
                    }
                };

                existingSetting.ContentJson = CmsJson.Serialize(updatedDoc);
                hasChanged = true;
            }
        }

        var existingSlugs = await _dbContext.InfoPages
            .AsNoTracking()
            .Select(p => p.Slug)
            .ToListAsync(cancellationToken);

        var slugSet = new HashSet<string>(existingSlugs, StringComparer.OrdinalIgnoreCase);
        var defaultPages = StorefrontDefaults.CreateDefaultInfoPages();
        var pagesToInsert = defaultPages.Where(p => !slugSet.Contains(p.Slug)).ToList();

        if (pagesToInsert.Count > 0)
        {
            await _dbContext.InfoPages.AddRangeAsync(pagesToInsert, cancellationToken);
            hasChanged = true;
        }

        if (hasChanged)
        {
            await _dbContext.SaveChangesAsync(cancellationToken);
            _logger.LogInformation(
                "Storefront CMS seed completed: settingInserted={SettingInserted}, infoPagesInserted={InfoPageCount}.",
                settingInserted,
                pagesToInsert.Count);
        }
    }
}
