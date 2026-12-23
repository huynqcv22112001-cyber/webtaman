import type { ProductReviewStatus } from '../src/contracts/enums.ts';

export interface SeedProductReviewDefinition {
  id: string;
  productSku: string;
  reviewerName: string;
  rating: number;
  variantLabel: string | null;
  comment: string;
  images: string[];
  isVerifiedPurchase: boolean;
  helpfulCount: number;
  status: ProductReviewStatus;
  shopReply: string | null;
  shopRepliedAtUtc: string | null;
  createdAtUtc: string;
}

/**
 * Default baseline sold count offsets by SKU (represents historical sales before/outside web orders).
 * Admin can adjust these freely in ProductEditorDrawer.
 */
export const DEFAULT_SOLD_COUNT_OFFSETS_BY_SKU: Readonly<Record<string, number>> = {
  'COMBO-DU-LICH': 428,
  'COMBO-DON-TU': 615,
  'COMBO-CHAN-GA': 1240,
  'COMBO-GIA-DINH': 890,
  'COMBO-CHUYEN-NHA': 312,
  'BAG-60X40': 745,
  'BAG-70X50': 1580,
  'BAG-80X60': 960,
  'BAG-100X80': 1120,
  'BAG-100X120': 430,
  'BAG-HANGING': 275,
  'PUMP-HAND': 690,
  'PUMP-ELECTRIC': 540,
  'ACC-HUT-AM': 385,
  'ACC-TUI-THOM': 410,
  'ACC-STICKER': 210,
};

export function getDefaultSoldCountOffsetForSku(sku: string): number {
  return DEFAULT_SOLD_COUNT_OFFSETS_BY_SKU[sku.toUpperCase()] ?? 0;
}

