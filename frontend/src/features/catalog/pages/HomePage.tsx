import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Container } from '@/shared/components';
import type { ProductSummaryDto, UsageNeed } from '@/shared/types';
import { useCart } from '@/features/cart';
import { useStorefrontContentDocument } from '@/features/content/storefrontContent';
import { trackProduct } from '@/features/marketing/meta';
import { fetchProducts } from '../api/catalogApi';
import { SuitableItemIcon } from '../components/SuitableItemIcons';
import { formatSoldCount } from '../utils/formatSocialProof';
import {
  COMBO_CURATED_IMAGE_BY_SKU,
  FALLBACK_CATALOG_PRODUCTS,
  SINGLE_BAG_VISUAL_BY_SKU,
  normalizeDimensionLabel,
} from '../data/homeCatalogMeta';
import styles from './HomePage.module.css';

const compactVndFormatter = new Intl.NumberFormat('vi-VN', {
  maximumFractionDigits: 0,
});

function formatCompactVnd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return 'Liên hệ báo giá';
  }
  return `${compactVndFormatter.format(Math.round(amount))}đ`;
}

function formatPumpInclusionLine(product: ProductSummaryDto): string | null {
  const pumps = (product.comboComponents ?? []).filter((c) => c.type === 'Pump');
  if (pumps.length === 0) return null;

  const parts = pumps.map((pump) => {
    const sku = pump.sku.toUpperCase();
    const shortName =
      sku === 'PUMP-HAND'
        ? 'bơm tay'
        : sku === 'PUMP-ELECTRIC'
          ? 'bơm điện'
          : pump.name.toLowerCase();
    return `${pump.quantity} ${shortName}`;
  });

  return `Kèm ${parts.join(' & ')}`;
}

function AddToCartPillButton({
  product,
  inCartQty,
  maxAddable,
  onAdd,
}: {
  product: ProductSummaryDto;
  inCartQty: number;
  maxAddable: number;
  onAdd: (sku: string, qty: number, maxStock: number) => void;
}) {
  const [justAdded, setJustAdded] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const isPendingPrice = product.saleStatus === 'PendingPrice' || product.priceVnd === null;
  const isOutOfStock = product.saleStatus === 'OutOfStock' || product.stockQuantity <= 0;
  const canBuy = product.isPurchasable && !isPendingPrice && !isOutOfStock;

  if (!canBuy) {
    return (
      <Link
        to={`/san-pham/${product.slug}`}
        className={`${styles.cardCtaBtn} ${isOutOfStock ? styles.cardCtaBtnMuted : ''}`}
      >
        {isPendingPrice ? 'Xem thông tin' : 'Tạm hết hàng'}
      </Link>
    );
  }

  const handleClick = () => {
    if (maxAddable <= 0) return;
    onAdd(product.sku, 1, product.stockQuantity);
    trackProduct('AddToCart', product.sku, product.name, product.priceVnd);
    setJustAdded(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => setJustAdded(false), 1500);
  };

  return (
    <button
      type="button"
      className={`${styles.cardCtaBtn} ${justAdded ? styles.cardCtaBtnAdded : ''}`}
      disabled={maxAddable <= 0}
      onClick={handleClick}
    >
      {justAdded
        ? 'Đã thêm vào giỏ ✓'
        : maxAddable <= 0
          ? 'Đã đủ số lượng kho'
          : inCartQty > 0
            ? `Thêm vào giỏ (${inCartQty})`
            : 'Thêm vào giỏ'}
    </button>
  );
}

function CardSocialProof({ product }: { product: ProductSummaryDto }) {
  const reviewCount = product.reviewCount ?? 0;
  const soldCount = product.soldCount ?? 0;
  if (reviewCount <= 0 && soldCount <= 0) {
    return null;
  }

  return (
    <div className={styles.cardSocialProof}>
      {reviewCount > 0 ? (
        <span className={styles.cardRating}>
          <span className={styles.cardStar} aria-hidden="true">
            ★
          </span>
          {(product.ratingAverage ?? 0).toFixed(1)}
        </span>
      ) : null}
      {reviewCount > 0 && soldCount > 0 ? (
        <span className={styles.cardSocialDot} aria-hidden="true">
          ·
        </span>
      ) : null}
      {soldCount > 0 ? <span>Đã bán {formatSoldCount(soldCount)}</span> : null}
    </div>
  );
}

