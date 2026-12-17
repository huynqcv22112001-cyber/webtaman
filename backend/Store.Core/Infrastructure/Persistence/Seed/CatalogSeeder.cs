using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Store.Core.Domain.Entities;
using Store.Core.Domain.Enums;
using Store.Core.Domain.Models;

namespace Store.Core.Infrastructure.Persistence.Seed;

public sealed class CatalogSeeder : IDataSeeder
{
    private static readonly DateTimeOffset SeedTimestampUtc = new(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);

    private readonly StoreDbContext _dbContext;
    private readonly ILogger<CatalogSeeder> _logger;

    public CatalogSeeder(StoreDbContext dbContext, ILogger<CatalogSeeder>? logger = null)
    {
        _dbContext = dbContext;
        _logger = logger ?? NullLogger<CatalogSeeder>.Instance;
    }

    public async Task SeedAsync(CancellationToken cancellationToken = default)
    {
        var seedProducts = BuildSeedProducts();
        var existingProductsBySku = await _dbContext.Products
            .AsNoTracking()
            .Select(p => new { p.Id, p.Sku })
            .ToDictionaryAsync(
                p => p.Sku,
                p => p.Id,
                StringComparer.OrdinalIgnoreCase,
                cancellationToken);

        var productsToInsert = seedProducts
            .Where(p => !existingProductsBySku.ContainsKey(p.Sku))
            .ToList();

        if (productsToInsert.Count > 0)
        {
            await _dbContext.Products.AddRangeAsync(productsToInsert, cancellationToken);
            var seedMovements = productsToInsert
                .Where(p => p.Type != ProductType.Combo && p.StockQuantity > 0)
                .Select(p => new InventoryMovement
                {
                    Id = Guid.NewGuid(),
                    ProductId = p.Id,
                    ProductSku = p.Sku,
                    MovementType = InventoryMovementType.InitialSeed,
                    QuantityDelta = p.StockQuantity,
                    StockBefore = 0,
                    StockAfter = p.StockQuantity,
                    ReferenceCode = "SEED-INIT",
                    Note = "Khởi tạo tồn kho ban đầu từ CatalogSeeder",
                    CreatedBySource = "system:seed",
                    CreatedAtUtc = SeedTimestampUtc
                })
                .ToList();

            if (seedMovements.Count > 0)
            {
                await _dbContext.InventoryMovements.AddRangeAsync(seedMovements, cancellationToken);
            }

            await _dbContext.SaveChangesAsync(cancellationToken);

            foreach (var inserted in productsToInsert)
            {
                existingProductsBySku[inserted.Sku] = inserted.Id;
            }
        }

        var existingImages = await _dbContext.ProductImages
            .AsNoTracking()
            .Select(i => new { i.Id, i.ProductId, i.SortOrder })
            .ToListAsync(cancellationToken);

        var existingImageIds = existingImages
            .Select(i => i.Id)
            .ToHashSet();

        var existingImageSlots = existingImages
            .Select(i => (i.ProductId, i.SortOrder))
            .ToHashSet();

        var imagesToInsert = new List<ProductImage>();
        foreach (var seedImage in BuildSeedImages())
        {
            if (!existingProductsBySku.TryGetValue(seedImage.ProductSku, out var productId))
            {
                continue;
            }

            if (existingImageIds.Contains(seedImage.Id) || existingImageSlots.Contains((productId, seedImage.SortOrder)))
            {
                continue;
            }

            imagesToInsert.Add(new ProductImage
            {
                Id = seedImage.Id,
                ProductId = productId,
                ImageUrl = seedImage.ImageUrl,
                AltText = seedImage.AltText,
                SortOrder = seedImage.SortOrder,
                IsPrimary = seedImage.IsPrimary
            });

            existingImageIds.Add(seedImage.Id);
            existingImageSlots.Add((productId, seedImage.SortOrder));
        }

        var existingComboItems = await _dbContext.ComboItems
            .AsNoTracking()
            .Select(c => new { c.ComboSku, c.ComponentSku })
            .ToListAsync(cancellationToken);

        var existingComboKeys = existingComboItems
            .Select(c => (c.ComboSku.ToUpperInvariant(), c.ComponentSku.ToUpperInvariant()))
            .ToHashSet();

        var comboItemsToInsert = new List<ComboItem>();
        foreach (var seedComboItem in BuildSeedComboItems())
        {
            if (!existingProductsBySku.ContainsKey(seedComboItem.ComboSku)
                || !existingProductsBySku.ContainsKey(seedComboItem.ComponentSku))
            {
                continue;
            }

            var key = (seedComboItem.ComboSku.ToUpperInvariant(), seedComboItem.ComponentSku.ToUpperInvariant());
            if (existingComboKeys.Contains(key))
            {
                continue;
            }

            comboItemsToInsert.Add(seedComboItem);
            existingComboKeys.Add(key);
        }

        if (imagesToInsert.Count > 0)
        {
            await _dbContext.ProductImages.AddRangeAsync(imagesToInsert, cancellationToken);
        }

        if (comboItemsToInsert.Count > 0)
        {
            await _dbContext.ComboItems.AddRangeAsync(comboItemsToInsert, cancellationToken);
        }

        if (imagesToInsert.Count > 0 || comboItemsToInsert.Count > 0)
        {
            await _dbContext.SaveChangesAsync(cancellationToken);
        }

        // Backfill default SuitableItemsJson for existing seeded single bags that have not been customized yet.
        var existingBagsToBackfill = await _dbContext.Products
            .Where(p => p.Type == ProductType.SingleBag && (p.SuitableItemsJson == "[]" || p.SuitableItemsJson == ""))
            .ToListAsync(cancellationToken);
        var backfilledCount = 0;
        foreach (var bag in existingBagsToBackfill)
        {
            if (StorefrontDefaults.DefaultSuitableItemsBySku.TryGetValue(bag.Sku, out var items))
            {
                bag.SuitableItemsJson = CmsJson.Serialize(items);
                backfilledCount++;
            }
        }
        if (backfilledCount > 0)
        {
            await _dbContext.SaveChangesAsync(cancellationToken);
        }

        if (productsToInsert.Count > 0 || imagesToInsert.Count > 0 || comboItemsToInsert.Count > 0 || backfilledCount > 0)
        {
            _logger.LogInformation(
                "Catalog seed completed: inserted {ProductCount} products, {ImageCount} product images, {ComboItemCount} combo items, backfilled {BackfilledCount} suitable-items.",
                productsToInsert.Count,
                imagesToInsert.Count,
                comboItemsToInsert.Count,
                backfilledCount);
        }
        else
        {
            _logger.LogDebug("Catalog seed skipped: all SKUs, images, and combo items already exist.");
        }
    }

