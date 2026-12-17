using Store.Core.Domain.Enums;

namespace Store.Core.Domain.Entities;

public sealed class OrderItem
{
    public Guid Id { get; set; }
    public Guid OrderId { get; set; }
    public string ProductSku { get; set; } = string.Empty;
    public string ProductNameSnapshot { get; set; } = string.Empty;
    public long UnitPriceVnd { get; set; }
    public int Quantity { get; set; }
    public OrderItemLineType LineType { get; set; } = OrderItemLineType.Purchase;
    public long LineTotalVnd { get; set; }

    public Order Order { get; set; } = null!;
}
