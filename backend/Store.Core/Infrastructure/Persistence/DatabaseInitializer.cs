using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Npgsql;
using Store.Core.Infrastructure.Persistence.Seed;

namespace Store.Core.Infrastructure.Persistence;

public static class DatabaseInitializer
{
    // Arbitrary stable 64-bit key for coordinating migrations/seeding across Store.Api and Store.Admin.Api.
    private const long AdvisoryLockKey = 8420261208L;

    public static async Task InitializeAsync(
        IServiceProvider services,
        bool runMigrate,
        bool runSeed,
        ILogger logger,
        CancellationToken cancellationToken = default)
    {
        if (!runMigrate && !runSeed)
        {
            return;
        }

        const int maxAttempts = 10;

        for (var attempt = 1; attempt <= maxAttempts; attempt++)
        {
            try
            {
                await using var scope = services.CreateAsyncScope();
                var dbContext = scope.ServiceProvider.GetRequiredService<StoreDbContext>();

                NpgsqlConnection? lockConnection = null;
                var lockAcquired = false;

                try
                {
                    if (dbContext.Database.IsNpgsql())
                    {
                        var connectionString = dbContext.Database.GetConnectionString();
                        if (!string.IsNullOrWhiteSpace(connectionString))
                        {
                            var lockBuilder = new NpgsqlConnectionStringBuilder(connectionString)
                            {
                                Pooling = false
                            };
                            lockConnection = new NpgsqlConnection(lockBuilder.ConnectionString);
                            await lockConnection.OpenAsync(cancellationToken);

                            await using var lockCmd = new NpgsqlCommand(
                                "SELECT pg_advisory_lock(@lockKey);",
                                lockConnection);
                            lockCmd.Parameters.AddWithValue("lockKey", AdvisoryLockKey);
                            await lockCmd.ExecuteNonQueryAsync(cancellationToken);
                            lockAcquired = true;
                        }
                    }

                    if (runMigrate)
                    {
                        if (dbContext.Database.IsSqlite())
                        {
                            logger.LogInformation("Ensuring SQLite local database schema exists...");
                            await dbContext.Database.EnsureCreatedAsync(cancellationToken);
                            await dbContext.Database.ExecuteSqlRawAsync(
                                "PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;",
                                cancellationToken);
                            logger.LogInformation("SQLite database ready.");
                        }
                        else
                        {
                            logger.LogInformation("Applying EF Core database migrations...");
                            await dbContext.Database.MigrateAsync(cancellationToken);
                            logger.LogInformation("Database migrations applied successfully.");
                        }
                    }

                    if (runSeed)
                    {
                        var seeders = scope.ServiceProvider.GetServices<IDataSeeder>();
                        foreach (var seeder in seeders)
                        {
                            await seeder.SeedAsync(cancellationToken);
                        }

                        logger.LogInformation("Database seeding completed.");
                    }

                    return;
                }
                finally
                {
                    if (lockConnection is not null)
                    {
                        if (lockAcquired)
                        {
                            try
                            {
                                await using var unlockCmd = new NpgsqlCommand(
                                    "SELECT pg_advisory_unlock(@lockKey);",
                                    lockConnection);
                                unlockCmd.Parameters.AddWithValue("lockKey", AdvisoryLockKey);
                                await unlockCmd.ExecuteNonQueryAsync(CancellationToken.None);
                            }
                            catch (Exception unlockEx)
                            {
                                logger.LogDebug(
                                    unlockEx,
                                    "Advisory unlock failed; closing the dedicated lock connection will release it automatically.");
                            }
                        }

                        await lockConnection.DisposeAsync();
                    }
                }
            }
            catch (Exception ex) when (attempt < maxAttempts && ex is not OperationCanceledException)
            {
                var delay = TimeSpan.FromSeconds(2);
                logger.LogWarning(
                    ex,
                    "Database initialization attempt {Attempt}/{MaxAttempts} failed. Retrying in {DelaySeconds}s...",
                    attempt,
                    maxAttempts,
                    delay.TotalSeconds);
                await Task.Delay(delay, cancellationToken);
            }
        }
    }
}
