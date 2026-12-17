using Microsoft.EntityFrameworkCore;
using Store.Core.Domain.Entities;
using Store.Core.Domain.Enums;
using Store.Core.Domain.Exceptions;
using Store.Core.Domain.Models;
using Store.Core.Domain.Rules;
using Store.Core.Infrastructure.Persistence;
using Store.Core.Web;

namespace Store.Api.Features.Catalog;

public sealed class CatalogEndpoints : IEndpoint
{
    public void MapEndpoints(IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/products")
            .WithTags("Catalog");

        group.MapGet(string.Empty, HandleListProductsAsync)
            .WithName("ListProducts")
            .WithSummary("List catalog products optionally filtered by type (Combo, SingleBag, Pump) or usage need.")
            .Produces<ProductListResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest);

        group.MapGet("/{slug}", HandleGetProductBySlugAsync)
            .WithName("GetProductBySlug")
            .WithSummary("Get product details, image gallery, and combo components by slug.")
            .Produces<ProductDetailDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status404NotFound);
    }

    private static async Task<IResult> HandleListProductsAsync(
        ProductType? type,
        string? need,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        // Load all catalog products with combo recipes so BOM combo availability is always exact.
        var allProducts = await dbContext.Products
            .AsNoTracking()
            .AsSplitQuery()
            .Include(p => p.Images)
            .Include(p => p.ComboComponents)
                .ThenInclude(c => c.ComponentProduct)
            .OrderBy(p => p.DisplayOrder)
            .ThenBy(p => p.Name)
            .ToListAsync(cancellationToken);

        var catalogBySku = allProducts.ToDictionary(
            p => p.Sku,
            p => p,
            StringComparer.OrdinalIgnoreCase);

        IEnumerable<Product> filtered = allProducts
            .Where(p => p.SaleStatus != ProductSaleStatus.Discontinued);

        if (type.HasValue)
        {
            filtered = filtered.Where(p => p.Type == type.Value);
        }

        if (!string.IsNullOrWhiteSpace(need))
        {
            var normalizedNeed = need.Trim().ToLowerInvariant();
            filtered = filtered.Where(p =>
                p.UsageNeeds.Any(n => string.Equals(n, normalizedNeed, StringComparison.OrdinalIgnoreCase)));
        }

        var items = filtered
            .Select(p => ToProductSummaryDto(p, catalogBySku))
            .ToList();

        return TypedResults.Ok(new ProductListResponse(
            Items: items,
            TotalCount: items.Count));
    }

    private static async Task<IResult> HandleGetProductBySlugAsync(
        string slug,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var normalizedSlug = slug.Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(normalizedSlug))
        {
            throw new DomainException(
                errorCode: "PRODUCT_NOT_FOUND",
                title: "Không tìm thấy sản phẩm",
                detail: "Đường dẫn sản phẩm không hợp lệ.",
                statusCode: StatusCodes.Status404NotFound);
        }

        var allProducts = await dbContext.Products
            .AsNoTracking()
            .AsSplitQuery()
            .Include(p => p.Images)
            .Include(p => p.ComboComponents)
                .ThenInclude(c => c.ComponentProduct)
            .OrderBy(p => p.DisplayOrder)
            .ToListAsync(cancellationToken);

        var catalogBySku = allProducts.ToDictionary(
            p => p.Sku,
            p => p,
            StringComparer.OrdinalIgnoreCase);

        var product = allProducts.FirstOrDefault(p =>
            p.SaleStatus != ProductSaleStatus.Discontinued
            && string.Equals(p.Slug, normalizedSlug, StringComparison.OrdinalIgnoreCase));

        if (product is null)
        {
            throw new DomainException(
                errorCode: "PRODUCT_NOT_FOUND",
                title: "Không tìm thấy sản phẩm",
                detail: $"Không tìm thấy sản phẩm với đường dẫn '{slug}'.",
                statusCode: StatusCodes.Status404NotFound);
        }

        var productNeeds = new HashSet<string>(product.UsageNeeds, StringComparer.OrdinalIgnoreCase);
        var related = allProducts
            .Where(p => p.Id != product.Id && p.SaleStatus != ProductSaleStatus.Discontinued)
            .OrderByDescending(p => p.Type == product.Type)
            .ThenByDescending(p => p.UsageNeeds.Count(n => productNeeds.Contains(n)))
            .ThenBy(p => p.DisplayOrder)
            .Take(4)
            .Select(p => ToProductSummaryDto(p, catalogBySku))
            .ToList();

        var orderedImages = product.Images
            .OrderByDescending(i => i.IsPrimary)
            .ThenBy(i => i.SortOrder)
            .Select(i => new ProductImageDto(
                ImageUrl: i.ImageUrl,
                AltText: i.AltText,
                SortOrder: i.SortOrder,
                IsPrimary: i.IsPrimary))
            .ToList();

        var orderedComboComponents = product.ComboComponents
            .OrderBy(c => c.SortOrder)
            .Select(c => new ComboComponentDto(
                Sku: c.ComponentSku,
                Slug: c.ComponentProduct.Slug,
                Name: c.ComponentProduct.Name,
                Type: c.ComponentProduct.Type,
                DimensionsLabel: c.ComponentProduct.DimensionsLabel,
                Quantity: c.Quantity,
                SortOrder: c.SortOrder,
                StockQuantity: c.ComponentProduct.StockQuantity))
            .ToList();

        var effectiveStock = InventoryStockCalculator.ComputeEffectiveStock(product, catalogBySku);
        var isPurchasable = InventoryStockCalculator.IsEffectivePurchasable(product, effectiveStock.AvailableStock);

        return TypedResults.Ok(new ProductDetailDto(
            Id: product.Id,
            Sku: product.Sku,
            Slug: product.Slug,
            Name: product.Name,
            Type: product.Type,
            UsageNeeds: product.UsageNeeds,
            DimensionsLabel: product.DimensionsLabel,
            ShortDescription: product.ShortDescription,
            Description: product.Description,
            UsageGuide: product.UsageGuide,
            WarrantyInfo: product.WarrantyInfo,
            PriceVnd: product.PriceVnd,
            IsSamplePrice: product.IsSamplePrice,
            SaleStatus: product.SaleStatus,
            IsPurchasable: isPurchasable,
            StockQuantity: effectiveStock.AvailableStock,
            Images: orderedImages,
            ComboComponents: orderedComboComponents,
            RelatedProducts: related,
            SuitableItems: CmsJson.ParseSuitableItems(product.SuitableItemsJson),
            DetailTabs: CmsJson.ParseDetailTabs(product.DetailTabsJson)));
    }

    private static ProductSummaryDto ToProductSummaryDto(
        Product product,
        IReadOnlyDictionary<string, Product> catalogBySku)
    {
        var primary = product.Images
            .OrderByDescending(i => i.IsPrimary)
            .ThenBy(i => i.SortOrder)
            .FirstOrDefault();

        var effectiveStock = InventoryStockCalculator.ComputeEffectiveStock(product, catalogBySku);
        var isPurchasable = InventoryStockCalculator.IsEffectivePurchasable(product, effectiveStock.AvailableStock);

        IReadOnlyList<ComboComponentDto>? comboComponents = product.Type == ProductType.Combo
            ? product.ComboComponents
                .OrderBy(c => c.SortOrder)
                .Select(c => new ComboComponentDto(
                    Sku: c.ComponentSku,
                    Slug: c.ComponentProduct?.Slug ?? string.Empty,
                    Name: c.ComponentProduct?.Name ?? c.ComponentSku,
                    Type: c.ComponentProduct?.Type ?? ProductType.SingleBag,
                    DimensionsLabel: c.ComponentProduct?.DimensionsLabel,
                    Quantity: c.Quantity,
                    SortOrder: c.SortOrder,
                    StockQuantity: c.ComponentProduct?.StockQuantity ?? 0))
                .ToList()
            : null;

        return new ProductSummaryDto(
            Id: product.Id,
            Sku: product.Sku,
            Slug: product.Slug,
            Name: product.Name,
            Type: product.Type,
            UsageNeeds: product.UsageNeeds,
            DimensionsLabel: product.DimensionsLabel,
            ShortDescription: product.ShortDescription,
            PriceVnd: product.PriceVnd,
            IsSamplePrice: product.IsSamplePrice,
            SaleStatus: product.SaleStatus,
            IsPurchasable: isPurchasable,
            StockQuantity: effectiveStock.AvailableStock,
            PrimaryImage: primary is null
                ? null
                : new ProductImageDto(
                    ImageUrl: primary.ImageUrl,
                    AltText: primary.AltText,
                    SortOrder: primary.SortOrder,
                    IsPrimary: primary.IsPrimary),
            DisplayOrder: product.DisplayOrder,
            ComboComponents: comboComponents,
            SuitableItems: CmsJson.ParseSuitableItems(product.SuitableItemsJson));
    }
}
