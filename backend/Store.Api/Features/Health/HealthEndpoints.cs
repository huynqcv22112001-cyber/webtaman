using Microsoft.EntityFrameworkCore;
using Store.Core.Infrastructure.Persistence;
using Store.Core.Web;

namespace Store.Api.Features.Health;

public sealed record HealthLiveResponse(
    string Status,
    string Service,
    DateTimeOffset UtcNow);

public sealed record HealthReadyResponse(
    string Status,
    string Service,
    string Database,
    DateTimeOffset UtcNow);

public sealed class HealthEndpoints : IEndpoint
{
    private const string ServiceName = "Store.Api";

    public void MapEndpoints(IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/health")
            .WithTags("Health");

        group.MapGet("/live", () =>
            TypedResults.Ok(new HealthLiveResponse(
                Status: "Live",
                Service: ServiceName,
                UtcNow: DateTimeOffset.UtcNow)))
            .WithName("GetHealthLive")
            .WithSummary("Liveness check confirming the Storefront API process is running.")
            .Produces<HealthLiveResponse>(StatusCodes.Status200OK);

        group.MapGet("/ready", async (
            StoreDbContext dbContext,
            ILogger<HealthEndpoints> logger,
            CancellationToken cancellationToken) =>
        {
            var utcNow = DateTimeOffset.UtcNow;

            try
            {
                await dbContext.Database.ExecuteSqlRawAsync("SELECT 1", cancellationToken);

                return Results.Ok(new HealthReadyResponse(
                    Status: "Ready",
                    Service: ServiceName,
                    Database: "Connected",
                    UtcNow: utcNow));
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "PostgreSQL readiness check failed.");

                return Results.Json(
                    new HealthReadyResponse(
                        Status: "NotReady",
                        Service: ServiceName,
                        Database: "Unavailable",
                        UtcNow: utcNow),
                    statusCode: StatusCodes.Status503ServiceUnavailable);
            }
        })
        .WithName("GetHealthReady")
        .WithSummary("Readiness check verifying live PostgreSQL connectivity.")
        .Produces<HealthReadyResponse>(StatusCodes.Status200OK)
        .Produces<HealthReadyResponse>(StatusCodes.Status503ServiceUnavailable);
    }
}
