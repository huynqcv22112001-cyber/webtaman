using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Store.Api.Tests.Api;

public sealed class BaseEndpointsSmokeTests : IClassFixture<BaseEndpointsSmokeTests.StoreApiFactory>
{
    private readonly HttpClient _client;
    private readonly StoreApiFactory _factory;

    public BaseEndpointsSmokeTests(StoreApiFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task GetHealthLive_ReturnsOkWithLiveStatus()
    {
        using var response = await _client.GetAsync("/api/health/live");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("application/json", response.Content.Headers.ContentType?.MediaType);

        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var root = document.RootElement;

        Assert.Equal("Live", root.GetProperty("status").GetString());
        Assert.Equal("Store.Api", root.GetProperty("service").GetString());
        Assert.True(root.TryGetProperty("utcNow", out var utcNowElement));
        Assert.True(DateTimeOffset.TryParse(utcNowElement.GetString(), out _));
    }

    [Fact]
    public void StorefrontHost_UsesDedicatedPortAndCorsOrigins()
    {
        var config = _factory.Services.GetRequiredService<IConfiguration>();
        Assert.Equal("http://localhost:5000", config["DefaultUrls"]);

        var origins = config.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
        Assert.Contains("http://localhost:5173", origins);
        Assert.DoesNotContain("http://localhost:5174", origins);
    }

    [Fact]
    public async Task PostCheckoutQuote_WithEmptyItems_ReturnsBadRequestProblemDetails()
    {
        var payload = new
        {
            items = Array.Empty<object>()
        };

        using var response = await _client.PostAsJsonAsync("/api/checkout/quote", payload);

        await AssertProblemAsync(response, HttpStatusCode.BadRequest, expectedErrorCode: "CART_EMPTY");
    }

    [Fact]
    public async Task PostOrders_AcceptsStringEnumAndValidatesPhoneBeforeDatabase()
    {
        var payload = new
        {
            idempotencyKey = "smoke-test-order-001",
            items = new[]
            {
                new { sku = "COMBO-DU-LICH", quantity = 1 }
            },
            recipientName = "Nguyễn Minh An",
            recipientPhone = "123",
            shippingAddress = new
            {
                provinceCode = "79",
                provinceName = "TP. Hồ Chí Minh",
                districtCode = "760",
                districtName = "Quận 1",
                wardCode = "26734",
                wardName = "Phường Bến Nghé",
                streetAddress = "123 Lê Lợi"
            },
            note = "Smoke test",
            paymentMethod = "Cod",
            confirmedTotalVnd = 149_000L
        };

        using var response = await _client.PostAsJsonAsync("/api/orders", payload);

        await AssertProblemAsync(response, HttpStatusCode.BadRequest, expectedErrorCode: "INVALID_PHONE_NUMBER");
    }

    [Fact]
    public async Task PostOrdersLookup_WithInvalidPhone_ReturnsBadRequestProblemDetails()
    {
        var payload = new
        {
            publicOrderCode = "TA-2026-0001",
            recipientPhone = "12345"
        };

        using var response = await _client.PostAsJsonAsync("/api/orders/lookup", payload);

        await AssertProblemAsync(response, HttpStatusCode.BadRequest, expectedErrorCode: "INVALID_PHONE_NUMBER");
    }

    [Fact]
    public async Task GetAdminOrders_OnStorefrontHost_ReturnsNotFound()
    {
        using var response = await _client.GetAsync("/api/admin/orders");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task GetAdminInventory_OnStorefrontHost_ReturnsNotFound()
    {
        using var response = await _client.GetAsync("/api/admin/inventory");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task PostAdminAuthLogin_OnStorefrontHost_ReturnsNotFound()
    {
        using var response = await _client.PostAsJsonAsync(
            "/api/admin/auth/login",
            new { username = "admin", password = "TamAnAdmin@Dev123" });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Theory]
    [InlineData("/api/admin/storefront")]
    [InlineData("/api/admin/info-pages")]
    [InlineData("/api/admin/wholesale")]
    public async Task AdminCmsAndWholesaleRoutes_OnStorefrontHost_ReturnNotFound(string path)
    {
        using var response = await _client.GetAsync(path);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task PostPayOsWebhook_WithInvalidSignature_ReturnsUnauthorizedProblemDetails()
    {
        var payload = new
        {
            code = "00",
            desc = "success",
            success = true,
            data = new
            {
                orderCode = 123456789L,
                amount = 295_400L,
                description = "TA-20261215-TEST"
            },
            signature = "forged_signature"
        };

        using var response = await _client.PostAsJsonAsync("/api/webhooks/payos", payload);

        await AssertProblemAsync(response, HttpStatusCode.Unauthorized, expectedErrorCode: "PAYOS_INVALID_SIGNATURE");
    }

    [Fact]
    public async Task PostNhanhVnWebhook_WithMissingData_ReturnsBadRequestProblemDetails()
    {
        var payload = new
        {
            @event = "orderUpdate",
            webhooksVerifyToken = "",
            data = (object?)null
        };

        using var response = await _client.PostAsJsonAsync("/api/webhooks/nhanhvn", payload);

        await AssertProblemAsync(response, HttpStatusCode.BadRequest, expectedErrorCode: "NHANHVN_INVALID_PAYLOAD");
    }

    private static async Task AssertProblemAsync(
        HttpResponseMessage response,
        HttpStatusCode expectedStatus,
        string expectedErrorCode)
    {
        Assert.Equal(expectedStatus, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);

        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var root = document.RootElement;

        Assert.Equal((int)expectedStatus, root.GetProperty("status").GetInt32());
        Assert.Equal(expectedErrorCode, root.GetProperty("errorCode").GetString());
        Assert.False(string.IsNullOrWhiteSpace(root.GetProperty("title").GetString()));
    }

    public sealed class StoreApiFactory : WebApplicationFactory<StoreApiMarker>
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
                    ["Storage:Local:RootPath"] = Path.Combine(Path.GetTempPath(), "taman_smoke_uploads")
                });
            });
        }
    }
}
