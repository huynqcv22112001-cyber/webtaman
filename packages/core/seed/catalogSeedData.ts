import type { NewComboItemRow, NewProductRow } from '../src/db/schema.ts';
import { DEFAULT_SUITABLE_ITEMS_BY_SKU, SEED_TIMESTAMP_UTC } from './storefrontDefaults.ts';

export const SEED_INIT_REFERENCE_CODE = 'SEED-INIT';
export const SEED_INIT_NOTE = 'Khởi tạo tồn kho ban đầu từ CatalogSeeder';
export const SEED_INIT_CREATED_BY = 'system:seed';

export interface SeedImageDefinition {
  id: string;
  productSku: string;
  imageUrl: string;
  altText: string;
  sortOrder: number;
  isPrimary: boolean;
}

export function buildSeedProducts(): NewProductRow[] {
  return [
    // 6 single bags
    {
      id: '10000000-0000-0000-0000-000000000001',
      sku: 'BAG-60X40',
      slug: 'tui-hut-chan-khong-60x40',
      name: 'Túi hút chân không 60×40 cm',
      type: 'SingleBag',
      usageNeedsJson: JSON.stringify(['travel', 'wardrobe']),
      dimensionsLabel: '60×40 cm',
      shortDescription:
        'Cỡ nhỏ gọn cho áo phông, đồ lót, khăn và quần áo gấp gọn mang theo vali.',
      description:
        'Túi hút chân không Tâm An cỡ 60×40 cm làm từ màng PA+PE dẻo dai, khóa kéo kép kín khí và van một chiều chống hồi hơi. Phù hợp phân loại áo phông, đồ trẻ em, khăn tắm hoặc quần áo mặc hàng ngày khi đi du lịch ngắn ngày.',
      usageGuide:
        'Gấp gọn quần áo khô sạch, đặt cách miệng túi 4–5 cm, miết kín khóa kéo kép bằng thanh trượt rồi hút khí qua van một chiều và vặn nắp bảo vệ.',
      warrantyInfo: 'Đổi mới trong 7 ngày nếu lỗi van hoặc rách đường hàn từ nhà sản xuất.',
      suitableItemsJson: JSON.stringify(DEFAULT_SUITABLE_ITEMS_BY_SKU['BAG-60X40']),
      detailTabsJson: '[]',
      priceVnd: 19_000,
      isSamplePrice: true,
      saleStatus: 'Available',
      stockQuantity: 120,
      lowStockThreshold: 20,
      displayOrder: 101,
      createdAtUtc: SEED_TIMESTAMP_UTC,
      updatedAtUtc: SEED_TIMESTAMP_UTC,
    },
    {
      id: '10000000-0000-0000-0000-000000000002',
      sku: 'BAG-70X50',
      slug: 'tui-hut-chan-khong-70x50',
      name: 'Túi hút chân không 70×50 cm',
      type: 'SingleBag',
      usageNeedsJson: JSON.stringify(['travel', 'wardrobe']),
      dimensionsLabel: '70×50 cm',
      shortDescription:
        'Cỡ phổ thông vừa vali xách tay và ngăn tủ, chứa gọn áo sơ mi, quần dài, áo len mỏng.',
      description:
        'Túi hút chân không 70×50 cm là cỡ bán chạy nhất cho nhu cầu sắp xếp vali du lịch và dọn tủ cá nhân. Giảm tới 70% thể tích đồ vải, chống ẩm mốc và côn trùng khi cất giữ dài ngày.',
      usageGuide:
        'Không nhồi quá vạch giới hạn miệng túi; miết thanh khóa kéo 2 lượt từ đầu này sang đầu kia trước khi hút chân không.',
      warrantyInfo: 'Đổi mới trong 7 ngày nếu lỗi van hoặc rách đường hàn từ nhà sản xuất.',
      suitableItemsJson: JSON.stringify(DEFAULT_SUITABLE_ITEMS_BY_SKU['BAG-70X50']),
      detailTabsJson: '[]',
      priceVnd: 24_400,
      isSamplePrice: true,
      saleStatus: 'Available',
      stockQuantity: 150,
      lowStockThreshold: 20,
      displayOrder: 102,
      createdAtUtc: SEED_TIMESTAMP_UTC,
      updatedAtUtc: SEED_TIMESTAMP_UTC,
    },
    {
      id: '10000000-0000-0000-0000-000000000003',
      sku: 'BAG-80X60',
      slug: 'tui-hut-chan-khong-80x60',
      name: 'Túi hút chân không 80×60 cm',
      type: 'SingleBag',
      usageNeedsJson: JSON.stringify(['wardrobe', 'bedding']),
      dimensionsLabel: '80×60 cm',
      shortDescription:
        'Cỡ trung rộng rãi để cất áo khoác mùa đông, bộ ga gối và chăn mỏng.',
      description:
        'Túi hút chân không 80×60 cm thích hợp cho áo phao, áo dạ, ruột gối đơn hoặc chăn thu đông mỏng. Giúp khoang tủ gọn gàng, sạch bụi và tiết kiệm diện tích đáng kể.',
      usageGuide:
        'Gấp phẳng áo khoác hoặc chăn mỏng, đảm bảo nút/khóa kim loại quay vào trong để tránh cọ xước màng túi, sau đó miết khóa kéo kép và hút khí.',
      warrantyInfo: 'Đổi mới trong 7 ngày nếu lỗi van hoặc rách đường hàn từ nhà sản xuất.',
      suitableItemsJson: JSON.stringify(DEFAULT_SUITABLE_ITEMS_BY_SKU['BAG-80X60']),
      detailTabsJson: '[]',
      priceVnd: 32_000,
      isSamplePrice: true,
      saleStatus: 'Available',
      stockQuantity: 90,
      lowStockThreshold: 15,
      displayOrder: 103,
      createdAtUtc: SEED_TIMESTAMP_UTC,
      updatedAtUtc: SEED_TIMESTAMP_UTC,
    },
    {
      id: '10000000-0000-0000-0000-000000000004',
      sku: 'BAG-100X80',
      slug: 'tui-hut-chan-khong-100x80',
      name: 'Túi hút chân không 100×80 cm',
      type: 'SingleBag',
      usageNeedsJson: JSON.stringify(['bedding', 'wardrobe']),
      dimensionsLabel: '100×80 cm',
      shortDescription:
        'Cỡ lớn chuyên cất chăn bông mùa đông, ruột gối đôi và đồ vải cồng kềnh.',
      description:
        'Túi hút chân không 100×80 cm chứa vừa chăn bông 1,8×2 m hoặc 2–3 ruột gối cùng bộ ga trải giường. Khuyên dùng kèm bơm điện để rút khí nhanh và đều.',
      usageGuide:
        'Phơi khô hoàn toàn chăn ga trước khi cho vào túi; không tháo miếng đệm cao su màu hồng/trắng trong van khi hút khí.',
      warrantyInfo: 'Đổi mới trong 7 ngày nếu lỗi van hoặc rách đường hàn từ nhà sản xuất.',
      suitableItemsJson: JSON.stringify(DEFAULT_SUITABLE_ITEMS_BY_SKU['BAG-100X80']),
      detailTabsJson: '[]',
      priceVnd: 42_000,
      isSamplePrice: true,
      saleStatus: 'Available',
      stockQuantity: 60,
      lowStockThreshold: 15,
      displayOrder: 104,
      createdAtUtc: SEED_TIMESTAMP_UTC,
      updatedAtUtc: SEED_TIMESTAMP_UTC,
    },
    {
      id: '10000000-0000-0000-0000-000000000005',
      sku: 'BAG-100X120',
      slug: 'tui-hut-chan-khong-100x120',
      name: 'Túi hút chân không 100×120 cm',
      type: 'SingleBag',
      usageNeedsJson: JSON.stringify(['bedding']),
      dimensionsLabel: '100×120 cm',
      shortDescription:
        'Cỡ đại cho chăn bông dày khổ lớn hoặc nhiều ruột gối cùng lúc. Hiện đang chờ duyệt giá bán.',
      description:
        'Túi hút chân không cỡ đại 100×120 cm dành cho chăn bông dày đại hàn, topper mỏng hoặc nhiều bộ chăn ga gia đình. Sản phẩm đang chờ cập nhật giá chính thức trước khi mở bán.',
      usageGuide:
        'Nên sử dụng bơm điện để hút khí nhanh; đặt túi nơi khô ráo, tránh vật sắc nhọn trong hộc tủ.',
      warrantyInfo: 'Đổi mới trong 7 ngày nếu lỗi van hoặc rách đường hàn từ nhà sản xuất.',
      suitableItemsJson: JSON.stringify(DEFAULT_SUITABLE_ITEMS_BY_SKU['BAG-100X120']),
      detailTabsJson: '[]',
      priceVnd: null,
      isSamplePrice: true,
      saleStatus: 'PendingPrice',
      stockQuantity: 25,
      lowStockThreshold: 10,
      displayOrder: 105,
      createdAtUtc: SEED_TIMESTAMP_UTC,
      updatedAtUtc: SEED_TIMESTAMP_UTC,
    },
    {
      id: '10000000-0000-0000-0000-000000000006',
      sku: 'BAG-HANGING',
      slug: 'tui-hut-chan-khong-dang-treo',
      name: 'Túi dạng treo',
      type: 'SingleBag',
      usageNeedsJson: JSON.stringify(['wardrobe']),
      dimensionsLabel: 'Có móc treo',
      shortDescription:
        'Túi hút chân không có móc treo · Mẫu dự kiến cho áo khoác dài, vest và đầm.',
      description:
        'Túi hút chân không dạng treo tích hợp móc xoay tiện lợi, giúp bảo quản áo khoác dáng dài, áo vest, áo dạ và váy liền trong tủ treo mà vẫn tiết kiệm diện tích và chống bụi ẩm.',
      usageGuide:
        'Móc quần áo vào thanh treo bên trong túi, kéo kín khóa zip kép hai lượt rồi hút khí qua van một chiều.',
      warrantyInfo: 'Đổi mới trong 7 ngày nếu lỗi van hoặc rách đường hàn từ nhà sản xuất.',
      suitableItemsJson: '[]',
      detailTabsJson: '[]',
      priceVnd: null,
      isSamplePrice: true,
      saleStatus: 'PendingPrice',
      stockQuantity: 0,
      lowStockThreshold: 10,
      displayOrder: 106,
      createdAtUtc: SEED_TIMESTAMP_UTC,
      updatedAtUtc: SEED_TIMESTAMP_UTC,
    },

    // 3 non-pump accessories (displayOrder 198, 199, 203 surrounding pumps 201, 202)
    {
      id: '20000000-0000-0000-0000-000000000003',
      sku: 'ACC-HUT-AM',
      slug: 'tui-hut-am-chong-moc',
      name: 'Túi hút ẩm',
      type: 'Accessory',
      usageNeedsJson: JSON.stringify(['bedding', 'wardrobe', 'travel']),
      dimensionsLabel: 'Gói phụ kiện',
      shortDescription: 'Túi hút ẩm chống mốc đặt kèm trong tủ đồ và túi hút chân không.',
      description:
        'Túi hút ẩm giúp kiểm soát độ ẩm trong tủ quần áo, hộp đồ mùa đông và không gian cất giữ chăn ga lâu ngày.',
      usageGuide:
        'Đặt túi hút ẩm tại góc tủ hoặc hộp chứa đồ khô ráo, thay mới khi hạt hút ẩm đã no nước.',
      warrantyInfo: 'Hỗ trợ đổi mới nếu bao bì rách hoặc ẩm mốc khi nhận hàng.',
      suitableItemsJson: '[]',
      detailTabsJson: '[]',
      priceVnd: null,
      isSamplePrice: true,
      saleStatus: 'PendingPrice',
      stockQuantity: 0,
      lowStockThreshold: 10,
      displayOrder: 198,
      createdAtUtc: SEED_TIMESTAMP_UTC,
      updatedAtUtc: SEED_TIMESTAMP_UTC,
    },
    {
      id: '20000000-0000-0000-0000-000000000004',
      sku: 'ACC-TUI-THOM',
      slug: 'tui-thom-quan-ao',
      name: 'Túi thơm',
      type: 'Accessory',
      usageNeedsJson: JSON.stringify(['bedding', 'wardrobe', 'travel']),
      dimensionsLabel: 'Gói phụ kiện',
      shortDescription:
        'Túi thơm oải hương giữ hương thơm dịu nhẹ cho quần áo và chăn ga.',
      description:
        'Túi thơm tỏa hương dịu nhẹ giúp đồ vải, chăn ga và tủ quần áo luôn thơm thoáng khi mở ra sử dụng lại sau nhiều tháng cất giữ.',
      usageGuide:
        'Đặt túi thơm cạnh đồ vải hoặc treo trong khoang tủ quần áo, tránh tiếp xúc trực tiếp với nước.',
      warrantyInfo: 'Hỗ trợ đổi mới nếu sản phẩm lỗi bao bì khi nhận hàng.',
      suitableItemsJson: '[]',
      detailTabsJson: '[]',
      priceVnd: null,
      isSamplePrice: true,
      saleStatus: 'PendingPrice',
      stockQuantity: 0,
      lowStockThreshold: 10,
      displayOrder: 199,
      createdAtUtc: SEED_TIMESTAMP_UTC,
      updatedAtUtc: SEED_TIMESTAMP_UTC,
    },
    {
      id: '20000000-0000-0000-0000-000000000005',
      sku: 'ACC-STICKER',
      slug: 'sticker-dan-tui-phan-loai',
      name: 'Sticker dán túi',
      type: 'Accessory',
      usageNeedsJson: JSON.stringify(['bedding', 'wardrobe', 'travel']),
      dimensionsLabel: 'Bộ nhãn dán',
      shortDescription: 'Sticker dán túi phân loại chăn ga gối và quần áo theo mùa.',
      description:
        'Bộ sticker dán mặt ngoài túi hút chân không giúp ghi chú rõ đồ bên trong (đồ đông, đồ trẻ em, chăn ga...) để tìm nhanh mà không cần mở từng túi.',
      usageGuide:
        'Lau sạch bụi bề mặt túi trước khi dán sticker và ghi chú bằng bút lông dầu hoặc bút bi.',
      warrantyInfo: 'Hỗ trợ đổi mới nếu bộ nhãn bị rách hoặc mất keo khi nhận hàng.',
      suitableItemsJson: '[]',
      detailTabsJson: '[]',
      priceVnd: null,
      isSamplePrice: true,
      saleStatus: 'PendingPrice',
      stockQuantity: 0,
      lowStockThreshold: 10,
      displayOrder: 203,
      createdAtUtc: SEED_TIMESTAMP_UTC,
      updatedAtUtc: SEED_TIMESTAMP_UTC,
    },

    // 2 pumps
    {
      id: '20000000-0000-0000-0000-000000000001',
      sku: 'PUMP-HAND',
      slug: 'bom-tay-hut-chan-khong',
      name: 'Bơm tay hút chân không',
      type: 'Pump',
      usageNeedsJson: JSON.stringify(['travel', 'wardrobe', 'bedding']),
      dimensionsLabel: '24×5 cm',
      shortDescription:
        'Bơm kéo tay gọn nhẹ, không cần nguồn điện, tiện mang theo vali. Tặng 0 đồng khi mua từ 6 túi lẻ.',
      description:
        'Bơm tay hút chân không đầu ren xoáy tương thích chuẩn van túi Tâm An. Trọng lượng nhẹ, không phụ thuộc ổ điện nên rất thuận tiện cho các chuyến du lịch, công tác hoặc đóng gói số lượng túi ít.',
      usageGuide:
        'Mở nắp van túi, giữ nguyên gioăng cao su bên trong, đặt khớp đầu bơm lên van và kéo đẩy đều tay đến khi túi xẹp gọn, sau đó đậy chặt nắp van.',
      warrantyInfo: 'Đổi mới trong 7 ngày nếu sản phẩm nứt vỡ hoặc hở ren khi nhận hàng.',
      suitableItemsJson: '[]',
      detailTabsJson: '[]',
      priceVnd: 29_000,
      isSamplePrice: true,
      saleStatus: 'Available',
      stockQuantity: 80,
      lowStockThreshold: 15,
      displayOrder: 201,
      createdAtUtc: SEED_TIMESTAMP_UTC,
      updatedAtUtc: SEED_TIMESTAMP_UTC,
    },
    {
      id: '20000000-0000-0000-0000-000000000002',
      sku: 'PUMP-ELECTRIC',
      slug: 'bom-dien-hut-chan-khong',
      name: 'Bơm điện hút chân không',
      type: 'Pump',
      usageNeedsJson: JSON.stringify(['bedding', 'wardrobe']),
      dimensionsLabel: '55 W · 220V',
      shortDescription:
        'Bơm điện lực hút khỏe, rút khí nhanh chỉ trong vài chục giây — lý tưởng khi cất nhiều chăn ga và tủ quần áo.',
      description:
        'Bơm điện hút chân không Tâm An công suất 55 W, đầu hút vừa khít van túi giúp rút sạch không khí nhanh chóng mà không tốn sức. Phù hợp gia đình dọn tủ chuyển mùa hoặc đóng gói túi cỡ lớn 80×60 và 100×80 cm.',
      usageGuide:
        'Cắm điện 220V, áp đầu hút khít vào van túi và bật công tắc. Sau khi hút liên tục 3–5 phút nên cho máy nghỉ 1 phút để bền động cơ.',
      warrantyInfo: 'Bảo hành 6 tháng đổi mới đối với lỗi kỹ thuật động cơ từ nhà sản xuất.',
      suitableItemsJson: '[]',
      detailTabsJson: '[]',
      priceVnd: 125_000,
      isSamplePrice: true,
      saleStatus: 'Available',
      stockQuantity: 35,
      lowStockThreshold: 10,
      displayOrder: 202,
      createdAtUtc: SEED_TIMESTAMP_UTC,
      updatedAtUtc: SEED_TIMESTAMP_UTC,
    },

    // 5 combos
    {
      id: '30000000-0000-0000-0000-000000000001',
      sku: 'COMBO-DU-LICH',
      slug: 'combo-du-lich-gon-nhe',
      name: 'Combo Du Lịch Gọn Nhẹ',
      type: 'Combo',
      usageNeedsJson: JSON.stringify(['travel']),
      dimensionsLabel: '5 túi + 1 bơm tay',
      shortDescription:
        'Gói chuẩn cho chuyến đi 3–7 ngày: 3 túi 60×40 cm, 2 túi 70×50 cm và 1 bơm tay gọn nhẹ mang theo vali.',
      description:
        'Combo Du Lịch Gọn Nhẹ được phối sẵn 5 túi cỡ vừa vali xách tay và ký gửi cùng 1 bơm tay không cần điện, giúp bạn tăng thêm chỗ trống cho quà lưu niệm và tách riêng đồ sạch — đồ mặc rồi trong suốt hành trình.',
      usageGuide:
        'Dùng túi 60×40 cm cho áo phông và đồ nhỏ, túi 70×50 cm cho quần dài hoặc áo khoác nhẹ; hút bằng bơm tay đi kèm trước khi đóng vali.',
      warrantyInfo: 'Đổi mới trong 7 ngày đối với túi lỗi van/đường hàn hoặc bơm lỗi kỹ thuật.',
      suitableItemsJson: '[]',
      detailTabsJson: '[]',
      priceVnd: 119_000,
      isSamplePrice: true,
      saleStatus: 'Available',
      stockQuantity: 0,
      lowStockThreshold: 5,
      displayOrder: 1,
      createdAtUtc: SEED_TIMESTAMP_UTC,
      updatedAtUtc: SEED_TIMESTAMP_UTC,
    },
    {
      id: '30000000-0000-0000-0000-000000000002',
      sku: 'COMBO-DON-TU',
      slug: 'combo-don-tu-quan-ao',
      name: 'Combo Dọn Tủ Quần Áo',
      type: 'Combo',
      usageNeedsJson: JSON.stringify(['wardrobe']),
      dimensionsLabel: '6 túi + 1 bơm tay',
      shortDescription:
        'Thu gọn đồ trái mùa trong tủ cá nhân: 3 túi 70×50 cm, 3 túi 80×60 cm và 1 bơm tay.',
      description:
        'Combo Dọn Tủ Quần Áo kết hợp hai cỡ túi linh hoạt cho tủ đồ cá nhân hoặc phòng trọ: 3 túi 70×50 cm đựng áo len, quần dài và 3 túi 80×60 cm đựng áo khoác dày, kèm sẵn 1 bơm tay tiện dụng.',
      usageGuide:
        'Phân loại quần áo theo nhóm mặc cùng mùa, phơi khô rồi xếp phẳng vào từng túi trước khi hút khí để cất lên kệ trên cùng của tủ.',
      warrantyInfo: 'Đổi mới trong 7 ngày đối với túi lỗi van/đường hàn hoặc bơm lỗi kỹ thuật.',
      suitableItemsJson: '[]',
      detailTabsJson: '[]',
      priceVnd: 169_000,
      isSamplePrice: true,
      saleStatus: 'Available',
      stockQuantity: 0,
      lowStockThreshold: 5,
      displayOrder: 2,
      createdAtUtc: SEED_TIMESTAMP_UTC,
      updatedAtUtc: SEED_TIMESTAMP_UTC,
    },
    {
      id: '30000000-0000-0000-0000-000000000003',
      sku: 'COMBO-CHAN-GA',
      slug: 'combo-cat-chan-ga-chuyen-mua',
      name: 'Combo Cất Chăn Ga Chuyển Mùa',
      type: 'Combo',
      usageNeedsJson: JSON.stringify(['bedding']),
      dimensionsLabel: '5 túi cỡ lớn + 1 bơm điện',
      shortDescription:
        'Giải phóng khoang tủ trên cho chăn bông và ga gối: 2 túi 80×60 cm, 3 túi 100×80 cm kèm 1 bơm điện hút nhanh.',
      description:
        'Combo Cất Chăn Ga Chuyển Mùa dành riêng cho đồ vải cồng kềnh như chăn bông, ruột gối và bộ ga phủ. Bơm điện 55 W đi kèm giúp hút xẹp cả 5 túi cỡ lớn chỉ trong vài phút.',
      usageGuide:
        'Dùng túi 100×80 cm cho chăn bông dày và túi 80×60 cm cho vỏ ga, ruột gối; hút bằng bơm điện đi kèm và bảo quản nơi khô thoáng.',
      warrantyInfo: 'Đổi mới túi trong 7 ngày; bảo hành bơm điện 6 tháng cho lỗi động cơ.',
      suitableItemsJson: '[]',
      detailTabsJson: '[]',
      priceVnd: 269_000,
      isSamplePrice: true,
      saleStatus: 'Available',
      stockQuantity: 0,
      lowStockThreshold: 5,
      displayOrder: 3,
      createdAtUtc: SEED_TIMESTAMP_UTC,
      updatedAtUtc: SEED_TIMESTAMP_UTC,
    },
    {
      id: '30000000-0000-0000-0000-000000000004',
      sku: 'COMBO-GIA-DINH',
      slug: 'combo-gia-dinh-toan-dien',
      name: 'Combo Gia Đình Toàn Diện',
      type: 'Combo',
      usageNeedsJson: JSON.stringify(['bedding', 'wardrobe']),
      dimensionsLabel: '8 túi đa cỡ + 1 bơm điện',
      shortDescription:
        'Đủ 4 cỡ túi cho cả gia đình 3–4 người dọn nhà cuối mùa, kèm 1 bơm điện rút khí nhanh.',
      description:
        'Combo Gia Đình Toàn Diện gồm 8 túi trải đủ 4 cỡ (60×40, 70×50, 80×60, 100×80 cm — mỗi cỡ 2 túi) cùng 1 bơm điện, đáp ứng trọn gói từ đồ trẻ em, áo khoác đến chăn bông lớn của cả nhà.',
      usageGuide:
        'Sắp xếp đồ nhỏ vào cỡ 60×40 và 70×50 cm, áo khoác và chăn ga vào cỡ 80×60 và 100×80 cm; hút lần lượt bằng bơm điện và nghỉ 1 phút sau mỗi 3–5 phút chạy.',
      warrantyInfo: 'Đổi mới túi trong 7 ngày; bảo hành bơm điện 6 tháng cho lỗi động cơ.',
      suitableItemsJson: '[]',
      detailTabsJson: '[]',
      priceVnd: 329_000,
      isSamplePrice: true,
      saleStatus: 'Available',
      stockQuantity: 0,
      lowStockThreshold: 5,
      displayOrder: 4,
      createdAtUtc: SEED_TIMESTAMP_UTC,
      updatedAtUtc: SEED_TIMESTAMP_UTC,
    },
    {
      id: '30000000-0000-0000-0000-000000000005',
      sku: 'COMBO-CHUYEN-NHA',
      slug: 'combo-chuyen-nha-du-hoc',
      name: 'Combo Chuyển Nhà & Du Học',
      type: 'Combo',
      usageNeedsJson: JSON.stringify(['travel', 'wardrobe', 'bedding']),
      dimensionsLabel: '7 túi đa cỡ + 1 bơm điện + 1 bơm tay',
      shortDescription:
        'Tối ưu hành lý ký gửi và thùng đồ chuyển trọ: 7 túi đa cỡ, 1 bơm điện đóng tại nhà và 1 bơm tay mang theo.',
      description:
        'Combo Chuyển Nhà & Du Học gồm 2 túi 60×40 cm, 3 túi 70×50 cm, 2 túi 80×60 cm cùng cả bơm điện (đóng gói nhanh ở nhà) và bơm tay dự phòng (mang theo hành lý khi di chuyển).',
      usageGuide:
        'Đóng gói nhanh tại nhà bằng bơm điện trước ngày khởi hành, mang theo bơm tay gọn nhẹ trong vali để đóng lại túi ở nơi đến.',
      warrantyInfo:
        'Đổi mới túi và bơm tay trong 7 ngày; bảo hành bơm điện 6 tháng cho lỗi động cơ.',
      suitableItemsJson: '[]',
      detailTabsJson: '[]',
      priceVnd: 319_000,
      isSamplePrice: true,
      saleStatus: 'Available',
      stockQuantity: 0,
      lowStockThreshold: 5,
      displayOrder: 5,
      createdAtUtc: SEED_TIMESTAMP_UTC,
      updatedAtUtc: SEED_TIMESTAMP_UTC,
    },
  ];
}

