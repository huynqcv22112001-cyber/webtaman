using Microsoft.EntityFrameworkCore;
using Store.Core.Domain.Entities;
using Store.Core.Domain.Exceptions;
using Store.Core.Domain.Models;
using Store.Core.Infrastructure.Persistence;
using Store.Core.Infrastructure.Persistence.Seed;
using Store.Core.Web;

namespace Store.Api.Features.Content;

public sealed record PublicStorefrontContentResponse(
    StorefrontContentDocument Content,
    DateTimeOffset UpdatedAtUtc);

public sealed record PublicInfoPageSummaryDto(
    Guid Id,
    string Slug,
    string NavLabel,
    string Title,
    string Eyebrow,
    int SortOrder);

public sealed record PublicInfoPageListResponse(
    IReadOnlyList<PublicInfoPageSummaryDto> Items);

public sealed record PublicInfoPageDetailDto(
    Guid Id,
    string Slug,
    string NavLabel,
    string Title,
    string Eyebrow,
    string Lead,
    string? ApprovalNotice,
    IReadOnlyList<InfoPageSectionData> Sections,
    int SortOrder,
    DateTimeOffset UpdatedAtUtc);

public sealed class StorefrontContentEndpoints : IEndpoint
{
    public void MapEndpoints(IEndpointRouteBuilder app)
    {
        app.MapGet("/api/storefront/content", HandleGetStorefrontContentAsync)
            .WithTags("Content")
            .WithName("GetPublicStorefrontContent")
            .WithSummary("Get storefront CMS settings, homepage sections, usage guide steps, published reviews, and showcase copy.")
            .Produces<PublicStorefrontContentResponse>(StatusCodes.Status200OK);

        var infoGroup = app.MapGroup("/api/info-pages")
            .WithTags("Content");

        infoGroup.MapGet(string.Empty, HandleListInfoPagesAsync)
            .WithName("ListPublicInfoPages")
            .WithSummary("List published storefront guide and policy info pages for navigation.")
            .Produces<PublicInfoPageListResponse>(StatusCodes.Status200OK);

        infoGroup.MapGet("/{slug}", HandleGetInfoPageBySlugAsync)
            .WithName("GetPublicInfoPageBySlug")
            .WithSummary("Get a single published storefront guide or policy info page by slug.")
            .Produces<PublicInfoPageDetailDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status404NotFound);
    }

    private static async Task<IResult> HandleGetStorefrontContentAsync(
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var row = await dbContext.StorefrontSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == StorefrontSetting.DefaultId, cancellationToken);

        var content = row is null
            ? StorefrontDefaults.CreateDefaultStorefrontContent()
            : CmsJson.DeserializeOrDefault(row.ContentJson, StorefrontDefaults.CreateDefaultStorefrontContent);

        var publishedReviews = (content.Home.ReviewsSection.Reviews ?? [])
            .Where(r => r.IsPublished)
            .ToList();

        var sanitized = content with
        {
            Home = content.Home with
            {
                ReviewsSection = content.Home.ReviewsSection with
                {
                    Reviews = publishedReviews
                }
            }
        };

        return TypedResults.Ok(new PublicStorefrontContentResponse(
            Content: sanitized,
            UpdatedAtUtc: row?.UpdatedAtUtc ?? StorefrontDefaults.SeedTimestampUtc));
    }

    private static async Task<IResult> HandleListInfoPagesAsync(
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var pages = await dbContext.InfoPages
            .AsNoTracking()
            .Where(p => p.IsPublished)
            .OrderBy(p => p.SortOrder)
            .ThenBy(p => p.Title)
            .Select(p => new PublicInfoPageSummaryDto(
                p.Id,
                p.Slug,
                p.NavLabel,
                p.Title,
                p.Eyebrow,
                p.SortOrder))
            .ToListAsync(cancellationToken);

        if (pages.Count == 0)
        {
            pages = StorefrontDefaults.CreateDefaultInfoPages()
                .OrderBy(p => p.SortOrder)
                .Select(p => new PublicInfoPageSummaryDto(
                    p.Id,
                    p.Slug,
                    p.NavLabel,
                    p.Title,
                    p.Eyebrow,
                    p.SortOrder))
                .ToList();
        }

        return TypedResults.Ok(new PublicInfoPageListResponse(pages));
    }

    private static async Task<IResult> HandleGetInfoPageBySlugAsync(
        string slug,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var normalizedSlug = slug.Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(normalizedSlug))
        {
            throw InfoPageNotFound(slug);
        }

        var page = await dbContext.InfoPages
            .AsNoTracking()
            .FirstOrDefaultAsync(
                p => p.IsPublished && p.Slug.ToLower() == normalizedSlug,
                cancellationToken);

        if (page is null)
        {
            var anyInDb = await dbContext.InfoPages.AsNoTracking().AnyAsync(cancellationToken);
            if (!anyInDb)
            {
                page = StorefrontDefaults.CreateDefaultInfoPages()
                    .FirstOrDefault(p => string.Equals(p.Slug, normalizedSlug, StringComparison.OrdinalIgnoreCase));
            }
        }

        if (page is null)
        {
            throw InfoPageNotFound(slug);
        }

        return TypedResults.Ok(new PublicInfoPageDetailDto(
            Id: page.Id,
            Slug: page.Slug,
            NavLabel: page.NavLabel,
            Title: page.Title,
            Eyebrow: page.Eyebrow,
            Lead: page.Lead,
            ApprovalNotice: page.ApprovalNotice,
            Sections: CmsJson.ParseInfoSections(page.SectionsJson),
            SortOrder: page.SortOrder,
            UpdatedAtUtc: page.UpdatedAtUtc));
    }

    private static DomainException InfoPageNotFound(string slug) =>
        new(
            errorCode: "INFO_PAGE_NOT_FOUND",
            title: "Không tìm thấy trang thông tin",
            detail: $"Không tìm thấy trang thông tin với đường dẫn '{slug}'.",
            statusCode: StatusCodes.Status404NotFound);
}
