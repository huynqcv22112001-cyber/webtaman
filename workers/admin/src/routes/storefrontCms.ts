import type { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import {
  DomainError,
  STOREFRONT_SETTING_DEFAULT_ID,
  createDb,
  randomUuidCompact,
  readJsonBody,
  storefrontSettings,
  type AdminAppEnv,
  type AdminStorefrontContentDto,
  type CustomerReviewContent,
  type FooterLinkContent,
  type HomeNeedChipContent,
  type HomeUsageGuideStepContent,
  type NavLinkContent,
  type ShowcaseAnnotationContent,
  type ShowcaseAnnotationPosition,
  type ShowcaseFeaturedItemContent,
  type ShowcaseMetricContent,
  type StorefrontContentDocument,
} from '@taman/core';
import { SEED_TIMESTAMP_UTC, createDefaultStorefrontContent } from '@taman/core/seed';
import { requireAdmin } from '../middleware/auth.ts';

const ALLOWED_ANNOTATION_POSITIONS = new Set<string>([
  'leftTop',
  'leftBottom',
  'rightTop',
  'rightMid',
  'rightBottom',
]);

export function cmsValidationError(detail: string): DomainError {
  return new DomainError({
    status: 400,
    errorCode: 'VALIDATION_ERROR',
    title: 'Dữ liệu không hợp lệ',
    detail,
  });
}

export function requireCmsText(value: unknown, maxLength: number, label: string): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) {
    throw cmsValidationError(`${label} không được để trống.`);
  }
  return trimmed.length <= maxLength ? trimmed : trimmed.slice(0, maxLength);
}

export function trimMax(value: unknown, maxLength: number): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return trimmed.length <= maxLength ? trimmed : trimmed.slice(0, maxLength);
}

export function trimMaxOrDefault(value: unknown, fallback: string, maxLength: number): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) {
    return fallback;
  }
  return trimmed.length <= maxLength ? trimmed : trimmed.slice(0, maxLength);
}

export function normalizeSlugLike(raw: unknown, maxLength: number): string {
  const lower = (typeof raw === 'string' ? raw : '').trim().toLowerCase();
  const cleaned = lower.replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned.length <= maxLength ? cleaned : cleaned.slice(0, maxLength);
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : fallback;
  return Math.min(max, Math.max(min, num));
}

function parseStorefrontContentOrDefault(json: string | null | undefined): StorefrontContentDocument {
  if (!json || !json.trim()) {
    return createDefaultStorefrontContent();
  }
  try {
    const parsed = JSON.parse(json) as StorefrontContentDocument | null;
    if (!parsed || typeof parsed !== 'object') {
      return createDefaultStorefrontContent();
    }
    return parsed;
  } catch {
    return createDefaultStorefrontContent();
  }
}

