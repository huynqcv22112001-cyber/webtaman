using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Store.Admin.Api.Features.Admin;
using Store.Core.Domain.Entities;
using Store.Core.Domain.Enums;

namespace Store.Api.Tests.Api;

public sealed class AdminDailyOperationsTests : IClassFixture<AdminEndpointsSmokeTests.AdminApiFactory>
{
    private readonly HttpClient _client;

    public AdminDailyOperationsTests(AdminEndpointsSmokeTests.AdminApiFactory factory)
    {
        _client = factory.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false
        });
    }

    [Fact]
    public async Task UnauthenticatedDailyOperationsEndpoints_ReturnUnauthorizedProblemDetails()
    {
        using var getResponse = await _client.GetAsync("/api/admin/dashboard/daily-operations");
        Assert.Equal(HttpStatusCode.Unauthorized, getResponse.StatusCode);
        Assert.Null(getResponse.Headers.Location);
        Assert.Equal("application/problem+json", getResponse.Content.Headers.ContentType?.MediaType);

        using var getDoc = JsonDocument.Parse(await getResponse.Content.ReadAsStringAsync());
        Assert.Equal("ADMIN_UNAUTHORIZED", getDoc.RootElement.GetProperty("errorCode").GetString());

        using var patchResponse = await _client.PatchAsJsonAsync(
            "/api/admin/products/10000000-0000-0000-0000-000000000005/pricing-status",
            new
            {
                priceVnd = 55000L,
                isSamplePrice = false,
                saleStatus = "Available"
            });

        Assert.Equal(HttpStatusCode.Unauthorized, patchResponse.StatusCode);
        Assert.Null(patchResponse.Headers.Location);
        Assert.Equal("application/problem+json", patchResponse.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public void BuildDailyOperations_ComputesRevenueOrdersTopItemsAndStockAlertsAccurately()
    {
        var nowUtc = new DateTimeOffset(2026, 12, 9, 4, 0, 0, TimeSpan.Zero);
        var fromUtc = new DateTimeOffset(2026, 12, 8, 17, 0, 0, TimeSpan.Zero);
        var toUtc = new DateTimeOffset(2026, 12, 9, 16, 59, 59, TimeSpan.Zero);

        var products = new List<Product>
        {
            new()
            {
                Id = Guid.NewGuid(),
                Sku = "COMBO-DU-LICH",
                Slug = "combo-du-lich",
                Name = "Combo Du Lịch Gọn Nhẹ",
                Type = ProductType.Combo,
                PriceVnd = 119_000,
                SaleStatus = ProductSaleStatus.Available,
                StockQuantity = 3,
                LowStockThreshold = 5,
                UpdatedAtUtc = nowUtc
            },
            new()
            {
                Id = Guid.NewGuid(),
                Sku = "BAG-70X50",
                Slug = "tui-70x50",
                Name = "Túi hút chân không 70×50 cm",
                Type = ProductType.SingleBag,
                PriceVnd = 24_400,
                SaleStatus = ProductSaleStatus.Available,
                StockQuantity = 150,
                LowStockThreshold = 20,
                UpdatedAtUtc = nowUtc
            },
            new()
            {
                Id = Guid.NewGuid(),
                Sku = "BAG-100X120",
                Slug = "tui-100x120",
                Name = "Túi hút chân không 100×120 cm",
                Type = ProductType.SingleBag,
                PriceVnd = null,
                SaleStatus = ProductSaleStatus.PendingPrice,
                StockQuantity = 25,
                LowStockThreshold = 10,
                UpdatedAtUtc = nowUtc
            },
            new()
            {
                Id = Guid.NewGuid(),
                Sku = "PUMP-ELECTRIC",
                Slug = "bom-dien",
                Name = "Bơm điện hút chân không",
                Type = ProductType.Pump,
                PriceVnd = 125_000,
                SaleStatus = ProductSaleStatus.OutOfStock,
                StockQuantity = 0,
                LowStockThreshold = 10,
                UpdatedAtUtc = nowUtc
            },
            new()
            {
                Id = Guid.NewGuid(),
                Sku = "COMBO-HEALTHY",
                Slug = "combo-healthy",
                Name = "Combo Cân Bằng",
                Type = ProductType.Combo,
                PriceVnd = 169_000,
                SaleStatus = ProductSaleStatus.Available,
                StockQuantity = 12,
                LowStockThreshold = 5,
                UpdatedAtUtc = nowUtc
            },
            new()
            {
                Id = Guid.NewGuid(),
                Sku = "OLD-SKU",
                Slug = "old-sku",
                Name = "Sản phẩm ngừng bán",
                Type = ProductType.SingleBag,
                PriceVnd = 15_000,
                SaleStatus = ProductSaleStatus.Discontinued,
                StockQuantity = 0,
                LowStockThreshold = 5,
                UpdatedAtUtc = nowUtc
            }
        };

        var orders = new List<Order>
        {
            new()
            {
                Id = Guid.NewGuid(),
                PublicOrderCode = "TA-20261209-001",
                RecipientName = "Nguyễn Minh Anh",
                RecipientPhone = "0912345678",
                PaymentMethod = PaymentMethod.VietQr,
                OperationalStatus = OrderOperationalStatus.Completed,
                PaymentStatus = PaymentStatus.Paid,
                SubtotalVnd = 265_400,
                ShippingFeeVnd = 30_000,
                TotalVnd = 295_400,
                CreatedAtUtc = nowUtc,
                Items =
                [
                    new OrderItem
                    {
                        Id = Guid.NewGuid(),
                        ProductSku = "COMBO-DU-LICH",
                        ProductNameSnapshot = "Combo Du Lịch Gọn Nhẹ",
                        UnitPriceVnd = 119_000,
                        Quantity = 1,
                        LineType = OrderItemLineType.Purchase,
                        LineTotalVnd = 119_000
                    },
                    new OrderItem
                    {
                        Id = Guid.NewGuid(),
                        ProductSku = "BAG-70X50",
                        ProductNameSnapshot = "Túi hút chân không 70×50 cm",
                        UnitPriceVnd = 24_400,
                        Quantity = 6,
                        LineType = OrderItemLineType.Purchase,
                        LineTotalVnd = 146_400
                    },
                    new OrderItem
                    {
                        Id = Guid.NewGuid(),
                        ProductSku = "PUMP-HAND",
                        ProductNameSnapshot = "Bơm tay quà tặng",
                        UnitPriceVnd = 0,
                        Quantity = 1,
                        LineType = OrderItemLineType.Gift,
                        LineTotalVnd = 0
                    }
                ]
            },
            new()
            {
                Id = Guid.NewGuid(),
                PublicOrderCode = "TA-20261209-002",
                RecipientName = "Trần Quốc Bảo",
                RecipientPhone = "0987654321",
                PaymentMethod = PaymentMethod.Cod,
                OperationalStatus = OrderOperationalStatus.New,
                PaymentStatus = PaymentStatus.PendingCod,
                SubtotalVnd = 238_000,
                ShippingFeeVnd = 30_000,
                TotalVnd = 268_000,
                CreatedAtUtc = nowUtc.AddMinutes(-20),
                Items =
                [
                    new OrderItem
                    {
                        Id = Guid.NewGuid(),
                        ProductSku = "COMBO-DU-LICH",
                        ProductNameSnapshot = "Combo Du Lịch Gọn Nhẹ",
                        UnitPriceVnd = 119_000,
                        Quantity = 2,
                        LineType = OrderItemLineType.Purchase,
                        LineTotalVnd = 238_000
                    }
                ]
            },
            new()
            {
                Id = Guid.NewGuid(),
                PublicOrderCode = "TA-20261209-003",
                RecipientName = "Đơn Hủy",
                RecipientPhone = "0900000000",
                PaymentMethod = PaymentMethod.Cod,
                OperationalStatus = OrderOperationalStatus.Cancelled,
                PaymentStatus = PaymentStatus.PendingCod,
                SubtotalVnd = 119_000,
                ShippingFeeVnd = 30_000,
                TotalVnd = 149_000,
                CreatedAtUtc = nowUtc.AddMinutes(-40),
                Items =
                [
                    new OrderItem
                    {
                        Id = Guid.NewGuid(),
                        ProductSku = "COMBO-DU-LICH",
                        ProductNameSnapshot = "Combo Du Lịch Gọn Nhẹ",
                        UnitPriceVnd = 119_000,
                        Quantity = 1,
                        LineType = OrderItemLineType.Purchase,
                        LineTotalVnd = 119_000
                    }
                ]
            }
        };

        var soldLast7Days = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase)
        {
            ["COMBO-DU-LICH"] = 5,
            ["BAG-70X50"] = 6,
            ["COMBO-HEALTHY"] = 4
        };

        var result = AdminDailyOperationsCalculator.BuildDailyOperations(
            dateLabel: "2026-12-09",
            fromUtc: fromUtc,
            toUtc: toUtc,
            todayOrders: orders,
            allProducts: products,
            soldLast7DaysBySku: soldLast7Days);

        // Revenue checks (cancelled excluded)
        Assert.Equal(3, result.Revenue.TotalOrdersCount);
        Assert.Equal(2, result.Revenue.ValidOrdersCount);
        Assert.Equal(1, result.Revenue.CompletedOrdersCount);
        Assert.Equal(1, result.Revenue.PendingOrdersCount);
        Assert.Equal(1, result.Revenue.CancelledOrdersCount);
        Assert.Equal(563_400, result.Revenue.GrossRevenueVnd);
        Assert.Equal(295_400, result.Revenue.PaidRevenueVnd);
        Assert.Equal(268_000, result.Revenue.UnpaidRevenueVnd);
        Assert.Equal(149_000, result.Revenue.CancelledValueVnd);
        Assert.Equal(9, result.Revenue.TotalItemsSold);

        // Top items today (gift excluded, cancelled excluded)
        Assert.Equal(2, result.TopItemsToday.Count);
        Assert.Equal("COMBO-DU-LICH", result.TopItemsToday[0].Sku);
        Assert.Equal(3, result.TopItemsToday[0].QuantitySold);
        Assert.Equal(2, result.TopItemsToday[0].OrdersCount);
        Assert.Equal(357_000, result.TopItemsToday[0].RevenueVnd);
        Assert.Equal(3, result.TopItemsToday[0].CurrentStockQuantity);

        Assert.Equal("BAG-70X50", result.TopItemsToday[1].Sku);
        Assert.Equal(6, result.TopItemsToday[1].QuantitySold);
        Assert.Equal(146_400, result.TopItemsToday[1].RevenueVnd);

        // Stock alerts checks (Discontinued & healthy excluded)
        Assert.Equal(1, result.StockAlerts.OutOfStockCount);
        Assert.Equal(1, result.StockAlerts.LowStockCount);
        Assert.Equal(2, result.StockAlerts.ShortageCount);
        Assert.Equal(2, result.StockAlerts.OverstockCount);
        Assert.Equal(4, result.StockAlerts.TotalAttentionCount);

        // Priority ordering: OutOfStock -> LowStock -> Overstock
        Assert.Equal("PUMP-ELECTRIC", result.StockAlerts.Items[0].Sku);
        Assert.Equal("OutOfStock", result.StockAlerts.Items[0].AlertType);
        Assert.Equal("Restock", result.StockAlerts.Items[0].RecommendedAction);

        Assert.Equal("COMBO-DU-LICH", result.StockAlerts.Items[1].Sku);
        Assert.Equal("LowStock", result.StockAlerts.Items[1].AlertType);

        var overstockSkus = result.StockAlerts.Items.Skip(2).Select(x => x.Sku).ToList();
        Assert.Equal(["BAG-70X50", "BAG-100X120"], overstockSkus);
        Assert.Equal("SetPriceAndOpen", result.StockAlerts.Items[3].RecommendedAction);
    }
}
