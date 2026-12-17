namespace Store.Core.Domain.Entities;

public sealed class AdminUser
{
    public const string DefaultRole = "Admin";

    public Guid Id { get; set; }

    /// <summary>
    /// Normalized lowercase login username (unique, max 64 chars).
    /// </summary>
    public string Username { get; set; } = string.Empty;

    public string DisplayName { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public string Role { get; set; } = DefaultRole;
    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? LastLoginAtUtc { get; set; }

    public static string NormalizeUsername(string username) =>
        username.Trim().ToLowerInvariant();
}