function sanitizeStorefrontContent(
  doc: Partial<StorefrontContentDocument>,
): StorefrontContentDocument {
  const defaults = createDefaultStorefrontContent();
  const site = doc.siteMeta ?? defaults.siteMeta;
  const home = doc.home ?? defaults.home;
  const detail = doc.productDetail ?? defaults.productDetail;
  const showcase = doc.showcase ?? defaults.showcase;

  const giftThreshold = clampInt(home.singleBagSection?.giftThresholdSingleBags, 6, 0, 999);

  const rawSteps = Array.isArray(home.usageGuideSection?.steps)
    ? home.usageGuideSection.steps
    : defaults.home.usageGuideSection.steps;
  const sanitizedSteps: HomeUsageGuideStepContent[] = rawSteps
    .filter((s) => s && typeof s === 'object' && typeof s.title === 'string' && s.title.trim())
    .map((s, idx) => ({
      stepNumber: idx + 1,
      title: trimMax(s.title, 160),
      description: trimMax(s.description, 600),
      imageUrl: trimMax(s.imageUrl, 512),
      imageAlt: trimMax(s.imageAlt?.trim() ? s.imageAlt : s.title, 256),
    }));

  const rawChips = Array.isArray(home.singleBagSection?.needChips)
    ? home.singleBagSection.needChips
    : defaults.home.singleBagSection.needChips;
  const seenChipIds = new Set<string>();
  const sanitizedChips: HomeNeedChipContent[] = [];
  for (const c of rawChips) {
    if (!c || typeof c !== 'object') continue;
    if (typeof c.id !== 'string' || !c.id.trim()) continue;
    if (typeof c.title !== 'string' || !c.title.trim()) continue;
    const normalizedId = normalizeSlugLike(c.id, 64);
    const key = normalizedId.toLowerCase();
    if (seenChipIds.has(key)) continue;
    seenChipIds.add(key);
    sanitizedChips.push({
      id: normalizedId,
      title: trimMax(c.title, 80),
      sizeSummary: trimMax(c.sizeSummary, 160),
    });
  }

  const rawReviews = Array.isArray(home.reviewsSection?.reviews)
    ? home.reviewsSection.reviews
    : [];
  const sanitizedReviews: CustomerReviewContent[] = rawReviews
    .filter(
      (r) =>
        r &&
        typeof r === 'object' &&
        typeof r.customer === 'string' &&
        r.customer.trim() &&
        typeof r.text === 'string' &&
        r.text.trim(),
    )
    .map((r, idx) => ({
      id:
        typeof r.id === 'string' && r.id.trim()
          ? trimMax(r.id, 64)
          : `rev-${idx + 1}-${randomUuidCompact()}`,
      customer: trimMax(r.customer, 120),
      product: trimMax(r.product, 160),
      text: trimMax(r.text, 1200),
      imageUrl: trimMax(r.imageUrl, 512),
      isPublished: typeof r.isPublished === 'boolean' ? r.isPublished : true,
    }));

  const rawHeaderLinks = Array.isArray(site.headerNavLinks)
    ? site.headerNavLinks
    : defaults.siteMeta.headerNavLinks;
  const sanitizedHeaderLinks: NavLinkContent[] = rawHeaderLinks
    .filter(
      (l) =>
        l &&
        typeof l === 'object' &&
        typeof l.label === 'string' &&
        l.label.trim() &&
        typeof l.to === 'string' &&
        l.to.trim(),
    )
    .map((l) => ({
      label: trimMax(l.label, 80),
      to: trimMax(l.to, 256),
      isHome: Boolean(l.isHome) || l.to.trim() === '/',
      isHashAnchor: Boolean(l.isHashAnchor) || l.to.includes('#'),
    }));

  const rawFooterLinks = Array.isArray(site.footerLinks)
    ? site.footerLinks
    : defaults.siteMeta.footerLinks;
  const sanitizedFooterLinks: FooterLinkContent[] = rawFooterLinks
    .filter(
      (l) =>
        l &&
        typeof l === 'object' &&
        typeof l.label === 'string' &&
        l.label.trim() &&
        typeof l.to === 'string' &&
        l.to.trim(),
    )
    .map((l) => ({
      label: trimMax(l.label, 80),
      to: trimMax(l.to, 256),
    }));

  const rawShowcaseItems = Array.isArray(showcase.featuredItems)
    ? showcase.featuredItems
    : defaults.showcase.featuredItems;
  const sanitizedShowcaseItems: ShowcaseFeaturedItemContent[] = rawShowcaseItems
    .filter((i) => i && typeof i === 'object' && typeof i.sku === 'string' && i.sku.trim())
    .map((i) => ({
      sku: trimMax(i.sku, 64).toUpperCase(),
      slug: trimMax(i.slug, 128).toLowerCase(),
      displayTitle: trimMax(i.displayTitle, 120),
      subtitle: trimMax(i.subtitle, 500),
      dimensionsLabel: trimMax(i.dimensionsLabel, 80),
      imageUrl: trimMax(i.imageUrl, 512),
      imageAlt: trimMax(i.imageAlt, 256),
      glowColor:
        typeof i.glowColor === 'string' && i.glowColor.trim()
          ? trimMax(i.glowColor, 64)
          : 'rgba(116, 162, 122, 0.64)',
      titleColor:
        typeof i.titleColor === 'string' && i.titleColor.trim()
          ? trimMax(i.titleColor, 32)
          : '#B5DBB9',
      scaleFactor:
        typeof i.scaleFactor === 'number' &&
        Number.isFinite(i.scaleFactor) &&
        i.scaleFactor >= 0.5 &&
        i.scaleFactor <= 1.5
          ? i.scaleFactor
          : 1.0,
    }));

  const rawAnnotations = Array.isArray(showcase.heroAnnotations)
    ? showcase.heroAnnotations
    : defaults.showcase.heroAnnotations;
  const sanitizedAnnotations: ShowcaseAnnotationContent[] = rawAnnotations
    .filter((a) => a && typeof a === 'object' && typeof a.label === 'string' && a.label.trim())
    .map((a, idx) => ({
      id: typeof a.id === 'string' && a.id.trim() ? trimMax(a.id, 64) : `note-${idx + 1}`,
      label: trimMax(a.label, 120),
      position:
        typeof a.position === 'string' && ALLOWED_ANNOTATION_POSITIONS.has(a.position)
          ? (a.position as ShowcaseAnnotationPosition)
          : 'rightTop',
      delayMs: clampInt(a.delayMs, 0, 0, 2000),
    }));

  const rawMetrics = Array.isArray(showcase.editorial?.metrics)
    ? showcase.editorial.metrics
    : defaults.showcase.editorial.metrics;
  const sanitizedMetrics: ShowcaseMetricContent[] = rawMetrics
    .filter((m) => m && typeof m === 'object' && typeof m.value === 'string' && m.value.trim())
    .map((m) => ({
      value: trimMax(m.value, 40),
      label: trimMax(m.label, 120),
    }));

  const rawTitleLines = Array.isArray(home.hero?.titleLines)
    ? home.hero.titleLines
    : defaults.home.hero.titleLines;
  const rawLeadLines = Array.isArray(home.hero?.leadLines)
    ? home.hero.leadLines
    : defaults.home.hero.leadLines;

  return {
    siteMeta: {
      brandName: trimMaxOrDefault(site.brandName, defaults.siteMeta.brandName, 80),
      headerLogoUrl: trimMaxOrDefault(site.headerLogoUrl, defaults.siteMeta.headerLogoUrl, 512),
      footerDescription: trimMax(site.footerDescription, 300),
      footerCopyright: trimMax(site.footerCopyright, 200),
      zaloOaUrl: trimMax(site.zaloOaUrl, 512),
      deliveryEstimate: trimMax(site.deliveryEstimate, 300),
      headerNavLinks:
        sanitizedHeaderLinks.length > 0 ? sanitizedHeaderLinks : defaults.siteMeta.headerNavLinks,
      footerLinks:
        sanitizedFooterLinks.length > 0 ? sanitizedFooterLinks : defaults.siteMeta.footerLinks,
    },
    home: {
      hero: {
        eyebrow: trimMax(home.hero?.eyebrow, 160),
        titleLines: rawTitleLines
          .filter((line): line is string => typeof line === 'string' && line.trim().length > 0)
          .map((line) => trimMax(line, 160)),
        leadLines: rawLeadLines
          .filter((line): line is string => typeof line === 'string' && line.trim().length > 0)
          .map((line) => trimMax(line, 300)),
        backgroundImageUrl: trimMaxOrDefault(
          home.hero?.backgroundImageUrl,
          defaults.home.hero.backgroundImageUrl,
          512,
        ),
        primaryCtaLabel: trimMaxOrDefault(
          home.hero?.primaryCtaLabel,
          defaults.home.hero.primaryCtaLabel,
          80,
        ),
        primaryCtaHref: trimMaxOrDefault(
          home.hero?.primaryCtaHref,
          defaults.home.hero.primaryCtaHref,
          200,
        ),
        secondaryCtaLabel: trimMaxOrDefault(
          home.hero?.secondaryCtaLabel,
          defaults.home.hero.secondaryCtaLabel,
          80,
        ),
        secondaryCtaHref: trimMaxOrDefault(
          home.hero?.secondaryCtaHref,
          defaults.home.hero.secondaryCtaHref,
          200,
        ),
      },
      warranty: {
        title: trimMax(home.warranty?.title, 200),
        description: trimMax(home.warranty?.description, 400),
      },
      comboSection: {
        titleTemplate: trimMaxOrDefault(
          home.comboSection?.titleTemplate,
          defaults.home.comboSection.titleTemplate,
          160,
        ),
        subtitle: trimMax(home.comboSection?.subtitle, 400),
      },
      singleBagSection: {
        title: trimMaxOrDefault(
          home.singleBagSection?.title,
          defaults.home.singleBagSection.title,
          160,
        ),
        needFilterLabel: trimMaxOrDefault(
          home.singleBagSection?.needFilterLabel,
          defaults.home.singleBagSection.needFilterLabel,
          120,
        ),
        needChips: sanitizedChips,
        giftThresholdSingleBags: giftThreshold,
        giftProductSku: trimMaxOrDefault(
          home.singleBagSection?.giftProductSku,
          defaults.home.singleBagSection.giftProductSku,
          64,
        ).toUpperCase(),
        giftProgressPendingTemplate: trimMaxOrDefault(
          home.singleBagSection?.giftProgressPendingTemplate,
          defaults.home.singleBagSection.giftProgressPendingTemplate,
          240,
        ),
        giftProgressReachedText: trimMaxOrDefault(
          home.singleBagSection?.giftProgressReachedText,
          defaults.home.singleBagSection.giftProgressReachedText,
          240,
        ),
      },
      accessorySection: {
        title: trimMaxOrDefault(
          home.accessorySection?.title,
          defaults.home.accessorySection.title,
          160,
        ),
      },
      usageGuideSection: {
        title: trimMaxOrDefault(
          home.usageGuideSection?.title,
          defaults.home.usageGuideSection.title,
          160,
        ),
        steps: sanitizedSteps,
      },
      reviewsSection: {
        title: trimMaxOrDefault(
          home.reviewsSection?.title,
          defaults.home.reviewsSection.title,
          160,
        ),
        emptyText: trimMaxOrDefault(
          home.reviewsSection?.emptyText,
          defaults.home.reviewsSection.emptyText,
          240,
        ),
        reviews: sanitizedReviews,
      },
    },
    productDetail: {
      suitableTabLabel: trimMaxOrDefault(
        detail.suitableTabLabel,
        defaults.productDetail.suitableTabLabel,
        80,
      ),
      usageTabLabel: trimMaxOrDefault(
        detail.usageTabLabel,
        defaults.productDetail.usageTabLabel,
        80,
      ),
      warrantyTabLabel: trimMaxOrDefault(
        detail.warrantyTabLabel,
        defaults.productDetail.warrantyTabLabel,
        80,
      ),
      singleBagPromoTemplate: trimMaxOrDefault(
        detail.singleBagPromoTemplate,
        defaults.productDetail.singleBagPromoTemplate,
        300,
      ),
      defaultUsageGuide: trimMaxOrDefault(
        detail.defaultUsageGuide,
        defaults.productDetail.defaultUsageGuide,
        2000,
      ),
      defaultWarrantyInfo: trimMaxOrDefault(
        detail.defaultWarrantyInfo,
        defaults.productDetail.defaultWarrantyInfo,
        2000,
      ),
      warrantyPolicyLinkLabel: trimMaxOrDefault(
        detail.warrantyPolicyLinkLabel,
        defaults.productDetail.warrantyPolicyLinkLabel,
        120,
      ),
      warrantyPolicyLinkTo: trimMaxOrDefault(
        detail.warrantyPolicyLinkTo,
        defaults.productDetail.warrantyPolicyLinkTo,
        200,
      ),
    },
    showcase: {
      heroTitle: trimMaxOrDefault(showcase.heroTitle, defaults.showcase.heroTitle, 160),
      heroSubtitle: trimMax(showcase.heroSubtitle, 300),
      heroImageUrl: trimMaxOrDefault(showcase.heroImageUrl, defaults.showcase.heroImageUrl, 512),
      heroImageAlt: trimMax(showcase.heroImageAlt, 256),
      heroCtaLabel: trimMaxOrDefault(showcase.heroCtaLabel, defaults.showcase.heroCtaLabel, 100),
      heroAnnotations: sanitizedAnnotations,
      carouselEyebrow: trimMaxOrDefault(
        showcase.carouselEyebrow,
        defaults.showcase.carouselEyebrow,
        160,
      ),
      carouselSubheading: trimMax(showcase.carouselSubheading, 300),
      featuredItems:
        sanitizedShowcaseItems.length > 0
          ? sanitizedShowcaseItems
          : defaults.showcase.featuredItems,
      editorial: {
        eyebrow: trimMax(showcase.editorial?.eyebrow, 120),
        heading: trimMax(showcase.editorial?.heading, 240),
        body: trimMax(showcase.editorial?.body, 1500),
        backgroundImageUrl: trimMaxOrDefault(
          showcase.editorial?.backgroundImageUrl,
          defaults.showcase.editorial.backgroundImageUrl,
          512,
        ),
        metrics: sanitizedMetrics,
        primaryCtaLabel: trimMaxOrDefault(
          showcase.editorial?.primaryCtaLabel,
          defaults.showcase.editorial.primaryCtaLabel,
          100,
        ),
        primaryCtaTo: trimMaxOrDefault(
          showcase.editorial?.primaryCtaTo,
          defaults.showcase.editorial.primaryCtaTo,
          200,
        ),
        secondaryCtaLabel: trimMaxOrDefault(
          showcase.editorial?.secondaryCtaLabel,
          defaults.showcase.editorial.secondaryCtaLabel,
          100,
        ),
        secondaryCtaTo: trimMaxOrDefault(
          showcase.editorial?.secondaryCtaTo,
          defaults.showcase.editorial.secondaryCtaTo,
          200,
        ),
      },
    },
  };
}

