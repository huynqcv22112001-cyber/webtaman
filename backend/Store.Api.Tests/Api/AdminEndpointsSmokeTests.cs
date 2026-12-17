using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Store.Admin.Api;

namespace Store.Api.Tests.Api;

public sealed class AdminEndpointsSmokeTests : IClassFixture<AdminEndpointsSmokeTests.AdminApiFactory>
{
    private readonly HttpClient _client;
    private readonly AdminApiFactory _factory;

    public AdminEndpointsSmokeTests(AdminApiFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false
        });
    }

    [Fact]
    public async Task GetHealthLive_OnAdminHost_ReturnsOkWithAdminService()
    {
        using var response = await _client.GetAsync("/api/health/live");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("application/json", response.Content.Headers.ContentType?.MediaType);

        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var root = document.RootElement;

        Assert.Equal("Live", root.GetProperty("status").GetString());
        Assert.Equal("Store.Admin.Api", root.GetProperty("service").GetString());
        Assert.True(root.TryGetProperty("utcNow", out var utcNowElement));
        Assert.True(DateTimeOffset.TryParse(utcNowElement.GetString(), out _));
    }

    [Fact]
    public void AdminHost_UsesDedicatedPortAndCorsOrigins()
    {
        var config = _factory.Services.GetRequiredService<IConfiguration>();
        Assert.Equal("http://localhost:5001", config["DefaultUrls"]);

        var origins = config.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
        Assert.Contains("http://localhost:5174", origins);
        Assert.DoesNotContain("http://localhost:5173", origins);
    }

    [Fact]
    public async Task PostAdminAuthLogin_WithEmptyCredentials_ReturnsBadRequestProblemDetails()
    {
        var payload = new
        {
            username = " ",
            password = ""
        };

        using var response = await _client.PostAsJsonAsync("/api/admin/auth/login", payload);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);

        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var root = document.RootElement;

        Assert.Equal(400, root.GetProperty("status").GetInt32());
        Assert.Equal("INVALID_LOGIN_INPUT", root.GetProperty("errorCode").GetString());
        Assert.False(string.IsNullOrWhiteSpace(root.GetProperty("title").GetString()));
    }

    [Theory]
    [InlineData("/api/admin/auth/me")]
    [InlineData("/api/admin/dashboard/summary")]
    [InlineData("/api/admin/orders")]
    [InlineData("/api/admin/orders/00000000-0000-0000-0000-000000000001")]
    [InlineData("/api/admin/products")]
    [InlineData("/api/admin/products/10000000-0000-0000-0000-000000000001")]
    [InlineData("/api/admin/inventory")]
    [InlineData("/api/admin/inventory/movements")]
    [InlineData("/api/admin/reports/overview")]
    [InlineData("/api/admin/storefront")]
    [InlineData("/api/admin/info-pages")]
    [InlineData("/api/admin/wholesale")]
    [InlineData("/api/admin/wholesale/orders")]
    public async Task UnauthenticatedAdminGetEndpoints_ReturnUnauthorizedProblemDetailsWithoutRedirect(string path)
    {
        using var response = await _client.GetAsync(path);

        await AssertAdminUnauthorizedProblemAsync(response);
    }

    [Fact]
    public async Task UnauthenticatedAdminMutationEndpoints_ReturnUnauthorizedProblemDetailsWithoutRedirect()
    {
        using var logoutResponse = await _client.PostAsync("/api/admin/auth/logout", content: null);
        await AssertAdminUnauthorizedProblemAsync(logoutResponse);

        using var statusResponse = await _client.PatchAsJsonAsync(
            "/api/admin/orders/00000000-0000-0000-0000-000000000001/status",
            new { nextStatus = "Confirmed", note = "Test" });
        await AssertAdminUnauthorizedProblemAsync(statusResponse);

        using var paymentResponse = await _client.PatchAsJsonAsync(
            "/api/admin/orders/00000000-0000-0000-0000-000000000001/payment",
            new { nextPaymentStatus = "Paid", note = "Test" });
        await AssertAdminUnauthorizedProblemAsync(paymentResponse);

        using var shipmentResponse = await _client.PostAsJsonAsync(
            "/api/admin/orders/00000000-0000-0000-0000-000000000001/shipments",
            new { carrierName = "GHN", trackingNumber = "GHN123" });
        await AssertAdminUnauthorizedProblemAsync(shipmentResponse);

        using var packageResponse = await _client.PatchAsJsonAsync(
            "/api/admin/orders/00000000-0000-0000-0000-000000000001/package",
            new { weightGrams = 800, lengthCm = 30, widthCm = 20, heightCm = 12 });
        await AssertAdminUnauthorizedProblemAsync(packageResponse);

        using var waybillResponse = await _client.PostAsJsonAsync(
            "/api/admin/orders/00000000-0000-0000-0000-000000000001/waybill",
            new { carrierId = 2, carrierName = "Giao Hàng Nhanh (GHN)" });
        await AssertAdminUnauthorizedProblemAsync(waybillResponse);

        using var labelResponse = await _client.GetAsync(
            "/api/admin/orders/00000000-0000-0000-0000-000000000001/waybill/label");
        await AssertAdminUnauthorizedProblemAsync(labelResponse);

        using var codReconcilResponse = await _client.PatchAsJsonAsync(
            "/api/admin/orders/00000000-0000-0000-0000-000000000001/shipments/00000000-0000-0000-0000-000000000002/cod-reconciliation",
            new { nextStage = "PendingReconciliation", codCollectedAmountVnd = 299_000L });
        await AssertAdminUnauthorizedProblemAsync(codReconcilResponse);

        using var createProductResponse = await _client.PostAsJsonAsync(
            "/api/admin/products",
            new
            {
                sku = "BAG-TEST",
                slug = "bag-test",
                name = "Test Bag",
                type = "SingleBag",
                usageNeeds = new[] { "travel" },
                dimensionsLabel = "50x35 cm",
                shortDescription = "Short",
                description = "Desc",
                usageGuide = "Guide",
                warrantyInfo = "Warranty",
                priceVnd = 19000L,
                isSamplePrice = true,
                saleStatus = "Available",
                displayOrder = 1
            });
        await AssertAdminUnauthorizedProblemAsync(createProductResponse);

        using var updateProductResponse = await _client.PutAsJsonAsync(
            "/api/admin/products/10000000-0000-0000-0000-000000000001",
            new
            {
                sku = "BAG-60X40",
                slug = "tui-hut-chan-khong-60x40",
                name = "Túi hút chân không 60×40 cm",
                type = "SingleBag",
                usageNeeds = new[] { "travel" },
                dimensionsLabel = "60×40 cm",
                shortDescription = "Short",
                description = "Desc",
                usageGuide = "Guide",
                warrantyInfo = "Warranty",
                priceVnd = 19000L,
                isSamplePrice = true,
                saleStatus = "Available",
                displayOrder = 101
            });
        await AssertAdminUnauthorizedProblemAsync(updateProductResponse);

        using var reorderProductsResponse = await _client.PatchAsJsonAsync(
            "/api/admin/products/reorder",
            new
            {
                items = new[]
                {
                    new { id = "30000000-0000-0000-0000-000000000001", displayOrder = 1 }
                }
            });
        await AssertAdminUnauthorizedProblemAsync(reorderProductsResponse);

        using var adjustInventoryResponse = await _client.PostAsJsonAsync(
            "/api/admin/inventory/10000000-0000-0000-0000-000000000001/adjust",
            new
            {
                mode = "Import",
                quantity = 10,
                note = "Smoke test"
            });
        await AssertAdminUnauthorizedProblemAsync(adjustInventoryResponse);

        using var receiptResponse = await _client.PostAsJsonAsync(
            "/api/admin/inventory/receipts",
            new
            {
                lines = new[]
                {
                    new { productId = "10000000-0000-0000-0000-000000000001", quantity = 10 }
                },
                note = "Smoke receipt"
            });
        await AssertAdminUnauthorizedProblemAsync(receiptResponse);

        using var updateStorefrontResponse = await _client.PutAsJsonAsync(
            "/api/admin/storefront",
            new { content = new { } });
        await AssertAdminUnauthorizedProblemAsync(updateStorefrontResponse);

        using var createInfoPageResponse = await _client.PostAsJsonAsync(
            "/api/admin/info-pages",
            new { slug = "test-guide", navLabel = "Test", title = "Test", eyebrow = "Guide", lead = "Lead", sections = Array.Empty<object>(), sortOrder = 1, isPublished = true });
        await AssertAdminUnauthorizedProblemAsync(createInfoPageResponse);

        using var createTierResponse = await _client.PostAsJsonAsync(
            "/api/admin/wholesale/tiers",
            new { tierKey = "tier-3", label = "Mốc 3", description = "Test", minQuantity = 50, shippingFeeVnd = 0, isFreeShipping = true, sortOrder = 3, isActive = true });
        await AssertAdminUnauthorizedProblemAsync(createTierResponse);

        using var createWholesaleProductResponse = await _client.PostAsJsonAsync(
            "/api/admin/wholesale/products",
            new { sku = "TEST-SI", groupId = "zip", name = "Test", unit = "Túi", imageUrl = "/images/home/bag-hanging.webp", defaultPriceVnd = 10000, tierPrices = new Dictionary<string, long>(), sortOrder = 1, isActive = true });
        await AssertAdminUnauthorizedProblemAsync(createWholesaleProductResponse);
    }

    [Fact]
    public async Task PostCheckoutQuote_OnAdminHost_ReturnsNotFound()
    {
        var payload = new
        {
            items = new[]
            {
                new { sku = "COMBO-DU-LICH", quantity = 1 }
            }
        };

        using var response = await _client.PostAsJsonAsync("/api/checkout/quote", payload);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task GetProducts_OnAdminHost_ReturnsNotFound()
    {
        using var response = await _client.GetAsync("/api/products");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    private static async Task AssertAdminUnauthorizedProblemAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Null(response.Headers.Location);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);

        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var root = document.RootElement;

        Assert.Equal(401, root.GetProperty("status").GetInt32());
        Assert.Equal("ADMIN_UNAUTHORIZED", root.GetProperty("errorCode").GetString());
        Assert.False(string.IsNullOrWhiteSpace(root.GetProperty("title").GetString()));
        Assert.True(root.TryGetProperty("traceId", out _));
    }

    public sealed class AdminApiFactory : WebApplicationFactory<AdminApiMarker>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Testing");
            builder.ConfigureAppConfiguration((_, config) =>
            {
                config.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["ConnectionStrings:DefaultConnection"] =
                        "Host=127.0.0.1;Port=5432;Database=taman_smoke_test;Username=taman;Password=smoke_test_only",
                    ["Storage:Local:RootPath"] = Path.Combine(Path.GetTempPath(), "taman_admin_smoke_uploads")
                });
            });
        }
    }
}
