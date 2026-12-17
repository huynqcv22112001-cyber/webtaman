namespace Store.Core.Domain.Entities;

public sealed class InfoPageEntry
{
    public Guid Id { get; set; }
    public string Slug { get; set; } = string.Empty;
    public string NavLabel { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Eyebrow { get; set; } = string.Empty;
    public string Lead { get; set; } = string.Empty;
    public string? ApprovalNotice { get; set; }
    public string SectionsJson { get; set; } = "[]";
    public int SortOrder { get; set; }
    public bool IsPublished { get; set; } = true;
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}