export function buildSeedProductReviews(): SeedProductReviewDefinition[] {
  return [
    {
      id: '30000000-0000-0000-0000-000000000001',
      productSku: 'COMBO-CHAN-GA',
      reviewerName: 'Nguyễn Thị Minh Hằng',
      rating: 5,
      variantLabel: 'Combo Cất Chăn Ga Chuyển Mùa (kèm bơm điện)',
      comment:
        'Túi dày dặn hơn loại mình mua ngoài chợ nhiều. Nhà mình hút 2 cái chăn bông đại với 4 bộ ga gối mà gom lại chỉ còn 1 góc tủ, để hơn 3 tuần nay vẫn cứng đét chưa xì chút hơi nào. Bơm điện hút cực nhanh tầm 30 giây xong 1 túi.',
      images: ['/images/home/guide-step-2.webp', '/images/home/guide-step-4.webp'],
      isVerifiedPurchase: true,
      helpfulCount: 19,
      status: 'Published',
      shopReply:
        'Tâm An cảm ơn chị Minh Hằng đã tin tưởng ủng hộ ạ! Túi nhà em dùng màng PA+PE dày và khóa kéo kép nên chị yên tâm cất hết mùa vẫn giữ kín hơi. Nếu cần hỗ trợ thêm về van hay khóa kéo chị cứ nhắn Tâm An đổi mới miễn phí nhé.',
      shopRepliedAtUtc: '2026-12-10T09:15:00.000Z',
      createdAtUtc: '2026-12-10T07:42:00.000Z',
    },
    {
      id: '30000000-0000-0000-0000-000000000002',
      productSku: 'COMBO-CHAN-GA',
      reviewerName: 'Trần Quang Huy',
      rating: 5,
      variantLabel: 'Combo Cất Chăn Ga Chuyển Mùa',
      comment:
        'Đóng gói chắc chắn, giao nhanh trong 2 ngày. Mình mua về cất đồ mùa đông cho cả nhà 4 người, bơm điện mini cầm gọn tay, hút khỏe. Rất đáng tiền.',
      images: [],
      isVerifiedPurchase: true,
      helpfulCount: 8,
      status: 'Published',
      shopReply: null,
      shopRepliedAtUtc: null,
      createdAtUtc: '2026-12-12T14:05:00.000Z',
    },
    {
      id: '30000000-0000-0000-0000-000000000003',
      productSku: 'COMBO-CHAN-GA',
      reviewerName: 'Lê Thảo Vy',
      rating: 4,
      variantLabel: 'Combo Cất Chăn Ga Chuyển Mùa',
      comment:
        'Túi rất ok, đường hàn chắc chắn. Chỉ lưu ý là lúc miết khóa kéo nên miết kỹ 2 lượt như shop hướng dẫn thì hút mới kín hoàn toàn. Bơm điện chạy hơi có tiếng nhưng hút nhanh nên hoàn toàn chấp nhận được.',
      images: ['/images/home/guide-step-3.webp'],
      isVerifiedPurchase: true,
      helpfulCount: 5,
      status: 'Published',
      shopReply:
        'Cảm ơn chị Thảo Vy đã chia sẻ kinh nghiệm rất hữu ích cho các khách sau ạ! Đúng là miết thanh trượt 2 lượt và vặn chặt nắp van sẽ giữ chân không tối đa luôn ạ.',
      shopRepliedAtUtc: '2026-12-14T11:30:00.000Z',
      createdAtUtc: '2026-12-14T08:20:00.000Z',
    },
    {
      id: '30000000-0000-0000-0000-000000000004',
      productSku: 'COMBO-DU-LICH',
      reviewerName: 'Phạm Ngọc Anh',
      rating: 5,
      variantLabel: 'Combo Du Lịch Gọn Nhẹ',
      comment:
        'Đi Nhật 7 ngày mang bao nhiêu áo len áo phao mà nhờ combo này nhét gọn hết vào 1 vali 24 inch, còn dư hẳn nửa vali để mua đồ về! Bơm tay nhỏ gọn mang theo lúc về hút lại cực tiện.',
      images: ['/images/products/combo-du-lich-gon-nhe-chi-tiet.webp'],
      isVerifiedPurchase: true,
      helpfulCount: 14,
      status: 'Published',
      shopReply:
        'Chúc chị Ngọc Anh có nhiều chuyến đi thật vui ạ! Combo Du Lịch kèm bơm tay gọn nhẹ nên lúc bay về xếp hành lý cũng nhàn lắm luôn chị nhé.',
      shopRepliedAtUtc: '2026-12-11T10:00:00.000Z',
      createdAtUtc: '2026-12-11T06:50:00.000Z',
    },
    {
      id: '30000000-0000-0000-0000-000000000005',
      productSku: 'COMBO-DU-LICH',
      reviewerName: 'Hoàng Minh Đức',
      rating: 5,
      variantLabel: 'Combo Du Lịch Gọn Nhẹ',
      comment:
        'Cỡ 60x40 với 70x50 vừa khít vali xách tay. Nhựa mềm dẻo không bị mùi hôi nhựa mới. Giao hàng nhanh, tư vấn nhiệt tình.',
      images: [],
      isVerifiedPurchase: true,
      helpfulCount: 6,
      status: 'Published',
      shopReply: null,
      shopRepliedAtUtc: null,
      createdAtUtc: '2026-12-15T16:10:00.000Z',
    },
    {
      id: '30000000-0000-0000-0000-000000000006',
      productSku: 'COMBO-DON-TU',
      reviewerName: 'Đặng Thu Hà',
      rating: 5,
      variantLabel: 'Combo Dọn Tủ Quần Áo',
      comment:
        'Dọn lại cả tủ quần áo mùa đông của hai vợ chồng gọn hẳn đi 2/3 diện tích. Túi trong suốt dễ nhìn xem bên trong đựng đồ gì, không sợ ẩm mốc mùa nồm.',
      images: ['/images/home/guide-step-1.webp'],
      isVerifiedPurchase: true,
      helpfulCount: 11,
      status: 'Published',
      shopReply: null,
      shopRepliedAtUtc: null,
      createdAtUtc: '2026-12-13T09:40:00.000Z',
    },
    {
      id: '30000000-0000-0000-0000-000000000007',
      productSku: 'COMBO-GIA-DINH',
      reviewerName: 'Vũ Thị Mai Phương',
      rating: 5,
      variantLabel: 'Combo Gia Đình Toàn Diện',
      comment:
        'Mua 1 combo đủ hết các cỡ từ nhỏ đến lớn, cả nhà dọn tủ lẫn cất chăn màn đều dùng được. Shop gửi hàng đủ số lượng, có hướng dẫn sử dụng in rõ ràng dễ hiểu.',
      images: ['/images/products/combo-gia-dinh-toan-dien.webp'],
      isVerifiedPurchase: true,
      helpfulCount: 16,
      status: 'Published',
      shopReply:
        'Tâm An cảm ơn chị Mai Phương rất nhiều ạ! Rất vui vì combo giúp gia đình mình dọn tủ gọn gàng hơn.',
      shopRepliedAtUtc: '2026-12-16T08:05:00.000Z',
      createdAtUtc: '2026-12-15T19:22:00.000Z',
    },
    {
      id: '30000000-0000-0000-0000-000000000008',
      productSku: 'BAG-70X50',
      reviewerName: 'Ngô Lan Chi',
      rating: 5,
      variantLabel: 'Túi hút chân không 70×50 cm',
      comment:
        'Cỡ 70x50 này tiện nhất luôn, mình mua 8 túi được shop tặng thêm 1 bơm tay. Túi dày, van chắc chắn không bị bung miếng cao su trắng bên trong.',
      images: ['/images/products/tui-hut-chan-khong-70x50.webp'],
      isVerifiedPurchase: true,
      helpfulCount: 13,
      status: 'Published',
      shopReply:
        'Cảm ơn chị Lan Chi đã ủng hộ ạ! Khách mua từ 6 túi lẻ trở lên Tâm An luôn tặng kèm bơm tay tiện lợi chị nhé.',
      shopRepliedAtUtc: '2026-12-16T10:20:00.000Z',
      createdAtUtc: '2026-12-16T07:15:00.000Z',
    },
    {
      id: '30000000-0000-0000-0000-000000000009',
      productSku: 'BAG-70X50',
      reviewerName: 'Bùi Hải Nam',
      rating: 4,
      variantLabel: 'Túi hút chân không 70×50 cm',
      comment:
        'Túi chất lượng tốt so với tầm giá, dùng xếp đồ đi công tác rất gọn. Giao hàng đúng hẹn.',
      images: [],
      isVerifiedPurchase: true,
      helpfulCount: 3,
      status: 'Published',
      shopReply: null,
      shopRepliedAtUtc: null,
      createdAtUtc: '2026-12-17T12:30:00.000Z',
    },
    {
      id: '30000000-0000-0000-0000-000000000010',
      productSku: 'BAG-80X60',
      reviewerName: 'Phan Thanh Tú',
      rating: 5,
      variantLabel: 'Túi hút chân không 80×60 cm',
      comment:
        'Đựng được 3-4 cái áo phao dày thoải mái luôn. Mình dùng máy hút bụi ở nhà dí vào van hút cái vèo là xẹp lép.',
      images: [],
      isVerifiedPurchase: true,
      helpfulCount: 7,
      status: 'Published',
      shopReply: null,
      shopRepliedAtUtc: null,
      createdAtUtc: '2026-12-17T15:45:00.000Z',
    },
    {
      id: '30000000-0000-0000-0000-000000000011',
      productSku: 'BAG-100X80',
      reviewerName: 'Đỗ Thị Hạnh',
      rating: 5,
      variantLabel: 'Túi hút chân không 100×80 cm',
      comment:
        'Cỡ lớn đựng vừa chăn bông 2m x 2m2 luôn ạ. Hút xong mỏng dính như tờ bìa, xếp lên nóc tủ siêu gọn.',
      images: ['/images/products/tui-hut-chan-khong-100x80.webp'],
      isVerifiedPurchase: true,
      helpfulCount: 9,
      status: 'Published',
      shopReply: null,
      shopRepliedAtUtc: null,
      createdAtUtc: '2026-12-18T09:10:00.000Z',
    },
    {
      id: '30000000-0000-0000-0000-000000000012',
      productSku: 'PUMP-ELECTRIC',
      reviewerName: 'Lương Gia Bảo',
      rating: 5,
      variantLabel: 'Bơm điện hút chân không',
      comment:
        'Mua lẻ thêm bơm điện vì nhà có sẵn túi rồi. Cắm điện hút rất khỏe và nhanh, tiết kiệm sức hơn bơm tay nhiều khi hút túi cỡ đại.',
      images: ['/images/products/bom-dien-hut-chan-khong.webp'],
      isVerifiedPurchase: true,
      helpfulCount: 10,
      status: 'Published',
      shopReply: null,
      shopRepliedAtUtc: null,
      createdAtUtc: '2026-12-18T14:20:00.000Z',
    },
  ];
}