export function buildSeedImages(): SeedImageDefinition[] {
  return [
    // Combos
    {
      id: '40000000-0000-0000-0000-000000000001',
      productSku: 'COMBO-DU-LICH',
      imageUrl: '/images/products/combo-du-lich-gon-nhe.jpg',
      altText: 'Combo Du Lịch Gọn Nhẹ gồm 3 túi 60×40 cm, 2 túi 70×50 cm và 1 bơm tay',
      sortOrder: 1,
      isPrimary: true,
    },
    {
      id: '40000000-0000-0000-0000-000000000002',
      productSku: 'COMBO-DU-LICH',
      imageUrl: '/images/products/combo-du-lich-gon-nhe-chi-tiet.jpg',
      altText: 'Thành phần bên trong Combo Du Lịch Gọn Nhẹ xếp gọn trong vali',
      sortOrder: 2,
      isPrimary: false,
    },
    {
      id: '40000000-0000-0000-0000-000000000003',
      productSku: 'COMBO-DON-TU',
      imageUrl: '/images/products/combo-don-tu-quan-ao.jpg',
      altText: 'Combo Dọn Tủ Quần Áo gồm 6 túi hút chân không và 1 bơm tay',
      sortOrder: 1,
      isPrimary: true,
    },
    {
      id: '40000000-0000-0000-0000-000000000004',
      productSku: 'COMBO-CHAN-GA',
      imageUrl: '/images/products/combo-cat-chan-ga-chuyen-mua.jpg',
      altText: 'Combo Cất Chăn Ga Chuyển Mùa gồm 5 túi cỡ lớn và 1 bơm điện',
      sortOrder: 1,
      isPrimary: true,
    },
    {
      id: '40000000-0000-0000-0000-000000000005',
      productSku: 'COMBO-GIA-DINH',
      imageUrl: '/images/products/combo-gia-dinh-toan-dien.jpg',
      altText: 'Combo Gia Đình Toàn Diện gồm 8 túi đa cỡ và 1 bơm điện',
      sortOrder: 1,
      isPrimary: true,
    },
    {
      id: '40000000-0000-0000-0000-000000000006',
      productSku: 'COMBO-CHUYEN-NHA',
      imageUrl: '/images/products/combo-chuyen-nha-du-hoc.jpg',
      altText: 'Combo Chuyển Nhà & Du Học gồm 7 túi đa cỡ, 1 bơm điện và 1 bơm tay',
      sortOrder: 1,
      isPrimary: true,
    },

    // Single bags
    {
      id: '40000000-0000-0000-0000-000000000007',
      productSku: 'BAG-60X40',
      imageUrl: '/images/products/tui-hut-chan-khong-60x40.jpg',
      altText: 'Túi hút chân không Tâm An cỡ 60×40 cm',
      sortOrder: 1,
      isPrimary: true,
    },
    {
      id: '40000000-0000-0000-0000-000000000008',
      productSku: 'BAG-70X50',
      imageUrl: '/images/products/tui-hut-chan-khong-70x50.jpg',
      altText: 'Túi hút chân không Tâm An cỡ 70×50 cm',
      sortOrder: 1,
      isPrimary: true,
    },
    {
      id: '40000000-0000-0000-0000-000000000009',
      productSku: 'BAG-80X60',
      imageUrl: '/images/products/tui-hut-chan-khong-80x60.jpg',
      altText: 'Túi hút chân không Tâm An cỡ 80×60 cm',
      sortOrder: 1,
      isPrimary: true,
    },
    {
      id: '40000000-0000-0000-0000-000000000010',
      productSku: 'BAG-100X80',
      imageUrl: '/images/products/tui-hut-chan-khong-100x80.jpg',
      altText: 'Túi hút chân không Tâm An cỡ 100×80 cm',
      sortOrder: 1,
      isPrimary: true,
    },
    {
      id: '40000000-0000-0000-0000-000000000011',
      productSku: 'BAG-100X120',
      imageUrl: '/images/products/tui-hut-chan-khong-100x120.jpg',
      altText: 'Túi hút chân không Tâm An cỡ đại 100×120 cm',
      sortOrder: 1,
      isPrimary: true,
    },

    // Pumps & additional bags/accessories
    {
      id: '40000000-0000-0000-0000-000000000012',
      productSku: 'PUMP-HAND',
      imageUrl: '/images/products/bom-tay-hut-chan-khong.jpg',
      altText: 'Bơm tay hút chân không Tâm An gọn nhẹ',
      sortOrder: 1,
      isPrimary: true,
    },
    {
      id: '40000000-0000-0000-0000-000000000013',
      productSku: 'PUMP-ELECTRIC',
      imageUrl: '/images/products/bom-dien-hut-chan-khong.jpg',
      altText: 'Bơm điện hút chân không Tâm An công suất 55 W',
      sortOrder: 1,
      isPrimary: true,
    },
    {
      id: '40000000-0000-0000-0000-000000000014',
      productSku: 'BAG-HANGING',
      imageUrl: '/images/home/bag-hanging.webp',
      altText: 'Túi hút chân không dạng treo có móc treo áo khoác dài',
      sortOrder: 1,
      isPrimary: true,
    },
    {
      id: '40000000-0000-0000-0000-000000000015',
      productSku: 'ACC-HUT-AM',
      imageUrl: '/images/home/acc-desiccant.webp',
      altText: 'Túi hút ẩm chống mốc đặt kèm trong tủ đồ và túi hút chân không',
      sortOrder: 1,
      isPrimary: true,
    },
    {
      id: '40000000-0000-0000-0000-000000000016',
      productSku: 'ACC-TUI-THOM',
      imageUrl: '/images/home/acc-scent-sachet.webp',
      altText: 'Túi thơm oải hương giữ hương thơm dịu nhẹ cho quần áo và chăn ga',
      sortOrder: 1,
      isPrimary: true,
    },
    {
      id: '40000000-0000-0000-0000-000000000017',
      productSku: 'ACC-STICKER',
      imageUrl: '/images/home/acc-sticker.svg',
      altText: 'Sticker dán túi phân loại chăn ga gối và quần áo theo mùa',
      sortOrder: 1,
      isPrimary: true,
    },
  ];
}

