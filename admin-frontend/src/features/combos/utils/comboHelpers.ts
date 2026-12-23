import type {
  AdminProductDetailDto,
  AdminProductImageDto,
  AdminProductSummaryDto,
  ProductSaleStatus,
  UpsertComboComponentRequest,
  UsageNeed,
} from '@/shared/types';
import type { BadgeTone } from '@/shared/utils';
import {
  getShortPumpName,
  normalizeDimensionLabel,
  type PreviewComponentLine,
} from '../components/ComboStorefrontPreview';

export const PRESET_COMBO_IMAGES: ReadonlyArray<{ url: string; label: string }> = [
  { url: '/images/products/combo-du-lich-gon-nhe.jpg', label: 'Combo Du Lịch' },
  { url: '/images/products/combo-don-tu-quan-ao.jpg', label: 'Combo Dọn Tủ' },
  { url: '/images/products/combo-cat-chan-ga-chuyen-mua.jpg', label: 'Combo Chăn Ga' },
  { url: '/images/products/combo-gia-dinh-toan-dien.jpg', label: 'Combo Gia Đình' },
  { url: '/images/products/combo-chuyen-nha-du-hoc.jpg', label: 'Combo Chuyển Nhà' },
];

export type OverviewFilterKey = 'all' | 'active' | 'attention' | 'hidden';

export type ComboEditorTarget =
  | { kind: 'create' }
  | { kind: 'edit'; combo: AdminProductSummaryDto }
  | { kind: 'duplicate'; sourceCombo: AdminProductSummaryDto };

export interface ComboFeedbackMessage {
  tone: 'success' | 'warning' | 'danger' | 'info';
  title: string;
  detail: string;
  storefrontSlug?: string;
}

export interface ComboFormState {
  sku: string;
  slug: string;
  name: string;
  usageNeeds: UsageNeed[];
  dimensionsLabel: string;
  shortDescription: string;
  description: string;
  usageGuide: string;
  warrantyInfo: string;
  priceInput: string;
  isSamplePrice: boolean;
  saleStatus: ProductSaleStatus;
  displayOrder: string;
  lowStockThreshold: string;
}

export interface ComboMetrics {
  lines: PreviewComponentLine[];
  separatePrice: number;
  hasMissingPrice: boolean;
  bomStock: number;
  limitingName: string | null;
}

export function slugifyVietnamese(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[×x]/gi, 'x')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 128);
}

export function skuFromComboName(input: string): string {
  const base = slugifyVietnamese(input).toUpperCase().replace(/-+/g, '-');
  if (!base) return 'COMBO-';
  const withPrefix = base.startsWith('COMBO-') ? base : `COMBO-${base}`;
  return withPrefix.slice(0, 48).replace(/-+$/, '');
}

export function createEmptyComboForm(nextDisplayOrder: number): ComboFormState {
  return {
    sku: '',
    slug: '',
    name: '',
    usageNeeds: ['wardrobe'],
    dimensionsLabel: '',
    shortDescription: '',
    description: '',
    usageGuide:
      'Gấp gọn quần áo/chăn màn khô sạch, miết kín khóa kéo kép hai lượt rồi hút khí bằng bơm đi kèm và đóng chặt nắp van.',
    warrantyInfo:
      'Đổi mới túi trong 7 ngày nếu lỗi van/đường hàn; bảo hành bơm điện 6 tháng cho lỗi động cơ.',
    priceInput: '',
    isSamplePrice: false,
    saleStatus: 'Available',
    displayOrder: String(nextDisplayOrder),
    lowStockThreshold: '5',
  };
}

export function toComboFormState(
  product: AdminProductSummaryDto | AdminProductDetailDto,
): ComboFormState {
  const detail = 'description' in product ? product : undefined;
  return {
    sku: product.sku,
    slug: product.slug,
    name: product.name,
    usageNeeds: detail?.usageNeeds ?? product.usageNeeds ?? [],
    dimensionsLabel: product.dimensionsLabel ?? '',
    shortDescription: detail?.shortDescription ?? product.shortDescription ?? '',
    description: detail?.description ?? '',
    usageGuide: detail?.usageGuide ?? '',
    warrantyInfo: detail?.warrantyInfo ?? '',
    priceInput: product.priceVnd !== null ? String(product.priceVnd) : '',
    isSamplePrice: product.isSamplePrice,
    saleStatus: product.saleStatus,
    displayOrder: String(product.displayOrder),
    lowStockThreshold: String(product.lowStockThreshold ?? 5),
  };
}