    private static IReadOnlyList<Product> BuildSeedProducts() =>
    [
        // 5 single bags
        new Product
        {
            Id = new Guid("10000000-0000-0000-0000-000000000001"),
            Sku = "BAG-60X40",
            Slug = "tui-hut-chan-khong-60x40",
            Name = "Túi hút chân không 60×40 cm",
            Type = ProductType.SingleBag,
            UsageNeeds = ["travel", "wardrobe"],
            DimensionsLabel = "60×40 cm",
            ShortDescription = "Cỡ nhỏ gọn cho áo phông, đồ lót, khăn và quần áo gấp gọn mang theo vali.",
            Description = "Túi hút chân không Tâm An cỡ 60×40 cm làm từ màng PA+PE dẻo dai, khóa kéo kép kín khí và van một chiều chống hồi hơi. Phù hợp phân loại áo phông, đồ trẻ em, khăn tắm hoặc quần áo mặc hàng ngày khi đi du lịch ngắn ngày.",
            UsageGuide = "Gấp gọn quần áo khô sạch, đặt cách miệng túi 4–5 cm, miết kín khóa kéo kép bằng thanh trượt rồi hút khí qua van một chiều và vặn nắp bảo vệ.",
            WarrantyInfo = "Đổi mới trong 7 ngày nếu lỗi van hoặc rách đường hàn từ nhà sản xuất.",
            SuitableItemsJson = CmsJson.Serialize(StorefrontDefaults.DefaultSuitableItemsBySku["BAG-60X40"]),
            PriceVnd = 19_000,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.Available,
            StockQuantity = 120,
            LowStockThreshold = 20,
            DisplayOrder = 101,
            CreatedAtUtc = SeedTimestampUtc,
            UpdatedAtUtc = SeedTimestampUtc
        },
        new Product
        {
            Id = new Guid("10000000-0000-0000-0000-000000000002"),
            Sku = "BAG-70X50",
            Slug = "tui-hut-chan-khong-70x50",
            Name = "Túi hút chân không 70×50 cm",
            Type = ProductType.SingleBag,
            UsageNeeds = ["travel", "wardrobe"],
            DimensionsLabel = "70×50 cm",
            ShortDescription = "Cỡ phổ thông vừa vali xách tay và ngăn tủ, chứa gọn áo sơ mi, quần dài, áo len mỏng.",
            Description = "Túi hút chân không 70×50 cm là cỡ bán chạy nhất cho nhu cầu sắp xếp vali du lịch và dọn tủ cá nhân. Giảm tới 70% thể tích đồ vải, chống ẩm mốc và côn trùng khi cất giữ dài ngày.",
            UsageGuide = "Không nhồi quá vạch giới hạn miệng túi; miết thanh khóa kéo 2 lượt từ đầu này sang đầu kia trước khi hút chân không.",
            WarrantyInfo = "Đổi mới trong 7 ngày nếu lỗi van hoặc rách đường hàn từ nhà sản xuất.",
            SuitableItemsJson = CmsJson.Serialize(StorefrontDefaults.DefaultSuitableItemsBySku["BAG-70X50"]),
            PriceVnd = 24_400,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.Available,
            StockQuantity = 150,
            LowStockThreshold = 20,
            DisplayOrder = 102,
            CreatedAtUtc = SeedTimestampUtc,
            UpdatedAtUtc = SeedTimestampUtc
        },
        new Product
        {
            Id = new Guid("10000000-0000-0000-0000-000000000003"),
            Sku = "BAG-80X60",
            Slug = "tui-hut-chan-khong-80x60",
            Name = "Túi hút chân không 80×60 cm",
            Type = ProductType.SingleBag,
            UsageNeeds = ["wardrobe", "bedding"],
            DimensionsLabel = "80×60 cm",
            ShortDescription = "Cỡ trung rộng rãi để cất áo khoác mùa đông, bộ ga gối và chăn mỏng.",
            Description = "Túi hút chân không 80×60 cm thích hợp cho áo phao, áo dạ, ruột gối đơn hoặc chăn thu đông mỏng. Giúp khoang tủ gọn gàng, sạch bụi và tiết kiệm diện tích đáng kể.",
            UsageGuide = "Gấp phẳng áo khoác hoặc chăn mỏng, đảm bảo nút/khóa kim loại quay vào trong để tránh cọ xước màng túi, sau đó miết khóa kéo kép và hút khí.",
            WarrantyInfo = "Đổi mới trong 7 ngày nếu lỗi van hoặc rách đường hàn từ nhà sản xuất.",
            SuitableItemsJson = CmsJson.Serialize(StorefrontDefaults.DefaultSuitableItemsBySku["BAG-80X60"]),
            PriceVnd = 32_000,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.Available,
            StockQuantity = 90,
            LowStockThreshold = 15,
            DisplayOrder = 103,
            CreatedAtUtc = SeedTimestampUtc,
            UpdatedAtUtc = SeedTimestampUtc
        },
        new Product
        {
            Id = new Guid("10000000-0000-0000-0000-000000000004"),
            Sku = "BAG-100X80",
            Slug = "tui-hut-chan-khong-100x80",
            Name = "Túi hút chân không 100×80 cm",
            Type = ProductType.SingleBag,
            UsageNeeds = ["bedding", "wardrobe"],
            DimensionsLabel = "100×80 cm",
            ShortDescription = "Cỡ lớn chuyên cất chăn bông mùa đông, ruột gối đôi và đồ vải cồng kềnh.",
            Description = "Túi hút chân không 100×80 cm chứa vừa chăn bông 1,8×2 m hoặc 2–3 ruột gối cùng bộ ga trải giường. Khuyên dùng kèm bơm điện để rút khí nhanh và đều.",
            UsageGuide = "Phơi khô hoàn toàn chăn ga trước khi cho vào túi; không tháo miếng đệm cao su màu hồng/trắng trong van khi hút khí.",
            WarrantyInfo = "Đổi mới trong 7 ngày nếu lỗi van hoặc rách đường hàn từ nhà sản xuất.",
            SuitableItemsJson = CmsJson.Serialize(StorefrontDefaults.DefaultSuitableItemsBySku["BAG-100X80"]),
            PriceVnd = 42_000,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.Available,
            StockQuantity = 60,
            LowStockThreshold = 15,
            DisplayOrder = 104,
            CreatedAtUtc = SeedTimestampUtc,
            UpdatedAtUtc = SeedTimestampUtc
        },
        new Product
        {
            Id = new Guid("10000000-0000-0000-0000-000000000005"),
            Sku = "BAG-100X120",
            Slug = "tui-hut-chan-khong-100x120",
            Name = "Túi hút chân không 100×120 cm",
            Type = ProductType.SingleBag,
            UsageNeeds = ["bedding"],
            DimensionsLabel = "100×120 cm",
            ShortDescription = "Cỡ đại cho chăn bông dày khổ lớn hoặc nhiều ruột gối cùng lúc. Hiện đang chờ duyệt giá bán.",
            Description = "Túi hút chân không cỡ đại 100×120 cm dành cho chăn bông dày đại hàn, topper mỏng hoặc nhiều bộ chăn ga gia đình. Sản phẩm đang chờ cập nhật giá chính thức trước khi mở bán.",
            UsageGuide = "Nên sử dụng bơm điện để hút khí nhanh; đặt túi nơi khô ráo, tránh vật sắc nhọn trong hộc tủ.",
            WarrantyInfo = "Đổi mới trong 7 ngày nếu lỗi van hoặc rách đường hàn từ nhà sản xuất.",
            SuitableItemsJson = CmsJson.Serialize(StorefrontDefaults.DefaultSuitableItemsBySku["BAG-100X120"]),
            PriceVnd = null,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.PendingPrice,
            StockQuantity = 25,
            LowStockThreshold = 10,
            DisplayOrder = 105,
            CreatedAtUtc = SeedTimestampUtc,
            UpdatedAtUtc = SeedTimestampUtc
        },
        new Product
        {
            Id = new Guid("10000000-0000-0000-0000-000000000006"),
            Sku = "BAG-HANGING",
            Slug = "tui-hut-chan-khong-dang-treo",
            Name = "Túi dạng treo",
            Type = ProductType.SingleBag,
            UsageNeeds = ["wardrobe"],
            DimensionsLabel = "Có móc treo",
            ShortDescription = "Túi hút chân không có móc treo · Mẫu dự kiến cho áo khoác dài, vest và đầm.",
            Description = "Túi hút chân không dạng treo tích hợp móc xoay tiện lợi, giúp bảo quản áo khoác dáng dài, áo vest, áo dạ và váy liền trong tủ treo mà vẫn tiết kiệm diện tích và chống bụi ẩm.",
            UsageGuide = "Móc quần áo vào thanh treo bên trong túi, kéo kín khóa zip kép hai lượt rồi hút khí qua van một chiều.",
            WarrantyInfo = "Đổi mới trong 7 ngày nếu lỗi van hoặc rách đường hàn từ nhà sản xuất.",
            PriceVnd = null,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.PendingPrice,
            StockQuantity = 0,
            LowStockThreshold = 10,
            DisplayOrder = 106,
            CreatedAtUtc = SeedTimestampUtc,
            UpdatedAtUtc = SeedTimestampUtc
        },

        // 3 non-pump accessories (displayOrder 198, 199, 203 surrounding pumps 201, 202)
        new Product
        {
            Id = new Guid("20000000-0000-0000-0000-000000000003"),
            Sku = "ACC-HUT-AM",
            Slug = "tui-hut-am-chong-moc",
            Name = "Túi hút ẩm",
            Type = ProductType.Accessory,
            UsageNeeds = ["bedding", "wardrobe", "travel"],
            DimensionsLabel = "Gói phụ kiện",
            ShortDescription = "Túi hút ẩm chống mốc đặt kèm trong tủ đồ và túi hút chân không.",
            Description = "Túi hút ẩm giúp kiểm soát độ ẩm trong tủ quần áo, hộp đồ mùa đông và không gian cất giữ chăn ga lâu ngày.",
            UsageGuide = "Đặt túi hút ẩm tại góc tủ hoặc hộp chứa đồ khô ráo, thay mới khi hạt hút ẩm đã no nước.",
            WarrantyInfo = "Hỗ trợ đổi mới nếu bao bì rách hoặc ẩm mốc khi nhận hàng.",
            PriceVnd = null,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.PendingPrice,
            StockQuantity = 0,
            LowStockThreshold = 10,
            DisplayOrder = 198,
            CreatedAtUtc = SeedTimestampUtc,
            UpdatedAtUtc = SeedTimestampUtc
        },
        new Product
        {
            Id = new Guid("20000000-0000-0000-0000-000000000004"),
            Sku = "ACC-TUI-THOM",
            Slug = "tui-thom-quan-ao",
            Name = "Túi thơm",
            Type = ProductType.Accessory,
            UsageNeeds = ["bedding", "wardrobe", "travel"],
            DimensionsLabel = "Gói phụ kiện",
            ShortDescription = "Túi thơm oải hương giữ hương thơm dịu nhẹ cho quần áo và chăn ga.",
            Description = "Túi thơm tỏa hương dịu nhẹ giúp đồ vải, chăn ga và tủ quần áo luôn thơm thoáng khi mở ra sử dụng lại sau nhiều tháng cất giữ.",
            UsageGuide = "Đặt túi thơm cạnh đồ vải hoặc treo trong khoang tủ quần áo, tránh tiếp xúc trực tiếp với nước.",
            WarrantyInfo = "Hỗ trợ đổi mới nếu sản phẩm lỗi bao bì khi nhận hàng.",
            PriceVnd = null,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.PendingPrice,
            StockQuantity = 0,
            LowStockThreshold = 10,
            DisplayOrder = 199,
            CreatedAtUtc = SeedTimestampUtc,
            UpdatedAtUtc = SeedTimestampUtc
        },
        new Product
        {
            Id = new Guid("20000000-0000-0000-0000-000000000005"),
            Sku = "ACC-STICKER",
            Slug = "sticker-dan-tui-phan-loai",
            Name = "Sticker dán túi",
            Type = ProductType.Accessory,
            UsageNeeds = ["bedding", "wardrobe", "travel"],
            DimensionsLabel = "Bộ nhãn dán",
            ShortDescription = "Sticker dán túi phân loại chăn ga gối và quần áo theo mùa.",
            Description = "Bộ sticker dán mặt ngoài túi hút chân không giúp ghi chú rõ đồ bên trong (đồ đông, đồ trẻ em, chăn ga...) để tìm nhanh mà không cần mở từng túi.",
            UsageGuide = "Lau sạch bụi bề mặt túi trước khi dán sticker và ghi chú bằng bút lông dầu hoặc bút bi.",
            WarrantyInfo = "Hỗ trợ đổi mới nếu bộ nhãn bị rách hoặc mất keo khi nhận hàng.",
            PriceVnd = null,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.PendingPrice,
            StockQuantity = 0,
            LowStockThreshold = 10,
            DisplayOrder = 203,
            CreatedAtUtc = SeedTimestampUtc,
            UpdatedAtUtc = SeedTimestampUtc
        },

        // 2 pumps
        new Product
        {
            Id = new Guid("20000000-0000-0000-0000-000000000001"),
            Sku = "PUMP-HAND",
            Slug = "bom-tay-hut-chan-khong",
            Name = "Bơm tay hút chân không",
            Type = ProductType.Pump,
            UsageNeeds = ["travel", "wardrobe", "bedding"],
            DimensionsLabel = "24×5 cm",
            ShortDescription = "Bơm kéo tay gọn nhẹ, không cần nguồn điện, tiện mang theo vali. Tặng 0 đồng khi mua từ 6 túi lẻ.",
            Description = "Bơm tay hút chân không đầu ren xoáy tương thích chuẩn van túi Tâm An. Trọng lượng nhẹ, không phụ thuộc ổ điện nên rất thuận tiện cho các chuyến du lịch, công tác hoặc đóng gói số lượng túi ít.",
            UsageGuide = "Mở nắp van túi, giữ nguyên gioăng cao su bên trong, đặt khớp đầu bơm lên van và kéo đẩy đều tay đến khi túi xẹp gọn, sau đó đậy chặt nắp van.",
            WarrantyInfo = "Đổi mới trong 7 ngày nếu sản phẩm nứt vỡ hoặc hở ren khi nhận hàng.",
            PriceVnd = 29_000,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.Available,
            StockQuantity = 80,
            LowStockThreshold = 15,
            DisplayOrder = 201,
            CreatedAtUtc = SeedTimestampUtc,
            UpdatedAtUtc = SeedTimestampUtc
        },
        new Product
        {
            Id = new Guid("20000000-0000-0000-0000-000000000002"),
            Sku = "PUMP-ELECTRIC",
            Slug = "bom-dien-hut-chan-khong",
            Name = "Bơm điện hút chân không",
            Type = ProductType.Pump,
            UsageNeeds = ["bedding", "wardrobe"],
            DimensionsLabel = "55 W · 220V",
            ShortDescription = "Bơm điện lực hút khỏe, rút khí nhanh chỉ trong vài chục giây — lý tưởng khi cất nhiều chăn ga và tủ quần áo.",
            Description = "Bơm điện hút chân không Tâm An công suất 55 W, đầu hút vừa khít van túi giúp rút sạch không khí nhanh chóng mà không tốn sức. Phù hợp gia đình dọn tủ chuyển mùa hoặc đóng gói túi cỡ lớn 80×60 và 100×80 cm.",
            UsageGuide = "Cắm điện 220V, áp đầu hút khít vào van túi và bật công tắc. Sau khi hút liên tục 3–5 phút nên cho máy nghỉ 1 phút để bền động cơ.",
            WarrantyInfo = "Bảo hành 6 tháng đổi mới đối với lỗi kỹ thuật động cơ từ nhà sản xuất.",
            PriceVnd = 125_000,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.Available,
            StockQuantity = 35,
            LowStockThreshold = 10,
            DisplayOrder = 202,
            CreatedAtUtc = SeedTimestampUtc,
            UpdatedAtUtc = SeedTimestampUtc
        },

        // 5 combos
        new Product
        {
            Id = new Guid("30000000-0000-0000-0000-000000000001"),
            Sku = "COMBO-DU-LICH",
            Slug = "combo-du-lich-gon-nhe",
            Name = "Combo Du Lịch Gọn Nhẹ",
            Type = ProductType.Combo,
            UsageNeeds = ["travel"],
            DimensionsLabel = "5 túi + 1 bơm tay",
            ShortDescription = "Gói chuẩn cho chuyến đi 3–7 ngày: 3 túi 60×40 cm, 2 túi 70×50 cm và 1 bơm tay gọn nhẹ mang theo vali.",
            Description = "Combo Du Lịch Gọn Nhẹ được phối sẵn 5 túi cỡ vừa vali xách tay và ký gửi cùng 1 bơm tay không cần điện, giúp bạn tăng thêm chỗ trống cho quà lưu niệm và tách riêng đồ sạch — đồ mặc rồi trong suốt hành trình.",
            UsageGuide = "Dùng túi 60×40 cm cho áo phông và đồ nhỏ, túi 70×50 cm cho quần dài hoặc áo khoác nhẹ; hút bằng bơm tay đi kèm trước khi đóng vali.",
            WarrantyInfo = "Đổi mới trong 7 ngày đối với túi lỗi van/đường hàn hoặc bơm lỗi kỹ thuật.",
            PriceVnd = 119_000,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.Available,
            StockQuantity = 0,
            LowStockThreshold = 5,
            DisplayOrder = 1,
            CreatedAtUtc = SeedTimestampUtc,
            UpdatedAtUtc = SeedTimestampUtc
        },
        new Product
        {
            Id = new Guid("30000000-0000-0000-0000-000000000002"),
            Sku = "COMBO-DON-TU",
            Slug = "combo-don-tu-quan-ao",
            Name = "Combo Dọn Tủ Quần Áo",
            Type = ProductType.Combo,
            UsageNeeds = ["wardrobe"],
            DimensionsLabel = "6 túi + 1 bơm tay",
            ShortDescription = "Thu gọn đồ trái mùa trong tủ cá nhân: 3 túi 70×50 cm, 3 túi 80×60 cm và 1 bơm tay.",
            Description = "Combo Dọn Tủ Quần Áo kết hợp hai cỡ túi linh hoạt cho tủ đồ cá nhân hoặc phòng trọ: 3 túi 70×50 cm đựng áo len, quần dài và 3 túi 80×60 cm đựng áo khoác dày, kèm sẵn 1 bơm tay tiện dụng.",
            UsageGuide = "Phân loại quần áo theo nhóm mặc cùng mùa, phơi khô rồi xếp phẳng vào từng túi trước khi hút khí để cất lên kệ trên cùng của tủ.",
            WarrantyInfo = "Đổi mới trong 7 ngày đối với túi lỗi van/đường hàn hoặc bơm lỗi kỹ thuật.",
            PriceVnd = 169_000,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.Available,
            StockQuantity = 0,
            LowStockThreshold = 5,
            DisplayOrder = 2,
            CreatedAtUtc = SeedTimestampUtc,
            UpdatedAtUtc = SeedTimestampUtc
        },
        new Product
        {
            Id = new Guid("30000000-0000-0000-0000-000000000003"),
            Sku = "COMBO-CHAN-GA",
            Slug = "combo-cat-chan-ga-chuyen-mua",
            Name = "Combo Cất Chăn Ga Chuyển Mùa",
            Type = ProductType.Combo,
            UsageNeeds = ["bedding"],
            DimensionsLabel = "5 túi cỡ lớn + 1 bơm điện",
            ShortDescription = "Giải phóng khoang tủ trên cho chăn bông và ga gối: 2 túi 80×60 cm, 3 túi 100×80 cm kèm 1 bơm điện hút nhanh.",
            Description = "Combo Cất Chăn Ga Chuyển Mùa dành riêng cho đồ vải cồng kềnh như chăn bông, ruột gối và bộ ga phủ. Bơm điện 55 W đi kèm giúp hút xẹp cả 5 túi cỡ lớn chỉ trong vài phút.",
            UsageGuide = "Dùng túi 100×80 cm cho chăn bông dày và túi 80×60 cm cho vỏ ga, ruột gối; hút bằng bơm điện đi kèm và bảo quản nơi khô thoáng.",
            WarrantyInfo = "Đổi mới túi trong 7 ngày; bảo hành bơm điện 6 tháng cho lỗi động cơ.",
            PriceVnd = 269_000,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.Available,
            StockQuantity = 0,
            LowStockThreshold = 5,
            DisplayOrder = 3,
            CreatedAtUtc = SeedTimestampUtc,
            UpdatedAtUtc = SeedTimestampUtc
        },
        new Product
        {
            Id = new Guid("30000000-0000-0000-0000-000000000004"),
            Sku = "COMBO-GIA-DINH",
            Slug = "combo-gia-dinh-toan-dien",
            Name = "Combo Gia Đình Toàn Diện",
            Type = ProductType.Combo,
            UsageNeeds = ["bedding", "wardrobe"],
            DimensionsLabel = "8 túi đa cỡ + 1 bơm điện",
            ShortDescription = "Đủ 4 cỡ túi cho cả gia đình 3–4 người dọn nhà cuối mùa, kèm 1 bơm điện rút khí nhanh.",
            Description = "Combo Gia Đình Toàn Diện gồm 8 túi trải đủ 4 cỡ (60×40, 70×50, 80×60, 100×80 cm — mỗi cỡ 2 túi) cùng 1 bơm điện, đáp ứng trọn gói từ đồ trẻ em, áo khoác đến chăn bông lớn của cả nhà.",
            UsageGuide = "Sắp xếp đồ nhỏ vào cỡ 60×40 và 70×50 cm, áo khoác và chăn ga vào cỡ 80×60 và 100×80 cm; hút lần lượt bằng bơm điện và nghỉ 1 phút sau mỗi 3–5 phút chạy.",
            WarrantyInfo = "Đổi mới túi trong 7 ngày; bảo hành bơm điện 6 tháng cho lỗi động cơ.",
            PriceVnd = 329_000,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.Available,
            StockQuantity = 0,
            LowStockThreshold = 5,
            DisplayOrder = 4,
            CreatedAtUtc = SeedTimestampUtc,
            UpdatedAtUtc = SeedTimestampUtc
        },
        new Product
        {
            Id = new Guid("30000000-0000-0000-0000-000000000005"),
            Sku = "COMBO-CHUYEN-NHA",
            Slug = "combo-chuyen-nha-du-hoc",
            Name = "Combo Chuyển Nhà & Du Học",
            Type = ProductType.Combo,
            UsageNeeds = ["travel", "wardrobe", "bedding"],
            DimensionsLabel = "7 túi đa cỡ + 1 bơm điện + 1 bơm tay",
            ShortDescription = "Tối ưu hành lý ký gửi và thùng đồ chuyển trọ: 7 túi đa cỡ, 1 bơm điện đóng tại nhà và 1 bơm tay mang theo.",
            Description = "Combo Chuyển Nhà & Du Học gồm 2 túi 60×40 cm, 3 túi 70×50 cm, 2 túi 80×60 cm cùng cả bơm điện (đóng gói nhanh ở nhà) và bơm tay dự phòng (mang theo hành lý khi di chuyển).",
            UsageGuide = "Đóng gói nhanh tại nhà bằng bơm điện trước ngày khởi hành, mang theo bơm tay gọn nhẹ trong vali để đóng lại túi ở nơi đến.",
            WarrantyInfo = "Đổi mới túi và bơm tay trong 7 ngày; bảo hành bơm điện 6 tháng cho lỗi động cơ.",
            PriceVnd = 319_000,
            IsSamplePrice = true,
            SaleStatus = ProductSaleStatus.Available,
            StockQuantity = 0,
            LowStockThreshold = 5,
            DisplayOrder = 5,
            CreatedAtUtc = SeedTimestampUtc,
            UpdatedAtUtc = SeedTimestampUtc
        }
    ];