export function buildSeedComboItems(): NewComboItemRow[] {
  return [
    // COMBO-DU-LICH: 3x BAG-60X40, 2x BAG-70X50, 1x PUMP-HAND
    { comboSku: 'COMBO-DU-LICH', componentSku: 'BAG-60X40', quantity: 3, sortOrder: 1 },
    { comboSku: 'COMBO-DU-LICH', componentSku: 'BAG-70X50', quantity: 2, sortOrder: 2 },
    { comboSku: 'COMBO-DU-LICH', componentSku: 'PUMP-HAND', quantity: 1, sortOrder: 3 },

    // COMBO-DON-TU: 3x BAG-70X50, 3x BAG-80X60, 1x PUMP-HAND
    { comboSku: 'COMBO-DON-TU', componentSku: 'BAG-70X50', quantity: 3, sortOrder: 1 },
    { comboSku: 'COMBO-DON-TU', componentSku: 'BAG-80X60', quantity: 3, sortOrder: 2 },
    { comboSku: 'COMBO-DON-TU', componentSku: 'PUMP-HAND', quantity: 1, sortOrder: 3 },

    // COMBO-CHAN-GA: 2x BAG-80X60, 3x BAG-100X80, 1x PUMP-ELECTRIC
    { comboSku: 'COMBO-CHAN-GA', componentSku: 'BAG-80X60', quantity: 2, sortOrder: 1 },
    { comboSku: 'COMBO-CHAN-GA', componentSku: 'BAG-100X80', quantity: 3, sortOrder: 2 },
    { comboSku: 'COMBO-CHAN-GA', componentSku: 'PUMP-ELECTRIC', quantity: 1, sortOrder: 3 },

    // COMBO-GIA-DINH: 2x BAG-60X40, 2x BAG-70X50, 2x BAG-80X60, 2x BAG-100X80, 1x PUMP-ELECTRIC
    { comboSku: 'COMBO-GIA-DINH', componentSku: 'BAG-60X40', quantity: 2, sortOrder: 1 },
    { comboSku: 'COMBO-GIA-DINH', componentSku: 'BAG-70X50', quantity: 2, sortOrder: 2 },
    { comboSku: 'COMBO-GIA-DINH', componentSku: 'BAG-80X60', quantity: 2, sortOrder: 3 },
    { comboSku: 'COMBO-GIA-DINH', componentSku: 'BAG-100X80', quantity: 2, sortOrder: 4 },
    { comboSku: 'COMBO-GIA-DINH', componentSku: 'PUMP-ELECTRIC', quantity: 1, sortOrder: 5 },

    // COMBO-CHUYEN-NHA: 2x BAG-60X40, 3x BAG-70X50, 2x BAG-80X60, 1x PUMP-ELECTRIC, 1x PUMP-HAND
    { comboSku: 'COMBO-CHUYEN-NHA', componentSku: 'BAG-60X40', quantity: 2, sortOrder: 1 },
    { comboSku: 'COMBO-CHUYEN-NHA', componentSku: 'BAG-70X50', quantity: 3, sortOrder: 2 },
    { comboSku: 'COMBO-CHUYEN-NHA', componentSku: 'BAG-80X60', quantity: 2, sortOrder: 3 },
    { comboSku: 'COMBO-CHUYEN-NHA', componentSku: 'PUMP-ELECTRIC', quantity: 1, sortOrder: 4 },
    { comboSku: 'COMBO-CHUYEN-NHA', componentSku: 'PUMP-HAND', quantity: 1, sortOrder: 5 },
  ];
}
