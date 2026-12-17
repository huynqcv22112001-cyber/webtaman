using Microsoft.AspNetCore.Identity;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Store.Core.Domain.Entities;
using Store.Core.Infrastructure.Persistence.Seed;

namespace Store.Core.Infrastructure.Persistence;

public static class PersistenceServiceCollectionExtensions
{
    public static IServiceCollection AddPersistence(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        services.AddDbContextPool<StoreDbContext>((sp, options) =>
        {
            var provider = configuration["Database:Provider"]?.Trim();

            if (string.Equals(provider, "Sqlite", StringComparison.OrdinalIgnoreCase))
            {
                var rawSqliteConnection = configuration.GetConnectionString("SqliteConnection");
                if (string.IsNullOrWhiteSpace(rawSqliteConnection))
                {
                    rawSqliteConnection = "Data Source=../../storage/taman_local_dev.db";
                }

                var hostEnv = sp.GetService<IHostEnvironment>();
                var sqliteBuilder = new SqliteConnectionStringBuilder(rawSqliteConnection);
                if (!string.IsNullOrWhiteSpace(sqliteBuilder.DataSource)
                    && !string.Equals(sqliteBuilder.DataSource, ":memory:", StringComparison.OrdinalIgnoreCase)
                    && !Path.IsPathRooted(sqliteBuilder.DataSource))
                {
                    var baseDir = hostEnv?.ContentRootPath ?? Directory.GetCurrentDirectory();
                    sqliteBuilder.DataSource = Path.GetFullPath(Path.Combine(baseDir, sqliteBuilder.DataSource));
                }

                var dbDir = Path.GetDirectoryName(sqliteBuilder.DataSource);
                if (!string.IsNullOrWhiteSpace(dbDir))
                {
                    Directory.CreateDirectory(dbDir);
                }

                options.UseSqlite(sqliteBuilder.ConnectionString);
                return;
            }

            var connectionString = configuration.GetConnectionString("DefaultConnection");
            if (string.IsNullOrWhiteSpace(connectionString))
            {
                throw new InvalidOperationException(
                    "ConnectionStrings:DefaultConnection is not configured. Configure it via User Secrets, environment variables, or appsettings.Development.json.");
            }

            options.UseNpgsql(
                connectionString,
                npgsql => npgsql.MigrationsAssembly(typeof(StoreDbContext).Assembly.FullName));
        });

        services.AddSingleton<IPasswordHasher<AdminUser>, PasswordHasher<AdminUser>>();
        services.AddScoped<IDataSeeder, CatalogSeeder>();
        services.AddScoped<IDataSeeder, AdminUserSeeder>();
        services.AddScoped<IDataSeeder, StorefrontContentSeeder>();
        services.AddScoped<IDataSeeder, WholesaleSeeder>();

        return services;
    }
}
