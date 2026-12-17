using Store.Core.Domain.Entities;
using Store.Core.Domain.Enums;

namespace Store.Core.Domain.Rules;

public sealed record ComboComponentStockBreakdown(
    string ComponentSku,
    string ComponentName,
    string ComponentSlug,
    ProductType ComponentType,
    string? DimensionsLabel,
    int RequiredPerCombo,
    int ComponentStockQuantity,
    int MaxCombosFromComponent,
    bool IsBottleneck);

public sealed record EffectiveStockResult(
    int AvailableStock,
    bool IsDerivedFromComponents,
    IReadOnlyList<ComboComponentStockBreakdown> ComponentBreakdown,
    string? LimitingComponentSku,
    string? LimitingComponentName);

public sealed record PhysicalDemandSource(
    string SourceSku,
    string SourceName,
    int SourceQuantity,
    int PhysicalQuantity,
    OrderItemLineType LineType);

public sealed record PhysicalStockDemand(
    Product PhysicalProduct,
    int TotalRequiredQuantity,
    IReadOnlyList<PhysicalDemandSource> Sources);

/// <summary>
/// Central domain calculator for Tâm An's shared physical component (BOM) inventory model.
/// Physical stock lives on SingleBag and Pump SKUs; Combo availability is dynamically derived
/// from the minimum assemblable sets across its ComboComponents.
/// </summary>
public static class InventoryStockCalculator
{
    public static bool IsPhysicalInventorySku(ProductType type) => type != ProductType.Combo;

    public static EffectiveStockResult ComputeEffectiveStock(
        Product product,
        IReadOnlyDictionary<string, Product> catalogBySku)
    {
        if (product.Type != ProductType.Combo)
        {
            return new EffectiveStockResult(
                AvailableStock: Math.Max(0, product.StockQuantity),
                IsDerivedFromComponents: false,
                ComponentBreakdown: [],
                LimitingComponentSku: null,
                LimitingComponentName: null);
        }

        var orderedComponents = product.ComboComponents
            .OrderBy(c => c.SortOrder)
            .ToList();

        if (orderedComponents.Count == 0)
        {
            return new EffectiveStockResult(
                AvailableStock: 0,
                IsDerivedFromComponents: true,
                ComponentBreakdown: [],
                LimitingComponentSku: null,
                LimitingComponentName: null);
        }

        var rawItems = new List<(
            string Sku,
            string Name,
            string Slug,
            ProductType Type,
            string? Dimensions,
            int RequiredQty,
            int ComponentStock,
            int MaxCombos)>(orderedComponents.Count);

        var minCombos = int.MaxValue;

        foreach (var comp in orderedComponents)
        {
            catalogBySku.TryGetValue(comp.ComponentSku, out var componentProduct);
            componentProduct ??= comp.ComponentProduct;

            var isDiscontinued = componentProduct is null
                || componentProduct.SaleStatus == ProductSaleStatus.Discontinued;
            var componentStock = isDiscontinued ? 0 : Math.Max(0, componentProduct!.StockQuantity);
            var maxCombos = comp.Quantity > 0 ? componentStock / comp.Quantity : 0;

            if (maxCombos < minCombos)
            {
                minCombos = maxCombos;
            }

            rawItems.Add((
                Sku: componentProduct?.Sku ?? comp.ComponentSku,
                Name: componentProduct?.Name ?? comp.ComponentSku,
                Slug: componentProduct?.Slug ?? string.Empty,
                Type: componentProduct?.Type ?? ProductType.SingleBag,
                Dimensions: componentProduct?.DimensionsLabel,
                RequiredQty: comp.Quantity,
                ComponentStock: componentStock,
                MaxCombos: maxCombos));
        }

        if (minCombos == int.MaxValue)
        {
            minCombos = 0;
        }

        var breakdown = rawItems
            .Select(item => new ComboComponentStockBreakdown(
                ComponentSku: item.Sku,
                ComponentName: item.Name,
                ComponentSlug: item.Slug,
                ComponentType: item.Type,
                DimensionsLabel: item.Dimensions,
                RequiredPerCombo: item.RequiredQty,
                ComponentStockQuantity: item.ComponentStock,
                MaxCombosFromComponent: item.MaxCombos,
                IsBottleneck: item.MaxCombos == minCombos))
            .ToList();

        var firstLimiting = breakdown.FirstOrDefault(b => b.IsBottleneck);

        return new EffectiveStockResult(
            AvailableStock: minCombos,
            IsDerivedFromComponents: true,
            ComponentBreakdown: breakdown,
            LimitingComponentSku: firstLimiting?.ComponentSku,
            LimitingComponentName: firstLimiting?.ComponentName);
    }

    public static bool IsEffectivePurchasable(Product product, int effectiveStock) =>
        product.SaleStatus == ProductSaleStatus.Available
        && product.PriceVnd is > 0
        && effectiveStock > 0;

    /// <summary>
    /// Expands purchase/gift items (including Combos) into aggregated physical SKU quantities.
    /// </summary>
    public static IReadOnlyDictionary<string, PhysicalStockDemand> ExpandPhysicalDemand(
        IEnumerable<(Product Product, int Quantity, OrderItemLineType LineType)> items,
        IReadOnlyDictionary<string, Product> catalogBySku)
    {
        var totalsBySku = new Dictionary<string, (Product Product, int TotalQty, List<PhysicalDemandSource> Sources)>(
            StringComparer.OrdinalIgnoreCase);

        void AddPhysical(Product physicalProduct, int physicalQty, Product sourceProduct, int sourceQty, OrderItemLineType lineType)
        {
            if (physicalQty <= 0)
            {
                return;
            }

            if (!totalsBySku.TryGetValue(physicalProduct.Sku, out var entry))
            {
                entry = (physicalProduct, 0, []);
            }

            entry.TotalQty = checked(entry.TotalQty + physicalQty);
            entry.Sources.Add(new PhysicalDemandSource(
                SourceSku: sourceProduct.Sku,
                SourceName: sourceProduct.Name,
                SourceQuantity: sourceQty,
                PhysicalQuantity: physicalQty,
                LineType: lineType));
            totalsBySku[physicalProduct.Sku] = entry;
        }

        foreach (var (product, quantity, lineType) in items)
        {
            if (quantity <= 0)
            {
                continue;
            }

            if (product.Type != ProductType.Combo)
            {
                AddPhysical(product, quantity, product, quantity, lineType);
                continue;
            }

            foreach (var comp in product.ComboComponents.OrderBy(c => c.SortOrder))
            {
                if (!catalogBySku.TryGetValue(comp.ComponentSku, out var componentProduct))
                {
                    componentProduct = comp.ComponentProduct;
                }

                if (componentProduct is null)
                {
                    continue;
                }

                var required = checked(comp.Quantity * quantity);
                AddPhysical(componentProduct, required, product, quantity, lineType);
            }
        }

        return totalsBySku.ToDictionary(
            kvp => kvp.Key,
            kvp => new PhysicalStockDemand(kvp.Value.Product, kvp.Value.TotalQty, kvp.Value.Sources),
            StringComparer.OrdinalIgnoreCase);
    }
}
