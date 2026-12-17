namespace Store.Core.Domain.Entities;

public sealed class StorefrontSetting
{
    public const string DefaultId = "default";

    public string Id { get; set; } = DefaultId;
    public string ContentJson { get; set; } = "{}";
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}
