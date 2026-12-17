import { useEffect, useState } from 'react';
import { Badge } from '@/shared/components';
import type { AdminProductSummaryDto, ProductSaleStatus } from '@/shared/types';
import styles from '../pages/CombosAdminPage.module.css';

const compactVndFormatter = new Intl.NumberFormat('vi-VN', {
  maximumFractionDigits: 0,
});

export function formatCompactVnd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return 'Liên hệ báo giá';
  }
  return `${compactVndFormatter.format(Math.round(amount))}đ`;
}

export function normalizeDimensionLabel(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const match = raw.trim().match(/^(\d+)\s*[×xX]\s*(\d+)\s*(cm)?$/i);
  if (!match) return raw.trim();
  const a = Number(match[1]);
  const b = Number(match[2]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return raw.trim();
  return `${Math.min(a, b)}×${Math.max(a, b)} cm`;
}

export function getShortPumpName(sku: string, fallbackName: string): string {
  const upper = sku.toUpperCase();
  if (upper === 'PUMP-HAND' || /bơm\s*tay/i.test(fallbackName)) return 'bơm tay';
  if (upper === 'PUMP-ELECTRIC' || /bơm\s*điện/i.test(fallbackName)) return 'bơm điện';
  return fallbackName.toLowerCase();
}

export interface PreviewComponentLine {
  sku: string;
  name: string;
  type: AdminProductSummaryDto['type'];
  dimensionsLabel: string | null;
  quantity: number;
  unitPriceVnd: number | null;
  stockQuantity: number;
}

export interface ComboStorefrontPreviewProps {
  name: string;
  shortDescription: string;
  dimensionsLabel: string;
  imageUrl: string | null;
  priceVnd: number | null;
  saleStatus: ProductSaleStatus;
  components: PreviewComponentLine[];
  separatePrice: number;
  hasMissingComponentPrice: boolean;
  bomStock: number;
  limitingComponentName: string | null;
}

export function ComboStorefrontPreview({
  name,
  shortDescription,
  dimensionsLabel,
  imageUrl,
  priceVnd,
  saleStatus,
  components,
  separatePrice,
  hasMissingComponentPrice,
  bomStock,
  limitingComponentName,
}: ComboStorefrontPreviewProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  const bagLines = components.filter((c) => c.type === 'SingleBag');
  const accessoryLines = components.filter((c) => c.type === 'Accessory');
  const pumpLines = components.filter((c) => c.type === 'Pump');

  const pumpText =
    pumpLines.length > 0
      ? `Kèm ${pumpLines.map((p) => `${p.quantity} ${getShortPumpName(p.sku, p.name)}`).join(' & ')}`
      : null;

  const isPendingPrice = saleStatus === 'PendingPrice' || priceVnd === null || priceVnd <= 0;
  const isDiscontinued = saleStatus === 'Discontinued';
  const isOutOfStock = saleStatus === 'OutOfStock' || bomStock <= 0;
  const canBuy = !isDiscontinued && !isPendingPrice && !isOutOfStock;

  const showSeparateLine =
    !hasMissingComponentPrice && priceVnd !== null && separatePrice > priceVnd;
  const savingsVnd =
    !hasMissingComponentPrice && priceVnd !== null && separatePrice > 0
      ? separatePrice - priceVnd
      : null;
  const savingsPct =
    savingsVnd !== null && separatePrice > 0 ? Math.round((savingsVnd / separatePrice) * 100) : null;

  const ctaLabel = isDiscontinued
    ? 'Ẩn khỏi trang chủ'
    : isPendingPrice
      ? 'Xem thông tin'
      : isOutOfStock
        ? 'Tạm hết hàng'
        : 'Thêm vào giỏ';

  return (
    <div className={styles.previewRail}>
      <div className={styles.previewShell}>
        <div className={styles.previewEyebrow}>
          <span>Xem trước thẻ trang chủ</span>
          <Badge tone={isDiscontinued ? 'neutral' : canBuy ? 'success' : 'warning'}>
            {isDiscontinued ? 'Đang ẩn' : canBuy ? 'Mở bán' : 'Khóa mua'}
          </Badge>
        </div>

        <article className={styles.sfCard} aria-label="Xem trước thẻ Combo trên trang chủ">
          <div className={`${styles.sfMedia} ${imageUrl && !imgFailed ? styles.sfMediaWithImg : ''}`}>
            {imageUrl && !imgFailed ? (
              <img
                src={imageUrl}
                alt={name || 'Ảnh đại diện combo'}
                onError={() => setImgFailed(true)}
              />
            ) : (
              <span>Chưa có ảnh đại diện Combo</span>
            )}
          </div>

          <div className={styles.sfBody}>
            <h3 className={styles.sfTitle}>{name.trim() || 'Tên Combo mới'}</h3>
            <p className={styles.sfSubtitle}>
              {shortDescription.trim() || 'Mô tả ngắn về nhu cầu sử dụng của combo này.'}
            </p>

            {bagLines.length > 0 || accessoryLines.length > 0 ? (
              <ul className={styles.sfSpecList}>
                {bagLines.map((comp) => {
                  const sizeLabel = normalizeDimensionLabel(comp.dimensionsLabel) ?? comp.name;
                  return (
                    <li key={comp.sku} className={styles.sfSpecItem}>
                      <span className={styles.sfSpecBullet}>•</span>
                      <span>
                        {comp.quantity} túi <span className={styles.sfSpecLink}>{sizeLabel}</span>
                      </span>
                    </li>
                  );
                })}
                {accessoryLines.map((comp) => (
                  <li key={comp.sku} className={styles.sfSpecItem}>
                    <span className={styles.sfSpecBullet}>•</span>
                    <span>
                      {comp.quantity} <span className={styles.sfSpecLink}>{comp.name}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : dimensionsLabel.trim() ? (
              <p className={styles.sfSubtitle}>{dimensionsLabel}</p>
            ) : null}

            {pumpText ? <p className={styles.sfPumpLine}>{pumpText}</p> : null}

            <div className={styles.sfFooter}>
              <span className={isPendingPrice ? styles.sfPricePending : styles.sfPrice}>
                {formatCompactVnd(priceVnd)}
              </span>

              {showSeparateLine ? (
                <small className={styles.sfSeparate}>
                  Mua lẻ <del>{formatCompactVnd(separatePrice)}</del>
                </small>
              ) : null}

              <div className={`${styles.sfCta} ${!canBuy ? styles.sfCtaMuted : ''}`}>
                {ctaLabel}
              </div>
            </div>
          </div>
        </article>

        <div className={styles.previewDiagnostics}>
          <div className={styles.previewDiagRow}>
            <span className={styles.previewDiagLabel}>Tổng nếu mua lẻ từng món</span>
            <span className={styles.previewDiagVal}>
              {components.length === 0
                ? 'Chưa chọn món nào'
                : hasMissingComponentPrice
                  ? 'Có món chưa có giá'
                  : formatCompactVnd(separatePrice)}
            </span>
          </div>

          <div className={styles.previewDiagRow}>
            <span className={styles.previewDiagLabel}>Khách tiết kiệm được</span>
            {savingsVnd === null ? (
              <span className={styles.previewDiagVal}>—</span>
            ) : savingsVnd > 0 ? (
              <span className={`${styles.previewDiagVal} ${styles.previewDiagSavings}`}>
                Tiết kiệm {formatCompactVnd(savingsVnd)} (-{savingsPct}%)
              </span>
            ) : (
              <span className={`${styles.previewDiagVal} ${styles.previewDiagWarn}`}>
                Chưa rẻ hơn mua lẻ
              </span>
            )}
          </div>

          <div className={styles.previewDiagRow}>
            <span className={styles.previewDiagLabel}>Kho ghép tối đa được</span>
            <span
              className={`${styles.previewDiagVal} ${
                bomStock <= 0
                  ? styles.previewDiagDanger
                  : bomStock <= 5
                    ? styles.previewDiagWarn
                    : styles.previewDiagSavings
              }`}
            >
              {components.length === 0 ? '—' : `${bomStock} bộ`}
            </span>
          </div>

          {limitingComponentName ? (
            <div className={styles.previewDiagRow}>
              <span className={styles.previewDiagLabel}>Giới hạn bởi</span>
              <span className={styles.previewDiagVal}>{limitingComponentName}</span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
