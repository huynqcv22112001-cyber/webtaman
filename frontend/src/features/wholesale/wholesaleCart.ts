import { useEffect, useMemo, useState } from 'react';
import { httpClient } from '@/shared/api';
import fallbackCatalog from './sample-catalog.json';

export interface WholesaleGroup {
  id: string;
  label: string;
  title: string;
  sortOrder: number;
}

export interface WholesaleSettings {
  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  catalogHeading: string;
  catalogSubtitle: string;
  priceColumnLabel: string;
  cartEyebrow: string;
  cartTitle: string;
  shippingFeeLabel: string;
  totalSubLabel: string;
  footnote: string;
  checkoutEyebrow: string;
  checkoutNotice: string;
  paymentBadges: string[];
  groups: WholesaleGroup[];
}

export interface WholesaleTier {
  id: string;
  tierKey: string;
  label: string;
  rangeLabel: string;
  description: string;
  minQuantity: number;
  shippingFeeVnd: number;
  isFreeShipping: boolean;
  noticeReached: string | null;
  sortOrder: number;
}

export interface WholesaleProduct {
  id: string;
  sku: string;
  groupId: string;
  name: string;
  unit: string;
  imageUrl: string;
  defaultPriceVnd: number;
  tierPrices: Record<string, number>;
  sortOrder: number;
}

export interface WholesaleConfigResponse {
  settings: WholesaleSettings;
  tiers: WholesaleTier[];
  products: WholesaleProduct[];
  updatedAtUtc: string;
}

export const DEFAULT_WHOLESALE_CONFIG: WholesaleConfigResponse = {
  settings: {
    heroEyebrow: 'TÂM AN · KÊNH TIỆM GIẶT LÀ',
    heroTitle: 'Đặt sỉ cho tiệm giặt là',
    heroSubtitle: 'Chọn nhiều cỡ túi và phụ kiện trong cùng một đơn.',
    catalogHeading: 'Chọn sản phẩm',
    catalogSubtitle: 'Số lượng của các cỡ túi và phụ kiện được cộng chung để xét mốc.',
    priceColumnLabel: 'Đơn giá mẫu',
    cartEyebrow: 'ĐƠN HÀNG',
    cartTitle: 'Giỏ sỉ',
    shippingFeeLabel: 'Phí giao mẫu',
    totalSubLabel: 'Giá mô phỏng',
    footnote: 'Đơn giá và phí giao dùng để minh họa. Bảng giá thực tế chờ duyệt.',
    checkoutEyebrow: 'ĐẶT SỈ · BẢN THỬ',
    checkoutNotice: 'Vui lòng dùng thông tin tiệm mẫu để thử luồng đặt sỉ.',
    paymentBadges: ['VietQR', 'COD'],
    groups: [
      { id: 'zip', label: 'Túi khóa zip', title: 'Túi hút chân không khóa zip', sortOrder: 1 },
      { id: 'hanging', label: 'Túi dạng treo', title: 'Túi hút chân không dạng treo', sortOrder: 2 },
      { id: 'accessory', label: 'Phụ kiện', title: 'Phụ kiện dùng tại tiệm', sortOrder: 3 },
    ],
  },
  tiers: [
    {
      id: '60000000-0000-0000-0000-000000000001',
      tierKey: 'tier-1',
      label: 'Mốc 1',
      rangeLabel: '10–29 sản phẩm',
      description: 'Mốc 1 · Phí giao cố định dự kiến',
      minQuantity: 10,
      shippingFeeVnd: 25_000,
      isFreeShipping: false,
      noticeReached: 'Đã đạt Mốc 1.',
      sortOrder: 1,
    },
    {
      id: '60000000-0000-0000-0000-000000000002',
      tierKey: 'tier-2',
      label: 'Mốc 2',
      rangeLabel: 'Từ 30 sản phẩm',
      description: 'Mốc 2 · Dự kiến miễn phí giao',
      minQuantity: 30,
      shippingFeeVnd: 0,
      isFreeShipping: true,
      noticeReached: 'Đã đạt Mốc 2 · Miễn phí giao mẫu.',
      sortOrder: 2,
    },
  ],
  products: fallbackCatalog.map((p, idx) => ({
    id: `fallback-${p.sku}`,
    sku: p.sku,
    groupId: p.group,
    name: p.name,
    unit: p.unit,
    imageUrl: p.image,
    defaultPriceVnd: p.price1,
    tierPrices: { 'tier-1': p.price1, 'tier-2': p.price2 },
    sortOrder: idx + 1,
  })),
  updatedAtUtc: '',
};

const storageKey = 'taman_wholesale_cart_v1';
export const maxQuantity = 9999;
type Quantities = Record<string, number>;

function restore(): Quantities {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? '{}') as Record<string, unknown>;
    const valid: Quantities = {};
    for (const [sku, q] of Object.entries(saved ?? {})) {
      if (typeof q === 'number' && Number.isInteger(q) && q > 0 && q <= maxQuantity) {
        valid[sku] = q;
      }
    }
    return valid;
  } catch {
    return {};
  }
}

