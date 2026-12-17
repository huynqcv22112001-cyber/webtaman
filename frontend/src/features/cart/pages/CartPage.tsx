import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '@/shared/api';
import {
  Alert,
  Badge,
  Button,
  Card,
  Container,
  EmptyState,
  QuantitySelector,
  SectionHeading,
} from '@/shared/components';
import type { CheckoutQuoteResponse, ProductSummaryDto } from '@/shared/types';
import { formatVnd } from '@/shared/utils';
import { fetchProducts } from '@/features/catalog/api/catalogApi';
import { requestCheckoutQuote } from '@/features/checkout';
import { useStorefrontContentDocument } from '@/features/content/storefrontContent';
import { useCart } from '../store/CartContext';
import styles from './CartPage.module.css';

interface CartThumbnailProps {
  imageUrl?: string | null;
  alt: string;
  to?: string;
  variant?: 'item' | 'gift';
  isBroken: boolean;
  onImageError: (url: string) => void;
}

function CartThumbnail({
  imageUrl,
  alt,
  to,
  variant = 'item',
  isBroken,
  onImageError,
}: CartThumbnailProps) {
  const showImage = Boolean(imageUrl) && !isBroken;
  const frameClassName = [
    styles.thumbFrame,
    variant === 'gift' ? styles.thumbFrameGift : styles.thumbFrameItem,
    showImage ? styles.thumbFrameFilled : styles.thumbFramePlaceholder,
  ].join(' ');

  const content =
    showImage && imageUrl ? (
      <img
        src={imageUrl}
        alt={alt}
        className={styles.thumbImg}
        loading="lazy"
        onError={() => onImageError(imageUrl)}
      />
    ) : (
      <span className={styles.thumbPlaceholderIcon} aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          <rect
            x="3.5"
            y="4.5"
            width="17"
            height="15"
            rx="2.5"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <circle cx="9" cy="9.5" r="1.5" fill="currentColor" />
          <path
            d="M5.5 17L10 12.5L13 15.5L15.5 13L18.5 17"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );

  if (to) {
    return (
      <Link to={to} className={frameClassName} aria-label={`Xem chi tiết ${alt}`}>
        {content}
      </Link>
    );
  }

  return <div className={frameClassName}>{content}</div>;
}

