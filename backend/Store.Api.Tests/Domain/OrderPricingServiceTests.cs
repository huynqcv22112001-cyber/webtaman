using Microsoft.Extensions.Options;
using Store.Core.Domain.Entities;
using Store.Core.Domain.Enums;
using Store.Core.Domain.Exceptions;
using Store.Core.Domain.Rules;
using Store.Core.Infrastructure.Options;
using Store.Core.Infrastructure.Services;

namespace Store.Api.Tests.Domain;

public sealed class OrderPricingServiceTests
{
    private static readonly ShippingDestination CompleteHcmAddress = new(
        ProvinceCode: "79",
        DistrictCode: "760",
        WardCode: "26734");

    private static OrderPricingService CreatePricingService(
        int singleBagThreshold = 6,
        string giftSku = "PUMP-HAND",
        bool allowMultipleGifts = false,
        long flatShippingFeeVnd = 30_000,
        bool isSampleShippingFee = true)
    {
        var giftPolicy = new SingleBagPumpGiftPolicy(new GiftRuleParameters(
            SingleBagThreshold: singleBagThreshold,
            GiftProductSku: giftSku,
            AllowMultipleGifts: allowMultipleGifts));

        var shippingCalculator = new DefaultShippingFeeCalculator(
            new StaticOptionsMonitor<ShippingOptions>(new ShippingOptions
            {
                FlatFeeVnd = flatShippingFeeVnd,
                IsSampleFee = isSampleShippingFee
            }));

        return new OrderPricingService(giftPolicy, shippingCalculator);
    }

    private static IReadOnlyDictionary<string, Product> CreateSampleCatalog()
    {
        var bag60x40 = new Product
        {
            Id = Guid.NewGuid(),
            Sku = "BAG-60X40",
            Slug = "tui-hut-chan-khong-60x40",
            Name = "Túi hút chân không 60×40 cm",
            Type = ProductType.SingleBag,
            PriceVnd = 19_000,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.Available,
            StockQuantity = 60,
            LowStockThreshold = 10
        };

        var bag70x50 = new Product
        {
            Id = Guid.NewGuid(),
            Sku = "BAG-70X50",
            Slug = "tui-hut-chan-khong-70x50",
            Name = "Túi hút chân không 70×50 cm",
            Type = ProductType.SingleBag,
            PriceVnd = 24_400,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.Available,
            StockQuantity = 50,
            LowStockThreshold = 10
        };

        var bag100x120 = new Product
        {
            Id = Guid.NewGuid(),
            Sku = "BAG-100X120",
            Slug = "tui-hut-chan-khong-100x120",
            Name = "Túi hút chân không 100×120 cm",
            Type = ProductType.SingleBag,
            PriceVnd = null,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.PendingPrice,
            StockQuantity = 10,
            LowStockThreshold = 5
        };

        var pumpHand = new Product
        {
            Id = Guid.NewGuid(),
            Sku = "PUMP-HAND",
            Slug = "bom-tay-hut-chan-khong",
            Name = "Bơm tay hút chân không",
            Type = ProductType.Pump,
            PriceVnd = 25_000,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.Available,
            StockQuantity = 30,
            LowStockThreshold = 10
        };

        var pumpElectric = new Product
        {
            Id = Guid.NewGuid(),
            Sku = "PUMP-ELECTRIC",
            Slug = "bom-dien-hut-chan-khong",
            Name = "Bơm điện hút chân không",
            Type = ProductType.Pump,
            PriceVnd = 149_000,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.OutOfStock,
            StockQuantity = 0,
            LowStockThreshold = 5
        };

        // COMBO-DU-LICH: 3x BAG-60X40 (60/3 = 20), 2x BAG-70X50 (50/2 = 25), 1x PUMP-HAND (30/1 = 30) => max 20 combos
        var comboDuLich = new Product
        {
            Id = Guid.NewGuid(),
            Sku = "COMBO-DU-LICH",
            Slug = "combo-du-lich-gon-nhe",
            Name = "Combo Du Lịch Gọn Nhẹ",
            Type = ProductType.Combo,
            PriceVnd = 119_000,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.Available,
            StockQuantity = 0,
            LowStockThreshold = 5,
            ComboComponents =
            [
                new ComboItem { ComboSku = "COMBO-DU-LICH", ComponentSku = "BAG-60X40", Quantity = 3, SortOrder = 1, ComponentProduct = bag60x40 },
                new ComboItem { ComboSku = "COMBO-DU-LICH", ComponentSku = "BAG-70X50", Quantity = 2, SortOrder = 2, ComponentProduct = bag70x50 },
                new ComboItem { ComboSku = "COMBO-DU-LICH", ComponentSku = "PUMP-HAND", Quantity = 1, SortOrder = 3, ComponentProduct = pumpHand }
            ]
        };

        var products = new[]
        {
            comboDuLich,
            bag60x40,
            bag70x50,
            bag100x120,
            pumpHand,
            pumpElectric
        };

        return products.ToDictionary(p => p.Sku, StringComparer.OrdinalIgnoreCase);
    }

