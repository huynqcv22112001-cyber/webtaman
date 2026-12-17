using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;
using Store.Api;
using Store.Api.Features.Checkout;
using Store.Api.Features.Marketing;
using Store.Api.Features.Tracking;
using Store.Core.Domain.Rules;
using Store.Core.Infrastructure.Options;
using Store.Core.Infrastructure.Payments;
using Store.Core.Infrastructure.Persistence;
using Store.Core.Infrastructure.Services;
using Store.Core.Infrastructure.Shipping;
using Store.Core.Web;
using StoreCorsOptions = Store.Core.Infrastructure.Options.CorsOptions;

const string StoreCorsPolicy = "StoreFrontendCors";

var builder = WebApplication.CreateBuilder(args);

var hasExplicitUrls = !string.IsNullOrWhiteSpace(builder.Configuration[WebHostDefaults.ServerUrlsKey])
    || !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("ASPNETCORE_URLS"))
    || !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("DOTNET_URLS"))
    || builder.Configuration.GetSection("Kestrel:Endpoints").GetChildren().Any();

if (!hasExplicitUrls)
{
    var defaultUrls = builder.Configuration["DefaultUrls"];
    builder.WebHost.UseUrls(string.IsNullOrWhiteSpace(defaultUrls) ? "http://localhost:5000" : defaultUrls);
}

builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
});

builder.Services.AddProblemDetails(options =>
{
    options.CustomizeProblemDetails = context =>
    {
        context.ProblemDetails.Instance ??= context.HttpContext.Request.Path;
        context.ProblemDetails.Extensions.TryAdd("traceId", context.HttpContext.TraceIdentifier);
    };
});
builder.Services.AddResponseCompression(options =>
{
    options.EnableForHttps = true;
});
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();

builder.Services.Configure<GiftRuleOptions>(builder.Configuration.GetSection(GiftRuleOptions.SectionName));
builder.Services.Configure<ShippingOptions>(builder.Configuration.GetSection(ShippingOptions.SectionName));
builder.Services.Configure<PaymentMethodsOptions>(builder.Configuration.GetSection(PaymentMethodsOptions.SectionName));
builder.Services.Configure<VietQrOptions>(builder.Configuration.GetSection(VietQrOptions.SectionName));
builder.Services.Configure<PayOsOptions>(builder.Configuration.GetSection(PayOsOptions.SectionName));
builder.Services.Configure<NhanhVnOptions>(builder.Configuration.GetSection(NhanhVnOptions.SectionName));
builder.Services.Configure<StoreCorsOptions>(builder.Configuration.GetSection(StoreCorsOptions.SectionName));
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
});

builder.Services.AddLocalFileStorage(builder.Configuration);
builder.Services.AddPersistence(builder.Configuration);

builder.Services.AddScoped<IGiftPolicy, DatabaseGiftPolicy>();
builder.Services.AddSingleton<IShippingFeeCalculator, DefaultShippingFeeCalculator>();
builder.Services.AddScoped<IOrderPricingService, OrderPricingService>();
builder.Services.AddSingleton<IVietQrService, VietQrService>();
builder.Services.AddSingleton<IPayOsService, PayOsService>();
builder.Services.AddSingleton<INhanhVnClient, NhanhVnClient>();

builder.Services.AddHttpClient();
builder.Services.AddSingleton<MetaEvents>();
builder.Services.AddHostedService<PurchaseDispatcher>();
builder.Services.AddStoreEndpoints(typeof(StoreApiMarker).Assembly);

var corsOptions = builder.Configuration
    .GetSection(StoreCorsOptions.SectionName)
    .Get<StoreCorsOptions>() ?? new StoreCorsOptions();

builder.Services.AddCors(options =>
{
    options.AddPolicy(StoreCorsPolicy, policy =>
    {
        var origins = corsOptions.AllowedOrigins
            .Where(origin => !string.IsNullOrWhiteSpace(origin))
            .ToArray();

        if (origins.Length > 0)
        {
            var hasWildcard = origins.Any(origin => string.Equals(origin.Trim(), "*", StringComparison.Ordinal));
            if (hasWildcard)
            {
                policy.AllowAnyOrigin()
                    .AllowAnyHeader()
                    .AllowAnyMethod();
            }
            else
            {
                policy.WithOrigins(origins)
                    .AllowAnyHeader()
                    .AllowAnyMethod();
            }
        }
    });
});

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, cancellationToken) =>
    {
        context.HttpContext.Response.StatusCode = StatusCodes.Status429TooManyRequests;

        if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
        {
            context.HttpContext.Response.Headers.RetryAfter =
                Math.Ceiling(retryAfter.TotalSeconds).ToString(CultureInfo.InvariantCulture);
        }

        var problemDetails = new ProblemDetails
        {
            Status = StatusCodes.Status429TooManyRequests,
            Title = "Quá nhiều yêu cầu tra cứu",
            Detail = "Bạn đã gửi quá nhiều yêu cầu tra cứu đơn hàng trong thời gian ngắn. Vui lòng thử lại sau.",
            Type = "https://taman.vn/errors/rate-limit-exceeded",
            Instance = context.HttpContext.Request.Path
        };
        problemDetails.Extensions["errorCode"] = "RATE_LIMIT_EXCEEDED";
        problemDetails.Extensions["traceId"] = context.HttpContext.TraceIdentifier;

        var problemDetailsService = context.HttpContext.RequestServices.GetService<IProblemDetailsService>();
        var wrote = problemDetailsService is not null
            && await problemDetailsService.TryWriteAsync(new ProblemDetailsContext
            {
                HttpContext = context.HttpContext,
                ProblemDetails = problemDetails
            });

        if (!wrote)
        {
            await context.HttpContext.Response.WriteAsJsonAsync<ProblemDetails>(
                problemDetails,
                options: (JsonSerializerOptions?)null,
                contentType: "application/problem+json",
                cancellationToken: cancellationToken);
        }
    };

    options.AddPolicy("meta", http => RateLimitPartition.GetFixedWindowLimiter(
        http.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new FixedWindowRateLimiterOptions
        { PermitLimit = 120, Window = TimeSpan.FromMinutes(1) }));

    options.AddPolicy(TrackingEndpoints.OrderLookupRateLimitPolicy, httpContext =>
    {
        var partitionKey = httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        return RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: partitionKey,
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(1),
                QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
                QueueLimit = 0,
                AutoReplenishment = true
            });
    });
});

builder.Services.AddOpenApi();

var app = builder.Build();

var cliMigrate = args.Contains("--migrate", StringComparer.OrdinalIgnoreCase);
var cliSeed = args.Contains("--seed", StringComparer.OrdinalIgnoreCase);
var autoMigrate = builder.Configuration.GetValue<bool>("Database:AutoMigrate");
var autoSeed = builder.Configuration.GetValue<bool>("Database:AutoSeed");

if (cliMigrate || cliSeed || autoMigrate || autoSeed)
{
    await DatabaseInitializer.InitializeAsync(
        app.Services,
        runMigrate: cliMigrate || autoMigrate,
        runSeed: cliSeed || autoSeed,
        app.Logger);

    if (cliMigrate || cliSeed)
    {
        return;
    }
}

app.UseForwardedHeaders();
app.UseResponseCompression();
app.UseExceptionHandler();
app.UseLocalFileStorage();
app.UseCors(StoreCorsPolicy);
app.UseRateLimiter();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.MapStoreEndpoints();

await app.RunAsync();

namespace Store.Api
{
    public sealed class StoreApiMarker;
}