function ComboCard({
  product,
  separatePrice,
  inCartQty,
  maxAddable,
  onAdd,
}: {
  product: ProductSummaryDto;
  separatePrice: number;
  inCartQty: number;
  maxAddable: number;
  onAdd: (sku: string, qty: number, maxStock: number) => void;
}) {
  const skuKey = product.sku.toUpperCase();
  const imageUrl =
    product.primaryImage?.imageUrl ||
    COMBO_CURATED_IMAGE_BY_SKU[skuKey] ||
    '/images/products/combo-don-tu-quan-ao.webp';
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  const subtitle = product.shortDescription || 'Bộ túi phối sẵn theo nhu cầu cất giữ';
  const bagComponents = (product.comboComponents ?? []).filter((c) => c.type === 'SingleBag');
  const accessoryComponents = (product.comboComponents ?? []).filter((c) => c.type === 'Accessory');
  const pumpLine = formatPumpInclusionLine(product);
  const isPendingPrice = product.saleStatus === 'PendingPrice' || product.priceVnd === null;

  return (
    <article className={styles.comboCard}>
      <Link to={`/san-pham/${product.slug}`} className={styles.comboMedia} aria-label={product.name}>
        {!imgFailed ? (
          <img
            src={imageUrl}
            alt={product.primaryImage?.altText || product.name}
            className={styles.cardImg}
            loading="lazy"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <span className={styles.mediaFallback}>{product.name}</span>
        )}
      </Link>

      <div className={styles.comboBody}>
        <h3 className={styles.comboTitle}>
          <Link to={`/san-pham/${product.slug}`} className={styles.cardTitleLink}>
            {product.name}
          </Link>
        </h3>

        <p className={styles.comboSubtitle}>{subtitle}</p>

        {bagComponents.length > 0 || accessoryComponents.length > 0 ? (
          <ul className={styles.comboSpecList}>
            {bagComponents.map((comp) => {
              const sizeText = normalizeDimensionLabel(comp.dimensionsLabel) ?? comp.name;
              return (
                <li key={comp.sku} className={styles.comboSpecItem}>
                  <span className={styles.specBullet} aria-hidden="true">
                    •
                  </span>
                  <span>
                    {comp.quantity} túi{' '}
                    {comp.slug ? (
                      <Link to={`/san-pham/${comp.slug}`} className={styles.specSizeLink}>
                        {sizeText}
                      </Link>
                    ) : (
                      <span className={styles.specSizeUnderline}>{sizeText}</span>
                    )}
                  </span>
                </li>
              );
            })}
            {accessoryComponents.map((comp) => (
              <li key={comp.sku} className={styles.comboSpecItem}>
                <span className={styles.specBullet} aria-hidden="true">
                  •
                </span>
                <span>
                  {comp.quantity}{' '}
                  {comp.slug ? (
                    <Link to={`/san-pham/${comp.slug}`} className={styles.specSizeLink}>
                      {comp.name}
                    </Link>
                  ) : (
                    <span className={styles.specSizeUnderline}>{comp.name}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : product.dimensionsLabel ? (
          <p className={styles.comboFallbackSpec}>{product.dimensionsLabel}</p>
        ) : null}

        {pumpLine ? <p className={styles.comboPumpLine}>{pumpLine}</p> : null}

        <div className={styles.cardFooter}>
          <CardSocialProof product={product} />
          <div className={styles.priceRow}>
            <span className={isPendingPrice ? styles.pricePending : styles.priceValue}>
              {formatCompactVnd(product.priceVnd)}
            </span>
          </div>

          {product.priceVnd !== null && separatePrice > product.priceVnd && (
            <small>
              Mua lẻ <del>{formatCompactVnd(separatePrice)}</del>
            </small>
          )}
          <AddToCartPillButton
            product={product}
            inCartQty={inCartQty}
            maxAddable={maxAddable}
            onAdd={onAdd}
          />
        </div>
      </div>
    </article>
  );
}

function SingleBagCard({
  product,
  highlighted,
  dimmed,
  inCartQty,
  maxAddable,
  onAdd,
}: {
  product: ProductSummaryDto;
  highlighted: boolean;
  dimmed: boolean;
  inCartQty: number;
  maxAddable: number;
  onAdd: (sku: string, qty: number, maxStock: number) => void;
}) {
  const skuKey = product.sku.toUpperCase();
  const fallbackVisual = SINGLE_BAG_VISUAL_BY_SKU[skuKey];
  const displayTitle = product.name;
  const imageUrl =
    product.primaryImage?.imageUrl ||
    fallbackVisual?.modelImageUrl ||
    '/images/home/bag-model-60x80.webp';

  const suitableItems =
    product.suitableItems !== undefined
      ? product.suitableItems
      : (fallbackVisual?.suitableItems ?? []);

  const isPendingPrice = product.saleStatus === 'PendingPrice' || product.priceVnd === null;

  return (
    <article
      data-bag-sku={skuKey}
      className={`${styles.bagCard} ${highlighted ? styles.bagCardHighlighted : ''} ${
        dimmed ? styles.bagCardDimmed : ''
      }`}
    >
      <Link to={`/san-pham/${product.slug}`} className={styles.bagMedia} aria-label={displayTitle}>
        {highlighted ? <span className={styles.matchBadge}>Phù hợp</span> : null}
        <img
          src={imageUrl}
          alt={product.primaryImage?.altText || displayTitle}
          className={styles.bagModelImg}
          loading="lazy"
        />
      </Link>

      <div className={styles.bagBody}>
        <h3 className={styles.bagTitle}>
          <Link to={`/san-pham/${product.slug}`} className={styles.cardTitleLink}>
            {displayTitle}
          </Link>
        </h3>

        {suitableItems.length > 0 ? (
          <div className={styles.suitableBlock}>
            <p className={styles.suitableHeading}>Phù hợp đựng</p>
            <ul className={styles.suitableGrid}>
              {suitableItems.map((item, idx) => (
                <li key={`${item.icon}-${item.label}-${idx}`} className={styles.suitableItem}>
                  <span className={styles.suitableIconBox}>
                    <SuitableItemIcon id={item.icon} className={styles.suitableIconSvg} />
                  </span>
                  <span className={styles.suitableLabel}>{item.label}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : product.shortDescription ? (
          <p className={styles.bagFallbackDesc}>{product.shortDescription}</p>
        ) : null}

        <div className={styles.cardFooter}>
          <CardSocialProof product={product} />
          <div className={styles.priceRow}>
            <span className={isPendingPrice ? styles.pricePending : styles.priceValue}>
              {formatCompactVnd(product.priceVnd)}
            </span>
          </div>

          <AddToCartPillButton
            product={product}
            inCartQty={inCartQty}
            maxAddable={maxAddable}
            onAdd={onAdd}
          />
        </div>
      </div>
    </article>
  );
}

export function HomePage() {
  const { items: cartItems, addItem } = useCart();
  const contentDoc = useStorefrontContentDocument();
  const { home } = contentDoc;

  const [allProducts, setAllProducts] = useState<ProductSummaryDto[]>([]);
  const [selectedNeed, setSelectedNeed] = useState<UsageNeed | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const bagCarouselRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);

  const updateCarouselArrows = useCallback(() => {
    const el = bagCarouselRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 8);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  }, []);

  const loadCatalog = useCallback(async (options?: { silent?: boolean; signal?: AbortSignal }) => {
    const silent = options?.silent ?? false;
    const signal = options?.signal;

    if (!silent) {
      setIsLoading(true);
    }

    try {
      const response = await fetchProducts(undefined, signal);
      if (signal?.aborted) return;
      if (response.items.length > 0) {
        setAllProducts(response.items);
      } else {
        setAllProducts([...FALLBACK_CATALOG_PRODUCTS]);
      }
    } catch {
      if (signal?.aborted) return;
      setAllProducts((prev) => (prev.length > 0 ? prev : [...FALLBACK_CATALOG_PRODUCTS]));
    } finally {
      if (!signal?.aborted && !silent) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    document.title = `${contentDoc.siteMeta.brandName || 'Tâm An'} — Túi hút chân không, Combo & Phụ kiện`;
    const controller = new AbortController();
    void loadCatalog({ signal: controller.signal });
    return () => controller.abort();
  }, [contentDoc.siteMeta.brandName, loadCatalog]);

  useEffect(() => {
    let activeController: AbortController | null = null;
    const handleSync = () => {
      if (document.visibilityState === 'hidden') return;
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;
      void loadCatalog({ silent: true, signal: controller.signal });
    };

    window.addEventListener('focus', handleSync);
    document.addEventListener('visibilitychange', handleSync);
    return () => {
      activeController?.abort();
      window.removeEventListener('focus', handleSync);
      document.removeEventListener('visibilitychange', handleSync);
    };
  }, [loadCatalog]);

  useEffect(() => {
    const el = bagCarouselRef.current;
    if (!el) return;
    el.scrollLeft = 0;
    const rafId = window.requestAnimationFrame(() => {
      if (bagCarouselRef.current) {
        bagCarouselRef.current.scrollLeft = 0;
        updateCarouselArrows();
      }
    });
    el.addEventListener('scroll', updateCarouselArrows, { passive: true });
    window.addEventListener('resize', updateCarouselArrows);
    return () => {
      window.cancelAnimationFrame(rafId);
      el.removeEventListener('scroll', updateCarouselArrows);
      window.removeEventListener('resize', updateCarouselArrows);
    };
  }, [updateCarouselArrows, allProducts.length]);

  const cartQtyBySku = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cartItems) {
      map.set(item.sku.toUpperCase(), item.quantity);
    }
    return map;
  }, [cartItems]);

  const remainingPhysicalBySku = useMemo(() => {
    const remaining = new Map<string, number>();
    const catalogMap = new Map<string, ProductSummaryDto>();

    for (const product of allProducts) {
      catalogMap.set(product.sku.toUpperCase(), product);
      if (product.type !== 'Combo') {
        remaining.set(product.sku.toUpperCase(), Math.max(0, product.stockQuantity));
      }
    }

    for (const cartItem of cartItems) {
      const skuKey = cartItem.sku.toUpperCase();
      const prod = catalogMap.get(skuKey);
      if (!prod) continue;
      if (prod.type !== 'Combo') {
        remaining.set(skuKey, Math.max(0, (remaining.get(skuKey) ?? 0) - cartItem.quantity));
      } else if (prod.comboComponents) {
        for (const comp of prod.comboComponents) {
          const compKey = comp.sku.toUpperCase();
          remaining.set(
            compKey,
            Math.max(0, (remaining.get(compKey) ?? 0) - comp.quantity * cartItem.quantity),
          );
        }
      }
    }

    return remaining;
  }, [allProducts, cartItems]);

  const getMaxAddableForProduct = useCallback(
    (product: ProductSummaryDto): number => {
      const skuKey = product.sku.toUpperCase();
      if (product.type !== 'Combo') {
        const rem = remainingPhysicalBySku.get(skuKey);
        if (rem !== undefined) {
          return Math.max(0, Math.min(99, rem));
        }
        return Math.max(0, Math.min(99, product.stockQuantity - (cartQtyBySku.get(skuKey) ?? 0)));
      }

      if (product.comboComponents && product.comboComponents.length > 0) {
        let minSets = Number.POSITIVE_INFINITY;
        for (const comp of product.comboComponents) {
          const compRem = remainingPhysicalBySku.get(comp.sku.toUpperCase()) ?? 0;
          const sets = comp.quantity > 0 ? Math.floor(compRem / comp.quantity) : 0;
          if (sets < minSets) minSets = sets;
        }
        if (Number.isFinite(minSets)) {
          return Math.max(0, Math.min(99, minSets));
        }
      }

      return Math.max(0, Math.min(99, product.stockQuantity - (cartQtyBySku.get(skuKey) ?? 0)));
    },
    [cartQtyBySku, remainingPhysicalBySku],
  );

  const combos = useMemo(
    () =>
      allProducts
        .filter((p) => p.type === 'Combo')
        .sort((a, b) => a.displayOrder - b.displayOrder),
    [allProducts],
  );

  const singleBags = useMemo(
    () =>
      allProducts
        .filter((p) => p.type === 'SingleBag')
        .sort((a, b) => a.displayOrder - b.displayOrder),
    [allProducts],
  );

  const accessoryProducts = useMemo(
    () =>
      allProducts
        .filter((p) => p.type === 'Pump' || p.type === 'Accessory')
        .sort((a, b) => a.displayOrder - b.displayOrder),
    [allProducts],
  );

  const handleToggleNeed = (need: UsageNeed) => {
    const nextNeed = selectedNeed === need ? null : need;
    setSelectedNeed(nextNeed);

    if (nextNeed && bagCarouselRef.current) {
      const firstMatching = singleBags.find((bag) =>
        bag.usageNeeds.some((u) => u.toLowerCase() === nextNeed.toLowerCase()),
      );
      if (firstMatching) {
        const cardNode = bagCarouselRef.current.querySelector<HTMLElement>(
          `[data-bag-sku="${firstMatching.sku.toUpperCase()}"]`,
        );
        if (cardNode) {
          bagCarouselRef.current.scrollTo({
            left: Math.max(0, cardNode.offsetLeft - 8),
            behavior: 'smooth',
          });
        }
      }
    }
  };

  const scrollBagCarousel = (direction: -1 | 1) => {
    const el = bagCarouselRef.current;
    if (!el) return;
    const step = Math.max(260, Math.round(el.clientWidth * 0.45));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  const bagCount = singleBags.reduce((sum, p) => sum + (cartQtyBySku.get(p.sku.toUpperCase()) ?? 0), 0);
  const giftThreshold = home.singleBagSection.giftThresholdSingleBags;
  const prices = new Map(allProducts.map((p) => [p.sku.toUpperCase(), p.priceVnd]));
  function separatePrice(product: ProductSummaryDto) {
    let total = 0;
    for (const part of product.comboComponents ?? []) {
      const price = prices.get(part.sku.toUpperCase());
      if (price == null) return 0;
      total += price * part.quantity;
    }
    return total;
  }

  const viewed = useRef(false);
  useEffect(() => {
    const el = document.getElementById('combo');
    const first = combos[0];
    if (!first || !el || viewed.current || !import.meta.env.VITE_META_PIXEL_ID) return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      viewed.current = true;
      trackProduct('ViewContent', first.sku, first.name, first.priceVnd);
      observer.disconnect();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [combos]);

  const comboCount = combos.length > 0 ? combos.length : 5;
  const secondaryCtaText = home.hero.secondaryCtaLabel.replace(/\{count\}/g, String(comboCount));
  const comboSectionTitle = home.comboSection.titleTemplate.replace(/\{count\}/g, String(comboCount));
  const publishedReviews = home.reviewsSection.reviews.filter((r) => r.isPublished);

  return (
    <div className={styles.page}>
      {/* HERO BANNER */}
      <section className={styles.heroBanner} aria-labelledby="home-hero-heading">
        <div className={styles.heroPhotoLayer} aria-hidden="true">
          <img
            src={home.hero.backgroundImageUrl || '/images/home/hero-banner.webp'}
            alt=""
            className={styles.heroPhotoImg}
            loading="eager"
            fetchPriority="high"
          />
          <div className={styles.heroGradientOverlay} />
        </div>

        <Container className={styles.heroContainer}>
          <div className={styles.heroCopy}>
            {home.hero.eyebrow ? (
              <span className={styles.heroEyebrow}>{home.hero.eyebrow}</span>
            ) : null}
            <h1 id="home-hero-heading" className={styles.heroTitle}>
              {home.hero.titleLines.map((line, idx) => (
                <Fragment key={idx}>
                  {idx > 0 ? <br /> : null}
                  {line}
                </Fragment>
              ))}
            </h1>
            {home.hero.leadLines.length > 0 ? (
              <p className={styles.heroLead}>
                {home.hero.leadLines.map((line, idx) => (
                  <Fragment key={idx}>
                    {idx > 0 ? <br /> : null}
                    {line}
                  </Fragment>
                ))}
              </p>
            ) : null}
            <div className={styles.heroActions}>
              <a href={home.hero.primaryCtaHref || '#tui-le'} className={styles.heroPrimaryBtn}>
                {home.hero.primaryCtaLabel}
              </a>
              <a href={home.hero.secondaryCtaHref || '#combo'} className={styles.heroSecondaryBtn}>
                {secondaryCtaText}
              </a>
            </div>
          </div>
        </Container>
      </section>

      {home.warranty.title || home.warranty.description ? (
        <div className={styles.warranty}>
          <b>{home.warranty.title}</b>
          <span>{home.warranty.description}</span>
        </div>
      ) : null}

      {/* SECTION 2: COMBOS */}
      <section id="combo" className={styles.band} aria-labelledby="heading-combo">
        <Container>
          <div className={styles.sectionHeaderBlock}>
            <h2 id="heading-combo" className={styles.sectionTitle}>
              {comboSectionTitle}
            </h2>
            {home.comboSection.subtitle ? (
              <p className={styles.sectionSubtitle}>{home.comboSection.subtitle}</p>
            ) : null}
          </div>

          {isLoading && combos.length === 0 ? (
            <div className={styles.comboGrid} aria-busy="true">
              {Array.from({ length: 5 }, (_, idx) => (
                <div key={idx} className={styles.skeletonCard} />
              ))}
            </div>
          ) : (
            <div className={styles.comboGrid}>
              {combos.map((product) => (
                <ComboCard
                  key={product.id}
                  product={product}
                  separatePrice={separatePrice(product)}
                  inCartQty={cartQtyBySku.get(product.sku.toUpperCase()) ?? 0}
                  maxAddable={getMaxAddableForProduct(product)}
                  onAdd={addItem}
                />
              ))}
            </div>
          )}
        </Container>
      </section>

      {/* SECTION 3: TÚI LẺ */}
      <section
        id="tui-le"
        className={`${styles.band} ${styles.bandBordered}`}
        aria-labelledby="heading-tui-le"
      >
        <Container>
          <div className={styles.bagsHeaderRow}>
            <h2 id="heading-tui-le" className={styles.sectionTitle}>
              {home.singleBagSection.title}
            </h2>

            <div className={styles.carouselArrows} aria-label="Điều hướng danh sách túi lẻ">
              <button
                type="button"
                className={`${styles.arrowBtn} ${canScrollLeft ? styles.arrowBtnActive : ''}`}
                disabled={!canScrollLeft}
                onClick={() => scrollBagCarousel(-1)}
                aria-label="Cuộn sang trái"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M15 6L9 12L15 18"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
              <button
                type="button"
                className={`${styles.arrowBtn} ${canScrollRight ? styles.arrowBtnActive : ''}`}
                disabled={!canScrollRight}
                onClick={() => scrollBagCarousel(1)}
                aria-label="Cuộn sang phải"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M9 6L15 12L9 18"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>
          </div>

          {home.singleBagSection.needChips.length > 0 ? (
            <div
              id="nhu-cau"
              className={styles.needBar}
              role="group"
              aria-label={home.singleBagSection.needFilterLabel}
            >
              <span className={styles.needBarLabel}>{home.singleBagSection.needFilterLabel}</span>

              <div className={styles.needChipList}>
                {home.singleBagSection.needChips.map((chip) => {
                  const isActive = selectedNeed === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      aria-pressed={isActive}
                      className={`${styles.needChip} ${isActive ? styles.needChipActive : ''}`}
                      onClick={() => handleToggleNeed(chip.id)}
                    >
                      <strong className={styles.needChipTitle}>{chip.title}</strong>
                      {chip.sizeSummary ? (
                        <>
                          <span className={styles.needChipDot} aria-hidden="true">
                            ·
                          </span>
                          <span className={styles.needChipSizes}>{chip.sizeSummary}</span>
                        </>
                      ) : null}
                    </button>
                  );
                })}

                {selectedNeed ? (
                  <button
                    type="button"
                    className={styles.needClearBtn}
                    onClick={() => setSelectedNeed(null)}
                  >
                    Tất cả cỡ
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {giftThreshold > 0 ? (
            <p className={styles.giftProgress} aria-live="polite">
              {bagCount >= giftThreshold
                ? home.singleBagSection.giftProgressReachedText
                : home.singleBagSection.giftProgressPendingTemplate
                    .replace(/\{remaining\}/g, String(giftThreshold - bagCount))
                    .replace(/\{threshold\}/g, String(giftThreshold))}
            </p>
          ) : null}

          <div ref={bagCarouselRef} className={styles.bagCarousel}>
            {singleBags.map((product) => {
              const matchesNeed = selectedNeed
                ? product.usageNeeds.some((u) => u.toLowerCase() === selectedNeed.toLowerCase())
                : false;
              const isDimmed = Boolean(selectedNeed) && !matchesNeed;
              return (
                <SingleBagCard
                  key={product.id}
                  product={product}
                  highlighted={matchesNeed}
                  dimmed={isDimmed}
                  inCartQty={cartQtyBySku.get(product.sku.toUpperCase()) ?? 0}
                  maxAddable={getMaxAddableForProduct(product)}
                  onAdd={addItem}
                />
              );
            })}
          </div>
        </Container>
      </section>

      {/* SECTION 4: PHỤ KIỆN HÚT CHÂN KHÔNG */}
      <section
        id="phu-kien"
        className={`${styles.band} ${styles.bandBordered}`}
        aria-labelledby="heading-phu-kien"
      >
        <Container>
          <div id="bom" className={styles.sectionHeaderBlock}>
            <h2 id="heading-phu-kien" className={styles.sectionTitle}>
              {home.accessorySection.title}
            </h2>
          </div>

          <div className={styles.accessoryGrid}>
            {accessoryProducts.map((live) => {
              const isPendingPrice = live.saleStatus === 'PendingPrice' || live.priceVnd === null;
              const imageUrl = live.primaryImage?.imageUrl || '/images/home/acc-hand-pump.webp';

              return (
                <article key={live.id} className={styles.accessoryCard}>
                  <Link
                    to={`/san-pham/${live.slug}`}
                    className={styles.accessoryMedia}
                    aria-label={live.name}
                  >
                    <img
                      src={imageUrl}
                      alt={live.primaryImage?.altText || live.name}
                      className={styles.accessoryImg}
                      loading="lazy"
                    />
                  </Link>

                  <div className={styles.accessoryBody}>
                    <h3 className={styles.accessoryTitle}>
                      <Link to={`/san-pham/${live.slug}`} className={styles.cardTitleLink}>
                        {live.name}
                      </Link>
                    </h3>

                    <div className={styles.cardFooter}>
                      <CardSocialProof product={live} />
                      <div className={styles.priceRow}>
                        <span className={isPendingPrice ? styles.pricePending : styles.priceValue}>
                          {formatCompactVnd(live.priceVnd)}
                        </span>
                      </div>

                      <AddToCartPillButton
                        product={live}
                        inCartQty={cartQtyBySku.get(live.sku.toUpperCase()) ?? 0}
                        maxAddable={getMaxAddableForProduct(live)}
                        onAdd={addItem}
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </Container>
      </section>

      {/* SECTION 5: HƯỚNG DẪN SỬ DỤNG */}
      <section
        id="huong-dan-su-dung"
        className={`${styles.band} ${styles.bandBordered} ${styles.guideBand}`}
        aria-labelledby="heading-huong-dan"
      >
        <Container>
          <div className={styles.sectionHeaderBlock}>
            <h2 id="heading-huong-dan" className={styles.sectionTitle}>
              {home.usageGuideSection.title}
            </h2>
          </div>

          <ol className={styles.guideGrid}>
            {home.usageGuideSection.steps.map((step, idx) => (
              <li key={`${step.stepNumber}-${idx}`} className={styles.guideCard}>
                <div className={styles.guideMedia}>
                  <img
                    src={step.imageUrl || '/images/home/guide-step-1.webp'}
                    alt={step.imageAlt || step.title}
                    className={styles.guideImg}
                    loading="lazy"
                  />
                </div>
                <div className={styles.guideBody}>
                  <div className={styles.guideHeadingRow}>
                    <span className={styles.stepBadge} aria-hidden="true">
                      {step.stepNumber || idx + 1}
                    </span>
                    <h3 className={styles.guideStepTitle}>{step.title}</h3>
                  </div>
                  <p className={styles.guideStepDesc}>{step.description}</p>
                </div>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      {/* SECTION 6: ĐÁNH GIÁ TỪ KHÁCH HÀNG */}
      <section id="danh-gia" className={styles.band}>
        <Container>
          <h2 className={styles.sectionTitle}>{home.reviewsSection.title}</h2>
          {publishedReviews.length ? (
            <div className={styles.reviewGrid}>
              {publishedReviews.map((r) => (
                <figure key={r.id || r.customer + r.product + r.text}>
                  {r.imageUrl ? <img src={r.imageUrl} alt={r.product} loading="lazy" /> : null}
                  <blockquote>{r.text}</blockquote>
                  <figcaption>
                    {r.customer}
                    {r.product ? ` · ${r.product}` : ''}
                  </figcaption>
                </figure>
              ))}
            </div>
          ) : (
            <p>{home.reviewsSection.emptyText}</p>
          )}
        </Container>
      </section>
    </div>
  );
}
