using System.Text.Json;
using Store.Core.Domain.Models;

namespace Store.Admin.Api.Features.Admin;

public sealed record AdminStorefrontContentDto(
    StorefrontContentDocument Content,
    DateTimeOffset UpdatedAtUtc);

public sealed record UpdateStorefrontContentRequest(
    StorefrontContentDocument Content);

public sealed record AdminInfoPageDto(
    Guid Id,
    string Slug,
    string NavLabel,
    string Title,
    string Eyebrow,
    string Lead,
    string? ApprovalNotice,
    IReadOnlyList<InfoPageSectionData> Sections,
    int SortOrder,
    bool IsPublished,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset UpdatedAtUtc);

public sealed record AdminInfoPageListResponse(
    IReadOnlyList<AdminInfoPageDto> Items,
    int TotalCount);

public sealed record UpsertInfoPageRequest(
    string Slug,
    string NavLabel,
    string Title,
    string Eyebrow,
    string Lead,
    string? ApprovalNotice,
    IReadOnlyList<InfoPageSectionData> Sections,
    int SortOrder,
    bool IsPublished = true);

public sealed record AdminWholesaleSettingsDto(
    string HeroEyebrow,
    string HeroTitle,
    string HeroSubtitle,
    string CatalogHeading,
    string CatalogSubtitle,
    string PriceColumnLabel,
    string CartEyebrow,
    string CartTitle,
    string ShippingFeeLabel,
    string TotalSubLabel,
    string Footnote,
    string CheckoutEyebrow,
    string CheckoutNotice,
    IReadOnlyList<string> PaymentBadges,
    IReadOnlyList<WholesaleGroupData> Groups,
    DateTimeOffset UpdatedAtUtc);

public sealed record UpdateWholesaleSettingsRequest(
    string HeroEyebrow,
    string HeroTitle,
    string HeroSubtitle,
    string CatalogHeading,
    string CatalogSubtitle,
    string PriceColumnLabel,
    string CartEyebrow,
    string CartTitle,
    string ShippingFeeLabel,
    string TotalSubLabel,
    string Footnote,
    string CheckoutEyebrow,
    string CheckoutNotice,
    IReadOnlyList<string> PaymentBadges,
    IReadOnlyList<WholesaleGroupData> Groups);

public sealed record AdminWholesaleTierDto(
    Guid Id,
    string TierKey,
    string Label,
    string RangeLabel,
    string Description,
    int MinQuantity,
    long ShippingFeeVnd,
    bool IsFreeShipping,
    string? NoticeReached,
    int SortOrder,
    bool IsActive,
    DateTimeOffset UpdatedAtUtc);

public sealed record UpsertWholesaleTierRequest(
    string TierKey,
    string Label,
    string? RangeLabel,
    string Description,
    int MinQuantity,
    long ShippingFeeVnd,
    bool IsFreeShipping,
    string? NoticeReached,
    int SortOrder,
    bool IsActive = true);

public sealed record AdminWholesaleProductDto(
    Guid Id,
    string Sku,
    string GroupId,
    string Name,
    string Unit,
    string ImageUrl,
    long DefaultPriceVnd,
    IReadOnlyDictionary<string, long> TierPrices,
    int SortOrder,
    bool IsActive,
    DateTimeOffset UpdatedAtUtc);

public sealed record UpsertWholesaleProductRequest(
    string Sku,
    string GroupId,
    string Name,
    string Unit,
    string ImageUrl,
    long DefaultPriceVnd,
    IReadOnlyDictionary<string, long> TierPrices,
    int SortOrder,
    bool IsActive = true);

public sealed record AdminWholesaleOverviewDto(
    AdminWholesaleSettingsDto Settings,
    IReadOnlyList<AdminWholesaleTierDto> Tiers,
    IReadOnlyList<AdminWholesaleProductDto> Products,
    int OrdersCount);

public sealed record AdminWholesaleOrderDto(
    Guid Id,
    string Code,
    string Method,
    long Total,
    DateTimeOffset CreatedAtUtc,
    JsonElement Snapshot);

public sealed record AdminWholesaleOrderListResponse(
    IReadOnlyList<AdminWholesaleOrderDto> Items,
    int TotalCount);

public sealed record AdminMediaUploadResponse(
    string ImageUrl,
    string FileName,
    string Folder);
