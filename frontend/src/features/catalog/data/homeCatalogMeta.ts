import type { ProductSummaryDto, UsageNeed } from '@/shared/types';
import type { SuitableItemIconId } from '../components/SuitableItemIcons';

export interface NeedChipDefinition {
  id: UsageNeed;
  title: string;
  sizeSummary: string;
}

export const NEED_FILTER_CHIPS: readonly NeedChipDefinition[] = [
  {
    id: 'bedding',
    title: 'Cất chăn ga',
    sizeSummary: '60×80, 80×100, 100×120',
  },
  {
    id: 'wardrobe',
    title: 'Dọn tủ quần áo',
    sizeSummary: '40×60, 50×70, 60×80, 80×100',
  },
  {
    id: 'travel',
    title: 'Du lịch',
    sizeSummary: '40×60, 50×70',
  },
];

export interface SuitableItemEntry {
  icon: SuitableItemIconId;
  label: string;
}

export interface SingleBagVisualMeta {
  sku: string;
  displaySize: string;
  modelImageUrl: string;
  suitableItems: readonly [SuitableItemEntry, SuitableItemEntry, SuitableItemEntry, SuitableItemEntry];
}

export const SINGLE_BAG_VISUAL_BY_SKU: Record<string, SingleBagVisualMeta> = {
  'BAG-60X40': {
    sku: 'BAG-60X40',
    displaySize: '40×60 cm',
    modelImageUrl: '/images/home/bag-model-40x60.webp',
    suitableItems: [
      { icon: 'face-towel', label: 'Khăn mặt' },
      { icon: 'tshirt', label: 'Áo thun' },
      { icon: 'shorts', label: 'Quần short' },
      { icon: 'kids-wear', label: 'Đồ trẻ em' },
    ],
  },
  'BAG-70X50': {
    sku: 'BAG-70X50',
    displaySize: '50×70 cm',
    modelImageUrl: '/images/home/bag-model-50x70.webp',
    suitableItems: [
      { icon: 'jeans', label: 'Quần jean' },
      { icon: 'dress-shirt', label: 'Áo sơ mi' },
      { icon: 'skirt', label: 'Váy' },
      { icon: 'bath-towels', label: 'Khăn tắm' },
    ],
  },
  'BAG-80X60': {
    sku: 'BAG-80X60',
    displaySize: '60×80 cm',
    modelImageUrl: '/images/home/bag-model-60x80.webp',
    suitableItems: [
      { icon: 'sweater', label: 'Áo len' },
      { icon: 'light-jacket', label: 'Áo khoác mỏng' },
      { icon: 'thin-pillow', label: 'Gối mỏng' },
      { icon: 'thick-clothes', label: 'Quần áo dày' },
    ],
  },
  'BAG-100X80': {
    sku: 'BAG-100X80',
    displaySize: '80×100 cm',
    modelImageUrl: '/images/home/bag-model-80x100.webp',
    suitableItems: [
      { icon: 'bedding-stack', label: 'Chăn ga' },
      { icon: 'winter-duvet', label: 'Chăn mùa đông' },
      { icon: 'puffer-jacket', label: 'Áo phao' },
      { icon: 'thick-clothes', label: 'Quần áo dày' },
    ],
  },
  'BAG-100X120': {
    sku: 'BAG-100X120',
    displaySize: '100×120 cm',
    modelImageUrl: '/images/home/bag-model-100x120.webp',
    suitableItems: [
      { icon: 'king-duvet', label: 'Chăn bông khổ lớn' },
      { icon: 'winter-duvet', label: 'Chăn phao dày' },
      { icon: 'bedding-set', label: 'Bộ ga gối' },
      { icon: 'thick-clothes', label: 'Quần áo dày' },
    ],
  },
};

export const COMBO_SUBTITLE_BY_SKU: Record<string, string> = {
  'COMBO-CHAN-GA': 'Cất chăn ga, gối và đồ mùa đông',
  'COMBO-DON-TU': 'Sắp xếp quần áo theo mùa',
  'COMBO-DU-LICH': 'Gọn vali, dễ phân loại đồ',
  'COMBO-GIA-DINH': 'Cất chăn áo trái mùa cho cả gia đình',
  'COMBO-CHUYEN-NHA': 'Dọn đồ vải khi đóng gói chuyển nhà',
};

