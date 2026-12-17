using System.ComponentModel.DataAnnotations.Schema;
namespace Store.Core.Domain.Entities;

[Table("wholesale_sample_orders")]
public sealed class WholesaleSampleOrder
{
    public Guid Id { get; set; }
    public string Code { get; set; } = "";
    public string RequestHash { get; set; } = "";
    public string Snapshot { get; set; } = "";
    public string Method { get; set; } = "";
    public long Total { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
}
