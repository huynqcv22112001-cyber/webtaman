using System.Text.Json;

namespace Store.Core.Domain.Models;

public sealed record ProductSuitableItemDto(
    string Icon,
    string Label);

public sealed record ProductDetailTabDto(
    string Id,
    string Title,
    string Content);

public sealed record NavLinkContent(
    string Label,
    string To,
    bool IsHome = false,
    bool IsHashAnchor = false);

public sealed record FooterLinkContent(
    string Label,
    string To);

public sealed record SiteMetaContent(
    string BrandName,
    string HeaderLogoUrl,
    string FooterDescription,
    string FooterCopyright,
    string ZaloOaUrl,
    string DeliveryEstimate,
    IReadOnlyList<NavLinkContent> HeaderNavLinks,
    IReadOnlyList<FooterLinkContent> FooterLinks);

public sealed record HomeHeroContent(
    string Eyebrow,
    IReadOnlyList<string> TitleLines,
    IReadOnlyList<string> LeadLines,
    string BackgroundImageUrl,
    string PrimaryCtaLabel,
    string PrimaryCtaHref,
    string SecondaryCtaLabel,
    string SecondaryCtaHref);

public sealed record HomeWarrantyContent(
    string Title,
    string Description);

public sealed record HomeComboSectionContent(
    string TitleTemplate,
    string Subtitle);

public sealed record HomeNeedChipContent(
    string Id,
    string Title,
    string SizeSummary);

public sealed record HomeSingleBagSectionContent(
    string Title,
    string NeedFilterLabel,
    IReadOnlyList<HomeNeedChipContent> NeedChips,
    int GiftThresholdSingleBags,
    string GiftProductSku,
    string GiftProgressPendingTemplate,
    string GiftProgressReachedText);

public sealed record HomeAccessorySectionContent(
    string Title);

public sealed record HomeUsageGuideStepContent(
    int StepNumber,
    string Title,
    string Description,
    string ImageUrl,
    string ImageAlt);

public sealed record HomeUsageGuideSectionContent(
    string Title,
    IReadOnlyList<HomeUsageGuideStepContent> Steps);

public sealed record CustomerReviewContent(
    string Id,
    string Customer,
    string Product,
    string Text,
    string ImageUrl,
    bool IsPublished = true);

public sealed record HomeReviewsSectionContent(
    string Title,
    string EmptyText,
    IReadOnlyList<CustomerReviewContent> Reviews);

public sealed record HomePageContent(
    HomeHeroContent Hero,
    HomeWarrantyContent Warranty,
    HomeComboSectionContent ComboSection,
    HomeSingleBagSectionContent SingleBagSection,
    HomeAccessorySectionContent AccessorySection,
    HomeUsageGuideSectionContent UsageGuideSection,
    HomeReviewsSectionContent ReviewsSection);

public sealed record ProductDetailConfigContent(
    string SuitableTabLabel,
    string UsageTabLabel,
    string WarrantyTabLabel,
    string SingleBagPromoTemplate,
    string DefaultUsageGuide,
    string DefaultWarrantyInfo,
    string WarrantyPolicyLinkLabel,
    string WarrantyPolicyLinkTo);

public sealed record ShowcaseAnnotationContent(
    string Id,
    string Label,
    string Position,
    int DelayMs);

public sealed record ShowcaseFeaturedItemContent(
    string Sku,
    string Slug,
    string DisplayTitle,
    string Subtitle,
    string DimensionsLabel,
    string ImageUrl,
    string ImageAlt,
    string GlowColor,
    string TitleColor,
    double ScaleFactor = 1.0);

public sealed record ShowcaseMetricContent(
    string Value,
    string Label);

public sealed record ShowcaseEditorialContent(
    string Eyebrow,
    string Heading,
    string Body,
    string BackgroundImageUrl,
    IReadOnlyList<ShowcaseMetricContent> Metrics,
    string PrimaryCtaLabel,
    string PrimaryCtaTo,
    string SecondaryCtaLabel,
    string SecondaryCtaTo);

public sealed record ShowcasePageContent(
    string HeroTitle,
    string HeroSubtitle,
    string HeroImageUrl,
    string HeroImageAlt,
    string HeroCtaLabel,
    IReadOnlyList<ShowcaseAnnotationContent> HeroAnnotations,
    string CarouselEyebrow,
    string CarouselSubheading,
    IReadOnlyList<ShowcaseFeaturedItemContent> FeaturedItems,
    ShowcaseEditorialContent Editorial);

public sealed record StorefrontContentDocument(
    SiteMetaContent SiteMeta,
    HomePageContent Home,
    ProductDetailConfigContent ProductDetail,
    ShowcasePageContent Showcase);

public sealed record InfoPageSectionData(
    string Id,
    string Heading,
    string Summary,
    IReadOnlyList<string> OutlinePoints,
    bool PendingMerchantCopy,
    string? BadgeLabel = null);

public sealed record WholesaleGroupData(
    string Id,
    string Label,
    string Title,
    int SortOrder);

public static class CmsJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        PropertyNameCaseInsensitive = true
    };

    public static string Serialize<T>(T value) => JsonSerializer.Serialize(value, Options);

    public static T DeserializeOrDefault<T>(string? json, Func<T> fallbackFactory)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return fallbackFactory();
        }

        try
        {
            return JsonSerializer.Deserialize<T>(json, Options) ?? fallbackFactory();
        }
        catch (JsonException)
        {
            return fallbackFactory();
        }
    }

    public static IReadOnlyList<ProductSuitableItemDto> ParseSuitableItems(string? json) =>
        DeserializeOrDefault<List<ProductSuitableItemDto>>(json, () => []);

    public static IReadOnlyList<ProductDetailTabDto> ParseDetailTabs(string? json) =>
        DeserializeOrDefault<List<ProductDetailTabDto>>(json, () => []);

    public static IReadOnlyList<InfoPageSectionData> ParseInfoSections(string? json) =>
        DeserializeOrDefault<List<InfoPageSectionData>>(json, () => []);

    public static IReadOnlyList<WholesaleGroupData> ParseWholesaleGroups(string? json) =>
        DeserializeOrDefault<List<WholesaleGroupData>>(json, () => []);

    public static IReadOnlyList<string> ParseStringList(string? json) =>
        DeserializeOrDefault<List<string>>(json, () => []);

    public static Dictionary<string, long> ParseTierPrices(string? json)
    {
        var raw = DeserializeOrDefault<Dictionary<string, long>>(json, () => new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase));
        var normalized = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);
        foreach (var (key, value) in raw)
        {
            if (!string.IsNullOrWhiteSpace(key) && value >= 0)
            {
                normalized[key.Trim().ToLowerInvariant()] = value;
            }
        }
        return normalized;
    }
}