export const COMBO_ORDER_BY_SKU: Record<string, number> = {
  'COMBO-CHAN-GA': 1,
  'COMBO-DON-TU': 2,
  'COMBO-DU-LICH': 3,
  'COMBO-GIA-DINH': 4,
  'COMBO-CHUYEN-NHA': 5,
};

export const COMBO_CURATED_IMAGE_BY_SKU: Record<string, string> = {
  'COMBO-CHAN-GA': '/images/products/tui-hut-chan-khong-100x120.webp',
  'COMBO-DON-TU': '/images/products/combo-don-tu-quan-ao.webp',
  'COMBO-DU-LICH': '/images/products/combo-du-lich-gon-nhe-chi-tiet.webp',
  'COMBO-GIA-DINH': '/images/products/combo-gia-dinh-toan-dien.webp',
  'COMBO-CHUYEN-NHA': '/images/products/combo-chuyen-nha-du-hoc.webp',
};

export interface AccessoryShowcaseSlot {
  id: string;
  matchSku?: string;
  fallbackTitle: string;
  imageUrl: string;
  imageAlt: string;
}

export const ACCESSORY_SLOTS: readonly AccessoryShowcaseSlot[] = [
  {
    id: 'desiccant',
    matchSku: 'ACC-HUT-AM',
    fallbackTitle: 'Túi hút ẩm',
    imageUrl: '/images/home/acc-desiccant.webp',
    imageAlt: 'Túi hút ẩm chống mốc đặt kèm trong tủ đồ và túi hút chân không',
  },
  {
    id: 'scent-sachet',
    matchSku: 'ACC-TUI-THOM',
    fallbackTitle: 'Túi thơm',
    imageUrl: '/images/home/acc-scent-sachet.webp',
    imageAlt: 'Túi thơm oải hương giữ hương thơm dịu nhẹ cho quần áo và chăn ga',
  },
  {
    id: 'hand-pump',
    matchSku: 'PUMP-HAND',
    fallbackTitle: 'Bơm tay',
    imageUrl: '/images/home/acc-hand-pump.webp',
    imageAlt: 'Bơm tay hút chân không Tâm An gọn nhẹ dễ mang theo vali',
  },
  {
    id: 'electric-pump',
    matchSku: 'PUMP-ELECTRIC',
    fallbackTitle: 'Bơm điện',
    imageUrl: '/images/home/acc-electric-pump.webp',
    imageAlt: 'Bơm điện hút chân không Tâm An 55W rút khí siêu nhanh',
  },
  {
    id: 'bag-sticker',
    matchSku: 'ACC-STICKER',
    fallbackTitle: 'Sticker dán túi',
    imageUrl: '/images/home/acc-sticker.svg',
    imageAlt: 'Sticker dán túi phân loại chăn ga gối và quần áo theo mùa',
  },
];

export interface UsageGuideStep {
  stepNumber: number;
  title: string;
  description: string;
  imageUrl: string;
  imageAlt: string;
}

export const USAGE_GUIDE_STEPS: readonly UsageGuideStep[] = [
  {
    stepNumber: 1,
    title: 'Xếp đồ và khóa zip',
    description:
      'Gấp gọn đồ, xếp vào túi. Dùng miếng gài miết khóa zip từ đầu đến cuối.',
    imageUrl: '/images/home/guide-step-1.webp',
    imageAlt: 'Bước 1: Miết kín khóa kéo kép trên miệng túi hút chân không',
  },
  {
    stepNumber: 2,
    title: 'Mở nắp van',
    description: 'Vặn mở nắp van. Giữ nguyên miếng van một chiều bên trong.',
    imageUrl: '/images/home/guide-step-2.webp',
    imageAlt: 'Bước 2: Mở nắp van tròn trên mặt túi và giữ nguyên gioăng một chiều',
  },
  {
    stepNumber: 3,
    title: 'Hút khí',
    description:
      'Đặt đầu bơm khít vào van. Hút đến khi túi xẹp và ôm sát đồ bên trong.',
    imageUrl: '/images/home/guide-step-3.webp',
    imageAlt: 'Bước 3: Áp đầu bơm tay hoặc bơm điện lên van để rút không khí',
  },
  {
    stepNumber: 4,
    title: 'Đóng nắp van',
    description: 'Rút đầu bơm, vặn nắp van kín lại rồi cất tủ.',
    imageUrl: '/images/home/guide-step-4.webp',
    imageAlt: 'Bước 4: Vặn chặt nắp van lại sau khi túi đã xẹp gọn',
  },
];