    private static IReadOnlyList<SeedImageDefinition> BuildSeedImages() =>
    [
        // Combos
        new(
            new Guid("40000000-0000-0000-0000-000000000001"),
            "COMBO-DU-LICH",
            "/images/products/combo-du-lich-gon-nhe.jpg",
            "Combo Du Lịch Gọn Nhẹ gồm 3 túi 60×40 cm, 2 túi 70×50 cm và 1 bơm tay",
            1,
            true),
        new(
            new Guid("40000000-0000-0000-0000-000000000002"),
            "COMBO-DU-LICH",
            "/images/products/combo-du-lich-gon-nhe-chi-tiet.jpg",
            "Thành phần bên trong Combo Du Lịch Gọn Nhẹ xếp gọn trong vali",
            2,
            false),
        new(
            new Guid("40000000-0000-0000-0000-000000000003"),
            "COMBO-DON-TU",
            "/images/products/combo-don-tu-quan-ao.jpg",
            "Combo Dọn Tủ Quần Áo gồm 6 túi hút chân không và 1 bơm tay",
            1,
            true),
        new(
            new Guid("40000000-0000-0000-0000-000000000004"),
            "COMBO-CHAN-GA",
            "/images/products/combo-cat-chan-ga-chuyen-mua.jpg",
            "Combo Cất Chăn Ga Chuyển Mùa gồm 5 túi cỡ lớn và 1 bơm điện",
            1,
            true),
        new(
            new Guid("40000000-0000-0000-0000-000000000005"),
            "COMBO-GIA-DINH",
            "/images/products/combo-gia-dinh-toan-dien.jpg",
            "Combo Gia Đình Toàn Diện gồm 8 túi đa cỡ và 1 bơm điện",
            1,
            true),
        new(
            new Guid("40000000-0000-0000-0000-000000000006"),
            "COMBO-CHUYEN-NHA",
            "/images/products/combo-chuyen-nha-du-hoc.jpg",
            "Combo Chuyển Nhà & Du Học gồm 7 túi đa cỡ, 1 bơm điện và 1 bơm tay",
            1,
            true),

        // Single bags
        new(
            new Guid("40000000-0000-0000-0000-000000000007"),
            "BAG-60X40",
            "/images/products/tui-hut-chan-khong-60x40.jpg",
            "Túi hút chân không Tâm An cỡ 60×40 cm",
            1,
            true),
        new(
            new Guid("40000000-0000-0000-0000-000000000008"),
            "BAG-70X50",
            "/images/products/tui-hut-chan-khong-70x50.jpg",
            "Túi hút chân không Tâm An cỡ 70×50 cm",
            1,
            true),
        new(
            new Guid("40000000-0000-0000-0000-000000000009"),
            "BAG-80X60",
            "/images/products/tui-hut-chan-khong-80x60.jpg",
            "Túi hút chân không Tâm An cỡ 80×60 cm",
            1,
            true),
        new(
            new Guid("40000000-0000-0000-0000-000000000010"),
            "BAG-100X80",
            "/images/products/tui-hut-chan-khong-100x80.jpg",
            "Túi hút chân không Tâm An cỡ 100×80 cm",
            1,
            true),
        new(
            new Guid("40000000-0000-0000-0000-000000000011"),
            "BAG-100X120",
            "/images/products/tui-hut-chan-khong-100x120.jpg",
            "Túi hút chân không Tâm An cỡ đại 100×120 cm",
            1,
            true),

        // Pumps
        new(
            new Guid("40000000-0000-0000-0000-000000000012"),
            "PUMP-HAND",
            "/images/products/bom-tay-hut-chan-khong.jpg",
            "Bơm tay hút chân không Tâm An gọn nhẹ",
            1,
            true),
        new(
            new Guid("40000000-0000-0000-0000-000000000013"),
            "PUMP-ELECTRIC",
            "/images/products/bom-dien-hut-chan-khong.jpg",
            "Bơm điện hút chân không Tâm An công suất 55 W",
            1,
            true),
        new(
            new Guid("40000000-0000-0000-0000-000000000014"),
            "BAG-HANGING",
            "/images/home/bag-hanging.webp",
            "Túi hút chân không dạng treo có móc treo áo khoác dài",
            1,
            true),
        new(
            new Guid("40000000-0000-0000-0000-000000000015"),
            "ACC-HUT-AM",
            "/images/home/acc-desiccant.webp",
            "Túi hút ẩm chống mốc đặt kèm trong tủ đồ và túi hút chân không",
            1,
            true),
        new(
            new Guid("40000000-0000-0000-0000-000000000016"),
            "ACC-TUI-THOM",
            "/images/home/acc-scent-sachet.webp",
            "Túi thơm oải hương giữ hương thơm dịu nhẹ cho quần áo và chăn ga",
            1,
            true),
        new(
            new Guid("40000000-0000-0000-0000-000000000017"),
            "ACC-STICKER",
            "/images/home/acc-sticker.svg",
            "Sticker dán túi phân loại chăn ga gối và quần áo theo mùa",
            1,
            true)
    ];

