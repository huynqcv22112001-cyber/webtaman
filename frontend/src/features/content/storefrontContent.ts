import { useEffect, useState } from 'react';
import { httpClient } from '@/shared/api';

export interface NavLinkContent {
  label: string;
  to: string;
  isHome?: boolean;
  isHashAnchor?: boolean;
}

export interface FooterLinkContent {
  label: string;
  to: string;
}

export interface SiteMetaContent {
  brandName: string;
  headerLogoUrl: string;
  footerDescription: string;
  footerCopyright: string;
  zaloOaUrl: string;
  deliveryEstimate: string;
  headerNavLinks: NavLinkContent[];
  footerLinks: FooterLinkContent[];
}

export interface HomeHeroContent {
  eyebrow: string;
  titleLines: string[];
  leadLines: string[];
  backgroundImageUrl: string;
  primaryCtaLabel: string;
  primaryCtaHref: string;
  secondaryCtaLabel: string;
  secondaryCtaHref: string;
}

export interface HomeWarrantyContent {
  title: string;
  description: string;
}

export interface HomeComboSectionContent {
  titleTemplate: string;
  subtitle: string;
}

export interface HomeNeedChipContent {
  id: string;
  title: string;
  sizeSummary: string;
}

export interface HomeSingleBagSectionContent {
  title: string;
  needFilterLabel: string;
  needChips: HomeNeedChipContent[];
  giftThresholdSingleBags: number;
  giftProductSku: string;
  giftProgressPendingTemplate: string;
  giftProgressReachedText: string;
}

export interface HomeAccessorySectionContent {
  title: string;
}

export interface HomeUsageGuideStepContent {
  stepNumber: number;
  title: string;
  description: string;
  imageUrl: string;
  imageAlt: string;
}

export interface HomeUsageGuideSectionContent {
  title: string;
  steps: HomeUsageGuideStepContent[];
}

export interface CustomerReviewContent {
  id: string;
  customer: string;
  product: string;
  text: string;
  imageUrl: string;
  isPublished: boolean;
}

export interface HomeReviewsSectionContent {
  title: string;
  emptyText: string;
  reviews: CustomerReviewContent[];
}

export interface HomePageContent {
  hero: HomeHeroContent;
  warranty: HomeWarrantyContent;
  comboSection: HomeComboSectionContent;
  singleBagSection: HomeSingleBagSectionContent;
  accessorySection: HomeAccessorySectionContent;
  usageGuideSection: HomeUsageGuideSectionContent;
  reviewsSection: HomeReviewsSectionContent;
}

export interface ProductDetailConfigContent {
  suitableTabLabel: string;
  usageTabLabel: string;
  warrantyTabLabel: string;
  singleBagPromoTemplate: string;
  defaultUsageGuide: string;
  defaultWarrantyInfo: string;
  warrantyPolicyLinkLabel: string;
  warrantyPolicyLinkTo: string;
}

export interface ShowcaseAnnotationContent {
  id: string;
  label: string;
  position: 'leftTop' | 'leftBottom' | 'rightTop' | 'rightMid' | 'rightBottom';
  delayMs: number;
}

export interface ShowcaseFeaturedItemContent {
  sku: string;
  slug: string;
  displayTitle: string;
  subtitle: string;
  dimensionsLabel: string;
  imageUrl: string;
  imageAlt: string;
  glowColor: string;
  titleColor: string;
  scaleFactor: number;
}

export interface ShowcaseMetricContent {
  value: string;
  label: string;
}

export interface ShowcaseEditorialContent {
  eyebrow: string;
  heading: string;
  body: string;
  backgroundImageUrl: string;
  metrics: ShowcaseMetricContent[];
  primaryCtaLabel: string;
  primaryCtaTo: string;
  secondaryCtaLabel: string;
  secondaryCtaTo: string;
}

export interface ShowcasePageContent {
  heroTitle: string;
  heroSubtitle: string;
  heroImageUrl: string;
  heroImageAlt: string;
  heroCtaLabel: string;
  heroAnnotations: ShowcaseAnnotationContent[];
  carouselEyebrow: string;
  carouselSubheading: string;
  featuredItems: ShowcaseFeaturedItemContent[];
  editorial: ShowcaseEditorialContent;
}

