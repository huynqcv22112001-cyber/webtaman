namespace Store.Core.Domain.Entities;

public sealed class ComboItem
{
    public string ComboSku { get; set; } = string.Empty;
    public string ComponentSku { get; set; } = string.Empty;
    public int Quantity { get; set; }
    public int SortOrder { get; set; }

    public Product ComboProduct { get; set; } = null!;
    public Product ComponentProduct { get; set; } = null!;
}