export function CartPage() {
  const { items, totalQuantity, updateQuantity, removeItem, clearCart } = useCart();
  const contentDoc = useStorefrontContentDocument();
  const configuredGiftThreshold = contentDoc.home.singleBagSection.giftThresholdSingleBags;
  const [quote, setQuote] = useState<CheckoutQuoteResponse | null>(null);
  const [catalogBySku, setCatalogBySku] = useState<Map<string, ProductSummaryDto>>(
    () => new Map(),
  );
  const [brokenImageUrls, setBrokenImageUrls] = useState<Record<string, boolean>>({});
  const [isQuoting, setIsQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const handleImageError = (url: string) => {
    setBrokenImageUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchProducts(undefined, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const next = new Map<string, ProductSummaryDto>();
        for (const p of res.items) {
          next.set(p.sku.toUpperCase(), p);
        }
        setCatalogBySku(next);
      })
      .catch(() => {
        // Ignore silent catalog lookup error; quote endpoint remains authoritative
      });
    return () => controller.abort();
  }, [items.length]);

  useEffect(() => {
    if (items.length === 0) {
      setQuote(null);
      setQuoteError(null);
      setIsQuoting(false);
      return;
    }

    const controller = new AbortController();
    setIsQuoting(true);
    setQuoteError(null);

    requestCheckoutQuote(
      { items: items.map((i) => ({ sku: i.sku, quantity: i.quantity })) },
      controller.signal,
    )
      .then((res) => {
        setQuote(res);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setQuote(null);
        setQuoteError(
          error instanceof ApiError
            ? error.message
            : 'Không thể tính báo giá giỏ hàng từ máy chủ Tâm An.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsQuoting(false);
        }
      });

    return () => controller.abort();
  }, [items]);

  const quoteLinesBySku = new Map(
    (quote?.purchaseLines ?? []).map((line) => [line.sku.toUpperCase(), line]),
  );

  const hasStockConflict = items.some((item) => {
    const skuKey = item.sku.toUpperCase();
    const priced = quoteLinesBySku.get(skuKey);
    const catalogItem = catalogBySku.get(skuKey);
    const availableStock = priced?.availableStock ?? catalogItem?.stockQuantity;
    return availableStock !== undefined && item.quantity > availableStock;
  });

  const canProceedToShipping = !isQuoting && !quoteError && !hasStockConflict && Boolean(quote);

  const defaultGiftProduct = useMemo(() => {
    const bySku = catalogBySku.get('PUMP-HAND');
    if (bySku) return bySku;
    for (const product of catalogBySku.values()) {
      if (product.type === 'Pump' && product.slug.includes('bom-tay')) {
        return product;
      }
    }
    return undefined;
  }, [catalogBySku]);

  const remainingForGift =
    quote && quote.giftThresholdSingleBags > 0
      ? Math.max(0, quote.giftThresholdSingleBags - quote.qualifyingSingleBagCount)
      : null;

  return (
    <Container className={styles.page}>
      <SectionHeading
        eyebrow="Bước 1 · Giỏ hàng"
        title="Giỏ hàng của bạn"
        description="Kiểm tra sản phẩm đã chọn trước khi nhập thông tin nhận hàng. Đơn giá, quà tặng và tạm tính được đồng bộ trực tiếp từ máy chủ Tâm An."
        action={
          items.length > 0 ? (
            <Button type="button" variant="ghost" onClick={clearCart}>
              Xóa tất cả
            </Button>
          ) : undefined
        }
      />

      {quoteError ? (
        <Alert tone="danger" title="Không thể tính báo giá giỏ hàng">
          {quoteError}
        </Alert>
      ) : null}

      {items.length === 0 ? (
        <EmptyState
          title="Giỏ hàng hiện đang trống"
          description="Hãy chọn combo gợi ý hoặc các cỡ túi hút chân không lẻ phù hợp với nhu cầu của gia đình bạn."
          action={
            <div className={styles.emptyActionRow}>
              <Link to="/" className={styles.emptyActionLink}>
                Quay lại chọn sản phẩm
              </Link>
            </div>
          }
        />
      ) : (
        <div className={styles.layout}>
          <div className={styles.itemsColumn}>
            {items.map((item) => {
              const skuKey = item.sku.toUpperCase();
              const priced = quoteLinesBySku.get(skuKey);
              const catalogItem = catalogBySku.get(skuKey);
              const availableStock = priced?.availableStock ?? catalogItem?.stockQuantity;
              const isOverStock =
                availableStock !== undefined && item.quantity > availableStock;
              const selectorMax =
                availableStock !== undefined && availableStock > 0
                  ? Math.min(99, availableStock)
                  : 99;

              const productName =
                priced?.productName ?? catalogItem?.name ?? `Mã sản phẩm: ${item.sku}`;
              const productPath = catalogItem?.slug ? `/san-pham/${catalogItem.slug}` : undefined;
              const imageUrl = catalogItem?.primaryImage?.imageUrl;
              const imageAlt = catalogItem?.primaryImage?.altText || productName;

              return (
                <Card key={item.sku} padding="md">
                  <div className={styles.itemRow}>
                    <div className={styles.itemMain}>
                      <CartThumbnail
                        imageUrl={imageUrl}
                        alt={imageAlt}
                        to={productPath}
                        variant="item"
                        isBroken={Boolean(imageUrl && brokenImageUrls[imageUrl])}
                        onImageError={handleImageError}
                      />

                      <div className={styles.itemInfo}>
                        <p className={styles.itemSku}>
                          {productPath ? (
                            <Link to={productPath} className={styles.itemTitleLink}>
                              {productName}
                            </Link>
                          ) : (
                            productName
                          )}
                        </p>
                        <p className={styles.itemNote}>
                          SKU: {item.sku}
                          {priced ? (
                            <>
                              {' '}
                              · Đơn giá: <strong>{formatVnd(priced.unitPriceVnd)}</strong> · Thành
                              tiền: <strong>{formatVnd(priced.lineTotalVnd)}</strong>
                            </>
                          ) : isQuoting ? (
                            ' · Đang tính đơn giá...'
                          ) : null}
                        </p>
                        {availableStock !== undefined ? (
                          <div
                            className={`${styles.itemStockMeta} ${
                              availableStock <= 0 || isOverStock ? styles.itemStockDanger : ''
                            }`}
                          >
                            <span>
                              {availableStock <= 0
                                ? 'Sản phẩm đã hết hàng trong kho'
                                : isOverStock
                                  ? `Kho hiện chỉ còn ${availableStock} sản phẩm (bạn đang chọn ${item.quantity})`
                                  : `Còn ${availableStock} sản phẩm trong kho`}
                            </span>
                            {isOverStock && availableStock > 0 ? (
                              <Button
                                type="button"
                                variant="secondary"
                                onClick={() =>
                                  updateQuantity(item.sku, availableStock, availableStock)
                                }
                              >
                                Giảm về {availableStock}
                              </Button>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className={styles.itemControls}>
                      <QuantitySelector
                        value={item.quantity}
                        min={1}
                        max={selectorMax}
                        disabled={availableStock === 0}
                        ariaLabel={`Số lượng sản phẩm ${item.sku}`}
                        onChange={(next) => updateQuantity(item.sku, next, availableStock)}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => removeItem(item.sku)}
                      >
                        Xóa
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            })}

            {quote && quote.giftLines.length > 0 ? (
              quote.giftLines.map((gift) => {
                const giftCatalogItem = catalogBySku.get(gift.sku.toUpperCase());
                const giftImageUrl = giftCatalogItem?.primaryImage?.imageUrl;
                const giftImageAlt = giftCatalogItem?.primaryImage?.altText || gift.productName;
                const giftPath = giftCatalogItem?.slug
                  ? `/san-pham/${giftCatalogItem.slug}`
                  : undefined;

                return (
                  <Card key={gift.sku} padding="md" className={styles.giftSlot}>
                    <div className={styles.giftRow}>
                      <CartThumbnail
                        imageUrl={giftImageUrl}
                        alt={giftImageAlt}
                        to={giftPath}
                        variant="gift"
                        isBroken={Boolean(giftImageUrl && brokenImageUrls[giftImageUrl])}
                        onImageError={handleImageError}
                      />
                      <div className={styles.giftContent}>
                        <div className={styles.giftHeader}>
                          <p className={styles.giftTitle}>
                            {giftPath ? (
                              <Link to={giftPath} className={styles.itemTitleLink}>
                                {gift.productName} × {gift.quantity}
                              </Link>
                            ) : (
                              `${gift.productName} × ${gift.quantity}`
                            )}
                          </p>
                          <Badge tone="gift">Quà tặng · 0 ₫</Badge>
                        </div>
                        <p className={styles.giftDesc}>
                          Bạn đã đạt ngưỡng {quote.qualifyingSingleBagCount} túi lẻ (≥{' '}
                          {quote.giftThresholdSingleBags} túi lẻ). Dòng quà tặng được hệ thống tự
                          động cộng và quản lý số lượng.
                        </p>
                      </div>
                    </div>
                  </Card>
                );
              })
            ) : (
              <Card padding="md" className={styles.giftSlot}>
                <div className={styles.giftRow}>
                  <CartThumbnail
                    imageUrl={defaultGiftProduct?.primaryImage?.imageUrl}
                    alt={
                      defaultGiftProduct?.primaryImage?.altText || 'Bơm tay hút chân không quà tặng'
                    }
                    to={defaultGiftProduct?.slug ? `/san-pham/${defaultGiftProduct.slug}` : undefined}
                    variant="gift"
                    isBroken={Boolean(
                      defaultGiftProduct?.primaryImage?.imageUrl &&
                        brokenImageUrls[defaultGiftProduct.primaryImage.imageUrl],
                    )}
                    onImageError={handleImageError}
                  />
                  <div className={styles.giftContent}>
                    <div className={styles.giftHeader}>
                      <p className={styles.giftTitle}>Quà tặng bơm tay miễn phí (0 ₫)</p>
                      <Badge tone="gift">
                        Ngưỡng ≥ {quote?.giftThresholdSingleBags ?? configuredGiftThreshold} túi lẻ
                      </Badge>
                    </div>
                    <p className={styles.giftDesc}>
                      {remainingForGift !== null && remainingForGift > 0
                        ? `Bạn đang có ${quote?.qualifyingSingleBagCount ?? 0} túi lẻ. Thêm ${remainingForGift} túi lẻ nữa để nhận miễn phí 1 bơm tay 0 ₫ (túi trong combo không cộng vào ngưỡng này).`
                        : `Mua từ ${quote?.giftThresholdSingleBags ?? configuredGiftThreshold} túi lẻ trở lên để nhận miễn phí 1 bơm tay 0 ₫.`}
                    </p>
                  </div>
                </div>
              </Card>
            )}
          </div>

          <aside className={styles.summaryColumn} aria-label="Tóm tắt giỏ hàng">
            <Card padding="lg" className={styles.summaryCard}>
              <h2 className={styles.summaryTitle}>Tóm tắt đơn tạm tính</h2>

              <dl className={styles.summaryList}>
                <div className={styles.summaryRow}>
                  <dt>Tổng số lượng sản phẩm</dt>
                  <dd>{totalQuantity}</dd>
                </div>
                <div className={styles.summaryRow}>
                  <dt>Tạm tính</dt>
                  <dd>
                    {isQuoting
                      ? 'Đang tính...'
                      : quote
                        ? formatVnd(quote.subtotalVnd)
                        : '—'}
                  </dd>
                </div>
                <div className={styles.summaryRow}>
                  <dt>Quà tặng tự động</dt>
                  <dd>
                    {quote && quote.giftLines.length > 0
                      ? `${quote.giftLines.reduce((s, g) => s + g.quantity, 0)} bơm tay · 0 ₫`
                      : 'Chưa đạt ngưỡng'}
                  </dd>
                </div>
                <div className={styles.summaryRow}>
                  <dt>Phí giao hàng</dt>
                  <dd>Tính ở bước sau</dd>
                </div>
              </dl>

              <hr className={styles.summaryDivider} />

              <div className={styles.summaryActions}>
                <Link
                  to="/dat-hang/nhan-hang"
                  aria-disabled={!canProceedToShipping}
                  className={`${styles.primaryLink} ${
                    !canProceedToShipping ? styles.primaryLinkDisabled : ''
                  }`}
                >
                  Tiếp tục đến thông tin nhận hàng
                </Link>
                <Link to="/" className={styles.secondaryLink}>
                  Tiếp tục mua sắm
                </Link>
              </div>
            </Card>
          </aside>
        </div>
      )}
    </Container>
  );
}
