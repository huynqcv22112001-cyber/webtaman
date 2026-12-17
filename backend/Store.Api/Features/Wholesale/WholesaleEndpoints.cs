using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Store.Api.Features.Orders;
using Store.Core.Domain.Entities;
using Store.Core.Domain.Models;
using Store.Core.Domain.Rules;
using Store.Core.Infrastructure.Persistence;
using Store.Core.Infrastructure.Persistence.Seed;
using Store.Core.Web;

namespace Store.Api.Features.Wholesale;

public sealed record PublicWholesaleSettingsDto(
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

public sealed record PublicWholesaleTierDto(
    Guid Id,
    string TierKey,
    string Label,
    string RangeLabel,
    string Description,
    int MinQuantity,
    long ShippingFeeVnd,
    bool IsFreeShipping,
    string? NoticeReached,
    int SortOrder);

public sealed record PublicWholesaleProductDto(
    Guid Id,
    string Sku,
    string GroupId,
    string Name,
    string Unit,
    string ImageUrl,
    long DefaultPriceVnd,
    IReadOnlyDictionary<string, long> TierPrices,
    int SortOrder);

public sealed record PublicWholesaleConfigResponse(
    PublicWholesaleSettingsDto Settings,
    IReadOnlyList<PublicWholesaleTierDto> Tiers,
    IReadOnlyList<PublicWholesaleProductDto> Products,
    DateTimeOffset UpdatedAtUtc);

public sealed class WholesaleEndpoints : IEndpoint
{
    public sealed record Line(string Sku, int Quantity, long Price);
    public sealed record Request(Guid Key, string Shop, string Phone, string Address, string? Note, string Method, long Total, Line[] Items);

    public void MapEndpoints(IEndpointRouteBuilder app)
    {
        app.MapGet("/api/wholesale/config", HandleGetConfigAsync)
            .WithTags("Wholesale")
            .WithName("GetPublicWholesaleConfig")
            .WithSummary("Get live wholesale copy, groups, editable cart milestones (tiers), and wholesale catalog prices.")
            .Produces<PublicWholesaleConfigResponse>(StatusCodes.Status200OK);

        app.MapPost("/api/wholesale/sample-orders", Create)
            .WithTags("Wholesale")
            .WithName("CreateWholesaleSampleOrder");
    }

    private static async Task<IResult> HandleGetConfigAsync(
        StoreDbContext db,
        CancellationToken ct)
    {
        var (settings, tiers, products) = await LoadLiveWholesaleDataAsync(db, ct);

        var orderedActiveTiers = WholesalePricingRules.OrderActiveTiers(tiers);
        var tierDtos = orderedActiveTiers
            .Select((tier, index) =>
            {
                var nextTier = index + 1 < orderedActiveTiers.Count ? orderedActiveTiers[index + 1] : null;
                return new PublicWholesaleTierDto(
                    Id: tier.Id,
                    TierKey: tier.TierKey,
                    Label: tier.Label,
                    RangeLabel: WholesalePricingRules.ResolveRangeLabel(tier, nextTier),
                    Description: tier.Description,
                    MinQuantity: tier.MinQuantity,
                    ShippingFeeVnd: tier.IsFreeShipping ? 0 : tier.ShippingFeeVnd,
                    IsFreeShipping: tier.IsFreeShipping,
                    NoticeReached: tier.NoticeReached,
                    SortOrder: tier.SortOrder);
            })
            .ToList();

        var groups = CmsJson.ParseWholesaleGroups(settings.GroupsJson)
            .OrderBy(g => g.SortOrder)
            .ToList();

        var productDtos = products
            .Where(p => p.IsActive)
            .OrderBy(p => p.SortOrder)
            .ThenBy(p => p.Name)
            .Select(p => new PublicWholesaleProductDto(
                Id: p.Id,
                Sku: p.Sku,
                GroupId: p.GroupId,
                Name: p.Name,
                Unit: p.Unit,
                ImageUrl: p.ImageUrl,
                DefaultPriceVnd: p.DefaultPriceVnd,
                TierPrices: CmsJson.ParseTierPrices(p.TierPricesJson),
                SortOrder: p.SortOrder))
            .ToList();

        var latestUpdated = new[]
        {
            settings.UpdatedAtUtc,
            tiers.Count > 0 ? tiers.Max(t => t.UpdatedAtUtc) : DateTimeOffset.MinValue,
            products.Count > 0 ? products.Max(p => p.UpdatedAtUtc) : DateTimeOffset.MinValue
        }.Max();

        return TypedResults.Ok(new PublicWholesaleConfigResponse(
            Settings: new PublicWholesaleSettingsDto(
                HeroEyebrow: settings.HeroEyebrow,
                HeroTitle: settings.HeroTitle,
                HeroSubtitle: settings.HeroSubtitle,
                CatalogHeading: settings.CatalogHeading,
                CatalogSubtitle: settings.CatalogSubtitle,
                PriceColumnLabel: settings.PriceColumnLabel,
                CartEyebrow: settings.CartEyebrow,
                CartTitle: settings.CartTitle,
                ShippingFeeLabel: settings.ShippingFeeLabel,
                TotalSubLabel: settings.TotalSubLabel,
                Footnote: settings.Footnote,
                CheckoutEyebrow: settings.CheckoutEyebrow,
                CheckoutNotice: settings.CheckoutNotice,
                PaymentBadges: CmsJson.ParseStringList(settings.PaymentBadgesJson),
                Groups: groups),
            Tiers: tierDtos,
            Products: productDtos,
            UpdatedAtUtc: latestUpdated));
    }

    private static async Task<IResult> Create(Request request, StoreDbContext db, CancellationToken ct)
    {
        if (request.Key == Guid.Empty || string.IsNullOrWhiteSpace(request.Shop) || request.Shop.Length > 150 ||
            string.IsNullOrWhiteSpace(request.Address) || request.Address.Length > 400 || request.Note?.Length > 1000 ||
            request.Method is not ("COD" or "VietQR") || request.Items is not { Length: > 0 and <= 200 })
        {
            return Results.Problem("Vui lòng kiểm tra thông tin tiệm và giỏ sỉ.", statusCode: 400);
        }

        OrdersEndpoints.NormalizeAndValidateVietnamesePhone(request.Phone);

        var hash = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(request)));
        IResult Receipt(WholesaleSampleOrder order) => order.RequestHash != hash
            ? Results.Problem("Nội dung đơn đã thay đổi. Vui lòng rà lại đơn sỉ.", statusCode: 409)
            : Results.Ok(new { order.Code, order.Total, order.Method });

        var existing = await db.WholesaleSampleOrders.AsNoTracking().FirstOrDefaultAsync(o => o.Id == request.Key, ct);
        if (existing != null) return Receipt(existing);

        var (_, tiers, products) = await LoadLiveWholesaleDataAsync(db, ct);
        var activeTiers = WholesalePricingRules.OrderActiveTiers(tiers);
        if (activeTiers.Count == 0)
        {
            return Results.Problem("Bảng mốc giỏ sỉ hiện chưa được cấu hình.", statusCode: 409);
        }

        var catalog = products
            .Where(p => p.IsActive)
            .ToDictionary(p => p.Sku, StringComparer.OrdinalIgnoreCase);

        if (request.Items.Any(i => i is null || string.IsNullOrWhiteSpace(i.Sku) || !catalog.ContainsKey(i.Sku) || i.Quantity is < 1 or > 9999) ||
            request.Items.DistinctBy(i => i.Sku, StringComparer.OrdinalIgnoreCase).Count() != request.Items.Length)
        {
            return Results.Problem("Mặt hàng hoặc số lượng sỉ không hợp lệ.", statusCode: 400);
        }

        var count = request.Items.Sum(i => i.Quantity);
        var tierResolution = WholesalePricingRules.ResolveTier(count, activeTiers);
        if (tierResolution.ActiveTier is null || tierResolution.ShippingFeeVnd is null)
        {
            return Results.Problem(
                $"Đơn sỉ cần ít nhất {tierResolution.MinOrderQuantity} sản phẩm để đạt {activeTiers[0].Label}.",
                statusCode: 400);
        }

        var activeTier = tierResolution.ActiveTier;
        var shipping = tierResolution.ShippingFeeVnd.Value;

        var lines = request.Items.Select(i =>
        {
            var p = catalog[i.Sku];
            var unitPrice = WholesalePricingRules.ResolveUnitPrice(p, activeTier, activeTiers);
            return new { p.Sku, p.Name, p.Unit, i.Quantity, Price = unitPrice };
        }).ToList();

        foreach (var (line, input) in lines.Zip(request.Items))
        {
            if (line.Price != input.Price)
            {
                return Results.Problem(
                    $"Giá mới của {line.Name} là {line.Price:N0} đ. Tải lại bảng giá và xác nhận lại.",
                    statusCode: 409);
            }
        }

        var subtotal = lines.Sum(l => checked(l.Price * l.Quantity));
        if (request.Total != checked(subtotal + shipping))
        {
            return Results.Problem("Tổng tiền đã thay đổi. Tải lại giỏ sỉ và xác nhận lại.", statusCode: 409);
        }

        var order = new WholesaleSampleOrder
        {
            Id = request.Key,
            Code = $"SI-MAU-{Guid.NewGuid():N}",
            Method = request.Method,
            Total = checked(subtotal + shipping),
            RequestHash = hash,
            CreatedAtUtc = DateTimeOffset.UtcNow,
            Snapshot = JsonSerializer.Serialize(new
            {
                request.Shop,
                request.Phone,
                request.Address,
                request.Note,
                lines,
                tier = tierResolution.ActiveTierNumber,
                tierKey = activeTier.TierKey,
                tierLabel = activeTier.Label,
                subtotal,
                shipping,
                paymentStatus = request.Method == "COD" ? "PendingCod" : "PendingTransfer"
            })
        };

        db.WholesaleSampleOrders.Add(order);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            var replay = await db.WholesaleSampleOrders.AsNoTracking().FirstOrDefaultAsync(o => o.Id == request.Key, ct);
            if (replay == null) throw;
            return Receipt(replay);
        }

        return Receipt(order);
    }

    private static async Task<(WholesaleSetting Settings, List<WholesaleTier> Tiers, List<WholesaleProduct> Products)>
        LoadLiveWholesaleDataAsync(StoreDbContext db, CancellationToken ct)
    {
        var settings = await db.WholesaleSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == WholesaleSetting.DefaultId, ct)
            ?? StorefrontDefaults.CreateDefaultWholesaleSetting();

        var tiers = await db.WholesaleTiers
            .AsNoTracking()
            .OrderBy(t => t.MinQuantity)
            .ThenBy(t => t.SortOrder)
            .ToListAsync(ct);

        if (tiers.Count == 0)
        {
            tiers = StorefrontDefaults.CreateDefaultWholesaleTiers().ToList();
        }

        var products = await db.WholesaleProducts
            .AsNoTracking()
            .OrderBy(p => p.SortOrder)
            .ThenBy(p => p.Name)
            .ToListAsync(ct);

        if (products.Count == 0)
        {
            products = StorefrontDefaults.CreateDefaultWholesaleProducts().ToList();
        }

        return (settings, tiers, products);
    }
}
