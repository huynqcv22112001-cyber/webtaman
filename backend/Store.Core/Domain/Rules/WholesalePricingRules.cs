using Store.Core.Domain.Entities;
using Store.Core.Domain.Models;

namespace Store.Core.Domain.Rules;

public sealed record WholesaleTierResolution(
    WholesaleTier? ActiveTier,
    WholesaleTier? NextTier,
    int ActiveTierNumber,
    int MinOrderQuantity,
    int MaxMilestoneQuantity,
    long? ShippingFeeVnd);

public static class WholesalePricingRules
{
    public static IReadOnlyList<WholesaleTier> OrderActiveTiers(IEnumerable<WholesaleTier> tiers) =>
        tiers
            .Where(t => t.IsActive && t.MinQuantity > 0)
            .OrderBy(t => t.MinQuantity)
            .ThenBy(t => t.SortOrder)
            .ToList();

    public static WholesaleTierResolution ResolveTier(
        int totalQuantity,
        IEnumerable<WholesaleTier> tiers)
    {
        var activeTiers = OrderActiveTiers(tiers);
        if (activeTiers.Count == 0)
        {
            return new WholesaleTierResolution(
                ActiveTier: null,
                NextTier: null,
                ActiveTierNumber: 0,
                MinOrderQuantity: 0,
                MaxMilestoneQuantity: 0,
                ShippingFeeVnd: null);
        }

        WholesaleTier? activeTier = null;
        var activeTierNumber = 0;
        WholesaleTier? nextTier = null;

        for (var i = 0; i < activeTiers.Count; i++)
        {
            var candidate = activeTiers[i];
            if (totalQuantity >= candidate.MinQuantity)
            {
                activeTier = candidate;
                activeTierNumber = i + 1;
            }
            else if (nextTier is null)
            {
                nextTier = candidate;
            }
        }

        var shipping = activeTier is null
            ? (long?)null
            : activeTier.IsFreeShipping
                ? 0L
                : Math.Max(0L, activeTier.ShippingFeeVnd);

        return new WholesaleTierResolution(
            ActiveTier: activeTier,
            NextTier: nextTier,
            ActiveTierNumber: activeTierNumber,
            MinOrderQuantity: activeTiers[0].MinQuantity,
            MaxMilestoneQuantity: activeTiers[^1].MinQuantity,
            ShippingFeeVnd: shipping);
    }

    public static long ResolveUnitPrice(
        WholesaleProduct product,
        WholesaleTier? activeTier,
        IReadOnlyList<WholesaleTier> orderedActiveTiers)
    {
        var tierPrices = CmsJson.ParseTierPrices(product.TierPricesJson);

        if (activeTier is not null
            && tierPrices.TryGetValue(activeTier.TierKey.Trim().ToLowerInvariant(), out var matchedPrice)
            && matchedPrice > 0)
        {
            return matchedPrice;
        }

        // If the current active tier does not have a custom override, fall back downwards to the nearest lower tier.
        if (activeTier is not null)
        {
            for (var i = orderedActiveTiers.Count - 1; i >= 0; i--)
            {
                var candidate = orderedActiveTiers[i];
                if (candidate.MinQuantity > activeTier.MinQuantity)
                {
                    continue;
                }

                if (tierPrices.TryGetValue(candidate.TierKey.Trim().ToLowerInvariant(), out var fallbackTierPrice)
                    && fallbackTierPrice > 0)
                {
                    return fallbackTierPrice;
                }
            }
        }

        // Before reaching the first milestone, preview the first active milestone price if available.
        var firstTier = orderedActiveTiers.FirstOrDefault();
        if (firstTier is not null
            && tierPrices.TryGetValue(firstTier.TierKey.Trim().ToLowerInvariant(), out var firstTierPrice)
            && firstTierPrice > 0)
        {
            return firstTierPrice;
        }

        return Math.Max(0L, product.DefaultPriceVnd);
    }

    public static string ResolveRangeLabel(WholesaleTier tier, WholesaleTier? nextTier)
    {
        if (!string.IsNullOrWhiteSpace(tier.RangeLabel))
        {
            return tier.RangeLabel.Trim();
        }

        return nextTier is not null && nextTier.MinQuantity > tier.MinQuantity
            ? $"{tier.MinQuantity}–{nextTier.MinQuantity - 1} sản phẩm"
            : $"Từ {tier.MinQuantity} sản phẩm";
    }
}