export interface StorefrontContentDocument {
  siteMeta: SiteMetaContent;
  home: HomePageContent;
  productDetail: ProductDetailConfigContent;
  showcase: ShowcasePageContent;
}

export interface PublicStorefrontContentResponse {
  content: StorefrontContentDocument;
  updatedAtUtc: string;
}

export interface PublicInfoPageSectionDto {
  id: string;
  heading: string;
  summary: string;
  outlinePoints: string[];
  pendingMerchantCopy: boolean;
  badgeLabel?: string | null;
}

export interface PublicInfoPageSummaryDto {
  id: string;
  slug: string;
  navLabel: string;
  title: string;
  eyebrow: string;
  sortOrder: number;
}

export interface PublicInfoPageDetailDto {
  id: string;
  slug: string;
  navLabel: string;
  title: string;
  eyebrow: string;
  lead: string;
  approvalNotice: string | null;
  sections: PublicInfoPageSectionDto[];
  sortOrder: number;
  updatedAtUtc: string;
}

export const DEFAULT_STOREFRONT_CONTENT: StorefrontContentDocument = {
  siteMeta: {
    brandName: 'Tâm An',
    headerLogoUrl: '/images/logo-tam-an.png',
    footerDescription: 'Túi hút chân không và bơm cho gia đình.',
    footerCopyright: '© Tâm An · Túi hút chân không gia đình',
    zaloOaUrl: '',
    deliveryEstimate: '',
    headerNavLinks: [
      { label: 'Trang chủ', to: '/', isHome: true },
      { label: 'Hướng dẫn sử dụng', to: '/#huong-dan-su-dung', isHashAnchor: true },
      { label: 'Đánh giá', to: '/#danh-gia', isHashAnchor: true },
      { label: 'Mua sỉ', to: '/mua-si' },
      { label: 'Tra cứu đơn hàng', to: '/tra-cuu-don' },
    ],
    footerLinks: [
      { label: 'Sản phẩm', to: '/san-pham' },
      { label: 'Tra cứu đơn', to: '/tra-cuu-don' },
      { label: 'Mua sỉ', to: '/mua-si' },
      { label: 'Giao hàng', to: '/thong-tin/giao-hang' },
      { label: 'Đổi trả', to: '/thong-tin/doi-tra' },
      { label: 'Bảo mật', to: '/thong-tin/bao-mat' },
      { label: 'Liên hệ', to: '/thong-tin/lien-he' },
    ],
  },
  home: {
    hero: {
      eyebrow: 'Túi hút chân không Tâm An',
      titleLines: [
        'Túi hút chân không cho',
        'chăn ga, quần áo —',
        'xẹp gọn, tủ thoáng chỗ',
      ],
      leadLines: [
        '5 cỡ túi từ 40×60 đến 100×120 cm, dùng với bơm tay hoặc bơm điện.',
        'Chọn theo việc bạn cần làm, Tâm An gợi ý cỡ túi và combo phù hợp.',
      ],
      backgroundImageUrl: '/images/home/hero-banner.webp',
      primaryCtaLabel: 'Chọn theo nhu cầu',
      primaryCtaHref: '#tui-le',
      secondaryCtaLabel: 'Xem {count} combo',
      secondaryCtaHref: '#combo',
    },
    warranty: {
      title: 'Bảo hành 1 đổi 1 trong 30 ngày',
      description: 'Áp dụng cho túi bị lỗi van một chiều, hở mép hoặc hỏng khóa zip.',
    },
    comboSection: {
      titleTemplate: '{count} combo theo nhu cầu',
      subtitle: 'Mỗi combo đã phối sẵn cỡ túi cho một việc cụ thể, kèm bơm để dùng ngay.',
    },
    singleBagSection: {
      title: 'Túi lẻ',
      needFilterLabel: 'Chọn size theo nhu cầu',
      needChips: [
        { id: 'bedding', title: 'Cất chăn ga', sizeSummary: '60×80, 80×100, 100×120' },
        { id: 'wardrobe', title: 'Dọn tủ quần áo', sizeSummary: '40×60, 50×70, 60×80, 80×100' },
        { id: 'travel', title: 'Du lịch', sizeSummary: '40×60, 50×70' },
      ],
      giftThresholdSingleBags: 6,
      giftProductSku: 'PUMP-HAND',
      giftProgressPendingTemplate: 'Thêm {remaining} túi lẻ để được tặng 1 bơm tay.',
      giftProgressReachedText: 'Giỏ lẻ đã đủ điều kiện tặng 1 bơm tay.',
    },
    accessorySection: {
      title: 'Phụ kiện hút chân không',
    },
    usageGuideSection: {
      title: 'Hướng dẫn sử dụng',
      steps: [
        {
          stepNumber: 1,
          title: 'Xếp đồ và khóa zip',
          description: 'Gấp gọn đồ, xếp vào túi. Dùng miếng gài miết khóa zip từ đầu đến cuối.',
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
          description: 'Đặt đầu bơm khít vào van. Hút đến khi túi xẹp và ôm sát đồ bên trong.',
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
      ],
    },
    reviewsSection: {
      title: 'Đánh giá từ khách hàng',
      emptyText: 'Chưa có đánh giá được công bố.',
      reviews: [],
    },
  },
  productDetail: {
    suitableTabLabel: 'Phù hợp để đựng',
    usageTabLabel: 'Cách dùng',
    warrantyTabLabel: 'Bảo hành',
    singleBagPromoTemplate: 'Mua từ {threshold} túi lẻ được tặng thêm 1 bơm tay 0đ trong giỏ hàng.',
    defaultUsageGuide:
      'Gấp gọn quần áo/chăn màn khô sạch, miết kín khóa kéo kép hai lượt và hút khí qua van một chiều.',
    defaultWarrantyInfo:
      'Bảo hành 1 đổi 1 trong 30 ngày với lỗi van một chiều, hở mép túi hoặc hỏng khóa zip.',
    warrantyPolicyLinkLabel: 'Xem chính sách đổi trả và hoàn tiền',
    warrantyPolicyLinkTo: '/thong-tin/doi-tra',
  },
  showcase: {
    heroTitle: 'TÚI HÚT CHÂN KHÔNG',
    heroSubtitle: 'gấp gọn từng mùa, giữ trọn không gian',
    heroImageUrl: '/images/showcase/tui-80x60.png',
    heroImageAlt: 'Túi hút chân không Tâm An cỡ 80×60 cm nén gọn áo khoác và chăn mỏng',
    heroCtaLabel: 'Khám phá bộ sưu tập',
    heroAnnotations: [
      { id: 'material', label: 'Màng PA+PE dày dẻo', position: 'leftTop', delayMs: 180 },
      { id: 'volume', label: 'Giảm tới 70% thể tích', position: 'leftBottom', delayMs: 320 },
      { id: 'zipper', label: 'Khóa kéo kép kín khí', position: 'rightTop', delayMs: 240 },
      { id: 'valve', label: 'Van một chiều chống hồi hơi', position: 'rightMid', delayMs: 380 },
      { id: 'protection', label: 'Chống ẩm mốc & bụi bẩn', position: 'rightBottom', delayMs: 480 },
    ],
    carouselEyebrow: 'CHUẨN TỪNG KÍCH CỠ',
    carouselSubheading: 'từ vali du lịch đến nóc tủ gia đình',
    featuredItems: [],
    editorial: {
      eyebrow: 'Trải nghiệm thực tế',
      heading: 'Chỉ 30 giây hút khí, trả lại sự thoáng đãng cho tủ đồ',
      body: 'Áp nhẹ đầu bơm điện 55W lên van một chiều của túi Tâm An, toàn bộ áo len, chăn bông và ga gối cồng kềnh tự động xẹp gọn êm ái — kín khí tuyệt đối, sạch ẩm mốc suốt nhiều tháng chuyển mùa.',
      backgroundImageUrl: '/images/showcase/lifestyle-editorial.jpg',
      metrics: [
        { value: '70%', label: 'Tiết kiệm diện tích' },
        { value: '2 lớp', label: 'Khóa kéo kín khí' },
        { value: '55W', label: 'Rút khí siêu nhanh' },
      ],
      primaryCtaLabel: 'Khám phá Combo tiết kiệm',
      primaryCtaTo: '/#combo',
      secondaryCtaLabel: 'Xem toàn bộ cửa hàng',
      secondaryCtaTo: '/',
    },
  },
};

let cachedContentDoc: StorefrontContentDocument | null = null;
const listeners = new Set<(doc: StorefrontContentDocument) => void>();

function publishDoc(next: StorefrontContentDocument) {
  cachedContentDoc = next;
  for (const listener of listeners) {
    listener(next);
  }
}

async function fetchStorefrontContentDoc(signal?: AbortSignal): Promise<StorefrontContentDocument> {
  try {
    const res = await httpClient.get<PublicStorefrontContentResponse>('/api/storefront/content', {
      signal,
      cache: 'no-store',
    });
    if (res?.content) {
      return res.content;
    }
  } catch {
    // Fall back to static storefront-content.json if backend API is offline
  }

  try {
    const response = await fetch('/storefront-content.json', { signal });
    if (response.ok) {
      const legacy = (await response.json()) as {
        reviews?: Array<{ customer: string; text: string; product: string; imageUrl: string }>;
        zaloOaUrl?: string;
        deliveryEstimate?: string;
      };
      return {
        ...DEFAULT_STOREFRONT_CONTENT,
        siteMeta: {
          ...DEFAULT_STOREFRONT_CONTENT.siteMeta,
          zaloOaUrl: /^https:\/\/(?:oa\.)?zalo\.me\//i.test(legacy.zaloOaUrl ?? '')
            ? legacy.zaloOaUrl!
            : '',
          deliveryEstimate: legacy.deliveryEstimate || '',
        },
        home: {
          ...DEFAULT_STOREFRONT_CONTENT.home,
          reviewsSection: {
            ...DEFAULT_STOREFRONT_CONTENT.home.reviewsSection,
            reviews: Array.isArray(legacy.reviews)
              ? legacy.reviews
                  .filter((r) => r?.customer && r.product && r.text)
                  .map((r, idx) => ({ ...r, id: `legacy-${idx}`, isPublished: true }))
              : [],
          },
        },
      };
    }
  } catch {
    // Keep built-in default content
  }

  return cachedContentDoc ?? DEFAULT_STOREFRONT_CONTENT;
}

export function useStorefrontContentDocument(): StorefrontContentDocument {
  const [doc, setDoc] = useState<StorefrontContentDocument>(
    () => cachedContentDoc ?? DEFAULT_STOREFRONT_CONTENT,
  );

  useEffect(() => {
    listeners.add(setDoc);
    let activeController: AbortController | null = new AbortController();

    const sync = () => {
      if (document.visibilityState === 'hidden') return;
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;
      void fetchStorefrontContentDoc(controller.signal).then((fresh) => {
        if (!controller.signal.aborted) {
          publishDoc(fresh);
        }
      });
    };

    void fetchStorefrontContentDoc(activeController.signal).then((fresh) => {
      if (!activeController?.signal.aborted) {
        publishDoc(fresh);
      }
    });

    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      listeners.delete(setDoc);
      activeController?.abort();
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  return doc;
}

/**
 * Legacy helper preserved for OrderSuccessPage & review lists.
 */
export function useStorefrontContent() {
  const doc = useStorefrontContentDocument();
  const zaloOaUrl = /^https:\/\/(?:oa\.)?zalo\.me\//i.test(doc.siteMeta.zaloOaUrl ?? '')
    ? doc.siteMeta.zaloOaUrl
    : '';
  return {
    reviews: doc.home.reviewsSection.reviews.filter((r) => r.isPublished),
    zaloOaUrl,
    deliveryEstimate: doc.siteMeta.deliveryEstimate || '',
  };
}

export async function fetchPublicInfoPages(
  signal?: AbortSignal,
): Promise<PublicInfoPageSummaryDto[]> {
  const res = await httpClient.get<{ items: PublicInfoPageSummaryDto[] }>('/api/info-pages', {
    signal,
    cache: 'no-store',
  });
  return res.items ?? [];
}

export async function fetchPublicInfoPageBySlug(
  slug: string,
  signal?: AbortSignal,
): Promise<PublicInfoPageDetailDto> {
  return httpClient.get<PublicInfoPageDetailDto>(
    `/api/info-pages/${encodeURIComponent(slug)}`,
    {
      signal,
      cache: 'no-store',
    },
  );
}
