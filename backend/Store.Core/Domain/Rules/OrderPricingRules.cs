using Store.Core.Domain.Entities;
using Store.Core.Domain.Enums;
using Store.Core.Domain.Exceptions;

namespace Store.Core.Domain.Rules;

public sealed record PricingRequestItem(string Sku, int Quantity);

public sealed record ShippingDestination(
    string? ProvinceCode,
    string? DistrictCode,
    string? WardCode)
{
    public bool IsComplete =>
        !string.IsNullOrWhiteSpace(ProvinceCode)
        && !string.IsNullOrWhiteSpace(DistrictCode)
        && !string.IsNullOrWhiteSpace(WardCode);
}

public sealed record PricingLineItem(
    string Sku,
    string ProductName,
    long UnitPriceVnd,
    int Quantity,
    OrderItemLineType LineType,
    long LineTotalVnd,
    bool IsSamplePrice,
    int AvailableStock = 0);

public sealed record GiftRuleParameters(
    int SingleBagThreshold,
    string GiftProductSku,
    bool AllowMultipleGifts);

public sealed record PricingCalculationResult(
    IReadOnlyList<PricingLineItem> PurchaseLines,
    IReadOnlyList<PricingLineItem> GiftLines,
    int QualifyingSingleBagCount,
    int GiftThresholdSingleBags,
    long SubtotalVnd,
    long? ShippingFeeVnd,
    long? TotalVnd,
    bool IsShippingFeeSample);

public interface IGiftPolicy
{
    IReadOnlyList<PricingLineItem> EvaluateGifts(
        IReadOnlyList<(Product Product, int Quantity)> purchaseItems,
        IReadOnlyDictionary<string, Product> catalogBySku,
        out int qualifyingSingleBagCount);

    int SingleBagThreshold { get; }
}

public interface IShippingFeeCalculator
{
    (long? FeeVnd, bool IsSampleFee) Calculate(ShippingDestination? destination, long subtotalVnd);
}

public interface IOrderPricingService
{
    PricingCalculationResult Calculate(
        IReadOnlyList<PricingRequestItem> requestedItems,
        IReadOnlyDictionary<string, Product> catalogBySku,
        ShippingDestination? destination);
}

public sealed class SingleBagPumpGiftPolicy : IGiftPolicy
{
    private readonly GiftRuleParameters _parameters;

    public SingleBagPumpGiftPolicy(GiftRuleParameters parameters)
    {
        _parameters = parameters;
    }

    public int SingleBagThreshold => _parameters.SingleBagThreshold;

    public IReadOnlyList<PricingLineItem> EvaluateGifts(
        IReadOnlyList<(Product Product, int Quantity)> purchaseItems,
        IReadOnlyDictionary<string, Product> catalogBySku,
        out int qualifyingSingleBagCount)
    {
        // Only standalone single bags count toward the gift threshold; bags inside combos do not.
        qualifyingSingleBagCount = purchaseItems
            .Where(item => item.Product.Type == ProductType.SingleBag)
            .Sum(item => item.Quantity);

        if (_parameters.SingleBagThreshold <= 0 || qualifyingSingleBagCount < _parameters.SingleBagThreshold)
        {
            return [];
        }

        var giftQuantity = _parameters.AllowMultipleGifts
            ? qualifyingSingleBagCount / _parameters.SingleBagThreshold
            : 1;

        if (giftQuantity <= 0)
        {
            return [];
        }

        if (!catalogBySku.TryGetValue(_parameters.GiftProductSku, out var giftProduct))
        {
            return [];
        }

        if (giftProduct.SaleStatus == ProductSaleStatus.OutOfStock
            || giftProduct.SaleStatus == ProductSaleStatus.Discontinued
            || giftProduct.StockQuantity <= 0)
        {
            return [];
        }

        var physicalDemand = InventoryStockCalculator.ExpandPhysicalDemand(
            purchaseItems.Select(i => (i.Product, i.Quantity, OrderItemLineType.Purchase)),
            catalogBySku);
        var alreadyUsedGiftSkuQty = physicalDemand.TryGetValue(giftProduct.Sku, out var demand)
            ? demand.TotalRequiredQuantity
            : 0;
        var availableForGift = giftProduct.StockQuantity - alreadyUsedGiftSkuQty;
        if (availableForGift <= 0)
        {
            return [];
        }

        var effectiveGiftQuantity = Math.Min(giftQuantity, availableForGift);

        return
        [
            new PricingLineItem(
                Sku: giftProduct.Sku,
                ProductName: giftProduct.Name,
                UnitPriceVnd: 0,
                Quantity: effectiveGiftQuantity,
                LineType: OrderItemLineType.Gift,
                LineTotalVnd: 0,
                IsSamplePrice: false,
                AvailableStock: giftProduct.StockQuantity)
        ];
    }
}

