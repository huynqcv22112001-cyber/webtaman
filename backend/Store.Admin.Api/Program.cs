using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using Store.Admin.Api;
using Store.Admin.Api.Features.Admin;
using Store.Core.Domain.Entities;
using Store.Core.Infrastructure.Options;
using Store.Core.Infrastructure.Persistence;
using Store.Core.Infrastructure.Shipping;
using Store.Core.Web;
using StoreCorsOptions = Store.Core.Infrastructure.Options.CorsOptions;

const string AdminCorsPolicy = "AdminFrontendCors";

var builder = WebApplication.CreateBuilder(args);

var hasExplicitUrls = !string.IsNullOrWhiteSpace(builder.Configuration[WebHostDefaults.ServerUrlsKey])
    || !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("ASPNETCORE_URLS"))
    || !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("DOTNET_URLS"))
    || builder.Configuration.GetSection("Kestrel:Endpoints").GetChildren().Any();

if (!hasExplicitUrls)
{
    var defaultUrls = builder.Configuration["DefaultUrls"];
    builder.WebHost.UseUrls(string.IsNullOrWhiteSpace(defaultUrls) ? "http://localhost:5001" : defaultUrls);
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

var dataProtectionKeyDir = builder.Configuration["DataProtection:KeyDirectory"];
if (!string.IsNullOrWhiteSpace(dataProtectionKeyDir))
{
    Directory.CreateDirectory(dataProtectionKeyDir);
    builder.Services.AddDataProtection()
        .SetApplicationName("TamAn.Store.Admin.Api")
        .PersistKeysToFileSystem(new DirectoryInfo(dataProtectionKeyDir));
}

builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
});

builder.Services.Configure<StoreCorsOptions>(builder.Configuration.GetSection(StoreCorsOptions.SectionName));
builder.Services.Configure<AdminAuthOptions>(builder.Configuration.GetSection(AdminAuthOptions.SectionName));
builder.Services.Configure<NhanhVnOptions>(builder.Configuration.GetSection(NhanhVnOptions.SectionName));

builder.Services.AddHttpClient();
builder.Services.AddSingleton<INhanhVnClient, NhanhVnClient>();
builder.Services.AddScoped<INhanhWaybillOrchestrator, NhanhWaybillOrchestrator>();
builder.Services.AddLocalFileStorage(builder.Configuration);
builder.Services.AddPersistence(builder.Configuration);
builder.Services.AddStoreEndpoints(typeof(AdminApiMarker).Assembly);

var corsOptions = builder.Configuration
    .GetSection(StoreCorsOptions.SectionName)
    .Get<StoreCorsOptions>() ?? new StoreCorsOptions();

builder.Services.AddCors(options =>
{
    options.AddPolicy(AdminCorsPolicy, policy =>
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
                    .AllowAnyMethod()
                    .AllowCredentials();
            }
        }
    });
});

var adminAuthOptions = builder.Configuration
    .GetSection(AdminAuthOptions.SectionName)
    .Get<AdminAuthOptions>() ?? new AdminAuthOptions();

builder.Services
    .AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(options =>
    {
        options.Cookie.Name = string.IsNullOrWhiteSpace(adminAuthOptions.CookieName)
            ? "taman_admin_session"
            : adminAuthOptions.CookieName;
        options.Cookie.HttpOnly = true;
        options.Cookie.SameSite = SameSiteMode.Lax;
        options.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
        options.ExpireTimeSpan = TimeSpan.FromHours(
            adminAuthOptions.SessionHours > 0 ? adminAuthOptions.SessionHours : 12);
        options.SlidingExpiration = true;
        options.Events.OnRedirectToLogin = context => WriteAuthProblemAsync(
            context.HttpContext,
            StatusCodes.Status401Unauthorized,
            title: "Yêu cầu đăng nhập quản trị",
            detail: "Phiên đăng nhập quản trị không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.",
            type: "https://taman.vn/errors/admin-unauthorized",
            errorCode: "ADMIN_UNAUTHORIZED");
        options.Events.OnRedirectToAccessDenied = context => WriteAuthProblemAsync(
            context.HttpContext,
            StatusCodes.Status403Forbidden,
            title: "Không có quyền truy cập",
            detail: "Tài khoản hiện tại không có quyền thực hiện thao tác quản trị này.",
            type: "https://taman.vn/errors/admin-forbidden",
            errorCode: "ADMIN_FORBIDDEN");
    });

builder.Services.AddAuthorizationBuilder()
    .AddPolicy(AdminEndpoints.AdminOnlyPolicy, policy =>
        policy.RequireAuthenticatedUser()
            .RequireRole(AdminUser.DefaultRole));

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
app.UseCors(AdminCorsPolicy);
app.UseAuthentication();
app.UseAuthorization();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.MapStoreEndpoints();

await app.RunAsync();

static async Task WriteAuthProblemAsync(
    HttpContext httpContext,
    int statusCode,
    string title,
    string detail,
    string type,
    string errorCode)
{
    httpContext.Response.StatusCode = statusCode;

    var problemDetails = new ProblemDetails
    {
        Status = statusCode,
        Title = title,
        Detail = detail,
        Type = type,
        Instance = httpContext.Request.Path
    };
    problemDetails.Extensions["errorCode"] = errorCode;
    problemDetails.Extensions["traceId"] = httpContext.TraceIdentifier;

    var problemDetailsService = httpContext.RequestServices.GetService<IProblemDetailsService>();
    var wrote = problemDetailsService is not null
        && await problemDetailsService.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = httpContext,
            ProblemDetails = problemDetails
        });

    if (!wrote)
    {
        await httpContext.Response.WriteAsJsonAsync<ProblemDetails>(
            problemDetails,
            options: (JsonSerializerOptions?)null,
            contentType: "application/problem+json",
            cancellationToken: httpContext.RequestAborted);
    }
}

namespace Store.Admin.Api
{
    public sealed class AdminApiMarker;
}
