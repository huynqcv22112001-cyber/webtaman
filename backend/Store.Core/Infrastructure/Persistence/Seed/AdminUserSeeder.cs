using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Store.Core.Domain.Entities;
using Store.Core.Infrastructure.Options;

namespace Store.Core.Infrastructure.Persistence.Seed;

public sealed class AdminUserSeeder : IDataSeeder
{
    private const string FallbackDisplayName = "Quản trị viên Tâm An";

    private readonly StoreDbContext _dbContext;
    private readonly AdminAuthOptions _options;
    private readonly IPasswordHasher<AdminUser> _passwordHasher;
    private readonly ILogger<AdminUserSeeder> _logger;

    public AdminUserSeeder(
        StoreDbContext dbContext,
        IOptions<AdminAuthOptions> options,
        IPasswordHasher<AdminUser>? passwordHasher = null,
        ILogger<AdminUserSeeder>? logger = null)
    {
        _dbContext = dbContext;
        _options = options.Value;
        _passwordHasher = passwordHasher ?? new PasswordHasher<AdminUser>();
        _logger = logger ?? NullLogger<AdminUserSeeder>.Instance;
    }

    public async Task SeedAsync(CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(_options.SeedUsername)
            || string.IsNullOrWhiteSpace(_options.SeedPassword))
        {
            _logger.LogDebug("Admin user seed skipped: Store:AdminAuth:SeedUsername or SeedPassword is empty.");
            return;
        }

        var normalizedUsername = AdminUser.NormalizeUsername(_options.SeedUsername);
        if (normalizedUsername.Length > 64)
        {
            throw new InvalidOperationException(
                "Store:AdminAuth:SeedUsername must be 64 characters or fewer after normalization.");
        }

        var exists = await _dbContext.AdminUsers
            .AsNoTracking()
            .AnyAsync(a => a.Username == normalizedUsername, cancellationToken);

        if (exists)
        {
            _logger.LogDebug(
                "Admin user seed skipped: admin user '{Username}' already exists.",
                normalizedUsername);
            return;
        }

        var utcNow = DateTimeOffset.UtcNow;
        var displayName = string.IsNullOrWhiteSpace(_options.SeedDisplayName)
            ? FallbackDisplayName
            : _options.SeedDisplayName.Trim();

        var adminUser = new AdminUser
        {
            Id = Guid.NewGuid(),
            Username = normalizedUsername,
            DisplayName = displayName,
            Role = AdminUser.DefaultRole,
            IsActive = true,
            CreatedAtUtc = utcNow,
            UpdatedAtUtc = utcNow
        };

        adminUser.PasswordHash = _passwordHasher.HashPassword(adminUser, _options.SeedPassword);

        await _dbContext.AdminUsers.AddAsync(adminUser, cancellationToken);
        await _dbContext.SaveChangesAsync(cancellationToken);

        _logger.LogInformation(
            "Admin user seed completed: created admin user '{Username}' with role '{Role}'.",
            adminUser.Username,
            adminUser.Role);
    }
}