export function registerStorefrontCmsRoutes(app: Hono<AdminAppEnv>): void {
  // 13. GET /api/admin/storefront
  app.get('/api/admin/storefront', requireAdmin, async (c) => {
    const db = createDb(c.env.DB);
    const [row] = await db
      .select()
      .from(storefrontSettings)
      .where(eq(storefrontSettings.id, STOREFRONT_SETTING_DEFAULT_ID))
      .limit(1);

    const content = row
      ? parseStorefrontContentOrDefault(row.contentJson)
      : createDefaultStorefrontContent();

    const dto: AdminStorefrontContentDto = {
      content,
      updatedAtUtc: row?.updatedAtUtc ?? SEED_TIMESTAMP_UTC,
    };

    return c.json(dto, 200);
  });

  // 14. PUT /api/admin/storefront
  app.put('/api/admin/storefront', requireAdmin, async (c) => {
    const raw = await readJsonBody<{ content?: Partial<StorefrontContentDocument> | null }>(c);
    if (!raw || typeof raw !== 'object' || !raw.content || typeof raw.content !== 'object') {
      throw cmsValidationError('Nội dung cấu hình trang chủ không được để trống.');
    }

    const content = sanitizeStorefrontContent(raw.content);
    const contentJson = JSON.stringify(content);
    const utcNow = new Date().toISOString();

    await c.env.DB.prepare(
      `INSERT INTO storefront_settings (id, content_json, updated_at_utc)
       VALUES (?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         content_json = excluded.content_json,
         updated_at_utc = excluded.updated_at_utc`,
    )
      .bind(STOREFRONT_SETTING_DEFAULT_ID, contentJson, utcNow)
      .run();

    const dto: AdminStorefrontContentDto = {
      content,
      updatedAtUtc: utcNow,
    };

    return c.json(dto, 200);
  });
}
