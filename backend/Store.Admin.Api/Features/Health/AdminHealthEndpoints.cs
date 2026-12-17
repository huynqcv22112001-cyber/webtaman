using Microsoft.EntityFrameworkCore;
using Store.Core.Infrastructure.Persistence;
using Store.Core.Web;

namespace Store.Admin.Api.Features.Health;

public sealed record AdminHealthLiveResponse(
    string Status,
    string Service,
    DateTimeOffset UtcNow);

public sealed record AdminHealthReadyResponse(
    string Status,
    string Service,
    string Database,
    DateTimeOffset UtcNow);

public sealed class AdminHealthEndpoints : IEndpoint
{
    private const string ServiceName = "Store.Admin.Api";

    public void MapEndpoints(IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/health")
            .WithTags("Health");

        group.MapGet("/live", () =>
            TypedResults.Ok(new AdminHealthLiveResponse(
                Status: "Live",
                Service: ServiceName,
                UtcNow: DateTimeOffset.UtcNow)))
            .WithName("GetAdminHealthLive")
            .WithSummary("Liveness check confirming the Admin API process is running.")
            .Produces<AdminHealthLiveResponse>(StatusCodes.Status200OK);

        group.MapGet("/ready", async (
            StoreDbContext dbContext,
            ILogger<AdminHealthEndpoints> logger,
            CancellationToken cancellationToken) =>
        {
            var utcNow = DateTimeOffset.UtcNow;

            try
            {
                await dbContext.Database.ExecuteSqlRawAsync("SELECT 1", cancellationToken);

                return Results.Ok(new AdminHealthReadyResponse(
                    Status: "Ready",
                    Service: ServiceName,
                    Database: "Connected",
                    UtcNow: utcNow));
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "PostgreSQL readiness check failed on Admin API.");

                return Results.Json(
                    new AdminHealthReadyResponse(
                        Status: "NotReady",
                        Service: ServiceName,
                        Database: "Unavailable",
                        UtcNow: utcNow),
                    statusCode: StatusCodes.Status503ServiceUnavailable);
            }
        })
        .WithName("GetAdminHealthReady")
        .WithSummary("Readiness check verifying live PostgreSQL connectivity from the Admin API.")
        .Produces<AdminHealthReadyResponse>(StatusCodes.Status200OK)
        .Produces<AdminHealthReadyResponse>(StatusCodes.Status503ServiceUnavailable);
    }
}
