using Microsoft.EntityFrameworkCore;
using Store.Core.Domain.Entities;
using Store.Core.Domain.Models;
using Store.Core.Domain.Rules;
using Store.Core.Infrastructure.Persistence.Seed;

namespace Store.Api.Tests.Domain;

public sealed class WholesalePricingRulesTests
{
    [Fact]
    public void ResolveTier_WithThreeCustomMilestones_EvaluatesActiveNextAndShippingAccurately()
    {
        var tiers = new[]
        {
            new WholesaleTier
            {
                Id = Guid.NewGuid(), TierKey = "tier-1", Label = "Mốc 1",
                MinQuantity = 5, ShippingFeeVnd = 30_000, IsFreeShipping = false, SortOrder = 1, IsActive = true
            },
            new WholesaleTier
            {
                Id = Guid.NewGuid(), TierKey = "tier-2", Label = "Mốc 2",
                MinQuantity = 20, ShippingFeeVnd = 15_000, IsFreeShipping = false, SortOrder = 2, IsActive = true
            },
            new WholesaleTier
            {
                Id = Guid.NewGuid(), TierKey = "tier-3", Label = "Mốc Đại Lý",
                MinQuantity = 50, ShippingFeeVnd = 0, IsFreeShipping = true, SortOrder = 3, IsActive = true
            },
            new WholesaleTier
            {
                Id = Guid.NewGuid(), TierKey = "tier-disabled", Label = "Mốc ẩn",
                MinQuantity = 10, ShippingFeeVnd = 0, IsFreeShipping = true, SortOrder = 4, IsActive = false
            }
        };

        var belowMin = WholesalePricingRules.ResolveTier(4, tiers);
        Assert.Null(belowMin.ActiveTier);
        Assert.Equal("tier-1", belowMin.NextTier?.TierKey);
        Assert.Null(belowMin.ShippingFeeVnd);
        Assert.Equal(5, belowMin.MinOrderQuantity);
        Assert.Equal(50, belowMin.MaxMilestoneQuantity);

        var atTier1 = WholesalePricingRules.ResolveTier(12, tiers);
        Assert.Equal("tier-1", atTier1.ActiveTier?.TierKey);
        Assert.Equal("tier-2", atTier1.NextTier?.TierKey);
        Assert.Equal(30_000, atTier1.ShippingFeeVnd);
        Assert.Equal(1, atTier1.ActiveTierNumber);

        var atTier2 = WholesalePricingRules.ResolveTier(20, tiers);
        Assert.Equal("tier-2", atTier2.ActiveTier?.TierKey);
        Assert.Equal("tier-3", atTier2.NextTier?.TierKey);
        Assert.Equal(15_000, atTier2.ShippingFeeVnd);
        Assert.Equal(2, atTier2.ActiveTierNumber);

        var atTier3 = WholesalePricingRules.ResolveTier(65, tiers);
        Assert.Equal("tier-3", atTier3.ActiveTier?.TierKey);
        Assert.Null(atTier3.NextTier);
        Assert.Equal(0, atTier3.ShippingFeeVnd);
        Assert.Equal(3, atTier3.ActiveTierNumber);
    }

    [Fact]
    public void ResolveUnitPrice_UsesTierPriceAndFallsBackGracefullyWhenHigherTierMissing()
    {
        var tiers = WholesalePricingRules.OrderActiveTiers(
        [
            new WholesaleTier { TierKey = "tier-1", MinQuantity = 10, IsActive = true },
            new WholesaleTier { TierKey = "tier-2", MinQuantity = 30, IsActive = true },
            new WholesaleTier { TierKey = "tier-3", MinQuantity = 60, IsActive = true }
        ]);

        var product = new WholesaleProduct
        {
            Sku = "BAG-80X60",
            DefaultPriceVnd = 25_000,
            TierPricesJson = CmsJson.Serialize(new Dictionary<string, long>
            {
                ["tier-1"] = 22_000,
                ["tier-2"] = 19_500
            })
        };

        // Before first tier -> previews tier-1 price
        Assert.Equal(22_000, WholesalePricingRules.ResolveUnitPrice(product, null, tiers));
        // Tier 1 -> exact match
        Assert.Equal(22_000, WholesalePricingRules.ResolveUnitPrice(product, tiers[0], tiers));
        // Tier 2 -> exact match
        Assert.Equal(19_500, WholesalePricingRules.ResolveUnitPrice(product, tiers[1], tiers));
        // Tier 3 (no explicit override yet) -> falls back to nearest lower tier (tier-2)
        Assert.Equal(19_500, WholesalePricingRules.ResolveUnitPrice(product, tiers[2], tiers));
    }

    [Fact]
    public void ResolveRangeLabel_AutoFormatsWhenBlank()
    {
        var t1 = new WholesaleTier { MinQuantity = 15, RangeLabel = "" };
        var t2 = new WholesaleTier { MinQuantity = 40, RangeLabel = "" };

        Assert.Equal("15–39 sản phẩm", WholesalePricingRules.ResolveRangeLabel(t1, t2));
        Assert.Equal("Từ 40 sản phẩm", WholesalePricingRules.ResolveRangeLabel(t2, null));
    }

    [Fact]
    public void StorefrontDefaults_ProduceCompleteValidSeeds()
    {
        var content = StorefrontDefaults.CreateDefaultStorefrontContent();
        Assert.NotEmpty(content.Home.Hero.TitleLines);
        Assert.Contains(content.SiteMeta.HeaderNavLinks, l => l.To == "/tra-cuu-don" && l.Label == "Tra cứu đơn hàng");
        Assert.Equal(4, content.Home.UsageGuideSection.Steps.Count);
        Assert.Equal(6, content.Home.SingleBagSection.GiftThresholdSingleBags);

        var infoPages = StorefrontDefaults.CreateDefaultInfoPages();
        Assert.True(infoPages.Count >= 7);
        Assert.All(infoPages, p => Assert.NotEmpty(CmsJson.ParseInfoSections(p.SectionsJson)));

        var tiers = StorefrontDefaults.CreateDefaultWholesaleTiers();
        Assert.Equal(2, tiers.Count);

        var products = StorefrontDefaults.CreateDefaultWholesaleProducts();
        Assert.Equal(11, products.Count);
    }

    [Fact]
    public async Task SqliteInMemory_EnsureCreatedAndSeedAllSeeders_Succeeds()
    {
        await using var connection = new Microsoft.Data.Sqlite.SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();

        var options = new Microsoft.EntityFrameworkCore.DbContextOptionsBuilder<Store.Core.Infrastructure.Persistence.StoreDbContext>()
            .UseSqlite(connection)
            .Options;

        await using var db = new Store.Core.Infrastructure.Persistence.StoreDbContext(options);
        await db.Database.EnsureCreatedAsync();

        await new CatalogSeeder(db).SeedAsync();
        await new StorefrontContentSeeder(db).SeedAsync();
        await new WholesaleSeeder(db).SeedAsync();

        Assert.True(db.Products.Count() >= 16);
        Assert.Single(db.StorefrontSettings.ToList());
        Assert.True(db.InfoPages.Count() >= 7);
        Assert.Equal(2, db.WholesaleTiers.Count());
        Assert.Equal(11, db.WholesaleProducts.Count());
    }
}
