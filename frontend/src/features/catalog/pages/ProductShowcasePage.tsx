import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { trackProduct } from '@/features/marketing/meta';
import { Link } from 'react-router-dom';
import { useCart } from '@/features/cart';
import { useStorefrontContentDocument } from '@/features/content/storefrontContent';
import { fetchProducts } from '../api/catalogApi';
import {
  HERO_ANNOTATIONS,
  SHOWCASE_PRODUCTS,
  mergeCatalogIntoShowcase,
  type HeroAnnotation,
  type ResolvedShowcaseProduct,
} from '../data/showcaseProducts';
import type { ProductSummaryDto } from '@/shared/types';
import styles from './ProductShowcasePage.module.css';

const vndFormatter = new Intl.NumberFormat('vi-VN', {
  maximumFractionDigits: 0,
});

function formatPriceVnd(price: number | null): string {
  if (price === null || !Number.isFinite(price)) {
    return 'Liên hệ báo giá';
  }
  return `${vndFormatter.format(Math.round(price))}đ`;
}

const ANNOTATION_POSITION_CLASS: Record<HeroAnnotation['position'], string> = {
  leftTop: styles.posLeftTop,
  leftBottom: styles.posLeftBottom,
  rightTop: styles.posRightTop,
  rightMid: styles.posRightMid,
  rightBottom: styles.posRightBottom,
};

function getSlotClassName(offset: number): string {
  switch (offset) {
    case 0:
      return styles.slotCenter;
    case -1:
      return styles.slotLeft1;
    case 1:
      return styles.slotRight1;
    case -2:
      return styles.slotLeft2;
    case 2:
      return styles.slotRight2;
    case -3:
      return styles.slotLeft3;
    default:
      return styles.slotRight3;
  }
}