function resolveUnitPrice(
  product: WholesaleProduct,
  activeTier: WholesaleTier | null,
  orderedTiers: WholesaleTier[],
): number {
  const prices = product.tierPrices ?? {};
  if (activeTier) {
    const direct = prices[activeTier.tierKey] ?? prices[activeTier.tierKey.toLowerCase()];
    if (typeof direct === 'number' && direct > 0) return direct;

    for (let i = orderedTiers.length - 1; i >= 0; i -= 1) {
      const candidate = orderedTiers[i];
      if (candidate.minQuantity > activeTier.minQuantity) continue;
      const fallback = prices[candidate.tierKey] ?? prices[candidate.tierKey.toLowerCase()];
      if (typeof fallback === 'number' && fallback > 0) return fallback;
    }
  }

  const firstTier = orderedTiers[0];
  if (firstTier) {
    const preview = prices[firstTier.tierKey] ?? prices[firstTier.tierKey.toLowerCase()];
    if (typeof preview === 'number' && preview > 0) return preview;
  }

  return Math.max(0, product.defaultPriceVnd);
}

export function useWholesaleCart() {
  const [config, setConfig] = useState<WholesaleConfigResponse>(DEFAULT_WHOLESALE_CONFIG);
  const [quantities, setQuantities] = useState<Quantities>(restore);

  useEffect(() => {
    let activeController: AbortController | null = null;

    const loadConfig = () => {
      if (document.visibilityState === 'hidden') return;
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;

      void httpClient
        .get<WholesaleConfigResponse>('/api/wholesale/config', {
          signal: controller.signal,
          cache: 'no-store',
        })
        .then((res) => {
          if (!controller.signal.aborted && res?.settings && Array.isArray(res.tiers)) {
            setConfig(res);
          }
        })
        .catch(() => {
          // Keep current or default fallback config if backend is offline
        });
    };

    loadConfig();
    window.addEventListener('focus', loadConfig);
    document.addEventListener('visibilitychange', loadConfig);
    return () => {
      activeController?.abort();
      window.removeEventListener('focus', loadConfig);
      document.removeEventListener('visibilitychange', loadConfig);
    };
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(quantities));
    } catch {
      /* Storage can be unavailable. */
    }
  }, [quantities]);

  const orderedTiers = useMemo(
    () =>
      [...config.tiers]
        .filter((t) => t.minQuantity > 0)
        .sort((a, b) => a.minQuantity - b.minQuantity || a.sortOrder - b.sortOrder),
    [config.tiers],
  );

  const activeSkus = useMemo(() => new Set(config.products.map((p) => p.sku)), [config.products]);

  const count = useMemo(
    () =>
      Object.entries(quantities).reduce(
        (sum, [sku, q]) => (activeSkus.has(sku) ? sum + q : sum),
        0,
      ),
    [quantities, activeSkus],
  );

  const { activeTier, nextTier, tierNumber } = useMemo(() => {
    let matched: WholesaleTier | null = null;
    let matchedIndex = 0;
    let upcoming: WholesaleTier | null = null;

    for (let i = 0; i < orderedTiers.length; i += 1) {
      const t = orderedTiers[i];
      if (count >= t.minQuantity) {
        matched = t;
        matchedIndex = i + 1;
      } else if (!upcoming) {
        upcoming = t;
      }
    }

    return { activeTier: matched, nextTier: upcoming, tierNumber: matchedIndex };
  }, [count, orderedTiers]);

  const lines = useMemo(
    () =>
      config.products.map((product) => ({
        ...product,
        quantity: quantities[product.sku] ?? 0,
        price: resolveUnitPrice(product, activeTier, orderedTiers),
      })),
    [config.products, quantities, activeTier, orderedTiers],
  );

  const subtotal = useMemo(
    () => lines.reduce((sum, line) => sum + line.price * line.quantity, 0),
    [lines],
  );

  const shipping = activeTier === null ? null : activeTier.isFreeShipping ? 0 : activeTier.shippingFeeVnd;
  const maxMilestone = orderedTiers.length > 0 ? orderedTiers[orderedTiers.length - 1].minQuantity : 30;

  function setQuantity(sku: string, q: number) {
    if (Number.isInteger(q) && q >= 0 && q <= maxQuantity) {
      setQuantities((prev) => ({ ...prev, [sku]: q }));
    }
  }

  return {
    settings: config.settings,
    groups: config.settings.groups,
    tiers: orderedTiers,
    activeTier,
    nextTier,
    tier: tierNumber,
    maxMilestone,
    lines,
    count,
    subtotal,
    shipping,
    total: shipping === null ? null : subtotal + shipping,
    setQuantity,
    clear: () => setQuantities({}),
  };
}

export type WholesaleCart = ReturnType<typeof useWholesaleCart>;
