using Store.Core.Domain.Enums;
using Store.Core.Domain.Models;

namespace Store.Api.Features.Catalog;

public sealed record ProductImageDto(
    string ImageUrl,
    string AltText,
    int SortOrder,
    bool IsPrimary);

public sealed record ComboComponentDto(
    string Sku,
    string Slug,
    string Name,
    ProductType Type,
    string? DimensionsLabel,
    int Quantity,
    int SortOrder,
    int StockQuantity = 0);

public sealed record ProductSummaryDto(
    Guid Id,
    string Sku,
    string Slug,
    string Name,
    ProductType Type,
    IReadOnlyList<string> UsageNeeds,
    string? DimensionsLabel,
    string? ShortDescription,
    long? PriceVnd,
    bool IsSamplePrice,
    ProductSaleStatus SaleStatus,
    bool IsPurchasable,
    int StockQuantity,
    ProductImageDto? PrimaryImage,
    int DisplayOrder,
    IReadOnlyList<ComboComponentDto>? ComboComponents = null,
    IReadOnlyList<ProductSuitableItemDto>? SuitableItems = null);

public sealed record ProductDetailDto(
    Guid Id,
    string Sku,
    string Slug,
    string Name,
    ProductType Type,
    IReadOnlyList<string> UsageNeeds,
    string? DimensionsLabel,
    string? ShortDescription,
    string? Description,
    string? UsageGuide,
    string? WarrantyInfo,
    long? PriceVnd,
    bool IsSamplePrice,
    ProductSaleStatus SaleStatus,
    bool IsPurchasable,
    int StockQuantity,
    IReadOnlyList<ProductImageDto> Images,
    IReadOnlyList<ComboComponentDto> ComboComponents,
    IReadOnlyList<ProductSummaryDto> RelatedProducts,
    IReadOnlyList<ProductSuitableItemDto>? SuitableItems = null,
    IReadOnlyList<ProductDetailTabDto>? DetailTabs = null);

public sealed record ProductListResponse(
    IReadOnlyList<ProductSummaryDto> Items,
    int TotalCount);