export function buildAutoDimensionsLabel(components: PreviewComponentLine[]): string {
  const parts: string[] = [];
  const totalBags = components
    .filter((c) => c.type === 'SingleBag')
    .reduce((sum, c) => sum + c.quantity, 0);
  if (totalBags > 0) {
    parts.push(`${totalBags} túi`);
  }
  for (const comp of components) {
    if (comp.type === 'Pump') {
      parts.push(`${comp.quantity} ${getShortPumpName(comp.sku, comp.name)}`);
    } else if (comp.type === 'Accessory') {
      parts.push(`${comp.quantity} ${comp.name.toLowerCase()}`);
    }
  }
  return parts.join(' + ');
}

export function buildSuggestedShortDescription(components: PreviewComponentLine[]): string {
  const bags = components.filter((c) => c.type === 'SingleBag');
  const pumps = components.filter((c) => c.type === 'Pump');
  const accessories = components.filter((c) => c.type === 'Accessory');
  const bagParts = bags.map((b) => {
    const dim = normalizeDimensionLabel(b.dimensionsLabel) ?? b.name;
    return `${b.quantity} túi ${dim}`;
  });
  const accParts = accessories.map((a) => `${a.quantity} ${a.name.toLowerCase()}`);
  const pumpParts = pumps.map((p) => `${p.quantity} ${getShortPumpName(p.sku, p.name)}`);

  const clauses: string[] = [];
  if (bagParts.length > 0) clauses.push(bagParts.join(', '));
  if (accParts.length > 0) clauses.push(accParts.join(', '));

  if (clauses.length === 0 && pumpParts.length === 0) return '';
  if (pumpParts.length > 0 && clauses.length > 0) {
    return `Phối sẵn ${clauses.join(', ')} kèm ${pumpParts.join(' và ')} tiện dùng ngay.`;
  }
  if (clauses.length > 0) {
    return `Phối sẵn ${clauses.join(', ')} giúp thu gọn không gian tủ đồ và hành lý.`;
  }
  return `Gồm ${pumpParts.join(' và ')} chính hãng Tâm An.`;
}

export function resolvePrimaryImageUrl(images: AdminProductImageDto[]): string | null {
  if (images.length === 0) return null;
  const primary = images.find((img) => img.isPrimary) ?? images[0];
  return primary?.imageUrl ?? null;
}

export function computeComboMetrics(
  components: UpsertComboComponentRequest[],
  productBySku: Map<string, AdminProductSummaryDto>,
): ComboMetrics {
  const lines: PreviewComponentLine[] = [];
  let separatePrice = 0;
  let hasMissingPrice = false;
  let minSets = Number.POSITIVE_INFINITY;
  let limitingName: string | null = null;

  for (const item of components) {
    if (item.quantity <= 0) continue;
    const matched = productBySku.get(item.componentSku.toUpperCase());
    const unitPrice = matched?.priceVnd ?? null;
    const stock = Math.max(0, matched?.stockQuantity ?? 0);

    lines.push({
      sku: matched?.sku ?? item.componentSku,
      name: matched?.name ?? item.componentSku,
      type: matched?.type ?? 'SingleBag',
      dimensionsLabel: matched?.dimensionsLabel ?? null,
      quantity: item.quantity,
      unitPriceVnd: unitPrice,
      stockQuantity: stock,
    });

    if (unitPrice === null) {
      hasMissingPrice = true;
    } else {
      separatePrice += unitPrice * item.quantity;
    }

    const sets = Math.floor(stock / item.quantity);
    if (sets < minSets) {
      minSets = sets;
      const shortTitle = matched
        ? matched.type === 'SingleBag' && matched.dimensionsLabel
          ? `Túi ${matched.dimensionsLabel}`
          : matched.name.replace(/\s*hút chân không/i, '')
        : item.componentSku;
      limitingName = `${shortTitle} (còn ${stock})`;
    }
  }

  return {
    lines,
    separatePrice: hasMissingPrice ? 0 : separatePrice,
    hasMissingPrice,
    bomStock: Number.isFinite(minSets) ? minSets : 0,
    limitingName,
  };
}

export function resolveComboCardStatus(
  combo: AdminProductSummaryDto,
  availableSets: number,
): { label: string; tone: BadgeTone } {
  if (combo.saleStatus === 'Discontinued') {
    return { label: 'Đang ẩn', tone: 'neutral' };
  }
  if (combo.saleStatus === 'PendingPrice' || combo.priceVnd === null) {
    return { label: 'Chờ chốt giá', tone: 'warning' };
  }
  if (combo.saleStatus === 'OutOfStock' || availableSets <= 0) {
    return { label: 'Hết hàng ghép', tone: 'danger' };
  }
  return { label: 'Đang mở bán', tone: 'success' };
}
