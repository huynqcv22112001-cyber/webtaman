using Microsoft.EntityFrameworkCore;
using Store.Core.Infrastructure.Persistence;

namespace Store.Api.Features.Marketing;

public sealed class PurchaseDispatcher(IServiceScopeFactory scopes, MetaEvents meta, ILogger<PurchaseDispatcher> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!meta.Enabled) return;
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(10));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                using var scope = scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<StoreDbContext>();
                var now = DateTimeOffset.UtcNow;
                var pending = await db.Orders.Where(o => o.MetaNextAttemptUtc <= now)
                    .OrderBy(o => o.MetaNextAttemptUtc).Take(20).ToListAsync(stoppingToken);
                foreach (var order in pending)
                {
                    // Claim before I/O. A crashed sender retries with the same event ID after the lease.
                    var claimed = await db.Orders.Where(o => o.Id == order.Id && o.MetaNextAttemptUtc <= now)
                        .ExecuteUpdateAsync(u => u.SetProperty(o => o.MetaNextAttemptUtc, now.AddMinutes(2)), stoppingToken);
                    if (claimed == 0) continue;
                    if (order.CreatedAtUtc < now.AddDays(-7))
                        logger.LogWarning("Meta Purchase expired for order {Code}", order.PublicOrderCode);
                    else if (!await meta.Send(order.MetaPurchasePayload!, stoppingToken))
                    {
                        logger.LogWarning("Meta Purchase delivery pending for order {Code}", order.PublicOrderCode);
                        continue;
                    }
                    order.MetaPurchasePayload = null;
                    order.MetaNextAttemptUtc = null;
                    await db.SaveChangesAsync(stoppingToken);
                }
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning(ex, "Could not deliver pending Meta purchases");
            }
        }
    }
}
