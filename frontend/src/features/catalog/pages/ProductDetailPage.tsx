import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { trackProduct } from '@/features/marketing/meta';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ApiError } from '@/shared/api';
import { Alert, Container } from '@/shared/components';
import type {
  ComboComponentDto,
  ProductDetailDto,
  ProductReviewSummaryDto,
  ProductType,
} from '@/shared/types';
import { useCart } from '@/features/cart';
import { useStorefrontContentDocument } from '@/features/content/storefrontContent';
import { fetchProductBySlug } from '../api/catalogApi';
import { ProductReviewsSection } from '../components/ProductReviewsSection';
import { StarRating } from '../components/StarRating';
import { SuitableItemIcon } from '../components/SuitableItemIcons';
import { formatSoldCount } from '../utils/formatSocialProof';
import styles from './ProductDetailPage.module.css';

const THUMBNAIL_SLOT_LABELS: Record<ProductType, readonly string[]> = {
  Combo: ['Ảnh chính', 'Bên trong combo', 'Đang dùng', 'So sánh cỡ'],
  SingleBag: ['Ảnh chính', 'Khóa kéo & van', 'Đang dùng', 'So sánh cỡ'],
  Pump: ['Ảnh chính', 'Đầu hút', 'Đang dùng', 'Kích thước'],
  Accessory: ['Ảnh chính', 'Chi tiết', 'Đang dùng', 'Bao bì'],
};

const compactVndFormatter = new Intl.NumberFormat('vi-VN', {
  maximumFractionDigits: 0,
});

function formatCompactVnd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return 'Chưa có giá';
  }
  return `${compactVndFormatter.format(Math.round(amount))}đ`;
}

function getCategoryBreadcrumb(type: ProductType): { label: string; to: string } {
  if (type === 'Combo') {
    return { label: 'Combo', to: '/#combo' };
  }
  if (type === 'SingleBag') {
    return { label: 'Túi lẻ', to: '/#tui-le' };
  }
  if (type === 'Accessory') {
    return { label: 'Phụ kiện', to: '/#phu-kien' };
  }
  return { label: 'Bơm', to: '/#bom' };
}

function formatBreadcrumbProductName(product: ProductDetailDto): string {
  if (product.type === 'Combo') {
    const trimmed = product.name.replace(/^Combo\s+/i, '').trim();
    if (trimmed) {
      return trimmed;
    }
  }
  return product.name;
}

function getShortPumpLabel(name: string): string {
  if (/bơm\s*tay/i.test(name)) {
    return 'bơm tay';
  }
  if (/bơm\s*điện/i.test(name)) {
    return 'bơm điện';
  }
  return name.toLowerCase();
}

function buildComboSummaryHeading(product: ProductDetailDto): string {
  const parts: string[] = [];

  const totalBags = product.comboComponents
    .filter((comp) => comp.type === 'SingleBag')
    .reduce((sum, comp) => sum + comp.quantity, 0);

  if (totalBags > 0) {
    parts.push(`${totalBags} túi`);
  }

  for (const comp of product.comboComponents) {
    if (comp.type === 'Pump') {
      parts.push(`${comp.quantity} ${getShortPumpLabel(comp.name)}`);
    } else if (comp.type !== 'SingleBag') {
      parts.push(`${comp.quantity} ${comp.name.toLowerCase()}`);
    }
  }

  if (parts.length === 0) {
    return product.dimensionsLabel ? `Gồm ${product.dimensionsLabel}` : 'Thành phần combo';
  }
  if (parts.length === 1) {
    return `Gồm ${parts[0]}`;
  }
  if (parts.length === 2) {
    return `Gồm ${parts[0]} và ${parts[1]}`;
  }
  return `Gồm ${parts.slice(0, -1).join(', ')} và ${parts[parts.length - 1]}`;
}

function formatComboComponentBullet(comp: ComboComponentDto): {
  label: string;
  isEmphasis: boolean;
} {
  if (comp.type === 'SingleBag') {
    const label = comp.dimensionsLabel
      ? `${comp.quantity} túi ${comp.dimensionsLabel}`
      : `${comp.quantity} ${comp.name.toLowerCase()}`;
    return { label, isEmphasis: false };
  }

  if (comp.type === 'Pump') {
    return {
      label: `Kèm ${comp.quantity} ${getShortPumpLabel(comp.name)}`,
      isEmphasis: true,
    };
  }

  return {
    label: `${comp.quantity} × ${comp.name}`,
    isEmphasis: false,
  };
}

