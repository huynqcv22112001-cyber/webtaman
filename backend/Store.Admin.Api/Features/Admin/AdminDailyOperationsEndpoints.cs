using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Store.Core.Domain.Entities;
using Store.Core.Domain.Enums;
using Store.Core.Domain.Exceptions;
using Store.Core.Infrastructure.Persistence;
using Store.Core.Web;

namespace Store.Admin.Api.Features.Admin;

public sealed class AdminDailyOperationsEndpoints : IEndpoint
{
    private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);

    public void MapEndpoints(IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/admin")
            .WithTags("Admin")
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy);

        group.MapGet("/dashboard/daily-operations", HandleGetDailyOperationsAsync)
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy)
            .WithName("GetAdminDailyOperations")
            .WithSummary("Get today's revenue breakdown, today's orders, top selling items today, and shortage/overstock alerts.")
            .Produces<AdminDailyOperationsDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden);

        group.MapPatch("/products/{id:guid}/pricing-status", HandleQuickUpdatePricingStatusAsync)
            .RequireAuthorization(AdminEndpoints.AdminOnlyPolicy)
            .WithName("QuickUpdateAdminProductPricingStatus")
            .WithSummary("Quickly update a product's price, sample-price flag, and sale status for fast stock/clearance handling.")
            .Produces<AdminProductSummaryDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);
    }

    private static async Task<IResult> HandleGetDailyOperationsAsync(
        string? date,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var nowVietnam = DateTimeOffset.UtcNow.ToOffset(VietnamOffset);
        DateOnly targetDate;

        if (string.IsNullOrWhiteSpace(date))
        {
            targetDate = DateOnly.FromDateTime(nowVietnam.DateTime);
        }
        else if (!DateOnly.TryParseExact(
            date.Trim(),
            "yyyy-MM-dd",
            CultureInfo.InvariantCulture,
            DateTimeStyles.None,
            out targetDate))
        {
            throw new DomainException(
                errorCode: "INVALID_DATE_PARAMETER",
                title: "Ngày tra cứu không hợp lệ",
                detail: "Tham số date phải theo định dạng yyyy-MM-dd (ví dụ: 2026-12-09).",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var dayStartUtc = new DateTimeOffset(targetDate.Year, targetDate.Month, targetDate.Day, 0, 0, 0, VietnamOffset)
            .ToUniversalTime();
        var dayEndUtc = dayStartUtc.AddDays(1);
        var recentSalesStartUtc = dayEndUtc.AddDays(-7);

        var todayOrders = await dbContext.Orders
            .AsNoTracking()
            .AsSplitQuery()
            .Include(o => o.Items)
            .Include(o => o.Shipments)
            .Where(o => o.CreatedAtUtc >= dayStartUtc && o.CreatedAtUtc < dayEndUtc)
            .OrderByDescending(o => o.CreatedAtUtc)
            .Take(200)
            .ToListAsync(cancellationToken);

        var recentSalesRows = await dbContext.OrderItems
            .AsNoTracking()
            .Where(i =>
                i.LineType == OrderItemLineType.Purchase
                && i.Order.OperationalStatus != OrderOperationalStatus.Cancelled
                && i.Order.CreatedAtUtc >= recentSalesStartUtc
                && i.Order.CreatedAtUtc < dayEndUtc)
            .GroupBy(i => i.ProductSku)
            .Select(g => new
            {
                Sku = g.Key,
                QuantitySold = g.Sum(x => x.Quantity)
            })
            .ToListAsync(cancellationToken);

        var soldLast7DaysBySku = recentSalesRows
            .ToDictionary(x => x.Sku, x => x.QuantitySold, StringComparer.OrdinalIgnoreCase);

        var allProducts = await dbContext.Products
            .AsNoTracking()
            .Include(p => p.Images)
            .OrderBy(p => p.DisplayOrder)
            .ThenBy(p => p.Name)
            .ToListAsync(cancellationToken);

        var result = AdminDailyOperationsCalculator.BuildDailyOperations(
            dateLabel: targetDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            fromUtc: dayStartUtc,
            toUtc: dayEndUtc.AddTicks(-1),
            todayOrders: todayOrders,
            allProducts: allProducts,
            soldLast7DaysBySku: soldLast7DaysBySku);

        return TypedResults.Ok(result);
    }

    private static async Task<IResult> HandleQuickUpdatePricingStatusAsync(
        Guid id,
        QuickUpdateProductPricingStatusRequest request,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        if (!Enum.IsDefined(request.SaleStatus))
        {
            throw new DomainException(
                errorCode: "INVALID_PRODUCT_SALE_STATUS",
                title: "Trạng thái bán không hợp lệ",
                detail: "Trạng thái bán phải thuộc Available, OutOfStock, PendingPrice hoặc Discontinued.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        if (request.PriceVnd is < 0)
        {
            throw new DomainException(
                errorCode: "INVALID_PRODUCT_PRICE",
                title: "Giá bán không hợp lệ",
                detail: "Giá bán (VND) phải là số nguyên không âm hoặc để trống khi chờ duyệt giá.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        if (request.SaleStatus == ProductSaleStatus.Available && request.PriceVnd is null or <= 0)
        {
            throw new DomainException(
                errorCode: "AVAILABLE_PRODUCT_REQUIRES_PRICE",
                title: "Thiếu giá bán để mở bán",
                detail: "Sản phẩm ở trạng thái Đang mở bán (Available) cần có giá bán lớn hơn 0 VND.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var product = await dbContext.Products
            .Include(p => p.Images)
            .FirstOrDefaultAsync(p => p.Id == id, cancellationToken);

        if (product is null)
        {
            throw new DomainException(
                errorCode: "PRODUCT_NOT_FOUND",
                title: "Không tìm thấy sản phẩm",
                detail: $"Không tìm thấy sản phẩm với mã định danh '{id}'.",
                statusCode: StatusCodes.Status404NotFound);
        }

        product.PriceVnd = request.PriceVnd;
        product.IsSamplePrice = request.IsSamplePrice;
        product.SaleStatus = request.SaleStatus;
        product.UpdatedAtUtc = DateTimeOffset.UtcNow;

        await dbContext.SaveChangesAsync(cancellationToken);

        var primaryImageUrl = product.Images
            .OrderByDescending(i => i.IsPrimary)
            .ThenBy(i => i.SortOrder)
            .Select(i => i.ImageUrl)
            .FirstOrDefault();

        return TypedResults.Ok(new AdminProductSummaryDto(
            Id: product.Id,
            Sku: product.Sku,
            Slug: product.Slug,
            Name: product.Name,
            Type: product.Type,
            DimensionsLabel: product.DimensionsLabel,
            PriceVnd: product.PriceVnd,
            IsSamplePrice: product.IsSamplePrice,
            SaleStatus: product.SaleStatus,
            IsPurchasable: product.IsPurchasable,
            DisplayOrder: product.DisplayOrder,
            UpdatedAtUtc: product.UpdatedAtUtc,
            PrimaryImageUrl: primaryImageUrl,
            StockQuantity: product.StockQuantity,
            LowStockThreshold: product.LowStockThreshold));
    }
}

public static class AdminDailyOperationsCalculator
{
    public static AdminDailyOperationsDto BuildDailyOperations(
        string dateLabel,
        DateTimeOffset fromUtc,
        DateTimeOffset toUtc,
        IReadOnlyList<Order> todayOrders,
        IReadOnlyList<Product> allProducts,
        IReadOnlyDictionary<string, int> soldLast7DaysBySku)
    {
        var productsBySku = allProducts
            .ToDictionary(p => p.Sku, StringComparer.OrdinalIgnoreCase);

        var totalOrdersCount = todayOrders.Count;
        var validOrdersCount = 0;
        var pendingOrdersCount = 0;
        var handedToCarrierCount = 0;
        var completedOrdersCount = 0;
        var cancelledOrdersCount = 0;

        long grossRevenueVnd = 0;
        long subtotalRevenueVnd = 0;
        long shippingFeeRevenueVnd = 0;
        long paidRevenueVnd = 0;
        long unpaidRevenueVnd = 0;
        long cancelledValueVnd = 0;
        var totalItemsSold = 0;

        var channelAgg = new Dictionary<PaymentMethod, (int Orders, int PaidOrders, int PendingOrders, long Revenue, long PaidRevenue)>
        {
            [PaymentMethod.Cod] = (0, 0, 0, 0, 0),
            [PaymentMethod.VietQr] = (0, 0, 0, 0, 0)
        };

        var skuTodayAgg = new Dictionary<string, (string ProductName, int Qty, int OrdersCount, long Revenue)>(
            StringComparer.OrdinalIgnoreCase);

        var todayOrderItems = new List<AdminTodayOrderItemDto>(todayOrders.Count);

        foreach (var order in todayOrders)
        {
            var purchaseItems = order.Items
                .Where(i => i.LineType == OrderItemLineType.Purchase)
                .OrderByDescending(i => i.LineTotalVnd)
                .ThenBy(i => i.ProductSku, StringComparer.OrdinalIgnoreCase)
                .ToList();

            var orderItemsCount = purchaseItems.Sum(i => i.Quantity);
            var itemsPreview = BuildItemsPreview(purchaseItems);
            var latestTracking = order.Shipments
                .OrderByDescending(s => s.CreatedAtUtc)
                .Select(s => s.TrackingNumber)
                .FirstOrDefault();

            todayOrderItems.Add(new AdminTodayOrderItemDto(
                Id: order.Id,
                PublicOrderCode: order.PublicOrderCode,
                RecipientName: order.RecipientName,
                RecipientPhone: order.RecipientPhone,
                PaymentMethod: order.PaymentMethod,
                OperationalStatus: order.OperationalStatus,
                PaymentStatus: order.PaymentStatus,
                SubtotalVnd: order.SubtotalVnd,
                ShippingFeeVnd: order.ShippingFeeVnd,
                TotalVnd: order.TotalVnd,
                ItemsCount: orderItemsCount,
                ItemsPreview: itemsPreview,
                TrackingNumber: latestTracking,
                CreatedAtUtc: order.CreatedAtUtc));

            if (order.OperationalStatus == OrderOperationalStatus.Cancelled)
            {
                cancelledOrdersCount += 1;
                cancelledValueVnd += order.TotalVnd;
                continue;
            }

            validOrdersCount += 1;
            grossRevenueVnd += order.TotalVnd;
            subtotalRevenueVnd += order.SubtotalVnd;
            shippingFeeRevenueVnd += order.ShippingFeeVnd;
            totalItemsSold += orderItemsCount;

            switch (order.OperationalStatus)
            {
                case OrderOperationalStatus.New:
                case OrderOperationalStatus.Confirmed:
                case OrderOperationalStatus.Packing:
                    pendingOrdersCount += 1;
                    break;
                case OrderOperationalStatus.HandedToCarrier:
                    handedToCarrierCount += 1;
                    break;
                case OrderOperationalStatus.Completed:
                    completedOrdersCount += 1;
                    break;
            }

            var isPaid = order.PaymentStatus == PaymentStatus.Paid;
            if (isPaid)
            {
                paidRevenueVnd += order.TotalVnd;
            }
            else
            {
                unpaidRevenueVnd += order.TotalVnd;
            }

            if (channelAgg.TryGetValue(order.PaymentMethod, out var currentChannel))
            {
                channelAgg[order.PaymentMethod] = (
                    Orders: currentChannel.Orders + 1,
                    PaidOrders: currentChannel.PaidOrders + (isPaid ? 1 : 0),
                    PendingOrders: currentChannel.PendingOrders + (isPaid ? 0 : 1),
                    Revenue: currentChannel.Revenue + order.TotalVnd,
                    PaidRevenue: currentChannel.PaidRevenue + (isPaid ? order.TotalVnd : 0));
            }

            var seenSkusInOrder = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var item in purchaseItems)
            {
                var incrementOrder = seenSkusInOrder.Add(item.ProductSku) ? 1 : 0;
                if (skuTodayAgg.TryGetValue(item.ProductSku, out var existingSku))
                {
                    skuTodayAgg[item.ProductSku] = (
                        ProductName: existingSku.ProductName,
                        Qty: existingSku.Qty + item.Quantity,
                        OrdersCount: existingSku.OrdersCount + incrementOrder,
                        Revenue: existingSku.Revenue + item.LineTotalVnd);
                }
                else
                {
                    skuTodayAgg[item.ProductSku] = (
                        ProductName: item.ProductNameSnapshot,
                        Qty: item.Quantity,
                        OrdersCount: incrementOrder,
                        Revenue: item.LineTotalVnd);
                }
            }
        }

        var averageOrderValueVnd = validOrdersCount > 0
            ? grossRevenueVnd / validOrdersCount
            : 0L;

        var paymentBreakdown = new List<AdminDailyRevenueChannelDto>
        {
            BuildChannelDto(PaymentMethod.VietQr, channelAgg[PaymentMethod.VietQr]),
            BuildChannelDto(PaymentMethod.Cod, channelAgg[PaymentMethod.Cod])
        };

        var revenueSummary = new AdminTodayRevenueSummaryDto(
            DateLabel: dateLabel,
            FromUtc: fromUtc,
            ToUtc: toUtc,
            TotalOrdersCount: totalOrdersCount,
            ValidOrdersCount: validOrdersCount,
            PendingOrdersCount: pendingOrdersCount,
            HandedToCarrierCount: handedToCarrierCount,
            CompletedOrdersCount: completedOrdersCount,
            CancelledOrdersCount: cancelledOrdersCount,
            GrossRevenueVnd: grossRevenueVnd,
            SubtotalRevenueVnd: subtotalRevenueVnd,
            ShippingFeeRevenueVnd: shippingFeeRevenueVnd,
            PaidRevenueVnd: paidRevenueVnd,
            UnpaidRevenueVnd: unpaidRevenueVnd,
            CancelledValueVnd: cancelledValueVnd,
            AverageOrderValueVnd: averageOrderValueVnd,
            TotalItemsSold: totalItemsSold,
            PaymentBreakdown: paymentBreakdown);

        var totalTopSkuRevenue = skuTodayAgg.Values.Sum(x => x.Revenue);
        var topItemsToday = skuTodayAgg
            .OrderByDescending(kv => kv.Value.Revenue)
            .ThenByDescending(kv => kv.Value.Qty)
            .ThenBy(kv => kv.Key, StringComparer.OrdinalIgnoreCase)
            .Take(12)
            .Select((kv, index) =>
            {
                productsBySku.TryGetValue(kv.Key, out var product);
                var sharePct = totalTopSkuRevenue > 0
                    ? Math.Round((decimal)kv.Value.Revenue * 100m / totalTopSkuRevenue, 1)
                    : 0m;

                return new AdminTopTodayItemDto(
                    Rank: index + 1,
                    ProductId: product?.Id,
                    Sku: kv.Key,
                    ProductName: product?.Name ?? kv.Value.ProductName,
                    Type: product?.Type,
                    DimensionsLabel: product?.DimensionsLabel,
                    PrimaryImageUrl: product is null ? null : ResolvePrimaryImageUrl(product),
                    QuantitySold: kv.Value.Qty,
                    OrdersCount: kv.Value.OrdersCount,
                    RevenueVnd: kv.Value.Revenue,
                    RevenueSharePercent: sharePct,
                    CurrentStockQuantity: product?.StockQuantity,
                    LowStockThreshold: product?.LowStockThreshold,
                    SaleStatus: product?.SaleStatus);
            })
            .ToList();

        var soldTodayBySku = skuTodayAgg.ToDictionary(
            kv => kv.Key,
            kv => kv.Value.Qty,
            StringComparer.OrdinalIgnoreCase);

        var stockAlerts = EvaluateStockAlerts(allProducts, soldTodayBySku, soldLast7DaysBySku);

        return new AdminDailyOperationsDto(
            Revenue: revenueSummary,
            TodayOrders: todayOrderItems,
            TopItemsToday: topItemsToday,
            StockAlerts: stockAlerts);
    }

    public static AdminStockAlertsSummaryDto EvaluateStockAlerts(
        IReadOnlyList<Product> allProducts,
        IReadOnlyDictionary<string, int> soldTodayBySku,
        IReadOnlyDictionary<string, int> soldLast7DaysBySku)
    {
        var alertItems = new List<AdminStockAlertItemDto>();
        var outOfStockCount = 0;
        var lowStockCount = 0;
        var overstockCount = 0;
        var overstockUnits = 0;
        long overstockValueVnd = 0;

        foreach (var product in allProducts)
        {
            if (product.SaleStatus == ProductSaleStatus.Discontinued)
            {
                continue;
            }

            soldTodayBySku.TryGetValue(product.Sku, out var soldToday);
            soldLast7DaysBySku.TryGetValue(product.Sku, out var soldLast7Days);
            var estimatedValueVnd = (product.PriceVnd ?? 0L) * Math.Max(0, product.StockQuantity);
            var primaryImageUrl = ResolvePrimaryImageUrl(product);

            if (product.SaleStatus == ProductSaleStatus.OutOfStock || product.StockQuantity <= 0)
            {
                outOfStockCount += 1;
                var suggestedQty = Math.Max(Math.Max(product.LowStockThreshold, 5) * 2, 20);
                var reason = product.StockQuantity <= 0
                    ? "Tồn kho bằng 0, sản phẩm đang bị khóa mua trên cửa hàng."
                    : $"Đang gắn trạng thái Tạm hết hàng (tồn hiện tại {product.StockQuantity} sp).";

                alertItems.Add(new AdminStockAlertItemDto(
                    ProductId: product.Id,
                    Sku: product.Sku,
                    Slug: product.Slug,
                    Name: product.Name,
                    Type: product.Type,
                    DimensionsLabel: product.DimensionsLabel,
                    PrimaryImageUrl: primaryImageUrl,
                    PriceVnd: product.PriceVnd,
                    IsSamplePrice: product.IsSamplePrice,
                    SaleStatus: product.SaleStatus,
                    IsPurchasable: product.IsPurchasable,
                    StockQuantity: product.StockQuantity,
                    LowStockThreshold: product.LowStockThreshold,
                    SoldToday: soldToday,
                    SoldLast7Days: soldLast7Days,
                    EstimatedStockValueVnd: estimatedValueVnd,
                    AlertGroup: "Shortage",
                    AlertType: "OutOfStock",
                    RecommendedAction: "Restock",
                    SuggestedRestockQuantity: suggestedQty,
                    Reason: reason,
                    UpdatedAtUtc: product.UpdatedAtUtc));
                continue;
            }

            if (product.StockQuantity <= product.LowStockThreshold)
            {
                lowStockCount += 1;
                var targetSafeStock = Math.Max(product.LowStockThreshold * 2, product.LowStockThreshold + 10);
                var suggestedQty = Math.Max(targetSafeStock - product.StockQuantity, 10);
                var reason = $"Chỉ còn {product.StockQuantity} sp (ngưỡng cảnh báo ≤ {product.LowStockThreshold}).";

                alertItems.Add(new AdminStockAlertItemDto(
                    ProductId: product.Id,
                    Sku: product.Sku,
                    Slug: product.Slug,
                    Name: product.Name,
                    Type: product.Type,
                    DimensionsLabel: product.DimensionsLabel,
                    PrimaryImageUrl: primaryImageUrl,
                    PriceVnd: product.PriceVnd,
                    IsSamplePrice: product.IsSamplePrice,
                    SaleStatus: product.SaleStatus,
                    IsPurchasable: product.IsPurchasable,
                    StockQuantity: product.StockQuantity,
                    LowStockThreshold: product.LowStockThreshold,
                    SoldToday: soldToday,
                    SoldLast7Days: soldLast7Days,
                    EstimatedStockValueVnd: estimatedValueVnd,
                    AlertGroup: "Shortage",
                    AlertType: "LowStock",
                    RecommendedAction: "Restock",
                    SuggestedRestockQuantity: suggestedQty,
                    Reason: reason,
                    UpdatedAtUtc: product.UpdatedAtUtc));
                continue;
            }

            // Overstock / slow-moving detection
            var isPendingPriceWithStock =
                product.SaleStatus == ProductSaleStatus.PendingPrice || product.PriceVnd is null or <= 0;
            var highStockFloor = Math.Max(product.LowStockThreshold * 3, 40);
            var isHighStock = product.StockQuantity >= highStockFloor;
            var isSlowMoving = soldLast7Days == 0 && product.StockQuantity >= Math.Max(product.LowStockThreshold * 2, 20);

            if (isPendingPriceWithStock || isHighStock || isSlowMoving)
            {
                overstockCount += 1;
                overstockUnits += product.StockQuantity;
                overstockValueVnd += estimatedValueVnd;

                string recommendedAction;
                string reason;

                if (isPendingPriceWithStock)
                {
                    recommendedAction = "SetPriceAndOpen";
                    reason = $"Đang tồn {product.StockQuantity} sp trong kho nhưng chưa duyệt giá mở bán.";
                }
                else if (isHighStock)
                {
                    recommendedAction = "ClearanceOrExport";
                    var ratio = product.LowStockThreshold > 0
                        ? Math.Round((double)product.StockQuantity / product.LowStockThreshold, 1)
                        : 0d;
                    var ratioText = ratio > 0 ? $" (gấp {ratio:0.#}× ngưỡng)" : string.Empty;
                    reason = soldLast7Days == 0
                        ? $"Tồn cao {product.StockQuantity} sp{ratioText} · chưa bán đơn nào trong 7 ngày."
                        : $"Tồn cao {product.StockQuantity} sp{ratioText} · bán {soldLast7Days} sp trong 7 ngày.";
                }
                else
                {
                    recommendedAction = "ClearanceOrExport";
                    reason = $"Chậm luân chuyển: tồn {product.StockQuantity} sp · 0 đơn bán trong 7 ngày qua.";
                }

                alertItems.Add(new AdminStockAlertItemDto(
                    ProductId: product.Id,
                    Sku: product.Sku,
                    Slug: product.Slug,
                    Name: product.Name,
                    Type: product.Type,
                    DimensionsLabel: product.DimensionsLabel,
                    PrimaryImageUrl: primaryImageUrl,
                    PriceVnd: product.PriceVnd,
                    IsSamplePrice: product.IsSamplePrice,
                    SaleStatus: product.SaleStatus,
                    IsPurchasable: product.IsPurchasable,
                    StockQuantity: product.StockQuantity,
                    LowStockThreshold: product.LowStockThreshold,
                    SoldToday: soldToday,
                    SoldLast7Days: soldLast7Days,
                    EstimatedStockValueVnd: estimatedValueVnd,
                    AlertGroup: "Overstock",
                    AlertType: "Overstock",
                    RecommendedAction: recommendedAction,
                    SuggestedRestockQuantity: 0,
                    Reason: reason,
                    UpdatedAtUtc: product.UpdatedAtUtc));
            }
        }

        var orderedItems = alertItems
            .OrderBy(item => item.AlertType switch
            {
                "OutOfStock" => 0,
                "LowStock" => 1,
                _ => 2
            })
            .ThenBy(item => item.AlertGroup == "Shortage" ? item.StockQuantity : -item.StockQuantity)
            .ThenByDescending(item => item.EstimatedStockValueVnd)
            .ThenBy(item => item.Sku, StringComparer.OrdinalIgnoreCase)
            .ToList();

        return new AdminStockAlertsSummaryDto(
            OutOfStockCount: outOfStockCount,
            LowStockCount: lowStockCount,
            ShortageCount: outOfStockCount + lowStockCount,
            OverstockCount: overstockCount,
            OverstockUnits: overstockUnits,
            OverstockValueVnd: overstockValueVnd,
            TotalAttentionCount: outOfStockCount + lowStockCount + overstockCount,
            Items: orderedItems);
    }

    private static AdminDailyRevenueChannelDto BuildChannelDto(
        PaymentMethod method,
        (int Orders, int PaidOrders, int PendingOrders, long Revenue, long PaidRevenue) stats) =>
        new(
            PaymentMethod: method,
            OrdersCount: stats.Orders,
            PaidOrdersCount: stats.PaidOrders,
            PendingOrdersCount: stats.PendingOrders,
            RevenueVnd: stats.Revenue,
            PaidRevenueVnd: stats.PaidRevenue);

    private static string BuildItemsPreview(IReadOnlyList<OrderItem> purchaseItems)
    {
        if (purchaseItems.Count == 0)
        {
            return "Không có dòng hàng";
        }

        var head = purchaseItems
            .Take(2)
            .Select(i => $"{i.ProductNameSnapshot} ×{i.Quantity}");

        var preview = string.Join(", ", head);
        if (purchaseItems.Count > 2)
        {
            preview += $" +{purchaseItems.Count - 2} món";
        }

        return preview;
    }

    private static string? ResolvePrimaryImageUrl(Product product) =>
        product.Images
            .OrderByDescending(i => i.IsPrimary)
            .ThenBy(i => i.SortOrder)
            .Select(i => i.ImageUrl)
            .FirstOrDefault();
}
