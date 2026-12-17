using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Store.Core.Domain.Entities;
using Store.Core.Domain.Models;
using Store.Core.Domain.Rules;
using Store.Core.Infrastructure.Options;
using Store.Core.Infrastructure.Persistence;
using Store.Core.Infrastructure.Persistence.Seed;

namespace Store.Api.Features.Checkout;

/// <summary>
/// Reads live single-bag gift threshold and gift SKU configured by Admin in StorefrontSettings,
/// falling back gracefully to GiftRuleOptions from appsettings when unavailable.
/// </summary>
public sealed class DatabaseGiftPolicy : IGiftPolicy
{
    private readonly StoreDbContext _dbContext;
    private readonly IOptionsMonitor<GiftRuleOptions> _fallbackOptions;
    private SingleBagPumpGiftPolicy? _resolved;

    public DatabaseGiftPolicy(
        StoreDbContext dbContext,
        IOptionsMonitor<GiftRuleOptions> fallbackOptions)
    {
        _dbContext = dbContext;
        _fallbackOptions = fallbackOptions;
    }

    public int SingleBagThreshold => ResolveInner().SingleBagThreshold;

    public IReadOnlyList<PricingLineItem> EvaluateGifts(
        IReadOnlyList<(Product Product, int Quantity)> purchaseItems,
        IReadOnlyDictionary<string, Product> catalogBySku,
        out int qualifyingSingleBagCount) =>
        ResolveInner().EvaluateGifts(purchaseItems, catalogBySku, out qualifyingSingleBagCount);

    private SingleBagPumpGiftPolicy ResolveInner()
    {
        if (_resolved is not null)
        {
            return _resolved;
        }

        var fallback = _fallbackOptions.CurrentValue;
        var threshold = fallback.SingleBagThreshold;
        var giftSku = fallback.GiftProductSku;

        try
        {
            var setting = _dbContext.StorefrontSettings
                .AsNoTracking()
                .FirstOrDefault(s => s.Id == StorefrontSetting.DefaultId);

            if (setting is not null)
            {
                var doc = CmsJson.DeserializeOrDefault(
                    setting.ContentJson,
                    StorefrontDefaults.CreateDefaultStorefrontContent);
                if (doc.Home.SingleBagSection.GiftThresholdSingleBags >= 0)
                {
                    threshold = doc.Home.SingleBagSection.GiftThresholdSingleBags;
                }
                if (!string.IsNullOrWhiteSpace(doc.Home.SingleBagSection.GiftProductSku))
                {
                    giftSku = doc.Home.SingleBagSection.GiftProductSku.Trim().ToUpperInvariant();
                }
            }
        }
        catch
        {
            // Keep appsettings fallback if database is unavailable in smoke/offline scenarios.
        }

        _resolved = new SingleBagPumpGiftPolicy(new GiftRuleParameters(
            SingleBagThreshold: threshold,
            GiftProductSku: giftSku,
            AllowMultipleGifts: fallback.AllowMultipleGifts));

        return _resolved;
    }
}