    [Fact]
    public void Calculate_OneComboAndSixSingleBagsWithAddress_AwardsOneFreeHandPumpAndExpectedTotals()
    {
        var sut = CreatePricingService();
        var catalog = CreateSampleCatalog();

        var result = sut.Calculate(
            requestedItems:
            [
                new PricingRequestItem("COMBO-DU-LICH", 1),
                new PricingRequestItem("BAG-70X50", 6)
            ],
            catalogBySku: catalog,
            destination: CompleteHcmAddress);

        Assert.Equal(2, result.PurchaseLines.Count);
        Assert.Equal(6, result.QualifyingSingleBagCount);
        Assert.Equal(6, result.GiftThresholdSingleBags);

        var gift = Assert.Single(result.GiftLines);
        Assert.Equal("PUMP-HAND", gift.Sku);
        Assert.Equal(1, gift.Quantity);
        Assert.Equal(0, gift.UnitPriceVnd);
        Assert.Equal(0, gift.LineTotalVnd);
        Assert.Equal(OrderItemLineType.Gift, gift.LineType);

        Assert.Equal(265_400, result.SubtotalVnd);
        Assert.Equal(30_000, result.ShippingFeeVnd);
        Assert.True(result.IsShippingFeeSample);
        Assert.Equal(295_400, result.TotalVnd);
    }

    [Fact]
    public void Calculate_DroppingSingleBagsFromSixToFiveWithCombo_RemovesGiftAndReturnsExpectedTotals()
    {
        var sut = CreatePricingService();
        var catalog = CreateSampleCatalog();

        var result = sut.Calculate(
            requestedItems:
            [
                new PricingRequestItem("COMBO-DU-LICH", 1),
                new PricingRequestItem("BAG-70X50", 5)
            ],
            catalogBySku: catalog,
            destination: CompleteHcmAddress);

        Assert.Equal(5, result.QualifyingSingleBagCount);
        Assert.Empty(result.GiftLines);
        Assert.Equal(241_000, result.SubtotalVnd);
        Assert.Equal(30_000, result.ShippingFeeVnd);
        Assert.Equal(271_000, result.TotalVnd);
    }

    [Fact]
    public void Calculate_MissingShippingAddress_LeavesShippingFeeAndTotalNull()
    {
        var sut = CreatePricingService();
        var catalog = CreateSampleCatalog();

        var result = sut.Calculate(
            requestedItems:
            [
                new PricingRequestItem("COMBO-DU-LICH", 1),
                new PricingRequestItem("BAG-70X50", 6)
            ],
            catalogBySku: catalog,
            destination: null);

        Assert.Equal(265_400, result.SubtotalVnd);
        Assert.Single(result.GiftLines);
        Assert.Null(result.ShippingFeeVnd);
        Assert.Null(result.TotalVnd);
    }

    [Fact]
    public void Calculate_IncompleteShippingAddress_LeavesShippingFeeAndTotalNull()
    {
        var sut = CreatePricingService();
        var catalog = CreateSampleCatalog();

        var result = sut.Calculate(
            requestedItems: [new PricingRequestItem("COMBO-DU-LICH", 1)],
            catalogBySku: catalog,
            destination: new ShippingDestination("79", "760", null));

        Assert.Equal(119_000, result.SubtotalVnd);
        Assert.Null(result.ShippingFeeVnd);
        Assert.Null(result.TotalVnd);
    }

    [Fact]
    public void Calculate_ProductWithoutApprovedPrice_ThrowsDomainExceptionWithPriceUnavailableCode()
    {
        var sut = CreatePricingService();
        var catalog = CreateSampleCatalog();

        var ex = Assert.Throws<DomainException>(() => sut.Calculate(
            requestedItems: [new PricingRequestItem("BAG-100X120", 1)],
            catalogBySku: catalog,
            destination: CompleteHcmAddress));

        Assert.Equal("PRODUCT_PRICE_UNAVAILABLE", ex.ErrorCode);
        Assert.Equal(409, ex.StatusCode);
    }

    [Fact]
    public void Calculate_OutOfStockProduct_ThrowsDomainExceptionWithOutOfStockCode()
    {
        var sut = CreatePricingService();
        var catalog = CreateSampleCatalog();

        var ex = Assert.Throws<DomainException>(() => sut.Calculate(
            requestedItems: [new PricingRequestItem("PUMP-ELECTRIC", 1)],
            catalogBySku: catalog,
            destination: CompleteHcmAddress));

        Assert.Equal("PRODUCT_OUT_OF_STOCK", ex.ErrorCode);
        Assert.Equal(409, ex.StatusCode);
    }

