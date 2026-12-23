export interface ProductSuitableItemDto {
  icon: string;
  label: string;
}

export interface ProductDetailTabDto {
  id: string;
  title: string;
  content: string;
}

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

export type ShowcaseAnnotationPosition =
  | 'leftTop'
  | 'leftBottom'
  | 'rightTop'
  | 'rightMid'
  | 'rightBottom';

export interface ShowcaseAnnotationContent {
  id: string;
  label: string;
  position: ShowcaseAnnotationPosition;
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

export interface InfoPageSectionData {
  id: string;
  heading: string;
  summary: string;
  outlinePoints: string[];
  pendingMerchantCopy: boolean;
  badgeLabel?: string | null;
}

export interface WholesaleGroupData {
  id: string;
  label: string;
  title: string;
  sortOrder: number;
}