public sealed class OrderPricingService : IOrderPricingService
{
    private readonly IGiftPolicy _giftPolicy;
    private readonly IShippingFeeCalculator _shippingFeeCalculator;

    public OrderPricingService(
        IGiftPolicy giftPolicy,
        IShippingFeeCalculator shippingFeeCalculator)
    {
        _giftPolicy = giftPolicy;
        _shippingFeeCalculator = shippingFeeCalculator;
    }

    public PricingCalculationResult Calculate(
        IReadOnlyList<PricingRequestItem> requestedItems,
        IReadOnlyDictionary<string, Product> catalogBySku,
        ShippingDestination? destination)
    {
        if (requestedItems.Count == 0)
        {
            throw new DomainException(
                errorCode: "CART_EMPTY",
                title: "Giỏ hàng đang trống",
                detail: "Vui lòng chọn ít nhất một sản phẩm để tính giá hoặc đặt hàng.",
                statusCode: 400);
        }

        // Merge duplicate SKU requests deterministically.
        var mergedItems = requestedItems
            .GroupBy(i => i.Sku.Trim(), StringComparer.OrdinalIgnoreCase)
            .Select(g => new PricingRequestItem(g.Key.ToUpperInvariant(), g.Sum(x => x.Quantity)))
            .ToList();

        var resolvedPurchases = new List<(Product Product, int Quantity)>(mergedItems.Count);
        var purchaseLines = new List<PricingLineItem>(mergedItems.Count);

        foreach (var item in mergedItems)
        {
            if (item.Quantity <= 0)
            {
                throw new DomainException(
                    errorCode: "INVALID_QUANTITY",
                    title: "Số lượng không hợp lệ",
                    detail: $"Số lượng sản phẩm '{item.Sku}' phải lớn hơn 0.",
                    statusCode: 400);
            }

            if (!catalogBySku.TryGetValue(item.Sku, out var product))
            {
                throw new DomainException(
                    errorCode: "PRODUCT_NOT_FOUND",
                    title: "Không tìm thấy sản phẩm",
                    detail: $"Mã sản phẩm '{item.Sku}' không tồn tại trong danh mục.",
                    statusCode: 400);
            }

            if (product.SaleStatus == ProductSaleStatus.Discontinued)
            {
                throw new DomainException(
                    errorCode: "PRODUCT_DISCONTINUED",
                    title: "Sản phẩm ngừng bán",
                    detail: $"Sản phẩm '{product.Name}' hiện đã ngừng kinh doanh.",
                    statusCode: 409);
            }

            if (product.SaleStatus == ProductSaleStatus.PendingPrice || product.PriceVnd is null or <= 0)
            {
                throw new DomainException(
                    errorCode: "PRODUCT_PRICE_UNAVAILABLE",
                    title: "Sản phẩm chưa có giá bán",
                    detail: $"Sản phẩm '{product.Name}' chưa có giá duyệt nên chưa thể đặt mua.",
                    statusCode: 409);
            }

            var effectiveStock = InventoryStockCalculator.ComputeEffectiveStock(product, catalogBySku);

            if (product.SaleStatus == ProductSaleStatus.OutOfStock || effectiveStock.AvailableStock <= 0)
            {
                var detail = product.Type == ProductType.Combo && !string.IsNullOrWhiteSpace(effectiveStock.LimitingComponentName)
                    ? $"Combo '{product.Name}' hiện tạm hết hàng vì linh kiện '{effectiveStock.LimitingComponentName}' không đủ tồn kho."
                    : $"Sản phẩm '{product.Name}' hiện đang tạm hết hàng trong kho.";

                throw new DomainException(
                    errorCode: "PRODUCT_OUT_OF_STOCK",
                    title: "Sản phẩm tạm hết hàng",
                    detail: detail,
                    statusCode: 409,
                    extensions: new Dictionary<string, object?>
                    {
                        ["sku"] = product.Sku,
                        ["availableStock"] = 0,
                        ["requestedQuantity"] = item.Quantity
                    });
            }

            if (item.Quantity > effectiveStock.AvailableStock)
            {
                var detail = product.Type == ProductType.Combo
                    ? $"Combo '{product.Name}' hiện chỉ còn đủ linh kiện ghép tối đa {effectiveStock.AvailableStock} bộ (bạn đang chọn {item.Quantity})."
                    : $"Sản phẩm '{product.Name}' hiện chỉ còn {effectiveStock.AvailableStock} sản phẩm trong kho (bạn đang chọn {item.Quantity}).";

                throw new DomainException(
                    errorCode: "INSUFFICIENT_STOCK",
                    title: "Số lượng vượt quá tồn kho",
                    detail: detail,
                    statusCode: 409,
                    extensions: new Dictionary<string, object?>
                    {
                        ["sku"] = product.Sku,
                        ["availableStock"] = effectiveStock.AvailableStock,
                        ["requestedQuantity"] = item.Quantity
                    });
            }

            var unitPrice = product.PriceVnd.Value;
            var lineTotal = checked(unitPrice * item.Quantity);

            resolvedPurchases.Add((product, item.Quantity));
            purchaseLines.Add(new PricingLineItem(
                Sku: product.Sku,
                ProductName: product.Name,
                UnitPriceVnd: unitPrice,
                Quantity: item.Quantity,
                LineType: OrderItemLineType.Purchase,
                LineTotalVnd: lineTotal,
                IsSamplePrice: product.IsSamplePrice,
                AvailableStock: effectiveStock.AvailableStock));
        }

        // Cross-SKU validation: combined demand across standalone items and combo components must fit physical stock.
        var combinedPhysicalDemand = InventoryStockCalculator.ExpandPhysicalDemand(
            resolvedPurchases.Select(p => (p.Product, p.Quantity, OrderItemLineType.Purchase)),
            catalogBySku);

        foreach (var demand in combinedPhysicalDemand.Values)
        {
            if (demand.TotalRequiredQuantity > demand.PhysicalProduct.StockQuantity)
            {
                throw new DomainException(
                    errorCode: "INSUFFICIENT_STOCK",
                    title: "Tổng số lượng vượt quá tồn kho linh kiện",
                    detail: $"Linh kiện '{demand.PhysicalProduct.Name}' ({demand.PhysicalProduct.Sku}) cần tổng cộng {demand.TotalRequiredQuantity} sản phẩm cho giỏ hàng hiện tại (bao gồm cả thành phần trong combo), nhưng kho chỉ còn {demand.PhysicalProduct.StockQuantity}.",
                    statusCode: 409,
                    extensions: new Dictionary<string, object?>
                    {
                        ["sku"] = demand.PhysicalProduct.Sku,
                        ["availableStock"] = demand.PhysicalProduct.StockQuantity,
                        ["requestedQuantity"] = demand.TotalRequiredQuantity
                    });
            }
        }

        var giftLines = _giftPolicy.EvaluateGifts(resolvedPurchases, catalogBySku, out var qualifyingSingleBags);
        var subtotal = purchaseLines.Sum(l => l.LineTotalVnd);
        var (shippingFee, isSampleShipping) = _shippingFeeCalculator.Calculate(destination, subtotal);
        long? total = shippingFee.HasValue ? checked(subtotal + shippingFee.Value) : null;

        return new PricingCalculationResult(
            PurchaseLines: purchaseLines,
            GiftLines: giftLines,
            QualifyingSingleBagCount: qualifyingSingleBags,
            GiftThresholdSingleBags: _giftPolicy.SingleBagThreshold,
            SubtotalVnd: subtotal,
            ShippingFeeVnd: shippingFee,
            TotalVnd: total,
            IsShippingFeeSample: isSampleShipping);
    }
}
