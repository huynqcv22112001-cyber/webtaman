using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Store.Core.Domain.Entities;
using Store.Core.Domain.Exceptions;
using Store.Core.Domain.Models;
using Store.Core.Infrastructure.Options;
using Store.Core.Infrastructure.Persistence;
using Store.Core.Infrastructure.Persistence.Seed;
using Store.Core.Web;

namespace Store.Admin.Api.Features.Admin;

public sealed class AdminCmsAndWholesaleEndpoints : IEndpoint
{
    private static readonly HashSet<string> AllowedImageExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"
    };

    private static readonly HashSet<string> AllowedImageContentTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"
    };

    private static readonly HashSet<string> AllowedUploadFolders = new(StringComparer.OrdinalIgnoreCase)
    {
        "cms", "guides", "reviews", "wholesale", "showcase", "products"
    };

    public void MapEndpoints(IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/admin")
            .WithTags("Admin CMS & Wholesale")
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy);

        // Storefront CMS Settings
        group.MapGet("/storefront", HandleGetStorefrontContentAsync)
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy)
            .WithName("GetAdminStorefrontContent")
            .Produces<AdminStorefrontContentDto>(StatusCodes.Status200OK);

        group.MapPut("/storefront", HandleUpdateStorefrontContentAsync)
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy)
            .WithName("UpdateAdminStorefrontContent")
            .Produces<AdminStorefrontContentDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest);

        // Info / Guide Pages (/thong-tin/:slug)
        group.MapGet("/info-pages", HandleListInfoPagesAsync)
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy)
            .WithName("ListAdminInfoPages")
            .Produces<AdminInfoPageListResponse>(StatusCodes.Status200OK);

        group.MapPost("/info-pages", HandleCreateInfoPageAsync)
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy)
            .WithName("CreateAdminInfoPage")
            .Produces<AdminInfoPageDto>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPut("/info-pages/{id:guid}", HandleUpdateInfoPageAsync)
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy)
            .WithName("UpdateAdminInfoPage")
            .Produces<AdminInfoPageDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapDelete("/info-pages/{id:guid}", HandleDeleteInfoPageAsync)
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy)
            .WithName("DeleteAdminInfoPage")
            .Produces(StatusCodes.Status204NoContent)
            .ProducesProblem(StatusCodes.Status404NotFound);

        // Wholesale Config, Milestones (Tiers), Products & Orders
        group.MapGet("/wholesale", HandleGetWholesaleOverviewAsync)
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy)
            .WithName("GetAdminWholesaleOverview")
            .Produces<AdminWholesaleOverviewDto>(StatusCodes.Status200OK);

        group.MapPut("/wholesale/settings", HandleUpdateWholesaleSettingsAsync)
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy)
            .WithName("UpdateAdminWholesaleSettings")
            .Produces<AdminWholesaleSettingsDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest);

        group.MapPost("/wholesale/tiers", HandleCreateWholesaleTierAsync)
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy)
            .WithName("CreateAdminWholesaleTier")
            .Produces<AdminWholesaleTierDto>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPut("/wholesale/tiers/{id:guid}", HandleUpdateWholesaleTierAsync)
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy)
            .WithName("UpdateAdminWholesaleTier")
            .Produces<AdminWholesaleTierDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapDelete("/wholesale/tiers/{id:guid}", HandleDeleteWholesaleTierAsync)
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy)
            .WithName("DeleteAdminWholesaleTier")
            .Produces(StatusCodes.Status204NoContent)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPost("/wholesale/products", HandleCreateWholesaleProductAsync)
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy)
            .WithName("CreateAdminWholesaleProduct")
            .Produces<AdminWholesaleProductDto>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPut("/wholesale/products/{id:guid}", HandleUpdateWholesaleProductAsync)
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy)
            .WithName("UpdateAdminWholesaleProduct")
            .Produces<AdminWholesaleProductDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapDelete("/wholesale/products/{id:guid}", HandleDeleteWholesaleProductAsync)
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy)
            .WithName("DeleteAdminWholesaleProduct")
            .Produces(StatusCodes.Status204NoContent)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapGet("/wholesale/orders", HandleListWholesaleOrdersAsync)
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy)
            .WithName("ListAdminWholesaleOrders")
            .Produces<AdminWholesaleOrderListResponse>(StatusCodes.Status200OK);

        // Generic CMS Media Upload
        group.MapPost("/media/upload", HandleUploadMediaAsync)
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy)
            .DisableAntiforgery()
            .WithName("UploadAdminMedia")
            .Produces<AdminMediaUploadResponse>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest);
    }

    // -------------------------------------------------------------------------
    // Storefront CMS
    // -------------------------------------------------------------------------

    private static async Task<IResult> HandleGetStorefrontContentAsync(
        StoreDbContext dbContext,
        CancellationToken ct)
    {
        var row = await dbContext.StorefrontSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == StorefrontSetting.DefaultId, ct);

        var content = row is null
            ? StorefrontDefaults.CreateDefaultStorefrontContent()
            : CmsJson.DeserializeOrDefault(row.ContentJson, StorefrontDefaults.CreateDefaultStorefrontContent);

        return TypedResults.Ok(new AdminStorefrontContentDto(
            Content: content,
            UpdatedAtUtc: row?.UpdatedAtUtc ?? StorefrontDefaults.SeedTimestampUtc));
    }

    private static async Task<IResult> HandleUpdateStorefrontContentAsync(
        UpdateStorefrontContentRequest request,
        StoreDbContext dbContext,
        CancellationToken ct)
    {
        if (request?.Content is null)
        {
            throw ValidationError("Nội dung cấu hình trang chủ không được để trống.");
        }

        var content = SanitizeStorefrontContent(request.Content);
        var utcNow = DateTimeOffset.UtcNow;

        var row = await dbContext.StorefrontSettings
            .FirstOrDefaultAsync(s => s.Id == StorefrontSetting.DefaultId, ct);

        if (row is null)
        {
            row = new StorefrontSetting
            {
                Id = StorefrontSetting.DefaultId,
                ContentJson = CmsJson.Serialize(content),
                UpdatedAtUtc = utcNow
            };
            dbContext.StorefrontSettings.Add(row);
        }
        else
        {
            row.ContentJson = CmsJson.Serialize(content);
            row.UpdatedAtUtc = utcNow;
        }

        await dbContext.SaveChangesAsync(ct);

        return TypedResults.Ok(new AdminStorefrontContentDto(content, row.UpdatedAtUtc));
    }

    private static StorefrontContentDocument SanitizeStorefrontContent(StorefrontContentDocument doc)
    {
        var defaults = StorefrontDefaults.CreateDefaultStorefrontContent();
        var site = doc.SiteMeta ?? defaults.SiteMeta;
        var home = doc.Home ?? defaults.Home;
        var detail = doc.ProductDetail ?? defaults.ProductDetail;
        var showcase = doc.Showcase ?? defaults.Showcase;

        var giftThreshold = Math.Clamp(home.SingleBagSection?.GiftThresholdSingleBags ?? 6, 0, 999);

        var sanitizedSteps = (home.UsageGuideSection?.Steps ?? defaults.Home.UsageGuideSection.Steps)
            .Where(s => s is not null && !string.IsNullOrWhiteSpace(s.Title))
            .Select((s, idx) => new HomeUsageGuideStepContent(
                StepNumber: idx + 1,
                Title: TrimMax(s.Title, 160),
                Description: TrimMax(s.Description, 600),
                ImageUrl: TrimMax(s.ImageUrl, 512),
                ImageAlt: TrimMax(string.IsNullOrWhiteSpace(s.ImageAlt) ? s.Title : s.ImageAlt, 256)))
            .ToList();

        var sanitizedChips = (home.SingleBagSection?.NeedChips ?? defaults.Home.SingleBagSection.NeedChips)
            .Where(c => c is not null && !string.IsNullOrWhiteSpace(c.Id) && !string.IsNullOrWhiteSpace(c.Title))
            .Select(c => new HomeNeedChipContent(
                Id: NormalizeSlugLike(c.Id, 64),
                Title: TrimMax(c.Title, 80),
                SizeSummary: TrimMax(c.SizeSummary, 160)))
            .DistinctBy(c => c.Id, StringComparer.OrdinalIgnoreCase)
            .ToList();

        var sanitizedReviews = (home.ReviewsSection?.Reviews ?? [])
            .Where(r => r is not null && !string.IsNullOrWhiteSpace(r.Customer) && !string.IsNullOrWhiteSpace(r.Text))
            .Select((r, idx) => new CustomerReviewContent(
                Id: string.IsNullOrWhiteSpace(r.Id) ? $"rev-{idx + 1}-{Guid.NewGuid():N}" : TrimMax(r.Id, 64),
                Customer: TrimMax(r.Customer, 120),
                Product: TrimMax(r.Product, 160),
                Text: TrimMax(r.Text, 1200),
                ImageUrl: TrimMax(r.ImageUrl, 512),
                IsPublished: r.IsPublished))
            .ToList();

        var sanitizedHeaderLinks = (site.HeaderNavLinks ?? defaults.SiteMeta.HeaderNavLinks)
            .Where(l => l is not null && !string.IsNullOrWhiteSpace(l.Label) && !string.IsNullOrWhiteSpace(l.To))
            .Select(l => new NavLinkContent(
                Label: TrimMax(l.Label, 80),
                To: TrimMax(l.To, 256),
                IsHome: l.IsHome || l.To.Trim() == "/",
                IsHashAnchor: l.IsHashAnchor || l.To.Contains('#')))
            .ToList();

        var sanitizedFooterLinks = (site.FooterLinks ?? defaults.SiteMeta.FooterLinks)
            .Where(l => l is not null && !string.IsNullOrWhiteSpace(l.Label) && !string.IsNullOrWhiteSpace(l.To))
            .Select(l => new FooterLinkContent(
                Label: TrimMax(l.Label, 80),
                To: TrimMax(l.To, 256)))
            .ToList();

        var sanitizedShowcaseItems = (showcase.FeaturedItems ?? defaults.Showcase.FeaturedItems)
            .Where(i => i is not null && !string.IsNullOrWhiteSpace(i.Sku))
            .Select(i => new ShowcaseFeaturedItemContent(
                Sku: TrimMax(i.Sku, 64).ToUpperInvariant(),
                Slug: TrimMax(i.Slug, 128).ToLowerInvariant(),
                DisplayTitle: TrimMax(i.DisplayTitle, 120),
                Subtitle: TrimMax(i.Subtitle, 500),
                DimensionsLabel: TrimMax(i.DimensionsLabel, 80),
                ImageUrl: TrimMax(i.ImageUrl, 512),
                ImageAlt: TrimMax(i.ImageAlt, 256),
                GlowColor: string.IsNullOrWhiteSpace(i.GlowColor) ? "rgba(116, 162, 122, 0.64)" : TrimMax(i.GlowColor, 64),
                TitleColor: string.IsNullOrWhiteSpace(i.TitleColor) ? "#B5DBB9" : TrimMax(i.TitleColor, 32),
                ScaleFactor: i.ScaleFactor is >= 0.5 and <= 1.5 ? i.ScaleFactor : 1.0))
            .ToList();

        var sanitizedAnnotations = (showcase.HeroAnnotations ?? defaults.Showcase.HeroAnnotations)
            .Where(a => a is not null && !string.IsNullOrWhiteSpace(a.Label))
            .Select((a, idx) => new ShowcaseAnnotationContent(
                Id: string.IsNullOrWhiteSpace(a.Id) ? $"note-{idx + 1}" : TrimMax(a.Id, 64),
                Label: TrimMax(a.Label, 120),
                Position: a.Position is "leftTop" or "leftBottom" or "rightTop" or "rightMid" or "rightBottom"
                    ? a.Position
                    : "rightTop",
                DelayMs: Math.Clamp(a.DelayMs, 0, 2000)))
            .ToList();

        var sanitizedMetrics = (showcase.Editorial?.Metrics ?? defaults.Showcase.Editorial.Metrics)
            .Where(m => m is not null && !string.IsNullOrWhiteSpace(m.Value))
            .Select(m => new ShowcaseMetricContent(
                Value: TrimMax(m.Value, 40),
                Label: TrimMax(m.Label, 120)))
            .ToList();

        return new StorefrontContentDocument(
            SiteMeta: new SiteMetaContent(
                BrandName: TrimMaxOrDefault(site.BrandName, defaults.SiteMeta.BrandName, 80),
                HeaderLogoUrl: TrimMaxOrDefault(site.HeaderLogoUrl, defaults.SiteMeta.HeaderLogoUrl, 512),
                FooterDescription: TrimMax(site.FooterDescription, 300),
                FooterCopyright: TrimMax(site.FooterCopyright, 200),
                ZaloOaUrl: TrimMax(site.ZaloOaUrl, 512),
                DeliveryEstimate: TrimMax(site.DeliveryEstimate, 300),
                HeaderNavLinks: sanitizedHeaderLinks.Count > 0 ? sanitizedHeaderLinks : defaults.SiteMeta.HeaderNavLinks,
                FooterLinks: sanitizedFooterLinks.Count > 0 ? sanitizedFooterLinks : defaults.SiteMeta.FooterLinks),
            Home: new HomePageContent(
                Hero: new HomeHeroContent(
                    Eyebrow: TrimMax(home.Hero?.Eyebrow, 160),
                    TitleLines: (home.Hero?.TitleLines ?? defaults.Home.Hero.TitleLines)
                        .Where(line => !string.IsNullOrWhiteSpace(line))
                        .Select(line => TrimMax(line, 160))
                        .ToList(),
                    LeadLines: (home.Hero?.LeadLines ?? defaults.Home.Hero.LeadLines)
                        .Where(line => !string.IsNullOrWhiteSpace(line))
                        .Select(line => TrimMax(line, 300))
                        .ToList(),
                    BackgroundImageUrl: TrimMaxOrDefault(home.Hero?.BackgroundImageUrl, defaults.Home.Hero.BackgroundImageUrl, 512),
                    PrimaryCtaLabel: TrimMaxOrDefault(home.Hero?.PrimaryCtaLabel, defaults.Home.Hero.PrimaryCtaLabel, 80),
                    PrimaryCtaHref: TrimMaxOrDefault(home.Hero?.PrimaryCtaHref, defaults.Home.Hero.PrimaryCtaHref, 200),
                    SecondaryCtaLabel: TrimMaxOrDefault(home.Hero?.SecondaryCtaLabel, defaults.Home.Hero.SecondaryCtaLabel, 80),
                    SecondaryCtaHref: TrimMaxOrDefault(home.Hero?.SecondaryCtaHref, defaults.Home.Hero.SecondaryCtaHref, 200)),
                Warranty: new HomeWarrantyContent(
                    Title: TrimMax(home.Warranty?.Title, 200),
                    Description: TrimMax(home.Warranty?.Description, 400)),
                ComboSection: new HomeComboSectionContent(
                    TitleTemplate: TrimMaxOrDefault(home.ComboSection?.TitleTemplate, defaults.Home.ComboSection.TitleTemplate, 160),
                    Subtitle: TrimMax(home.ComboSection?.Subtitle, 400)),
                SingleBagSection: new HomeSingleBagSectionContent(
                    Title: TrimMaxOrDefault(home.SingleBagSection?.Title, defaults.Home.SingleBagSection.Title, 160),
                    NeedFilterLabel: TrimMaxOrDefault(home.SingleBagSection?.NeedFilterLabel, defaults.Home.SingleBagSection.NeedFilterLabel, 120),
                    NeedChips: sanitizedChips,
                    GiftThresholdSingleBags: giftThreshold,
                    GiftProductSku: TrimMaxOrDefault(home.SingleBagSection?.GiftProductSku, defaults.Home.SingleBagSection.GiftProductSku, 64).ToUpperInvariant(),
                    GiftProgressPendingTemplate: TrimMaxOrDefault(home.SingleBagSection?.GiftProgressPendingTemplate, defaults.Home.SingleBagSection.GiftProgressPendingTemplate, 240),
                    GiftProgressReachedText: TrimMaxOrDefault(home.SingleBagSection?.GiftProgressReachedText, defaults.Home.SingleBagSection.GiftProgressReachedText, 240)),
                AccessorySection: new HomeAccessorySectionContent(
                    Title: TrimMaxOrDefault(home.AccessorySection?.Title, defaults.Home.AccessorySection.Title, 160)),
                UsageGuideSection: new HomeUsageGuideSectionContent(
                    Title: TrimMaxOrDefault(home.UsageGuideSection?.Title, defaults.Home.UsageGuideSection.Title, 160),
                    Steps: sanitizedSteps),
                ReviewsSection: new HomeReviewsSectionContent(
                    Title: TrimMaxOrDefault(home.ReviewsSection?.Title, defaults.Home.ReviewsSection.Title, 160),
                    EmptyText: TrimMaxOrDefault(home.ReviewsSection?.EmptyText, defaults.Home.ReviewsSection.EmptyText, 240),
                    Reviews: sanitizedReviews)),
            ProductDetail: new ProductDetailConfigContent(
                SuitableTabLabel: TrimMaxOrDefault(detail.SuitableTabLabel, defaults.ProductDetail.SuitableTabLabel, 80),
                UsageTabLabel: TrimMaxOrDefault(detail.UsageTabLabel, defaults.ProductDetail.UsageTabLabel, 80),
                WarrantyTabLabel: TrimMaxOrDefault(detail.WarrantyTabLabel, defaults.ProductDetail.WarrantyTabLabel, 80),
                SingleBagPromoTemplate: TrimMaxOrDefault(detail.SingleBagPromoTemplate, defaults.ProductDetail.SingleBagPromoTemplate, 300),
                DefaultUsageGuide: TrimMaxOrDefault(detail.DefaultUsageGuide, defaults.ProductDetail.DefaultUsageGuide, 2000),
                DefaultWarrantyInfo: TrimMaxOrDefault(detail.DefaultWarrantyInfo, defaults.ProductDetail.DefaultWarrantyInfo, 2000),
                WarrantyPolicyLinkLabel: TrimMaxOrDefault(detail.WarrantyPolicyLinkLabel, defaults.ProductDetail.WarrantyPolicyLinkLabel, 120),
                WarrantyPolicyLinkTo: TrimMaxOrDefault(detail.WarrantyPolicyLinkTo, defaults.ProductDetail.WarrantyPolicyLinkTo, 200)),
            Showcase: new ShowcasePageContent(
                HeroTitle: TrimMaxOrDefault(showcase.HeroTitle, defaults.Showcase.HeroTitle, 160),
                HeroSubtitle: TrimMax(showcase.HeroSubtitle, 300),
                HeroImageUrl: TrimMaxOrDefault(showcase.HeroImageUrl, defaults.Showcase.HeroImageUrl, 512),
                HeroImageAlt: TrimMax(showcase.HeroImageAlt, 256),
                HeroCtaLabel: TrimMaxOrDefault(showcase.HeroCtaLabel, defaults.Showcase.HeroCtaLabel, 100),
                HeroAnnotations: sanitizedAnnotations,
                CarouselEyebrow: TrimMaxOrDefault(showcase.CarouselEyebrow, defaults.Showcase.CarouselEyebrow, 160),
                CarouselSubheading: TrimMax(showcase.CarouselSubheading, 300),
                FeaturedItems: sanitizedShowcaseItems.Count > 0 ? sanitizedShowcaseItems : defaults.Showcase.FeaturedItems,
                Editorial: new ShowcaseEditorialContent(
                    Eyebrow: TrimMax(showcase.Editorial?.Eyebrow, 120),
                    Heading: TrimMax(showcase.Editorial?.Heading, 240),
                    Body: TrimMax(showcase.Editorial?.Body, 1500),
                    BackgroundImageUrl: TrimMaxOrDefault(showcase.Editorial?.BackgroundImageUrl, defaults.Showcase.Editorial.BackgroundImageUrl, 512),
                    Metrics: sanitizedMetrics,
                    PrimaryCtaLabel: TrimMaxOrDefault(showcase.Editorial?.PrimaryCtaLabel, defaults.Showcase.Editorial.PrimaryCtaLabel, 100),
                    PrimaryCtaTo: TrimMaxOrDefault(showcase.Editorial?.PrimaryCtaTo, defaults.Showcase.Editorial.PrimaryCtaTo, 200),
                    SecondaryCtaLabel: TrimMaxOrDefault(showcase.Editorial?.SecondaryCtaLabel, defaults.Showcase.Editorial.SecondaryCtaLabel, 100),
                    SecondaryCtaTo: TrimMaxOrDefault(showcase.Editorial?.SecondaryCtaTo, defaults.Showcase.Editorial.SecondaryCtaTo, 200))));
    }

    // -------------------------------------------------------------------------
    // Info & Guide Pages (/thong-tin/:slug)
    // -------------------------------------------------------------------------

    private static async Task<IResult> HandleListInfoPagesAsync(
        StoreDbContext dbContext,
        CancellationToken ct)
    {
        var pages = await dbContext.InfoPages
            .AsNoTracking()
            .OrderBy(p => p.SortOrder)
            .ThenBy(p => p.Title)
            .ToListAsync(ct);

        if (pages.Count == 0)
        {
            pages = StorefrontDefaults.CreateDefaultInfoPages().OrderBy(p => p.SortOrder).ToList();
        }

        var items = pages.Select(ToAdminInfoPageDto).ToList();
        return TypedResults.Ok(new AdminInfoPageListResponse(items, items.Count));
    }

    private static async Task<IResult> HandleCreateInfoPageAsync(
        UpsertInfoPageRequest request,
        StoreDbContext dbContext,
        CancellationToken ct)
    {
        var validated = ValidateInfoPage(request);
        var slugExists = await dbContext.InfoPages
            .AsNoTracking()
            .AnyAsync(p => p.Slug.ToLower() == validated.Slug, ct);

        if (slugExists)
        {
            throw new DomainException(
                errorCode: "INFO_PAGE_SLUG_CONFLICT",
                title: "Trùng đường dẫn trang thông tin",
                detail: $"Đường dẫn '/thong-tin/{validated.Slug}' đã tồn tại.",
                statusCode: StatusCodes.Status409Conflict);
        }

        var now = DateTimeOffset.UtcNow;
        var entity = new InfoPageEntry
        {
            Id = Guid.NewGuid(),
            Slug = validated.Slug,
            NavLabel = validated.NavLabel,
            Title = validated.Title,
            Eyebrow = validated.Eyebrow,
            Lead = validated.Lead,
            ApprovalNotice = validated.ApprovalNotice,
            SectionsJson = CmsJson.Serialize(validated.Sections),
            SortOrder = validated.SortOrder,
            IsPublished = validated.IsPublished,
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };

        dbContext.InfoPages.Add(entity);
        await dbContext.SaveChangesAsync(ct);

        return TypedResults.Created($"/api/admin/info-pages/{entity.Id}", ToAdminInfoPageDto(entity));
    }

    private static async Task<IResult> HandleUpdateInfoPageAsync(
        Guid id,
        UpsertInfoPageRequest request,
        StoreDbContext dbContext,
        CancellationToken ct)
    {
        var entity = await dbContext.InfoPages.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (entity is null)
        {
            throw new DomainException(
                errorCode: "INFO_PAGE_NOT_FOUND",
                title: "Không tìm thấy trang thông tin",
                detail: $"Không tìm thấy trang thông tin '{id}'.",
                statusCode: StatusCodes.Status404NotFound);
        }

        var validated = ValidateInfoPage(request);
        var slugConflict = await dbContext.InfoPages
            .AsNoTracking()
            .AnyAsync(p => p.Id != id && p.Slug.ToLower() == validated.Slug, ct);

        if (slugConflict)
        {
            throw new DomainException(
                errorCode: "INFO_PAGE_SLUG_CONFLICT",
                title: "Trùng đường dẫn trang thông tin",
                detail: $"Đường dẫn '/thong-tin/{validated.Slug}' đã được dùng bởi trang khác.",
                statusCode: StatusCodes.Status409Conflict);
        }

        entity.Slug = validated.Slug;
        entity.NavLabel = validated.NavLabel;
        entity.Title = validated.Title;
        entity.Eyebrow = validated.Eyebrow;
        entity.Lead = validated.Lead;
        entity.ApprovalNotice = validated.ApprovalNotice;
        entity.SectionsJson = CmsJson.Serialize(validated.Sections);
        entity.SortOrder = validated.SortOrder;
        entity.IsPublished = validated.IsPublished;
        entity.UpdatedAtUtc = DateTimeOffset.UtcNow;

        await dbContext.SaveChangesAsync(ct);

        return TypedResults.Ok(ToAdminInfoPageDto(entity));
    }

    private static async Task<IResult> HandleDeleteInfoPageAsync(
        Guid id,
        StoreDbContext dbContext,
        CancellationToken ct)
    {
        var entity = await dbContext.InfoPages.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (entity is null)
        {
            throw new DomainException(
                errorCode: "INFO_PAGE_NOT_FOUND",
                title: "Không tìm thấy trang thông tin",
                detail: $"Không tìm thấy trang thông tin '{id}'.",
                statusCode: StatusCodes.Status404NotFound);
        }

        dbContext.InfoPages.Remove(entity);
        await dbContext.SaveChangesAsync(ct);

        return TypedResults.NoContent();
    }

    // -------------------------------------------------------------------------
    // Wholesale Settings, Milestones (Tiers), Products & Orders
    // -------------------------------------------------------------------------

    private static async Task<IResult> HandleGetWholesaleOverviewAsync(
        StoreDbContext dbContext,
        CancellationToken ct)
    {
        var settings = await dbContext.WholesaleSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == WholesaleSetting.DefaultId, ct)
            ?? StorefrontDefaults.CreateDefaultWholesaleSetting();

        var tiers = await dbContext.WholesaleTiers
            .AsNoTracking()
            .OrderBy(t => t.MinQuantity)
            .ThenBy(t => t.SortOrder)
            .ToListAsync(ct);

        if (tiers.Count == 0)
        {
            tiers = StorefrontDefaults.CreateDefaultWholesaleTiers().ToList();
        }

        var products = await dbContext.WholesaleProducts
            .AsNoTracking()
            .OrderBy(p => p.SortOrder)
            .ThenBy(p => p.Name)
            .ToListAsync(ct);

        if (products.Count == 0)
        {
            products = StorefrontDefaults.CreateDefaultWholesaleProducts().ToList();
        }

        var ordersCount = await dbContext.WholesaleSampleOrders.AsNoTracking().CountAsync(ct);

        return TypedResults.Ok(new AdminWholesaleOverviewDto(
            Settings: ToAdminWholesaleSettingsDto(settings),
            Tiers: tiers.Select(ToAdminWholesaleTierDto).ToList(),
            Products: products.Select(ToAdminWholesaleProductDto).ToList(),
            OrdersCount: ordersCount));
    }

    private static async Task<IResult> HandleUpdateWholesaleSettingsAsync(
        UpdateWholesaleSettingsRequest request,
        StoreDbContext dbContext,
        CancellationToken ct)
    {
        if (request is null)
        {
            throw ValidationError("Dữ liệu cấu hình mua sỉ không được để trống.");
        }

        var groups = (request.Groups ?? [])
            .Where(g => g is not null && !string.IsNullOrWhiteSpace(g.Id) && !string.IsNullOrWhiteSpace(g.Label))
            .Select((g, idx) => new WholesaleGroupData(
                Id: NormalizeSlugLike(g.Id, 64),
                Label: TrimMax(g.Label, 80),
                Title: TrimMax(string.IsNullOrWhiteSpace(g.Title) ? g.Label : g.Title, 160),
                SortOrder: g.SortOrder > 0 ? g.SortOrder : idx + 1))
            .DistinctBy(g => g.Id, StringComparer.OrdinalIgnoreCase)
            .OrderBy(g => g.SortOrder)
            .ToList();

        if (groups.Count == 0)
        {
            throw ValidationError("Cần ít nhất một nhóm sản phẩm sỉ (ví dụ: Túi khóa zip, Phụ kiện).");
        }

        var badges = (request.PaymentBadges ?? [])
            .Where(b => !string.IsNullOrWhiteSpace(b))
            .Select(b => TrimMax(b, 40))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        var now = DateTimeOffset.UtcNow;
        var entity = await dbContext.WholesaleSettings
            .FirstOrDefaultAsync(s => s.Id == WholesaleSetting.DefaultId, ct);

        if (entity is null)
        {
            entity = new WholesaleSetting { Id = WholesaleSetting.DefaultId };
            dbContext.WholesaleSettings.Add(entity);
        }

        entity.HeroEyebrow = TrimMax(request.HeroEyebrow, 160);
        entity.HeroTitle = RequireText(request.HeroTitle, 200, "Tiêu đề trang mua sỉ");
        entity.HeroSubtitle = TrimMax(request.HeroSubtitle, 500);
        entity.CatalogHeading = TrimMax(request.CatalogHeading, 160);
        entity.CatalogSubtitle = TrimMax(request.CatalogSubtitle, 500);
        entity.PriceColumnLabel = TrimMax(request.PriceColumnLabel, 120);
        entity.CartEyebrow = TrimMax(request.CartEyebrow, 120);
        entity.CartTitle = RequireText(request.CartTitle, 120, "Tiêu đề giỏ sỉ");
        entity.ShippingFeeLabel = TrimMax(request.ShippingFeeLabel, 120);
        entity.TotalSubLabel = TrimMax(request.TotalSubLabel, 120);
        entity.Footnote = TrimMax(request.Footnote, 500);
        entity.CheckoutEyebrow = TrimMax(request.CheckoutEyebrow, 120);
        entity.CheckoutNotice = TrimMax(request.CheckoutNotice, 500);
        entity.PaymentBadgesJson = CmsJson.Serialize(badges.Count > 0 ? badges : ["VietQR", "COD"]);
        entity.GroupsJson = CmsJson.Serialize(groups);
        entity.UpdatedAtUtc = now;

        await dbContext.SaveChangesAsync(ct);

        return TypedResults.Ok(ToAdminWholesaleSettingsDto(entity));
    }

    private static async Task<IResult> HandleCreateWholesaleTierAsync(
        UpsertWholesaleTierRequest request,
        StoreDbContext dbContext,
        CancellationToken ct)
    {
        var validated = ValidateWholesaleTier(request);

        var keyConflict = await dbContext.WholesaleTiers
            .AsNoTracking()
            .AnyAsync(t => t.TierKey.ToLower() == validated.TierKey, ct);
        if (keyConflict)
        {
            throw new DomainException(
                errorCode: "WHOLESALE_TIER_KEY_CONFLICT",
                title: "Trùng mã mốc giỏ sỉ",
                detail: $"Mã mốc '{validated.TierKey}' đã tồn tại.",
                statusCode: StatusCodes.Status409Conflict);
        }

        if (validated.IsActive)
        {
            var qtyConflict = await dbContext.WholesaleTiers
                .AsNoTracking()
                .AnyAsync(t => t.IsActive && t.MinQuantity == validated.MinQuantity, ct);
            if (qtyConflict)
            {
                throw new DomainException(
                    errorCode: "WHOLESALE_TIER_QUANTITY_CONFLICT",
                    title: "Trùng số lượng tối thiểu của mốc đang bật",
                    detail: $"Đã có một mốc đang bật với ngưỡng {validated.MinQuantity} sản phẩm. Hãy chọn ngưỡng khác.",
                    statusCode: StatusCodes.Status409Conflict);
            }
        }

        var entity = new WholesaleTier
        {
            Id = Guid.NewGuid(),
            TierKey = validated.TierKey,
            Label = validated.Label,
            RangeLabel = validated.RangeLabel,
            Description = validated.Description,
            MinQuantity = validated.MinQuantity,
            ShippingFeeVnd = validated.IsFreeShipping ? 0 : validated.ShippingFeeVnd,
            IsFreeShipping = validated.IsFreeShipping,
            NoticeReached = validated.NoticeReached,
            SortOrder = validated.SortOrder,
            IsActive = validated.IsActive,
            UpdatedAtUtc = DateTimeOffset.UtcNow
        };

        dbContext.WholesaleTiers.Add(entity);
        await dbContext.SaveChangesAsync(ct);

        return TypedResults.Created($"/api/admin/wholesale/tiers/{entity.Id}", ToAdminWholesaleTierDto(entity));
    }

    private static async Task<IResult> HandleUpdateWholesaleTierAsync(
        Guid id,
        UpsertWholesaleTierRequest request,
        StoreDbContext dbContext,
        CancellationToken ct)
    {
        var entity = await dbContext.WholesaleTiers.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (entity is null)
        {
            throw new DomainException(
                errorCode: "WHOLESALE_TIER_NOT_FOUND",
                title: "Không tìm thấy mốc giỏ sỉ",
                detail: $"Không tìm thấy mốc giỏ sỉ '{id}'.",
                statusCode: StatusCodes.Status404NotFound);
        }

        var validated = ValidateWholesaleTier(request);

        var keyConflict = await dbContext.WholesaleTiers
            .AsNoTracking()
            .AnyAsync(t => t.Id != id && t.TierKey.ToLower() == validated.TierKey, ct);
        if (keyConflict)
        {
            throw new DomainException(
                errorCode: "WHOLESALE_TIER_KEY_CONFLICT",
                title: "Trùng mã mốc giỏ sỉ",
                detail: $"Mã mốc '{validated.TierKey}' đã được dùng bởi mốc khác.",
                statusCode: StatusCodes.Status409Conflict);
        }

        if (validated.IsActive)
        {
            var qtyConflict = await dbContext.WholesaleTiers
                .AsNoTracking()
                .AnyAsync(t => t.Id != id && t.IsActive && t.MinQuantity == validated.MinQuantity, ct);
            if (qtyConflict)
            {
                throw new DomainException(
                    errorCode: "WHOLESALE_TIER_QUANTITY_CONFLICT",
                    title: "Trùng số lượng tối thiểu của mốc đang bật",
                    detail: $"Đã có mốc khác đang bật với ngưỡng {validated.MinQuantity} sản phẩm.",
                    statusCode: StatusCodes.Status409Conflict);
            }
        }
        else
        {
            var otherActiveCount = await dbContext.WholesaleTiers
                .AsNoTracking()
                .CountAsync(t => t.Id != id && t.IsActive, ct);
            if (otherActiveCount == 0)
            {
                throw new DomainException(
                    errorCode: "WHOLESALE_LAST_ACTIVE_TIER",
                    title: "Cần ít nhất một mốc giỏ sỉ đang bật",
                    detail: "Không thể tắt mốc cuối cùng vì giỏ sỉ cần ít nhất 1 mốc số lượng hoạt động.",
                    statusCode: StatusCodes.Status409Conflict);
            }
        }

        var oldTierKey = entity.TierKey;

        entity.TierKey = validated.TierKey;
        entity.Label = validated.Label;
        entity.RangeLabel = validated.RangeLabel;
        entity.Description = validated.Description;
        entity.MinQuantity = validated.MinQuantity;
        entity.ShippingFeeVnd = validated.IsFreeShipping ? 0 : validated.ShippingFeeVnd;
        entity.IsFreeShipping = validated.IsFreeShipping;
        entity.NoticeReached = validated.NoticeReached;
        entity.SortOrder = validated.SortOrder;
        entity.IsActive = validated.IsActive;
        entity.UpdatedAtUtc = DateTimeOffset.UtcNow;

        // If tier key was renamed, migrate keys inside WholesaleProducts.TierPricesJson seamlessly.
        if (!string.Equals(oldTierKey, validated.TierKey, StringComparison.OrdinalIgnoreCase))
        {
            var allProducts = await dbContext.WholesaleProducts.ToListAsync(ct);
            foreach (var prod in allProducts)
            {
                var prices = CmsJson.ParseTierPrices(prod.TierPricesJson);
                if (prices.Remove(oldTierKey.Trim().ToLowerInvariant(), out var existingPrice))
                {
                    prices[validated.TierKey] = existingPrice;
                    prod.TierPricesJson = CmsJson.Serialize(prices);
                    prod.UpdatedAtUtc = entity.UpdatedAtUtc;
                }
            }
        }

        await dbContext.SaveChangesAsync(ct);

        return TypedResults.Ok(ToAdminWholesaleTierDto(entity));
    }

    private static async Task<IResult> HandleDeleteWholesaleTierAsync(
        Guid id,
        StoreDbContext dbContext,
        CancellationToken ct)
    {
        var entity = await dbContext.WholesaleTiers.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (entity is null)
        {
            throw new DomainException(
                errorCode: "WHOLESALE_TIER_NOT_FOUND",
                title: "Không tìm thấy mốc giỏ sỉ",
                detail: $"Không tìm thấy mốc giỏ sỉ '{id}'.",
                statusCode: StatusCodes.Status404NotFound);
        }

        if (entity.IsActive)
        {
            var otherActiveCount = await dbContext.WholesaleTiers
                .AsNoTracking()
                .CountAsync(t => t.Id != id && t.IsActive, ct);
            if (otherActiveCount == 0)
            {
                throw new DomainException(
                    errorCode: "WHOLESALE_LAST_ACTIVE_TIER",
                    title: "Không thể xóa mốc hoạt động cuối cùng",
                    detail: "Giỏ sỉ phải có ít nhất 1 mốc số lượng đang bật.",
                    statusCode: StatusCodes.Status409Conflict);
            }
        }

        dbContext.WholesaleTiers.Remove(entity);
        await dbContext.SaveChangesAsync(ct);

        return TypedResults.NoContent();
    }

    private static async Task<IResult> HandleCreateWholesaleProductAsync(
        UpsertWholesaleProductRequest request,
        StoreDbContext dbContext,
        CancellationToken ct)
    {
        var validated = ValidateWholesaleProduct(request);

        var skuConflict = await dbContext.WholesaleProducts
            .AsNoTracking()
            .AnyAsync(p => p.Sku.ToUpper() == validated.Sku, ct);
        if (skuConflict)
        {
            throw new DomainException(
                errorCode: "WHOLESALE_PRODUCT_SKU_CONFLICT",
                title: "Trùng mã SKU sản phẩm sỉ",
                detail: $"Mã SKU '{validated.Sku}' đã tồn tại trong bảng giá sỉ.",
                statusCode: StatusCodes.Status409Conflict);
        }

        var entity = new WholesaleProduct
        {
            Id = Guid.NewGuid(),
            Sku = validated.Sku,
            GroupId = validated.GroupId,
            Name = validated.Name,
            Unit = validated.Unit,
            ImageUrl = validated.ImageUrl,
            DefaultPriceVnd = validated.DefaultPriceVnd,
            TierPricesJson = CmsJson.Serialize(validated.TierPrices),
            SortOrder = validated.SortOrder,
            IsActive = validated.IsActive,
            UpdatedAtUtc = DateTimeOffset.UtcNow
        };

        dbContext.WholesaleProducts.Add(entity);
        await dbContext.SaveChangesAsync(ct);

        return TypedResults.Created($"/api/admin/wholesale/products/{entity.Id}", ToAdminWholesaleProductDto(entity));
    }

    private static async Task<IResult> HandleUpdateWholesaleProductAsync(
        Guid id,
        UpsertWholesaleProductRequest request,
        StoreDbContext dbContext,
        CancellationToken ct)
    {
        var entity = await dbContext.WholesaleProducts.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (entity is null)
        {
            throw new DomainException(
                errorCode: "WHOLESALE_PRODUCT_NOT_FOUND",
                title: "Không tìm thấy sản phẩm sỉ",
                detail: $"Không tìm thấy sản phẩm sỉ '{id}'.",
                statusCode: StatusCodes.Status404NotFound);
        }

        var validated = ValidateWholesaleProduct(request);

        var skuConflict = await dbContext.WholesaleProducts
            .AsNoTracking()
            .AnyAsync(p => p.Id != id && p.Sku.ToUpper() == validated.Sku, ct);
        if (skuConflict)
        {
            throw new DomainException(
                errorCode: "WHOLESALE_PRODUCT_SKU_CONFLICT",
                title: "Trùng mã SKU sản phẩm sỉ",
                detail: $"Mã SKU '{validated.Sku}' đã thuộc sản phẩm sỉ khác.",
                statusCode: StatusCodes.Status409Conflict);
        }

        entity.Sku = validated.Sku;
        entity.GroupId = validated.GroupId;
        entity.Name = validated.Name;
        entity.Unit = validated.Unit;
        entity.ImageUrl = validated.ImageUrl;
        entity.DefaultPriceVnd = validated.DefaultPriceVnd;
        entity.TierPricesJson = CmsJson.Serialize(validated.TierPrices);
        entity.SortOrder = validated.SortOrder;
        entity.IsActive = validated.IsActive;
        entity.UpdatedAtUtc = DateTimeOffset.UtcNow;

        await dbContext.SaveChangesAsync(ct);

        return TypedResults.Ok(ToAdminWholesaleProductDto(entity));
    }

    private static async Task<IResult> HandleDeleteWholesaleProductAsync(
        Guid id,
        StoreDbContext dbContext,
        CancellationToken ct)
    {
        var entity = await dbContext.WholesaleProducts.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (entity is null)
        {
            throw new DomainException(
                errorCode: "WHOLESALE_PRODUCT_NOT_FOUND",
                title: "Không tìm thấy sản phẩm sỉ",
                detail: $"Không tìm thấy sản phẩm sỉ '{id}'.",
                statusCode: StatusCodes.Status404NotFound);
        }

        dbContext.WholesaleProducts.Remove(entity);
        await dbContext.SaveChangesAsync(ct);

        return TypedResults.NoContent();
    }

    private static async Task<IResult> HandleListWholesaleOrdersAsync(
        StoreDbContext dbContext,
        CancellationToken ct)
    {
        var orders = await dbContext.WholesaleSampleOrders
            .AsNoTracking()
            .OrderByDescending(o => o.CreatedAtUtc)
            .Take(100)
            .ToListAsync(ct);

        var items = orders.Select(o =>
        {
            JsonElement snapshotElement;
            try
            {
                using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(o.Snapshot) ? "{}" : o.Snapshot);
                snapshotElement = doc.RootElement.Clone();
            }
            catch (JsonException)
            {
                using var empty = JsonDocument.Parse("{}");
                snapshotElement = empty.RootElement.Clone();
            }

            return new AdminWholesaleOrderDto(
                Id: o.Id,
                Code: o.Code,
                Method: o.Method,
                Total: o.Total,
                CreatedAtUtc: o.CreatedAtUtc,
                Snapshot: snapshotElement);
        }).ToList();

        return TypedResults.Ok(new AdminWholesaleOrderListResponse(items, items.Count));
    }

    // -------------------------------------------------------------------------
    // Generic Media Upload (Hero, Guides, Reviews, Wholesale, Showcase)
    // -------------------------------------------------------------------------

    private static async Task<IResult> HandleUploadMediaAsync(
        IFormFile file,
        [FromForm] string? folder,
        IHostEnvironment hostEnvironment,
        IOptions<LocalStorageOptions> storageOptions,
        CancellationToken ct)
    {
        if (file is null || file.Length == 0)
        {
            throw new DomainException(
                errorCode: "EMPTY_IMAGE_FILE",
                title: "Tệp ảnh trống",
                detail: "Vui lòng chọn tệp hình ảnh hợp lệ để tải lên.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var cfg = storageOptions.Value;
        var maxBytes = cfg.MaxFileSizeBytes > 0 ? cfg.MaxFileSizeBytes : 10 * 1024 * 1024;
        if (file.Length > maxBytes)
        {
            var maxMb = Math.Round(maxBytes / (1024d * 1024d), 1);
            throw new DomainException(
                errorCode: "IMAGE_TOO_LARGE",
                title: "Dung lượng ảnh vượt giới hạn",
                detail: $"Ảnh tải lên tối đa {maxMb} MB.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var extension = Path.GetExtension(file.FileName ?? string.Empty).Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(extension) || !AllowedImageExtensions.Contains(extension))
        {
            throw new DomainException(
                errorCode: "UNSUPPORTED_IMAGE_FORMAT",
                title: "Định dạng ảnh không hỗ trợ",
                detail: "Chỉ chấp nhận các định dạng ảnh JPG, JPEG, PNG, WEBP, GIF hoặc AVIF.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        if (!string.IsNullOrWhiteSpace(file.ContentType) && !AllowedImageContentTypes.Contains(file.ContentType))
        {
            throw new DomainException(
                errorCode: "UNSUPPORTED_IMAGE_CONTENT_TYPE",
                title: "Loại nội dung ảnh không hợp lệ",
                detail: $"Content-Type '{file.ContentType}' không được hỗ trợ.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var safeFolder = string.IsNullOrWhiteSpace(folder) ? "cms" : folder.Trim().ToLowerInvariant();
        if (!AllowedUploadFolders.Contains(safeFolder))
        {
            safeFolder = "cms";
        }

        var rootPath = LocalStorageExtensions.ResolveLocalStorageRootPath(hostEnvironment, cfg);
        var targetDir = Path.Combine(rootPath, safeFolder);
        Directory.CreateDirectory(targetDir);

        var baseName = Path.GetFileNameWithoutExtension(file.FileName ?? "image");
        var safeBase = Regex.Replace(baseName.ToLowerInvariant(), @"[^a-z0-9\-]+", "-").Trim('-');
        if (string.IsNullOrWhiteSpace(safeBase))
        {
            safeBase = safeFolder;
        }
        if (safeBase.Length > 40)
        {
            safeBase = safeBase[..40];
        }

        var fileName = $"{safeBase}-{Guid.NewGuid():N}{extension}";
        var physicalPath = Path.Combine(targetDir, fileName);

        await using (var stream = new FileStream(physicalPath, FileMode.CreateNew, FileAccess.Write, FileShare.None))
        {
            await file.CopyToAsync(stream, ct);
        }

        var requestPath = LocalStorageExtensions.NormalizeRequestPath(cfg);
        var imageUrl = $"{requestPath}/{safeFolder}/{fileName}";

        return TypedResults.Created(imageUrl, new AdminMediaUploadResponse(imageUrl, fileName, safeFolder));
    }

    // -------------------------------------------------------------------------
    // Helpers & Validation
    // -------------------------------------------------------------------------

    private static (string Slug, string NavLabel, string Title, string Eyebrow, string Lead, string? ApprovalNotice, IReadOnlyList<InfoPageSectionData> Sections, int SortOrder, bool IsPublished)
        ValidateInfoPage(UpsertInfoPageRequest request)
    {
        if (request is null)
        {
            throw ValidationError("Dữ liệu trang thông tin không hợp lệ.");
        }

        var slug = NormalizeSlugLike(RequireText(request.Slug, 128, "Slug đường dẫn"), 128);
        if (string.IsNullOrWhiteSpace(slug))
        {
            throw ValidationError("Slug đường dẫn chỉ được chứa chữ thường, số và dấu gạch ngang.");
        }

        var navLabel = RequireText(request.NavLabel, 120, "Tên hiển thị menu");
        var title = RequireText(request.Title, 200, "Tiêu đề trang");
        var eyebrow = TrimMax(request.Eyebrow, 100);
        var lead = TrimMax(request.Lead, 1000);
        var approvalNotice = string.IsNullOrWhiteSpace(request.ApprovalNotice)
            ? null
            : TrimMax(request.ApprovalNotice, 1000);

        var sections = (request.Sections ?? [])
            .Where(s => s is not null && !string.IsNullOrWhiteSpace(s.Heading))
            .Select((s, idx) => new InfoPageSectionData(
                Id: string.IsNullOrWhiteSpace(s.Id) ? $"muc-{idx + 1}" : NormalizeSlugLike(s.Id, 64),
                Heading: TrimMax(s.Heading, 200),
                Summary: TrimMax(s.Summary, 1000),
                OutlinePoints: (s.OutlinePoints ?? [])
                    .Where(p => !string.IsNullOrWhiteSpace(p))
                    .Select(p => TrimMax(p, 1000))
                    .ToList(),
                PendingMerchantCopy: s.PendingMerchantCopy,
                BadgeLabel: string.IsNullOrWhiteSpace(s.BadgeLabel) ? null : TrimMax(s.BadgeLabel, 80)))
            .ToList();

        return (slug, navLabel, title, eyebrow, lead, approvalNotice, sections, request.SortOrder, request.IsPublished);
    }

    private static (string TierKey, string Label, string RangeLabel, string Description, int MinQuantity, long ShippingFeeVnd, bool IsFreeShipping, string? NoticeReached, int SortOrder, bool IsActive)
        ValidateWholesaleTier(UpsertWholesaleTierRequest request)
    {
        if (request is null)
        {
            throw ValidationError("Dữ liệu mốc giỏ sỉ không hợp lệ.");
        }

        var tierKey = NormalizeSlugLike(RequireText(request.TierKey, 64, "Mã mốc (tierKey)"), 64);
        if (string.IsNullOrWhiteSpace(tierKey))
        {
            throw ValidationError("Mã mốc chỉ được chứa chữ thường, số và dấu gạch ngang (ví dụ: tier-1, tier-3).");
        }

        var label = RequireText(request.Label, 80, "Tên mốc");
        if (request.MinQuantity is < 1 or > 100_000)
        {
            throw ValidationError("Số lượng tối thiểu của mốc phải từ 1 đến 100.000 sản phẩm.");
        }

        if (request.ShippingFeeVnd < 0)
        {
            throw ValidationError("Phí giao hàng của mốc không được âm.");
        }

        return (
            TierKey: tierKey,
            Label: label,
            RangeLabel: TrimMax(request.RangeLabel, 120),
            Description: TrimMax(request.Description, 240),
            MinQuantity: request.MinQuantity,
            ShippingFeeVnd: request.ShippingFeeVnd,
            IsFreeShipping: request.IsFreeShipping,
            NoticeReached: string.IsNullOrWhiteSpace(request.NoticeReached) ? null : TrimMax(request.NoticeReached, 240),
            SortOrder: request.SortOrder,
            IsActive: request.IsActive);
    }

    private static (string Sku, string GroupId, string Name, string Unit, string ImageUrl, long DefaultPriceVnd, Dictionary<string, long> TierPrices, int SortOrder, bool IsActive)
        ValidateWholesaleProduct(UpsertWholesaleProductRequest request)
    {
        if (request is null)
        {
            throw ValidationError("Dữ liệu sản phẩm sỉ không hợp lệ.");
        }

        var sku = RequireText(request.Sku, 64, "Mã SKU sỉ").ToUpperInvariant();
        var groupId = NormalizeSlugLike(RequireText(request.GroupId, 64, "Nhóm sản phẩm sỉ"), 64);
        var name = RequireText(request.Name, 200, "Tên sản phẩm sỉ");
        var unit = RequireText(request.Unit, 80, "Đơn vị tính");
        var imageUrl = TrimMax(request.ImageUrl, 512);

        if (request.DefaultPriceVnd < 0)
        {
            throw ValidationError("Giá mặc định sản phẩm sỉ không được âm.");
        }

        var normalizedPrices = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);
        if (request.TierPrices is not null)
        {
            foreach (var (key, value) in request.TierPrices)
            {
                if (string.IsNullOrWhiteSpace(key)) continue;
                if (value < 0)
                {
                    throw ValidationError($"Đơn giá cho mốc '{key}' không được âm.");
                }
                normalizedPrices[NormalizeSlugLike(key, 64)] = value;
            }
        }

        return (sku, groupId, name, unit, imageUrl, request.DefaultPriceVnd, normalizedPrices, request.SortOrder, request.IsActive);
    }

    private static AdminInfoPageDto ToAdminInfoPageDto(InfoPageEntry p) =>
        new(
            Id: p.Id,
            Slug: p.Slug,
            NavLabel: p.NavLabel,
            Title: p.Title,
            Eyebrow: p.Eyebrow,
            Lead: p.Lead,
            ApprovalNotice: p.ApprovalNotice,
            Sections: CmsJson.ParseInfoSections(p.SectionsJson),
            SortOrder: p.SortOrder,
            IsPublished: p.IsPublished,
            CreatedAtUtc: p.CreatedAtUtc,
            UpdatedAtUtc: p.UpdatedAtUtc);

    private static AdminWholesaleSettingsDto ToAdminWholesaleSettingsDto(WholesaleSetting s) =>
        new(
            HeroEyebrow: s.HeroEyebrow,
            HeroTitle: s.HeroTitle,
            HeroSubtitle: s.HeroSubtitle,
            CatalogHeading: s.CatalogHeading,
            CatalogSubtitle: s.CatalogSubtitle,
            PriceColumnLabel: s.PriceColumnLabel,
            CartEyebrow: s.CartEyebrow,
            CartTitle: s.CartTitle,
            ShippingFeeLabel: s.ShippingFeeLabel,
            TotalSubLabel: s.TotalSubLabel,
            Footnote: s.Footnote,
            CheckoutEyebrow: s.CheckoutEyebrow,
            CheckoutNotice: s.CheckoutNotice,
            PaymentBadges: CmsJson.ParseStringList(s.PaymentBadgesJson),
            Groups: CmsJson.ParseWholesaleGroups(s.GroupsJson).OrderBy(g => g.SortOrder).ToList(),
            UpdatedAtUtc: s.UpdatedAtUtc);

    private static AdminWholesaleTierDto ToAdminWholesaleTierDto(WholesaleTier t) =>
        new(
            Id: t.Id,
            TierKey: t.TierKey,
            Label: t.Label,
            RangeLabel: t.RangeLabel,
            Description: t.Description,
            MinQuantity: t.MinQuantity,
            ShippingFeeVnd: t.IsFreeShipping ? 0 : t.ShippingFeeVnd,
            IsFreeShipping: t.IsFreeShipping,
            NoticeReached: t.NoticeReached,
            SortOrder: t.SortOrder,
            IsActive: t.IsActive,
            UpdatedAtUtc: t.UpdatedAtUtc);

    private static AdminWholesaleProductDto ToAdminWholesaleProductDto(WholesaleProduct p) =>
        new(
            Id: p.Id,
            Sku: p.Sku,
            GroupId: p.GroupId,
            Name: p.Name,
            Unit: p.Unit,
            ImageUrl: p.ImageUrl,
            DefaultPriceVnd: p.DefaultPriceVnd,
            TierPrices: CmsJson.ParseTierPrices(p.TierPricesJson),
            SortOrder: p.SortOrder,
            IsActive: p.IsActive,
            UpdatedAtUtc: p.UpdatedAtUtc);

    private static string RequireText(string? value, int maxLength, string label)
    {
        var trimmed = value?.Trim() ?? string.Empty;
        if (string.IsNullOrEmpty(trimmed))
        {
            throw ValidationError($"{label} không được để trống.");
        }
        return trimmed.Length <= maxLength ? trimmed : trimmed[..maxLength];
    }

    private static string TrimMax(string? value, int maxLength)
    {
        var trimmed = value?.Trim() ?? string.Empty;
        return trimmed.Length <= maxLength ? trimmed : trimmed[..maxLength];
    }

    private static string TrimMaxOrDefault(string? value, string fallback, int maxLength)
    {
        var trimmed = value?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            return fallback;
        }
        return trimmed.Length <= maxLength ? trimmed : trimmed[..maxLength];
    }

    private static string NormalizeSlugLike(string? raw, int maxLength)
    {
        var lower = (raw ?? string.Empty).Trim().ToLowerInvariant();
        var cleaned = Regex.Replace(lower, @"[^a-z0-9\-]+", "-").Trim('-');
        return cleaned.Length <= maxLength ? cleaned : cleaned[..maxLength];
    }

    private static DomainException ValidationError(string detail) =>
        new(
            errorCode: "VALIDATION_ERROR",
            title: "Dữ liệu không hợp lệ",
            detail: detail,
            statusCode: StatusCodes.Status400BadRequest);
}