/**
 * Normalize dimensions like "60×40 cm" or "100x80 cm" into smaller×larger ("40×60 cm", "80×100 cm")
 * to match the clean size progression shown across the Tâm An storefront.
 */
export function normalizeDimensionLabel(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const match = raw.trim().match(/^(\d+)\s*[×xX]\s*(\d+)\s*(cm)?$/i);
  if (!match) return raw.trim();
  const a = Number(match[1]);
  const b = Number(match[2]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return raw.trim();
  const minDim = Math.min(a, b);
  const maxDim = Math.max(a, b);
  return `${minDim}×${maxDim} cm`;
}

/**
 * Prefer custom Admin-uploaded images (/uploads/...) whenever present;
 * otherwise use our curated storefront studio visual.
 */
export function resolveStorefrontImage(
  liveImageUrl: string | null | undefined,
  curatedImageUrl: string,
): string {
  if (liveImageUrl && liveImageUrl.startsWith('/uploads/')) {
    return liveImageUrl;
  }
  return curatedImageUrl;
}

/**
 * Graceful fallback catalog used ONLY when the Storefront API (:8787) is offline
 * so the redesigned storefront stays visually complete in static/dev preview.
 */
type FallbackCatalogSeedItem = Omit<
  ProductSummaryDto,
  'soldCount' | 'ratingAverage' | 'reviewCount'
>;

const RAW_FALLBACK_CATALOG_PRODUCTS: readonly FallbackCatalogSeedItem[] = [
  {
    id: '30000000-0000-0000-0000-000000000003',
    sku: 'COMBO-CHAN-GA',
    slug: 'combo-cat-chan-ga-chuyen-mua',
    name: 'Combo Cất Gọn Chăn Ga & Áo Đông',
    type: 'Combo',
    usageNeeds: ['bedding'],
    dimensionsLabel: '5 túi cỡ lớn + 1 bơm điện',
    shortDescription: 'Cất chăn ga, gối và đồ mùa đông',
    priceVnd: 269_000,
    isSamplePrice: true,
    saleStatus: 'Available',
    isPurchasable: true,
    stockQuantity: 20,
    displayOrder: 1,
    primaryImage: {
      imageUrl: '/images/products/combo-cat-chan-ga-chuyen-mua.webp',
      altText: 'Combo Cất Gọn Chăn Ga & Áo Đông',
      sortOrder: 1,
      isPrimary: true,
    },
    comboComponents: [
      {
        sku: 'BAG-80X60',
        slug: 'tui-hut-chan-khong-80x60',
        name: 'Túi hút chân không 80×60 cm',
        type: 'SingleBag',
        dimensionsLabel: '60×80 cm',
        quantity: 2,
      },
      {
        sku: 'BAG-100X80',
        slug: 'tui-hut-chan-khong-100x80',
        name: 'Túi hút chân không 100×80 cm',
        type: 'SingleBag',
        dimensionsLabel: '80×100 cm',
        quantity: 3,
      },
      {
        sku: 'PUMP-ELECTRIC',
        slug: 'bom-dien-hut-chan-khong',
        name: 'Bơm điện hút chân không',
        type: 'Pump',
        dimensionsLabel: '55W',
        quantity: 1,
      },
    ],
  },
  {
    id: '30000000-0000-0000-0000-000000000002',
    sku: 'COMBO-DON-TU',
    slug: 'combo-don-tu-quan-ao',
    name: 'Combo Dọn Gọn Tủ Quần Áo',
    type: 'Combo',
    usageNeeds: ['wardrobe'],
    dimensionsLabel: '6 túi + 1 bơm tay',
    shortDescription: 'Sắp xếp quần áo theo mùa',
    priceVnd: 169_000,
    isSamplePrice: true,
    saleStatus: 'Available',
    isPurchasable: true,
    stockQuantity: 25,
    displayOrder: 2,
    primaryImage: {
      imageUrl: '/images/products/combo-don-tu-quan-ao.webp',
      altText: 'Combo Dọn Gọn Tủ Quần Áo',
      sortOrder: 1,
      isPrimary: true,
    },
    comboComponents: [
      {
        sku: 'BAG-70X50',
        slug: 'tui-hut-chan-khong-70x50',
        name: 'Túi hút chân không 70×50 cm',
        type: 'SingleBag',
        dimensionsLabel: '50×70 cm',
        quantity: 3,
      },
      {
        sku: 'BAG-80X60',
        slug: 'tui-hut-chan-khong-80x60',
        name: 'Túi hút chân không 80×60 cm',
        type: 'SingleBag',
        dimensionsLabel: '60×80 cm',
        quantity: 3,
      },
      {
        sku: 'PUMP-HAND',
        slug: 'bom-tay-hut-chan-khong',
        name: 'Bơm tay hút chân không',
        type: 'Pump',
        dimensionsLabel: '24×5 cm',
        quantity: 1,
      },
    ],
  },
  {
    id: '30000000-0000-0000-0000-000000000001',
    sku: 'COMBO-DU-LICH',
    slug: 'combo-du-lich-gon-nhe',
    name: 'Combo Du Lịch Gọn Nhẹ',
    type: 'Combo',
    usageNeeds: ['travel'],
    dimensionsLabel: '5 túi + 1 bơm tay',
    shortDescription: 'Gọn vali, dễ phân loại đồ',
    priceVnd: 119_000,
    isSamplePrice: true,
    saleStatus: 'Available',
    isPurchasable: true,
    stockQuantity: 35,
    displayOrder: 3,
    primaryImage: {
      imageUrl: '/images/products/combo-du-lich-gon-nhe-chi-tiet.webp',
      altText: 'Combo Du Lịch Gọn Nhẹ',
      sortOrder: 1,
      isPrimary: true,
    },
    comboComponents: [
      {
        sku: 'BAG-60X40',
        slug: 'tui-hut-chan-khong-60x40',
        name: 'Túi hút chân không 60×40 cm',
        type: 'SingleBag',
        dimensionsLabel: '40×60 cm',
        quantity: 3,
      },
      {
        sku: 'BAG-70X50',
        slug: 'tui-hut-chan-khong-70x50',
        name: 'Túi hút chân không 70×50 cm',
        type: 'SingleBag',
        dimensionsLabel: '50×70 cm',
        quantity: 2,
      },
      {
        sku: 'PUMP-HAND',
        slug: 'bom-tay-hut-chan-khong',
        name: 'Bơm tay hút chân không',
        type: 'Pump',
        dimensionsLabel: '24×5 cm',
        quantity: 1,
      },
    ],
  },
  {
    id: '30000000-0000-0000-0000-000000000004',
    sku: 'COMBO-GIA-DINH',
    slug: 'combo-gia-dinh-toan-dien',
    name: 'Combo Gia Đình Toàn Diện',
    type: 'Combo',
    usageNeeds: ['bedding', 'wardrobe'],
    dimensionsLabel: '8 túi đa cỡ + 1 bơm điện',
    shortDescription: 'Cất chăn áo trái mùa cho cả gia đình',
    priceVnd: 329_000,
    isSamplePrice: true,
    saleStatus: 'Available',
    isPurchasable: true,
    stockQuantity: 18,
    displayOrder: 4,
    primaryImage: {
      imageUrl: '/images/products/combo-gia-dinh-toan-dien.webp',
      altText: 'Combo Gia Đình Toàn Diện',
      sortOrder: 1,
      isPrimary: true,
    },
    comboComponents: [
      {
        sku: 'BAG-60X40',
        slug: 'tui-hut-chan-khong-60x40',
        name: 'Túi hút chân không 60×40 cm',
        type: 'SingleBag',
        dimensionsLabel: '40×60 cm',
        quantity: 2,
      },
      {
        sku: 'BAG-70X50',
        slug: 'tui-hut-chan-khong-70x50',
        name: 'Túi hút chân không 70×50 cm',
        type: 'SingleBag',
        dimensionsLabel: '50×70 cm',
        quantity: 2,
      },
      {
        sku: 'BAG-80X60',
        slug: 'tui-hut-chan-khong-80x60',
        name: 'Túi hút chân không 80×60 cm',
        type: 'SingleBag',
        dimensionsLabel: '60×80 cm',
        quantity: 2,
      },
      {
        sku: 'BAG-100X80',
        slug: 'tui-hut-chan-khong-100x80',
        name: 'Túi hút chân không 100×80 cm',
        type: 'SingleBag',
        dimensionsLabel: '80×100 cm',
        quantity: 2,
      },
      {
        sku: 'PUMP-ELECTRIC',
        slug: 'bom-dien-hut-chan-khong',
        name: 'Bơm điện hút chân không',
        type: 'Pump',
        dimensionsLabel: '55W',
        quantity: 1,
      },
    ],
  },
  {
    id: '30000000-0000-0000-0000-000000000005',
    sku: 'COMBO-CHUYEN-NHA',
    slug: 'combo-chuyen-nha-du-hoc',
    name: 'Combo Chuyển Nhà Gọn Gàng',
    type: 'Combo',
    usageNeeds: ['travel', 'wardrobe', 'bedding'],
    dimensionsLabel: '7 túi đa cỡ + 1 bơm điện + 1 bơm tay',
    shortDescription: 'Dọn đồ vải khi đóng gói chuyển nhà',
    priceVnd: 319_000,
    isSamplePrice: true,
    saleStatus: 'Available',
    isPurchasable: true,
    stockQuantity: 15,
    displayOrder: 5,
    primaryImage: {
      imageUrl: '/images/products/combo-chuyen-nha-du-hoc.webp',
      altText: 'Combo Chuyển Nhà Gọn Gàng',
      sortOrder: 1,
      isPrimary: true,
    },
    comboComponents: [
      {
        sku: 'BAG-60X40',
        slug: 'tui-hut-chan-khong-60x40',
        name: 'Túi hút chân không 60×40 cm',
        type: 'SingleBag',
        dimensionsLabel: '40×60 cm',
        quantity: 2,
      },
      {
        sku: 'BAG-70X50',
        slug: 'tui-hut-chan-khong-70x50',
        name: 'Túi hút chân không 70×50 cm',
        type: 'SingleBag',
        dimensionsLabel: '50×70 cm',
        quantity: 3,
      },
      {
        sku: 'BAG-80X60',
        slug: 'tui-hut-chan-khong-80x60',
        name: 'Túi hút chân không 80×60 cm',
        type: 'SingleBag',
        dimensionsLabel: '60×80 cm',
        quantity: 2,
      },
      {
        sku: 'PUMP-ELECTRIC',
        slug: 'bom-dien-hut-chan-khong',
        name: 'Bơm điện hút chân không',
        type: 'Pump',
        dimensionsLabel: '55W',
        quantity: 1,
      },
      {
        sku: 'PUMP-HAND',
        slug: 'bom-tay-hut-chan-khong',
        name: 'Bơm tay hút chân không',
        type: 'Pump',
        dimensionsLabel: '24×5 cm',
        quantity: 1,
      },
    ],
  },
  // 5 single bags
  {
    id: '10000000-0000-0000-0000-000000000001',
    sku: 'BAG-60X40',
    slug: 'tui-hut-chan-khong-60x40',
    name: 'Túi hút chân không 40×60 cm',
    type: 'SingleBag',
    usageNeeds: ['travel', 'wardrobe'],
    dimensionsLabel: '40×60 cm',
    shortDescription: 'Cỡ nhỏ gọn cho khăn mặt, áo thun, quần short và đồ trẻ em.',
    priceVnd: 19_000,
    isSamplePrice: true,
    saleStatus: 'Available',
    isPurchasable: true,
    stockQuantity: 120,
    displayOrder: 101,
    primaryImage: {
      imageUrl: '/images/home/bag-model-40x60.webp',
      altText: 'Túi hút chân không 40×60 cm',
      sortOrder: 1,
      isPrimary: true,
    },
  },
  {
    id: '10000000-0000-0000-0000-000000000002',
    sku: 'BAG-70X50',
    slug: 'tui-hut-chan-khong-70x50',
    name: 'Túi hút chân không 50×70 cm',
    type: 'SingleBag',
    usageNeeds: ['travel', 'wardrobe'],
    dimensionsLabel: '50×70 cm',
    shortDescription: 'Cỡ phổ thông cho quần jean, áo sơ mi, váy và khăn tắm.',
    priceVnd: 24_400,
    isSamplePrice: true,
    saleStatus: 'Available',
    isPurchasable: true,
    stockQuantity: 150,
    displayOrder: 102,
    primaryImage: {
      imageUrl: '/images/home/bag-model-50x70.webp',
      altText: 'Túi hút chân không 50×70 cm',
      sortOrder: 1,
      isPrimary: true,
    },
  },
  {
    id: '10000000-0000-0000-0000-000000000003',
    sku: 'BAG-80X60',
    slug: 'tui-hut-chan-khong-80x60',
    name: 'Túi hút chân không 60×80 cm',
    type: 'SingleBag',
    usageNeeds: ['wardrobe', 'bedding'],
    dimensionsLabel: '60×80 cm',
    shortDescription: 'Cỡ trung cho áo len, áo khoác mỏng, gối mỏng và quần áo dày.',
    priceVnd: 32_000,
    isSamplePrice: true,
    saleStatus: 'Available',
    isPurchasable: true,
    stockQuantity: 90,
    displayOrder: 103,
    primaryImage: {
      imageUrl: '/images/home/bag-model-60x80.webp',
      altText: 'Túi hút chân không 60×80 cm',
      sortOrder: 1,
      isPrimary: true,
    },
  },
  {
    id: '10000000-0000-0000-0000-000000000004',
    sku: 'BAG-100X80',
    slug: 'tui-hut-chan-khong-100x80',
    name: 'Túi hút chân không 80×100 cm',
    type: 'SingleBag',
    usageNeeds: ['bedding', 'wardrobe'],
    dimensionsLabel: '80×100 cm',
    shortDescription: 'Cỡ lớn cho chăn ga, chăn mùa đông, áo phao và đồ dày.',
    priceVnd: 42_000,
    isSamplePrice: true,
    saleStatus: 'Available',
    isPurchasable: true,
    stockQuantity: 60,
    displayOrder: 104,
    primaryImage: {
      imageUrl: '/images/home/bag-model-80x100.webp',
      altText: 'Túi hút chân không 80×100 cm',
      sortOrder: 1,
      isPrimary: true,
    },
  },
  {
    id: '10000000-0000-0000-0000-000000000005',
    sku: 'BAG-100X120',
    slug: 'tui-hut-chan-khong-100x120',
    name: 'Túi 100×120 cm',
    type: 'SingleBag',
    usageNeeds: ['bedding'],
    dimensionsLabel: '100×120 cm',
    shortDescription: 'Cỡ đại cho chăn bông khổ lớn, chăn phao dày và bộ ga gối.',
    priceVnd: null,
    isSamplePrice: true,
    saleStatus: 'PendingPrice',
    isPurchasable: false,
    stockQuantity: 25,
    displayOrder: 105,
    primaryImage: {
      imageUrl: '/images/home/bag-model-100x120.webp',
      altText: 'Túi hút chân không 100×120 cm',
      sortOrder: 1,
      isPrimary: true,
    },
  },
  {
    id: '10000000-0000-0000-0000-000000000006',
    sku: 'BAG-HANGING',
    slug: 'tui-hut-chan-khong-dang-treo',
    name: 'Túi dạng treo',
    type: 'SingleBag',
    usageNeeds: ['wardrobe'],
    dimensionsLabel: 'Có móc treo',
    shortDescription: 'Túi hút chân không có móc treo · Mẫu dự kiến',
    priceVnd: null,
    isSamplePrice: true,
    saleStatus: 'PendingPrice',
    isPurchasable: false,
    stockQuantity: 0,
    displayOrder: 106,
    primaryImage: {
      imageUrl: '/images/home/bag-hanging.webp',
      altText: 'Túi hút chân không dạng treo có móc treo áo khoác dài',
      sortOrder: 1,
      isPrimary: true,
    },
  },
  // 3 accessories + 2 live pumps
  {
    id: '20000000-0000-0000-0000-000000000003',
    sku: 'ACC-HUT-AM',
    slug: 'tui-hut-am-chong-moc',
    name: 'Túi hút ẩm',
    type: 'Accessory',
    usageNeeds: ['bedding', 'wardrobe', 'travel'],
    dimensionsLabel: 'Gói phụ kiện',
    shortDescription: 'Túi hút ẩm chống mốc đặt kèm trong tủ đồ và túi hút chân không.',
    priceVnd: null,
    isSamplePrice: true,
    saleStatus: 'PendingPrice',
    isPurchasable: false,
    stockQuantity: 0,
    displayOrder: 198,
    primaryImage: {
      imageUrl: '/images/home/acc-desiccant.webp',
      altText: 'Túi hút ẩm chống mốc đặt kèm trong tủ đồ và túi hút chân không',
      sortOrder: 1,
      isPrimary: true,
    },
  },
  {
    id: '20000000-0000-0000-0000-000000000004',
    sku: 'ACC-TUI-THOM',
    slug: 'tui-thom-quan-ao',
    name: 'Túi thơm',
    type: 'Accessory',
    usageNeeds: ['bedding', 'wardrobe', 'travel'],
    dimensionsLabel: 'Gói phụ kiện',
    shortDescription: 'Túi thơm oải hương giữ hương thơm dịu nhẹ cho quần áo và chăn ga.',
    priceVnd: null,
    isSamplePrice: true,
    saleStatus: 'PendingPrice',
    isPurchasable: false,
    stockQuantity: 0,
    displayOrder: 199,
    primaryImage: {
      imageUrl: '/images/home/acc-scent-sachet.webp',
      altText: 'Túi thơm oải hương giữ hương thơm dịu nhẹ cho quần áo và chăn ga',
      sortOrder: 1,
      isPrimary: true,
    },
  },
  {
    id: '20000000-0000-0000-0000-000000000001',
    sku: 'PUMP-HAND',
    slug: 'bom-tay-hut-chan-khong',
    name: 'Bơm tay',
    type: 'Pump',
    usageNeeds: ['travel', 'wardrobe', 'bedding'],
    dimensionsLabel: '24×5 cm',
    shortDescription: 'Bơm kéo tay gọn nhẹ, tặng 0đ khi mua từ 6 túi lẻ.',
    priceVnd: 29_000,
    isSamplePrice: true,
    saleStatus: 'Available',
    isPurchasable: true,
    stockQuantity: 80,
    displayOrder: 201,
    primaryImage: {
      imageUrl: '/images/home/acc-hand-pump.webp',
      altText: 'Bơm tay hút chân không Tâm An',
      sortOrder: 1,
      isPrimary: true,
    },
  },
  {
    id: '20000000-0000-0000-0000-000000000002',
    sku: 'PUMP-ELECTRIC',
    slug: 'bom-dien-hut-chan-khong',
    name: 'Bơm điện',
    type: 'Pump',
    usageNeeds: ['bedding', 'wardrobe'],
    dimensionsLabel: '55 W · 220V',
    shortDescription: 'Bơm điện lực hút khỏe 55W rút khí siêu nhanh.',
    priceVnd: 125_000,
    isSamplePrice: true,
    saleStatus: 'Available',
    isPurchasable: true,
    stockQuantity: 35,
    displayOrder: 202,
    primaryImage: {
      imageUrl: '/images/home/acc-electric-pump.webp',
      altText: 'Bơm điện hút chân không Tâm An',
      sortOrder: 1,
      isPrimary: true,
    },
  },
  {
    id: '20000000-0000-0000-0000-000000000005',
    sku: 'ACC-STICKER',
    slug: 'sticker-dan-tui-phan-loai',
    name: 'Sticker dán túi',
    type: 'Accessory',
    usageNeeds: ['bedding', 'wardrobe', 'travel'],
    dimensionsLabel: 'Bộ nhãn dán',
    shortDescription: 'Sticker dán túi phân loại chăn ga gối và quần áo theo mùa.',
    priceVnd: null,
    isSamplePrice: true,
    saleStatus: 'PendingPrice',
    isPurchasable: false,
    stockQuantity: 0,
    displayOrder: 203,
    primaryImage: {
      imageUrl: '/images/home/acc-sticker.svg',
      altText: 'Sticker dán túi phân loại chăn ga gối và quần áo theo mùa',
      sortOrder: 1,
      isPrimary: true,
    },
  },
];

export const FALLBACK_CATALOG_PRODUCTS: readonly ProductSummaryDto[] =
  RAW_FALLBACK_CATALOG_PRODUCTS.map((item) => ({
    ...item,
    soldCount: 0,
    ratingAverage: 0,
    reviewCount: 0,
  }));