    private static IReadOnlyList<ComboItem> BuildSeedComboItems() =>
    [
        // COMBO-DU-LICH: 3x BAG-60X40, 2x BAG-70X50, 1x PUMP-HAND
        new ComboItem { ComboSku = "COMBO-DU-LICH", ComponentSku = "BAG-60X40", Quantity = 3, SortOrder = 1 },
        new ComboItem { ComboSku = "COMBO-DU-LICH", ComponentSku = "BAG-70X50", Quantity = 2, SortOrder = 2 },
        new ComboItem { ComboSku = "COMBO-DU-LICH", ComponentSku = "PUMP-HAND", Quantity = 1, SortOrder = 3 },

        // COMBO-DON-TU: 3x BAG-70X50, 3x BAG-80X60, 1x PUMP-HAND
        new ComboItem { ComboSku = "COMBO-DON-TU", ComponentSku = "BAG-70X50", Quantity = 3, SortOrder = 1 },
        new ComboItem { ComboSku = "COMBO-DON-TU", ComponentSku = "BAG-80X60", Quantity = 3, SortOrder = 2 },
        new ComboItem { ComboSku = "COMBO-DON-TU", ComponentSku = "PUMP-HAND", Quantity = 1, SortOrder = 3 },

        // COMBO-CHAN-GA: 2x BAG-80X60, 3x BAG-100X80, 1x PUMP-ELECTRIC
        new ComboItem { ComboSku = "COMBO-CHAN-GA", ComponentSku = "BAG-80X60", Quantity = 2, SortOrder = 1 },
        new ComboItem { ComboSku = "COMBO-CHAN-GA", ComponentSku = "BAG-100X80", Quantity = 3, SortOrder = 2 },
        new ComboItem { ComboSku = "COMBO-CHAN-GA", ComponentSku = "PUMP-ELECTRIC", Quantity = 1, SortOrder = 3 },

        // COMBO-GIA-DINH: 2x BAG-60X40, 2x BAG-70X50, 2x BAG-80X60, 2x BAG-100X80, 1x PUMP-ELECTRIC
        new ComboItem { ComboSku = "COMBO-GIA-DINH", ComponentSku = "BAG-60X40", Quantity = 2, SortOrder = 1 },
        new ComboItem { ComboSku = "COMBO-GIA-DINH", ComponentSku = "BAG-70X50", Quantity = 2, SortOrder = 2 },
        new ComboItem { ComboSku = "COMBO-GIA-DINH", ComponentSku = "BAG-80X60", Quantity = 2, SortOrder = 3 },
        new ComboItem { ComboSku = "COMBO-GIA-DINH", ComponentSku = "BAG-100X80", Quantity = 2, SortOrder = 4 },
        new ComboItem { ComboSku = "COMBO-GIA-DINH", ComponentSku = "PUMP-ELECTRIC", Quantity = 1, SortOrder = 5 },

        // COMBO-CHUYEN-NHA: 2x BAG-60X40, 3x BAG-70X50, 2x BAG-80X60, 1x PUMP-ELECTRIC, 1x PUMP-HAND
        new ComboItem { ComboSku = "COMBO-CHUYEN-NHA", ComponentSku = "BAG-60X40", Quantity = 2, SortOrder = 1 },
        new ComboItem { ComboSku = "COMBO-CHUYEN-NHA", ComponentSku = "BAG-70X50", Quantity = 3, SortOrder = 2 },
        new ComboItem { ComboSku = "COMBO-CHUYEN-NHA", ComponentSku = "BAG-80X60", Quantity = 2, SortOrder = 3 },
        new ComboItem { ComboSku = "COMBO-CHUYEN-NHA", ComponentSku = "PUMP-ELECTRIC", Quantity = 1, SortOrder = 4 },
        new ComboItem { ComboSku = "COMBO-CHUYEN-NHA", ComponentSku = "PUMP-HAND", Quantity = 1, SortOrder = 5 }
    ];

    private sealed record SeedImageDefinition(
        Guid Id,
        string ProductSku,
        string ImageUrl,
        string AltText,
        int SortOrder,
        bool IsPrimary);
}
