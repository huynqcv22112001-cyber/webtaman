import type { ProductSummaryDto } from '@/shared/types';

export interface ShowcaseProductItem {
  sku: string;
  slug: string;
  displayTitle: string;
  subtitle: string;
  dimensionsLabel: string;
  fallbackPriceVnd: number;
  fallbackStock: number;
  imageUrl: string;
  imageAlt: string;
  glowColor: string;
  titleColor: string;
  /** Fine-tune vertical optical balance inside the carousel stage */
  scaleFactor?: number;
}

export interface HeroAnnotation {
  id: string;
  label: string;
  position: 'leftTop' | 'leftBottom' | 'rightTop' | 'rightMid' | 'rightBottom';
  delayMs: number;
}

export const HERO_ANNOTATIONS: readonly HeroAnnotation[] = [
  {
    id: 'material',
    label: 'Màng PA+PE dày dẻo',
    position: 'leftTop',
    delayMs: 180,
  },
  {
    id: 'volume',
    label: 'Giảm tới 70% thể tích',
    position: 'leftBottom',
    delayMs: 320,
  },
  {
    id: 'zipper',
    label: 'Khóa kéo kép kín khí',
    position: 'rightTop',
    delayMs: 240,
  },
  {
    id: 'valve',
    label: 'Van một chiều chống hồi hơi',
    position: 'rightMid',
    delayMs: 380,
  },
  {
    id: 'protection',
    label: 'Chống ẩm mốc & bụi bẩn',
    position: 'rightBottom',
    delayMs: 480,
  },
];

export const SHOWCASE_PRODUCTS: readonly ShowcaseProductItem[] = [
  {
    sku: 'BAG-70X50',
    slug: 'tui-hut-chan-khong-70x50',
    displayTitle: 'Túi 70×50 cm',
    subtitle: 'Cỡ phổ thông vừa khít vali xách tay và ngăn tủ, dành cho sơ mi, quần dài và áo len mỏng.',
    dimensionsLabel: '70×50 cm',
    fallbackPriceVnd: 24_400,
    fallbackStock: 150,
    imageUrl: '/images/showcase/tui-70x50.png',
    imageAlt: 'Túi hút chân không Tâm An cỡ 70×50 cm nén gọn áo sơ mi và quần dài',
    glowColor: 'rgba(116, 163, 200, 0.62)',
    titleColor: '#A8CDE9',
    scaleFactor: 0.96,
  },
  {
    sku: 'BAG-80X60',
    slug: 'tui-hut-chan-khong-80x60',
    displayTitle: 'Túi 80×60 cm',
    subtitle: 'Cỡ trung rộng rãi để cất gọn áo phao mùa đông, ruột gối đơn và chăn thu đông mỏng.',
    dimensionsLabel: '80×60 cm',
    fallbackPriceVnd: 32_000,
    fallbackStock: 90,
    imageUrl: '/images/showcase/tui-80x60.png',
    imageAlt: 'Túi hút chân không Tâm An cỡ 80×60 cm nén gọn áo khoác phao và áo len',
    glowColor: 'rgba(116, 162, 122, 0.64)',
    titleColor: '#B5DBB9',
    scaleFactor: 1.0,
  },
  {
    sku: 'PUMP-ELECTRIC',
    slug: 'bom-dien-hut-chan-khong',
    displayTitle: 'Bơm điện 55W',
    subtitle: 'Lực hút khỏe, rút sạch không khí chỉ trong vài chục giây — lý tưởng khi cất nhiều chăn ga.',
    dimensionsLabel: '55W · 220V',
    fallbackPriceVnd: 125_000,
    fallbackStock: 35,
    imageUrl: '/images/showcase/bom-dien.png',
    imageAlt: 'Bơm điện hút chân không Tâm An công suất 55W thiết kế trắng tối giản',
    glowColor: 'rgba(46, 152, 110, 0.66)',
    titleColor: '#8AE0BE',
    scaleFactor: 0.94,
  },
  {
    sku: 'COMBO-DU-LICH',
    slug: 'combo-du-lich-gon-nhe',
    displayTitle: 'Combo Du Lịch',
    subtitle: 'Gói chuẩn cho chuyến đi 3–7 ngày: 5 túi cỡ vừa vali kèm sẵn 1 bơm tay gọn nhẹ.',
    dimensionsLabel: '5 túi + 1 bơm tay',
    fallbackPriceVnd: 119_000,
    fallbackStock: 40,
    imageUrl: '/images/showcase/combo-du-lich.png',
    imageAlt: 'Combo Du Lịch Gọn Nhẹ gồm túi hút chân không và bơm tay Tâm An',
    glowColor: 'rgba(204, 156, 98, 0.62)',
    titleColor: '#ECC89A',
    scaleFactor: 1.04,
  },
  {
    sku: 'PUMP-HAND',
    slug: 'bom-tay-hut-chan-khong',
    displayTitle: 'Bơm tay du lịch',
    subtitle: 'Thiết kế gọn nhẹ không cần ổ điện, vừa khít đầu van — tặng 0đ khi mua từ 6 túi lẻ.',
    dimensionsLabel: '24×5 cm',
    fallbackPriceVnd: 29_000,
    fallbackStock: 80,
    imageUrl: '/images/showcase/bom-tay.png',
    imageAlt: 'Bơm tay hút chân không Tâm An gọn nhẹ màu trắng xanh rêu',
    glowColor: 'rgba(66, 174, 134, 0.64)',
    titleColor: '#98E6C8',
    scaleFactor: 0.98,
  },
  {
    sku: 'COMBO-CHAN-GA',
    slug: 'combo-cat-chan-ga-chuyen-mua',
    displayTitle: 'Combo Chăn Ga',
    subtitle: 'Giải phóng khoang tủ trên cho chăn bông và ga gối với 5 túi cỡ lớn kèm bơm điện 55W.',
    dimensionsLabel: '5 túi lớn + 1 bơm điện',
    fallbackPriceVnd: 269_000,
    fallbackStock: 30,
    imageUrl: '/images/showcase/combo-chan-ga.png',
    imageAlt: 'Combo Cất Chăn Ga Chuyển Mùa gồm túi cỡ lớn và bơm điện 55W Tâm An',
    glowColor: 'rgba(166, 184, 120, 0.60)',
    titleColor: '#DAE4B6',
    scaleFactor: 1.04,
  },
];

export interface ResolvedShowcaseProduct extends ShowcaseProductItem {
  priceVnd: number | null;
  stockQuantity: number;
  isPurchasable: boolean;
}

export function mergeCatalogIntoShowcase(
  catalogItems: readonly ProductSummaryDto[],
): ResolvedShowcaseProduct[] {
  const bySku = new Map<string, ProductSummaryDto>();
  for (const item of catalogItems) {
    bySku.set(item.sku.toUpperCase(), item);
  }

  return SHOWCASE_PRODUCTS.map((preset) => {
    const live = bySku.get(preset.sku.toUpperCase());
    if (!live) {
      return {
        ...preset,
        priceVnd: preset.fallbackPriceVnd,
        stockQuantity: preset.fallbackStock,
        isPurchasable: true,
      };
    }

    return {
      ...preset,
      slug: live.slug || preset.slug,
      dimensionsLabel: live.dimensionsLabel ?? preset.dimensionsLabel,
      priceVnd: live.priceVnd ?? preset.fallbackPriceVnd,
      stockQuantity: live.stockQuantity > 0 ? live.stockQuantity : preset.fallbackStock,
      isPurchasable: live.isPurchasable,
    };
  });
}