export function ProductShowcasePage() {
  const { addItem } = useCart();
  const contentDoc = useStorefrontContentDocument();
  const showcaseCfg = contentDoc.showcase;

  const [catalogItems, setCatalogItems] = useState<ProductSummaryDto[]>([]);

  const products = useMemo<ResolvedShowcaseProduct[]>(() => {
    const bySku = new Map<string, ProductSummaryDto>();
    for (const item of catalogItems) {
      bySku.set(item.sku.toUpperCase(), item);
    }

    if (showcaseCfg.featuredItems && showcaseCfg.featuredItems.length > 0) {
      return showcaseCfg.featuredItems.map((preset) => {
        const live = bySku.get(preset.sku.toUpperCase());
        const fallbackPreset = SHOWCASE_PRODUCTS.find(
          (p) => p.sku.toUpperCase() === preset.sku.toUpperCase(),
        );
        return {
          ...preset,
          slug: live?.slug || preset.slug || fallbackPreset?.slug || preset.sku.toLowerCase(),
          dimensionsLabel: live?.dimensionsLabel ?? preset.dimensionsLabel,
          fallbackPriceVnd: fallbackPreset?.fallbackPriceVnd ?? 0,
          fallbackStock: fallbackPreset?.fallbackStock ?? 50,
          priceVnd: live?.priceVnd ?? fallbackPreset?.fallbackPriceVnd ?? null,
          stockQuantity: live ? live.stockQuantity : (fallbackPreset?.fallbackStock ?? 50),
          isPurchasable: live ? live.isPurchasable : true,
        };
      });
    }

    return mergeCatalogIntoShowcase(catalogItems);
  }, [catalogItems, showcaseCfg.featuredItems]);

  const heroAnnotations: readonly HeroAnnotation[] =
    showcaseCfg.heroAnnotations && showcaseCfg.heroAnnotations.length > 0
      ? showcaseCfg.heroAnnotations
      : HERO_ANNOTATIONS;

  // Start on index 1 (Túi 80×60 cm) or 2 (Bơm điện 55W) — center flagship bag framed cleanly by neighbors
  const [virtualIndex, setVirtualIndex] = useState(1);
  const [heroVisible, setHeroVisible] = useState(false);
  const [editorialVisible, setEditorialVisible] = useState(false);
  const [addedSku, setAddedSku] = useState<string | null>(null);

  const heroRef = useRef<HTMLElement | null>(null);
  const carouselSectionRef = useRef<HTMLElement | null>(null);
  const editorialRef = useRef<HTMLElement | null>(null);
  const addedTimerRef = useRef<number | null>(null);
  const swipeStartXRef = useRef<number | null>(null);

  useEffect(() => {
    document.title = 'Sản phẩm nổi bật — Tâm An Túi Hút Chân Không';
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchProducts(undefined, controller.signal)
      .then((res) => {
        if (res.items.length > 0) {
          setCatalogItems(res.items);
        }
      })
      .catch(() => {
        // Keep seamless fallback data when viewing frontend standalone without backend
      });
    return () => controller.abort();
  }, []);

  // Trigger smooth staggered Hero reveal right after mount
  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      setHeroVisible(true);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Reveal editorial lifestyle copy cleanly when scrolled into view
  useEffect(() => {
    const target = editorialRef.current;
    if (!target) return;

    if (typeof IntersectionObserver === 'undefined') {
      setEditorialVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setEditorialVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.22 },
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current !== null) {
        window.clearTimeout(addedTimerRef.current);
      }
    };
  }, []);

  const count = products.length;
  const activeRealIndex = ((virtualIndex % count) + count) % count;
  const activeProduct = products[activeRealIndex];

  const handleStep = useCallback((delta: number) => {
    setVirtualIndex((prev) => prev + delta);
  }, []);

  // Keyboard navigation for the carousel when focused or when carousel is on screen
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (event.key === 'ArrowRight') {
        handleStep(1);
      } else if (event.key === 'ArrowLeft') {
        handleStep(-1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleStep]);

  // Subtle 2.5D mouse parallax inside Hero section (pure CSS custom properties, zero re-renders)
  const handleHeroPointerMove = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse') return;
    const node = heroRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    node.style.setProperty('--mx', nx.toFixed(3));
    node.style.setProperty('--my', ny.toFixed(3));
  }, []);

  const handleHeroPointerLeave = useCallback(() => {
    const node = heroRef.current;
    if (!node) return;
    node.style.setProperty('--mx', '0');
    node.style.setProperty('--my', '0');
  }, []);

  // Touch/mouse horizontal drag inside dark carousel
  const handleStagePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    swipeStartXRef.current = event.clientX;
  }, []);

  const handleStagePointerUp = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (swipeStartXRef.current === null) return;
      const dx = event.clientX - swipeStartXRef.current;
      swipeStartXRef.current = null;
      if (Math.abs(dx) >= 42) {
        handleStep(dx < 0 ? 1 : -1);
      }
    },
    [handleStep],
  );

  const handleAddToBasket = useCallback(() => {
    if (!activeProduct) return;
    addItem(activeProduct.sku, 1, activeProduct.stockQuantity);
    trackProduct('AddToCart', activeProduct.sku, activeProduct.displayTitle, activeProduct.priceVnd);
    setAddedSku(activeProduct.sku);
    if (addedTimerRef.current !== null) {
      window.clearTimeout(addedTimerRef.current);
    }
    addedTimerRef.current = window.setTimeout(() => {
      setAddedSku(null);
    }, 1800);
  }, [activeProduct, addItem]);

  const handleSelectDot = useCallback(
    (targetRealIndex: number) => {
      let diff = targetRealIndex - activeRealIndex;
      if (diff > count / 2) diff -= count;
      if (diff < -count / 2) diff += count;
      setVirtualIndex((prev) => prev + diff);
    },
    [activeRealIndex, count],
  );

  const scrollToCarousel = useCallback(() => {
    carouselSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  // Virtualized 7-slot track around virtualIndex so infinite wrapping glides with zero teleportation
  const visibleSlots = useMemo(() => {
    return [-3, -2, -1, 0, 1, 2, 3].map((offset) => {
      const slotVirtual = virtualIndex + offset;
      const realIdx = ((slotVirtual % count) + count) % count;
      return {
        slotVirtual,
        offset,
        product: products[realIdx],
      };
    });
  }, [virtualIndex, count, products]);

  const isJustAdded = activeProduct ? addedSku === activeProduct.sku : false;

  return (
    <div className={styles.page}>
      {/* =====================================================================
          SECTION 1: HERO ORBITAL SHOWCASE (00:00 - 00:01)
         ===================================================================== */}
      <section
        ref={heroRef}
        className={`${styles.heroSection} ${heroVisible ? styles.heroVisible : ''}`}
        aria-labelledby="showcase-hero-title"
        onPointerMove={handleHeroPointerMove}
        onPointerLeave={handleHeroPointerLeave}
      >
        <div className={styles.heroStage}>
          <div className={styles.orbitRing} aria-hidden="true" />

          {/* Floating Hero Product Centerpiece */}
          <div className={styles.heroProductWrap}>
            <img
              src={showcaseCfg.heroImageUrl || '/images/showcase/tui-80x60.png'}
              alt={showcaseCfg.heroImageAlt || showcaseCfg.heroTitle}
              className={styles.heroProductImg}
              width={640}
              height={760}
              decoding="async"
            />
          </div>

          {/* 3 Floating Detail Cutouts (Valve, Teal Double-Zipper Clip, Soft Linen Fold) */}
          <div className={`${styles.accentItem} ${styles.accentValve}`} aria-hidden="true">
            <img
              src="/images/showcase/accent-valve.png"
              alt=""
              className={styles.accentImg}
              width={180}
              height={180}
              decoding="async"
            />
          </div>

          <div className={`${styles.accentItem} ${styles.accentLinen}`} aria-hidden="true">
            <img
              src="/images/showcase/accent-linen.png"
              alt=""
              className={styles.accentImg}
              width={200}
              height={200}
              decoding="async"
            />
          </div>

          <div className={`${styles.accentItem} ${styles.accentZipper}`} aria-hidden="true">
            <img
              src="/images/showcase/accent-zipper.png"
              alt=""
              className={styles.accentImg}
              width={180}
              height={180}
              decoding="async"
            />
          </div>

          {/* 5 Orbiting Feature Annotations */}
          {heroAnnotations.map((note) => (
            <div
              key={note.id}
              className={`${styles.annotation} ${ANNOTATION_POSITION_CLASS[note.position] ?? styles.posRightTop}`}
              style={{ transitionDelay: `${note.delayMs}ms` }}
            >
              <span className={styles.annotationDot} aria-hidden="true" />
              <span>{note.label}</span>
            </div>
          ))}
        </div>

        <div className={styles.heroCaption}>
          <h1 id="showcase-hero-title" className={styles.heroTitle}>
            {showcaseCfg.heroTitle}
          </h1>
          <p className={styles.heroSubtitle}>{showcaseCfg.heroSubtitle}</p>

          <div className={styles.mobileAnnotationRow} aria-label="Điểm nổi bật của sản phẩm">
            {heroAnnotations.map((note) => (
              <span key={note.id} className={styles.mobileAnnotationChip}>
                <span className={styles.annotationDot} aria-hidden="true" />
                {note.label}
              </span>
            ))}
          </div>

          <button
            type="button"
            className={styles.heroScrollCue}
            onClick={scrollToCarousel}
          >
            <span>{showcaseCfg.heroCtaLabel}</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 5V19M12 19L6 13M12 19L18 13"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </section>

      {/* =====================================================================
          SECTION 2: DARK INTERACTIVE PERSPECTIVE CAROUSEL (00:02 - 00:03)
         ===================================================================== */}
      <section
        ref={carouselSectionRef}
        className={styles.carouselSection}
        aria-labelledby="showcase-carousel-heading"
        aria-roledescription="carousel"
      >
        <header className={styles.carouselHeader}>
          <h2 id="showcase-carousel-heading" className={styles.carouselEyebrowHeading}>
            {showcaseCfg.carouselEyebrow}
          </h2>
          <p className={styles.carouselSubheading}>
            {showcaseCfg.carouselSubheading}
          </p>
        </header>

        <div
          className={styles.carouselStage}
          onPointerDown={handleStagePointerDown}
          onPointerUp={handleStagePointerUp}
        >
          {/* Ambient radial glow matching the currently centered item */}
          {activeProduct ? (
            <>
              <div
                className={styles.ambientGlow}
                style={{
                  background: `radial-gradient(ellipse at center, ${activeProduct.glowColor} 0%, rgba(10, 8, 7, 0) 72%)`,
                }}
                aria-hidden="true"
              />
              <div
                className={styles.ambientGlowCore}
                style={{
                  background: `radial-gradient(ellipse at center, ${activeProduct.glowColor} 0%, rgba(10, 8, 7, 0) 70%)`,
                }}
                aria-hidden="true"
              />
            </>
          ) : null}

          {visibleSlots.map(({ slotVirtual, offset, product }) => {
            const isCenter = offset === 0;
            const imgScaleStyle: CSSProperties | undefined = product.scaleFactor
              ? { transform: `scale(${product.scaleFactor})` }
              : undefined;

            return (
              <button
                key={slotVirtual}
                type="button"
                className={`${styles.carouselSlot} ${getSlotClassName(offset)}`}
                onClick={() => {
                  if (!isCenter) {
                    setVirtualIndex(slotVirtual);
                  }
                }}
                aria-label={
                  isCenter
                    ? `${product.displayTitle} — đang chọn`
                    : `Xem ${product.displayTitle}`
                }
                aria-current={isCenter ? 'true' : undefined}
                tabIndex={Math.abs(offset) <= 2 ? 0 : -1}
              >
                <img
                  src={product.imageUrl}
                  alt={product.imageAlt}
                  className={styles.carouselImg}
                  style={imgScaleStyle}
                  loading="eager"
                  decoding="async"
                />
              </button>
            );
          })}
        </div>

        {activeProduct ? (
          <div key={activeProduct.sku} className={styles.carouselMeta}>
            <h3
              className={styles.activeProductName}
              style={{ color: activeProduct.titleColor }}
            >
              {activeProduct.displayTitle}
            </h3>
            <p className={styles.activeProductDesc}>{activeProduct.subtitle}</p>
            <div className={styles.activeProductPriceRow}>
              <span className={styles.activeDimensionTag}>
                {activeProduct.dimensionsLabel}
              </span>
              <span className={styles.activePriceText}>
                {formatPriceVnd(activeProduct.priceVnd)}
              </span>
            </div>
          </div>
        ) : null}

        <div className={styles.carouselControls}>
          <button
            type="button"
            className={styles.arrowButton}
            onClick={() => handleStep(-1)}
            aria-label="Sản phẩm trước"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M15 6L9 12L15 18"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <button
            type="button"
            className={`${styles.addBasketButton} ${
              isJustAdded ? styles.addBasketButtonAdded : ''
            }`}
            onClick={handleAddToBasket}
          >
            {isJustAdded ? 'Đã thêm vào giỏ ✓' : 'Thêm vào giỏ'}
          </button>

          <button
            type="button"
            className={styles.arrowButton}
            onClick={() => handleStep(1)}
            aria-label="Sản phẩm tiếp theo"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M9 6L15 12L9 18"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>

        {activeProduct ? (
          <div className={styles.carouselSecondaryRow}>
            <Link
              to={`/san-pham/${activeProduct.slug}`}
              className={styles.detailTextLink}
            >
              Xem chi tiết {activeProduct.displayTitle.toLowerCase()} →
            </Link>

            <div className={styles.dotRow} role="tablist" aria-label="Chọn nhanh sản phẩm">
              {products.map((item, idx) => (
                <button
                  key={item.sku}
                  type="button"
                  role="tab"
                  aria-selected={idx === activeRealIndex}
                  aria-label={item.displayTitle}
                  className={`${styles.dotBtn} ${
                    idx === activeRealIndex ? styles.dotBtnActive : ''
                  }`}
                  onClick={() => handleSelectDot(idx)}
                />
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {/* =====================================================================
          SECTION 3: LIFESTYLE EDITORIAL SPLIT BANNER (00:04)
         ===================================================================== */}
      <section
        ref={editorialRef}
        className={`${styles.editorialSection} ${
          editorialVisible ? styles.editorialVisible : ''
        }`}
        aria-labelledby="showcase-editorial-heading"
      >
        <div className={styles.editorialMediaLayer} aria-hidden="true">
          <img
            src={showcaseCfg.editorial.backgroundImageUrl || '/images/showcase/lifestyle-editorial.jpg'}
            alt=""
            className={styles.editorialBgImage}
            loading="lazy"
            decoding="async"
          />
          <div className={styles.editorialGradientVeil} />
        </div>

        <div className={styles.editorialInner}>
          <div className={styles.editorialCopy}>
            <span className={styles.editorialEyebrow}>{showcaseCfg.editorial.eyebrow}</span>
            <h2 id="showcase-editorial-heading" className={styles.editorialHeading}>
              {showcaseCfg.editorial.heading}
            </h2>
            <p className={styles.editorialBody}>{showcaseCfg.editorial.body}</p>

            <div className={styles.editorialMetrics}>
              {showcaseCfg.editorial.metrics.map((metric, idx) => (
                <div key={`${metric.value}-${idx}`}>
                  <span className={styles.metricValue}>{metric.value}</span>
                  <span className={styles.metricLabel}>{metric.label}</span>
                </div>
              ))}
            </div>

            <div className={styles.editorialActions}>
              <Link to={showcaseCfg.editorial.primaryCtaTo || '/#combo'} className={styles.editorialPrimaryCta}>
                {showcaseCfg.editorial.primaryCtaLabel}
              </Link>
              <Link to={showcaseCfg.editorial.secondaryCtaTo || '/'} className={styles.editorialSecondaryCta}>
                {showcaseCfg.editorial.secondaryCtaLabel}
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