function getRelatedHeading(type: ProductType): string {
  if (type === 'Combo') {
    return 'Combo khác';
  }
  if (type === 'SingleBag') {
    return 'Cỡ túi lẻ khác';
  }
  if (type === 'Accessory') {
    return 'Phụ kiện khác';
  }
  return 'Sản phẩm liên quan';
}

export function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const { items: cartItems, addItem } = useCart();
  const contentDoc = useStorefrontContentDocument();
  const detailCfg = contentDoc.productDetail;
  const giftThreshold = contentDoc.home.singleBagSection.giftThresholdSingleBags;

  const initialOpenReviewForm = searchParams.get('writeReview') === '1';
  const prefillOrderCode = searchParams.get('orderCode') ?? '';
  const prefillPhone = searchParams.get('phone') ?? '';

  const [product, setProduct] = useState<ProductDetailDto | null>(null);
  const [liveReviewSummary, setLiveReviewSummary] = useState<ProductReviewSummaryDto | null>(null);
  const viewed = useRef('');
  useEffect(() => {
    if (!product || viewed.current === product.sku) return;
    viewed.current = product.sku;
    trackProduct('ViewContent', product.sku, product.name, product.priceVnd);
  }, [product]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});
  const [addedFeedback, setAddedFeedback] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<string>('suitable');

  const detailTabs = useMemo(() => {
    const base: Array<{ id: string; label: string; content?: string }> = [
      { id: 'suitable', label: detailCfg.suitableTabLabel || 'Phù hợp để đựng' },
      { id: 'usage', label: detailCfg.usageTabLabel || 'Cách dùng' },
      { id: 'warranty', label: detailCfg.warrantyTabLabel || 'Bảo hành' },
    ];
    for (const extra of product?.detailTabs ?? []) {
      if (extra?.title) {
        base.push({
          id: `extra-${extra.id}`,
          label: extra.title,
          content: extra.content,
        });
      }
    }
    return base;
  }, [detailCfg.suitableTabLabel, detailCfg.usageTabLabel, detailCfg.warrantyTabLabel, product?.detailTabs]);

  const safeSlug = slug ?? '';

  useEffect(() => {
    if (!safeSlug) {
      setIsLoading(false);
      setErrorMessage('Đường dẫn sản phẩm không hợp lệ.');
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setErrorMessage(null);
    setSelectedImageIdx(0);
    setQuantity(1);
    setAddedFeedback(null);
    setBrokenUrls({});
    setActiveTab('suitable');
    setLiveReviewSummary(null);

    fetchProductBySlug(safeSlug, controller.signal)
      .then((detail) => {
        setProduct(detail);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setProduct(null);
        setErrorMessage(
          error instanceof ApiError
            ? error.message
            : 'Không thể tải thông tin chi tiết sản phẩm.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [safeSlug]);

  // Silently refresh product detail when returning from Admin tab
  useEffect(() => {
    if (!safeSlug) return;
    let activeController: AbortController | null = null;

    const handleSync = () => {
      if (document.visibilityState === 'hidden') return;
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;

      fetchProductBySlug(safeSlug, controller.signal)
        .then((detail) => {
          if (controller.signal.aborted) return;
          setProduct(detail);
          setBrokenUrls({});
          setSelectedImageIdx((prev) => (prev < detail.images.length ? prev : 0));
        })
        .catch(() => {
          // Keep currently visible detail on silent background refresh failure
        });
    };

    window.addEventListener('focus', handleSync);
    document.addEventListener('visibilitychange', handleSync);
    return () => {
      activeController?.abort();
      window.removeEventListener('focus', handleSync);
      document.removeEventListener('visibilitychange', handleSync);
    };
  }, [safeSlug]);

  const handleSummaryLoaded = useCallback((summary: ProductReviewSummaryDto) => {
    setLiveReviewSummary(summary);
  }, []);

  const scrollToReviews = () => {
    document.getElementById('danh-gia-san-pham')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };

  useEffect(() => {
    if (!isLoading && product && initialOpenReviewForm) {
      const timer = window.setTimeout(() => {
        document.getElementById('danh-gia-san-pham')?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 150);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [isLoading, product, initialOpenReviewForm]);

  const inCartQty = product
    ? (cartItems.find((i) => i.sku.toUpperCase() === product.sku.toUpperCase())?.quantity ?? 0)
    : 0;
  const maxAddable = product
    ? Math.max(0, Math.min(99, product.stockQuantity - inCartQty))
    : 0;

  useEffect(() => {
    if (maxAddable > 0 && quantity > maxAddable) {
      setQuantity(maxAddable);
    }
  }, [maxAddable, quantity]);

  if (isLoading) {
    return (
      <Container className={styles.page}>
        <Alert tone="info">Đang tải thông tin sản phẩm...</Alert>
      </Container>
    );
  }

  if (errorMessage || !product) {
    return (
      <Container className={styles.page}>
        <Alert tone="danger" title="Không tìm thấy sản phẩm">
          {errorMessage ?? 'Sản phẩm bạn tìm không tồn tại hoặc đã ngừng kinh doanh.'}
        </Alert>
        <div>
          <Link to="/" className={styles.inlineLink}>
            ← Quay về trang chủ Tâm An
          </Link>
        </div>
      </Container>
    );
  }

  const images = product.images ?? [];
  const validImages = images.filter(
    (img) => Boolean(img.imageUrl) && !brokenUrls[img.imageUrl],
  );
  const resolvedImageIdx = selectedImageIdx < validImages.length ? selectedImageIdx : 0;
  const activeImage = validImages[resolvedImageIdx] ?? null;
  const activeUrl = activeImage?.imageUrl;
  const showMainImage = Boolean(activeUrl);

  const slotLabels = THUMBNAIL_SLOT_LABELS[product.type];
  const slotCount = Math.max(4, validImages.length);

  const isPendingPrice = product.saleStatus === 'PendingPrice' || product.priceVnd === null;
  const isOutOfStock = product.saleStatus === 'OutOfStock' || product.stockQuantity <= 0;
  const isLowStock = !isOutOfStock && product.stockQuantity <= 5;
  const effectivePurchasable = product.isPurchasable && product.stockQuantity > 0;

  const effectiveQty = maxAddable > 0 ? Math.min(quantity, maxAddable) : 1;
  const canDecrement = maxAddable > 0 && effectiveQty > 1;
  const canIncrement = maxAddable > 0 && effectiveQty < maxAddable;

  const categoryCrumb = getCategoryBreadcrumb(product.type);
  const relatedProducts = (product.relatedProducts ?? []).slice(0, 3);

  const handleAddToCart = () => {
    if (!effectivePurchasable || maxAddable <= 0) return;
    const qtyToAdd = Math.min(quantity, maxAddable);
    addItem(product.sku, qtyToAdd, product.stockQuantity);
    trackProduct('AddToCart', product.sku, product.name, product.priceVnd, qtyToAdd);
    setAddedFeedback(qtyToAdd);
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIdx: number) => {
    let nextIdx: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIdx = (currentIdx + 1) % detailTabs.length;
    } else if (event.key === 'ArrowLeft') {
      nextIdx = (currentIdx - 1 + detailTabs.length) % detailTabs.length;
    } else if (event.key === 'Home') {
      nextIdx = 0;
    } else if (event.key === 'End') {
      nextIdx = detailTabs.length - 1;
    }

    if (nextIdx !== null) {
      event.preventDefault();
      const nextTab = detailTabs[nextIdx];
      setActiveTab(nextTab.id);
      document.getElementById(`product-tab-${nextTab.id}`)?.focus();
    }
  };

  return (
    <Container className={styles.page}>
      <nav className={styles.breadcrumb} aria-label="Đường dẫn trang">
        <Link to="/" className={styles.breadcrumbLink}>
          Trang chủ
        </Link>
        <span className={styles.breadcrumbSep} aria-hidden="true">
          ›
        </span>
        <Link to={categoryCrumb.to} className={styles.breadcrumbLink}>
          {categoryCrumb.label}
        </Link>
        <span className={styles.breadcrumbSep} aria-hidden="true">
          ›
        </span>
        <span className={styles.breadcrumbCurrent} aria-current="page">
          {formatBreadcrumbProductName(product)}
        </span>
      </nav>

      <section className={styles.purchaseGrid} aria-label="Thông tin và chọn mua sản phẩm">
        <div className={styles.galleryColumn}>
          <div className={`${styles.mainImageFrame} ${showMainImage ? styles.mainImageFilled : ''}`}>
            {showMainImage && activeUrl ? (
              <img
                src={activeUrl}
                alt={activeImage?.altText || product.name}
                className={styles.mainImage}
                onError={() => setBrokenUrls((prev) => ({ ...prev, [activeUrl]: true }))}
              />
            ) : (
              <div className={styles.mainImageFallback}>
                <strong>{product.name}</strong>
                <span>{product.dimensionsLabel || `SKU: ${product.sku}`}</span>
              </div>
            )}
          </div>

          <div className={styles.thumbGrid}>
            {Array.from({ length: slotCount }, (_, idx) => {
              const img = validImages[idx];
              const slotLabel = slotLabels[idx] ?? `Ảnh ${idx + 1}`;

              if (img) {
                const isSelected = idx === resolvedImageIdx;
                return (
                  <button
                    key={`${img.imageUrl}-${idx}`}
                    type="button"
                    aria-label={`Xem ${img.altText || slotLabel}`}
                    aria-pressed={isSelected}
                    className={`${styles.thumbButton} ${isSelected ? styles.thumbButtonActive : ''}`}
                    onClick={() => setSelectedImageIdx(idx)}
                  >
                    <img
                      src={img.imageUrl}
                      alt={img.altText || slotLabel}
                      className={styles.thumbImage}
                      onError={() =>
                        setBrokenUrls((prev) => ({ ...prev, [img.imageUrl]: true }))
                      }
                    />
                  </button>
                );
              }

              return (
                <div key={`slot-${idx}`} className={styles.thumbPlaceholder} aria-hidden="true">
                  <span>{slotLabel}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className={styles.infoColumn}>
          <h1 className={styles.productTitle}>{product.name}</h1>

          <div className={styles.socialProofBar} aria-label="Đánh giá và lượt đã bán">
            <button
              type="button"
              className={styles.ratingTrigger}
              onClick={scrollToReviews}
              aria-label="Xem chi tiết đánh giá sản phẩm"
            >
              {(liveReviewSummary?.totalCount ?? product.reviewCount ?? 0) > 0 ? (
                <>
                  <span className={styles.ratingAvgText}>
                    {(liveReviewSummary?.averageRating ?? product.ratingAverage ?? 0).toFixed(1)}
                  </span>
                  <StarRating
                    value={liveReviewSummary?.averageRating ?? product.ratingAverage ?? 0}
                    size={16}
                  />
                </>
              ) : (
                <span className={styles.noRatingText}>Chưa có đánh giá</span>
              )}
            </button>

            <span className={styles.socialSep} aria-hidden="true" />

            <button
              type="button"
              className={styles.reviewCountTrigger}
              onClick={scrollToReviews}
            >
              <strong>{liveReviewSummary?.totalCount ?? product.reviewCount ?? 0}</strong>{' '}
              <span>Đánh giá</span>
            </button>

            <span className={styles.socialSep} aria-hidden="true" />

            <span className={styles.soldStat}>
              <span>Đã bán</span>{' '}
              <strong>{formatSoldCount(product.soldCount ?? 0)}</strong>
            </span>
          </div>

          {product.shortDescription ? (
            <p className={styles.shortDesc}>{product.shortDescription}</p>
          ) : null}

          <div className={styles.priceBlock}>
            {isPendingPrice ? (
              <>
                <span className={styles.pricePending}>Chưa có giá</span>
                <span className={styles.sampleBadge}>chờ duyệt giá</span>
              </>
            ) : (
              <>
                <span className={styles.priceValue}>{formatCompactVnd(product.priceVnd)}</span>
                {product.isSamplePrice ? (
                  <span className={styles.sampleBadge}>giá mẫu, chưa duyệt</span>
                ) : null}
                {isOutOfStock ? (
                  <span className={styles.outOfStockBadge}>Tạm hết hàng</span>
                ) : null}
              </>
            )}
          </div>

          {product.comboComponents.length > 0 ? (
            <div className={styles.compositionSection}>
              <h2 className={styles.compositionHeading}>{buildComboSummaryHeading(product)}</h2>
              <ul className={styles.compositionList}>
                {product.comboComponents.map((comp) => {
                  const { label, isEmphasis } = formatComboComponentBullet(comp);
                  return (
                    <li
                      key={comp.sku}
                      className={isEmphasis ? styles.compositionItemBold : styles.compositionItem}
                    >
                      <Link to={`/san-pham/${comp.slug}`} className={styles.compositionLink}>
                        {label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <div className={styles.specSection}>
              {product.dimensionsLabel ? (
                <p className={styles.specLine}>
                  Quy cách: <strong>{product.dimensionsLabel}</strong>
                </p>
              ) : null}
              {product.type === 'SingleBag' && giftThreshold > 0 ? (
                <p className={styles.promoNote}>
                  {detailCfg.singleBagPromoTemplate.replace(/\{threshold\}/g, String(giftThreshold))}
                </p>
              ) : null}
            </div>
          )}

          <div className={styles.buySection}>
            {effectivePurchasable ? (
              <>
                <div className={styles.buyActionRow}>
                  <div
                    className={`${styles.pillQuantity} ${maxAddable <= 0 ? styles.pillQuantityDisabled : ''}`}
                    role="group"
                    aria-label="Chọn số lượng sản phẩm"
                  >
                    <button
                      type="button"
                      className={styles.qtyStepBtn}
                      disabled={!canDecrement}
                      aria-label="Giảm số lượng sản phẩm"
                      onClick={() => {
                        if (canDecrement) {
                          setQuantity(effectiveQty - 1);
                          setAddedFeedback(null);
                        }
                      }}
                    >
                      −
                    </button>
                    <output className={styles.qtyValue} aria-live="polite" aria-atomic="true">
                      {maxAddable > 0 ? effectiveQty : 0}
                    </output>
                    <button
                      type="button"
                      className={styles.qtyStepBtn}
                      disabled={!canIncrement}
                      aria-label="Tăng số lượng sản phẩm"
                      onClick={() => {
                        if (canIncrement) {
                          setQuantity(effectiveQty + 1);
                          setAddedFeedback(null);
                        }
                      }}
                    >
                      +
                    </button>
                  </div>

                  <button
                    type="button"
                    className={styles.addToCartBtn}
                    disabled={maxAddable <= 0}
                    onClick={handleAddToCart}
                  >
                    {maxAddable > 0 ? 'Thêm vào giỏ' : 'Đã đạt tối đa kho trong giỏ'}
                  </button>
                </div>

                {isLowStock ? (
                  <p className={styles.lowStockNote} aria-live="polite">
                    Chỉ còn {product.stockQuantity} sản phẩm trong kho.
                  </p>
                ) : null}

                {addedFeedback !== null ? (
                  <Alert tone="success" title="Đã thêm vào giỏ hàng">
                    Đã thêm {addedFeedback} × {product.name}.{' '}
                    <Link to="/gio-hang" className={styles.inlineLink}>
                      Xem giỏ hàng →
                    </Link>
                  </Alert>
                ) : inCartQty > 0 ? (
                  <p className={styles.cartHint}>
                    Trong giỏ đã có <strong>{inCartQty}</strong> sản phẩm này
                    {maxAddable > 0
                      ? ` (có thể thêm tối đa ${maxAddable} nữa)`
                      : ' (đã đạt tối đa tồn kho)'}
                    .{' '}
                    <Link to="/gio-hang" className={styles.inlineLink}>
                      Xem giỏ hàng
                    </Link>
                  </p>
                ) : null}
              </>
            ) : (
              <Alert
                tone="warning"
                title={
                  isOutOfStock
                    ? 'Sản phẩm hiện đang tạm hết hàng'
                    : 'Sản phẩm chưa có giá duyệt'
                }
              >
                {isOutOfStock
                  ? 'Kho hiện còn 0 sản phẩm nên chưa thể thêm vào giỏ hàng. Vui lòng quay lại sau khi cửa hàng nhập thêm.'
                  : 'Sản phẩm hiện đang chờ chủ cửa hàng cập nhật giá chính thức trước khi mở bán.'}
              </Alert>
            )}
          </div>
        </div>
      </section>

      <section className={styles.tabsSection} aria-label="Thông tin chi tiết sản phẩm">
        <div className={styles.tabList} role="tablist" aria-label="Chi tiết sản phẩm">
          {detailTabs.map((tab, idx) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`product-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`product-tabpanel-${tab.id}`}
                tabIndex={isSelected ? 0 : -1}
                className={`${styles.tabButton} ${isSelected ? styles.tabButtonActive : ''}`}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(event) => handleTabKeyDown(event, idx)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div
          id={`product-tabpanel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`product-tab-${activeTab}`}
          className={styles.tabPanel}
        >
          {activeTab === 'suitable' ? (
            <>
              {product.suitableItems && product.suitableItems.length > 0 ? (
                <ul className={styles.suitableChipList}>
                  {product.suitableItems.map((item, idx) => (
                    <li key={`${item.icon}-${item.label}-${idx}`} className={styles.suitableChip}>
                      <SuitableItemIcon id={item.icon} className={styles.suitableChipIcon} />
                      <span>{item.label}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <p>
                {product.description ||
                  product.shortDescription ||
                  'Đang cập nhật mô tả chi tiết cho sản phẩm này.'}
              </p>
            </>
          ) : null}

          {activeTab === 'usage' ? (
            <p>{product.usageGuide || detailCfg.defaultUsageGuide}</p>
          ) : null}

          {activeTab === 'warranty' ? (
            <p>
              {product.warrantyInfo || detailCfg.defaultWarrantyInfo}{' '}
              {detailCfg.warrantyPolicyLinkLabel ? (
                <>
                  <Link
                    to={detailCfg.warrantyPolicyLinkTo || '/thong-tin/doi-tra'}
                    className={styles.inlineLink}
                  >
                    {detailCfg.warrantyPolicyLinkLabel}
                  </Link>
                  .
                </>
              ) : null}
            </p>
          ) : null}

          {activeTab.startsWith('extra-') ? (
            <p>
              {detailTabs.find((t) => t.id === activeTab)?.content ||
                'Đang cập nhật nội dung.'}
            </p>
          ) : null}
        </div>
      </section>

      <ProductReviewsSection
        productSlug={product.slug}
        productName={product.name}
        initialOpenForm={initialOpenReviewForm}
        prefillOrderCode={prefillOrderCode}
        prefillPhone={prefillPhone}
        onSummaryLoaded={handleSummaryLoaded}
      />

      {relatedProducts.length > 0 ? (
        <section className={styles.relatedSection} aria-labelledby="related-products-heading">
          <h2 id="related-products-heading" className={styles.relatedHeading}>
            {getRelatedHeading(product.type)}
          </h2>

          <div className={styles.relatedGrid}>
            {relatedProducts.map((rel) => {
              const relImageUrl = rel.primaryImage?.imageUrl;
              const showRelImage = Boolean(relImageUrl) && !brokenUrls[relImageUrl!];
              const relOutOfStock = rel.saleStatus === 'OutOfStock' || rel.stockQuantity <= 0;
              const relPendingPrice = rel.saleStatus === 'PendingPrice' || rel.priceVnd === null;

              return (
                <article key={rel.id} className={styles.relatedCard}>
                  <Link
                    to={`/san-pham/${rel.slug}`}
                    className={`${styles.relatedMedia} ${showRelImage ? styles.relatedMediaFilled : styles.relatedMediaEmpty}`}
                    aria-label={rel.name}
                  >
                    {showRelImage && relImageUrl ? (
                      <img
                        src={relImageUrl}
                        alt={rel.primaryImage?.altText || rel.name}
                        className={styles.relatedImg}
                        loading="lazy"
                        onError={() =>
                          setBrokenUrls((prev) => ({ ...prev, [relImageUrl]: true }))
                        }
                      />
                    ) : (
                      <span className={styles.relatedPlaceholderText}>Ảnh {rel.name}</span>
                    )}
                  </Link>

                  <div className={styles.relatedBody}>
                    <h3 className={styles.relatedTitle}>
                      <Link to={`/san-pham/${rel.slug}`} className={styles.relatedTitleLink}>
                        {rel.name}
                      </Link>
                    </h3>

                    {(rel.reviewCount ?? 0) > 0 || (rel.soldCount ?? 0) > 0 ? (
                      <div className={styles.relatedSocialRow}>
                        {(rel.reviewCount ?? 0) > 0 ? (
                          <span className={styles.relatedRatingChip}>
                            <span className={styles.relatedStarIcon} aria-hidden="true">
                              ★
                            </span>
                            {(rel.ratingAverage ?? 0).toFixed(1)}
                          </span>
                        ) : null}
                        {(rel.reviewCount ?? 0) > 0 && (rel.soldCount ?? 0) > 0 ? (
                          <span className={styles.relatedSocialDot} aria-hidden="true">
                            ·
                          </span>
                        ) : null}
                        {(rel.soldCount ?? 0) > 0 ? (
                          <span>Đã bán {formatSoldCount(rel.soldCount)}</span>
                        ) : null}
                      </div>
                    ) : null}

                    <div className={styles.relatedFooter}>
                      <div className={styles.relatedPriceRow}>
                        {relPendingPrice ? (
                          <span className={styles.relatedPricePending}>Chưa có giá</span>
                        ) : (
                          <span className={styles.relatedPrice}>
                            {formatCompactVnd(rel.priceVnd)}
                          </span>
                        )}
                        {!relPendingPrice && relOutOfStock ? (
                          <span className={styles.relatedOutBadge}>Hết hàng</span>
                        ) : null}
                      </div>

                      <Link to={`/san-pham/${rel.slug}`} className={styles.relatedDetailBtn}>
                        Xem chi tiết
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}
    </Container>
  );
}