    [Fact]
    public void Calculate_DuplicateSingleBagLinesReachingThreshold_MergesAndAwardsGift()
    {
        var sut = CreatePricingService();
        var catalog = CreateSampleCatalog();

        var result = sut.Calculate(
            requestedItems:
            [
                new PricingRequestItem("bag-70x50", 2),
                new PricingRequestItem("BAG-70X50", 4)
            ],
            catalogBySku: catalog,
            destination: CompleteHcmAddress);

        var purchaseLine = Assert.Single(result.PurchaseLines);
        Assert.Equal(6, purchaseLine.Quantity);
        Assert.Equal(50, purchaseLine.AvailableStock);
        Assert.Equal(146_400, result.SubtotalVnd);
        Assert.Single(result.GiftLines);
        Assert.Equal(176_400, result.TotalVnd);
    }

    [Fact]
    public void Calculate_QuantityExceedsStock_ThrowsDomainExceptionWithInsufficientStockCode()
    {
        var sut = CreatePricingService();
        var catalog = CreateSampleCatalog();

        var ex = Assert.Throws<DomainException>(() => sut.Calculate(
            requestedItems: [new PricingRequestItem("COMBO-DU-LICH", 21)],
            catalogBySku: catalog,
            destination: CompleteHcmAddress));

        Assert.Equal("INSUFFICIENT_STOCK", ex.ErrorCode);
        Assert.Equal(409, ex.StatusCode);
    }

    [Fact]
    public void Calculate_ZeroStockOnComboComponent_ThrowsDomainExceptionWithOutOfStockCode()
    {
        var sut = CreatePricingService();
        var catalog = CreateSampleCatalog();
        catalog["PUMP-HAND"].StockQuantity = 0;

        var ex = Assert.Throws<DomainException>(() => sut.Calculate(
            requestedItems: [new PricingRequestItem("COMBO-DU-LICH", 1)],
            catalogBySku: catalog,
            destination: CompleteHcmAddress));

        Assert.Equal("PRODUCT_OUT_OF_STOCK", ex.ErrorCode);
        Assert.Equal(409, ex.StatusCode);
    }

    [Fact]
    public void Calculate_ComboPlusStandaloneExceedsSharedComponentStock_ThrowsInsufficientStock()
    {
        var sut = CreatePricingService();
        var catalog = CreateSampleCatalog();
        // BAG-60X40 has 60 in stock. 2 combos need 6 + 55 standalone = 61 > 60!
        var ex = Assert.Throws<DomainException>(() => sut.Calculate(
            requestedItems:
            [
                new PricingRequestItem("COMBO-DU-LICH", 2),
                new PricingRequestItem("BAG-60X40", 55)
            ],
            catalogBySku: catalog,
            destination: CompleteHcmAddress));

        Assert.Equal("INSUFFICIENT_STOCK", ex.ErrorCode);
        Assert.Equal(409, ex.StatusCode);
    }

    [Fact]
    public void Calculate_ComboConsumesLastHandPump_DoesNotAwardUnavailableFreeGiftPump()
    {
        var sut = CreatePricingService();
        var catalog = CreateSampleCatalog();
        catalog["PUMP-HAND"].StockQuantity = 1;

        var result = sut.Calculate(
            requestedItems:
            [
                new PricingRequestItem("COMBO-DU-LICH", 1),
                new PricingRequestItem("BAG-70X50", 6)
            ],
            catalogBySku: catalog,
            destination: CompleteHcmAddress);

        Assert.Equal(6, result.QualifyingSingleBagCount);
        Assert.Empty(result.GiftLines);
    }

    [Fact]
    public void Calculate_GiftPumpStockExhaustedByPurchase_DoesNotAwardUnavailableGift()
    {
        var sut = CreatePricingService();
        var catalog = CreateSampleCatalog();
        catalog["PUMP-HAND"].StockQuantity = 2;

        var result = sut.Calculate(
            requestedItems:
            [
                new PricingRequestItem("BAG-70X50", 6),
                new PricingRequestItem("PUMP-HAND", 2)
            ],
            catalogBySku: catalog,
            destination: CompleteHcmAddress);

        Assert.Equal(6, result.QualifyingSingleBagCount);
        Assert.Empty(result.GiftLines);
    }

    private sealed class StaticOptionsMonitor<T>(T currentValue) : IOptionsMonitor<T>
    {
        public T CurrentValue { get; } = currentValue;

        public T Get(string? name) => CurrentValue;

        public IDisposable? OnChange(Action<T, string?> listener) => null;
    }
}
