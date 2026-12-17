import { memo, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  adminApi,
  ApiError,
  invalidateQueryPrefix,
} from '@/shared/api';
import {
  Alert,
  Badge,
  Button,
  CloseIcon,
  FormField,
} from '@/shared/components';
import type { ProductSaleStatus } from '@/shared/types';
import {
  formatNumberVi,
  formatVnd,
  PRODUCT_SALE_STATUS_META,
} from '@/shared/utils';
import { dailyOperationsApi } from '../api/dailyOperationsApi';
import type { AdminStockAlertItemDto } from '../types/dailyOperations';
import styles from './StockAlertHandleDrawer.module.css';

export type StockHandleMode = 'Import' | 'Export' | 'Adjustment' | 'PricingStatus';

export interface PreviewStockHandleUpdate {
  productId: string;
  nextStockQuantity: number;
  nextLowStockThreshold: number;
  nextPriceVnd: number | null;
  nextIsSamplePrice: boolean;
  nextSaleStatus: ProductSaleStatus;
}

export interface StockAlertHandleDrawerProps {
  item: AdminStockAlertItemDto;
  initialMode?: StockHandleMode;
  isUsingPreview: boolean;
  onClose: () => void;
  onHandledLive: () => void;
  onHandledPreview: (update: PreviewStockHandleUpdate) => void;
}

function resolveDefaultMode(item: AdminStockAlertItemDto, explicit?: StockHandleMode): StockHandleMode {
  if (explicit) return explicit;
  if (item.recommendedAction === 'SetPriceAndOpen') return 'PricingStatus';
  if (item.recommendedAction === 'ClearanceOrExport') return 'Export';
  return 'Import';
}

function resolveDefaultQuantity(item: AdminStockAlertItemDto, mode: StockHandleMode): string {
  if (mode === 'Import') {
    return String(item.suggestedRestockQuantity > 0 ? item.suggestedRestockQuantity : 20);
  }
  if (mode === 'Export') {
    const suggestedExport = Math.max(1, Math.min(item.stockQuantity, Math.round(item.stockQuantity * 0.25)));
    return String(suggestedExport);
  }
  return String(item.stockQuantity);
}

export const StockAlertHandleDrawer = memo(function StockAlertHandleDrawer({
  item,
  initialMode,
  isUsingPreview,
  onClose,
  onHandledLive,
  onHandledPreview,
}: StockAlertHandleDrawerProps) {
  const defaultMode = resolveDefaultMode(item, initialMode);

  const [mode, setMode] = useState<StockHandleMode>(defaultMode);
  const [quantityInput, setQuantityInput] = useState<string>(() =>
    resolveDefaultQuantity(item, defaultMode),
  );
  const [thresholdInput, setThresholdInput] = useState<string>(String(item.lowStockThreshold));
  const [autoSyncSaleStatus, setAutoSyncSaleStatus] = useState<boolean>(true);
  const [referenceCode, setReferenceCode] = useState<string>('');
  const [note, setNote] = useState<string>('');

  // Pricing & SaleStatus mode state
  const [priceInput, setPriceInput] = useState<string>(
    item.priceVnd !== null ? String(item.priceVnd) : '',
  );
  const [isSamplePrice, setIsSamplePrice] = useState<boolean>(
    item.recommendedAction === 'SetPriceAndOpen' ? false : item.isSamplePrice,
  );
  const [saleStatus, setSaleStatus] = useState<ProductSaleStatus>(
    item.recommendedAction === 'SetPriceAndOpen' ? 'Available' : item.saleStatus,
  );

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'warning' | 'danger' | 'info';
    title: string;
    detail: string;
  } | null>(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isSubmitting, onClose]);

  function handleSwitchMode(nextMode: StockHandleMode) {
    setMode(nextMode);
    setFeedback(null);
    if (nextMode !== 'PricingStatus') {
      setQuantityInput(resolveDefaultQuantity(item, nextMode));
    }
  }

  const parsedQty = Number.parseInt(quantityInput, 10);
  const parsedThreshold = Number.parseInt(thresholdInput, 10);

  const previewStock = useMemo(() => {
    const safeQty = Number.isFinite(parsedQty) ? parsedQty : 0;
    if (mode === 'Import') {
      return {
        after: item.stockQuantity + Math.max(0, safeQty),
        delta: Math.max(0, safeQty),
      };
    }
    if (mode === 'Export') {
      const exportQty = Math.max(0, safeQty);
      return {
        after: item.stockQuantity - exportQty,
        delta: -exportQty,
      };
    }
    const target = Math.max(0, safeQty);
    return {
      after: target,
      delta: target - item.stockQuantity,
    };
  }, [item.stockQuantity, mode, parsedQty]);

  const saleStatusMeta = PRODUCT_SALE_STATUS_META[item.saleStatus];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    if (mode === 'PricingStatus') {
      const trimmedPrice = priceInput.trim();
      const parsedPrice = trimmedPrice === '' ? null : Number(trimmedPrice);
      if (parsedPrice !== null && (Number.isNaN(parsedPrice) || parsedPrice < 0)) {
        setFeedback({
          tone: 'danger',
          title: 'Giá bán không hợp lệ',
          detail: 'Vui lòng nhập số nguyên không âm hoặc để trống khi trạng thái Chờ duyệt giá.',
        });
        return;
      }
      if (saleStatus === 'Available' && (parsedPrice === null || parsedPrice <= 0)) {
        setFeedback({
          tone: 'danger',
          title: 'Thiếu giá bán để mở bán',
          detail: 'Sản phẩm ở trạng thái Đang mở bán cần có giá lớn hơn 0 ₫.',
        });
        return;
      }

      const roundedPrice = parsedPrice !== null ? Math.round(parsedPrice) : null;

      if (isUsingPreview) {
        onHandledPreview({
          productId: item.productId,
          nextStockQuantity: item.stockQuantity,
          nextLowStockThreshold: item.lowStockThreshold,
          nextPriceVnd: roundedPrice,
          nextIsSamplePrice: isSamplePrice,
          nextSaleStatus: saleStatus,
        });
        setFeedback({
          tone: 'success',
          title: 'Đã cập nhật giá & trạng thái (Preview)',
          detail: `SKU ${item.sku} đã cập nhật trên giao diện khung. Đăng nhập API để lưu vào cơ sở dữ liệu thật.`,
        });
        return;
      }

      setIsSubmitting(true);
      try {
        await dailyOperationsApi.quickUpdateProductPricingStatus(item.productId, {
          priceVnd: roundedPrice,
          isSamplePrice,
          saleStatus,
        });
        invalidateQueryPrefix('dashboard:');
        invalidateQueryPrefix('inventory:');
        invalidateQueryPrefix('products:');
        onHandledLive();
        setFeedback({
          tone: 'success',
          title: 'Đã cập nhật giá & trạng thái bán',
          detail: `SKU ${item.sku} đã được lưu trực tiếp lên cửa hàng (${formatVnd(roundedPrice)} · ${PRODUCT_SALE_STATUS_META[saleStatus].label}).`,
        });
      } catch (error: unknown) {
        setFeedback({
          tone: 'danger',
          title: 'Không thể cập nhật giá / trạng thái',
          detail:
            error instanceof ApiError
              ? `${error.message}${error.errorCode ? ` [${error.errorCode}]` : ''}`
              : 'Đã xảy ra lỗi khi gửi yêu cầu tới Store.Admin.Api.',
        });
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // Inventory adjustment modes: Import / Export / Adjustment
    if (Number.isNaN(parsedQty) || (mode !== 'Adjustment' && parsedQty <= 0) || parsedQty < 0) {
      setFeedback({
        tone: 'danger',
        title: 'Số lượng không hợp lệ',
        detail:
          mode === 'Adjustment'
            ? 'Tồn kho sau kiểm kê phải là số nguyên từ 0 trở lên.'
            : 'Số lượng nhập/xuất phải là số nguyên lớn hơn 0.',
      });
      return;
    }

    if (mode === 'Export' && parsedQty > item.stockQuantity) {
      setFeedback({
        tone: 'danger',
        title: 'Vượt quá tồn kho hiện tại',
        detail: `SKU ${item.sku} hiện chỉ còn ${item.stockQuantity} sản phẩm, không thể xuất ${parsedQty}.`,
      });
      return;
    }

    const normalizedThreshold =
      thresholdInput.trim() === '' || Number.isNaN(parsedThreshold)
        ? item.lowStockThreshold
        : Math.max(0, parsedThreshold);

    if (isUsingPreview) {
      let nextSaleStatus = item.saleStatus;
      if (autoSyncSaleStatus) {
        if (previewStock.after <= 0 && nextSaleStatus === 'Available') {
          nextSaleStatus = 'OutOfStock';
        } else if (previewStock.after > 0 && nextSaleStatus === 'OutOfStock' && (item.priceVnd ?? 0) > 0) {
          nextSaleStatus = 'Available';
        }
      }
      onHandledPreview({
        productId: item.productId,
        nextStockQuantity: previewStock.after,
        nextLowStockThreshold: normalizedThreshold,
        nextPriceVnd: item.priceVnd,
        nextIsSamplePrice: item.isSamplePrice,
        nextSaleStatus,
      });
      setFeedback({
        tone: 'success',
        title: 'Đã mô phỏng xử lý tồn kho (Preview)',
        detail: `Tồn kho ${item.sku}: ${item.stockQuantity} → ${previewStock.after} sp. Đăng nhập API để ghi nhận phiếu kho thật.`,
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const updated = await adminApi.adjustInventory(item.productId, {
        mode,
        quantity: parsedQty,
        lowStockThreshold: normalizedThreshold,
        autoSyncSaleStatus,
        referenceCode: referenceCode.trim() || null,
        note: note.trim() || null,
      });

      invalidateQueryPrefix('dashboard:');
      invalidateQueryPrefix('inventory:');
      invalidateQueryPrefix('products:');
      onHandledLive();

      setFeedback({
        tone: 'success',
        title:
          mode === 'Import'
            ? 'Đã nhập kho thành công'
            : mode === 'Export'
              ? 'Đã xuất / xả tồn thành công'
              : 'Đã lưu kiểm kê tồn kho',
        detail: `SKU ${updated.sku} hiện còn ${formatNumberVi(updated.stockQuantity)} sản phẩm (ngưỡng ${formatNumberVi(updated.lowStockThreshold)}).`,
      });
    } catch (error: unknown) {
      setFeedback({
        tone: 'danger',
        title: 'Không thể cập nhật tồn kho',
        detail:
          error instanceof ApiError
            ? `${error.message}${error.errorCode ? ` [${error.errorCode}]` : ''}`
            : 'Không thể kết nối Store.Admin.Api để ghi nhận phiếu kho.',
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="stock-handle-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div className={styles.drawer}>
        <header className={styles.header}>
          <div>
            <h2 id="stock-handle-drawer-title" className={styles.title}>
              Xử lý nhanh · <span className="mono">{item.sku}</span>
            </h2>
            <p className={styles.subtitle}>{item.name}</p>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Đóng bảng xử lý"
            disabled={isSubmitting}
          >
            <CloseIcon size={18} />
          </button>
        </header>

        <form id="stock-alert-handle-form" className={styles.body} onSubmit={handleSubmit}>
          {/* Snapshot */}
          <div className={styles.snapshotCard}>
            <div className={styles.snapshotTop}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {item.alertType === 'OutOfStock' && (
                  <Badge tone="danger" withDot>
                    Hết hàng
                  </Badge>
                )}
                {item.alertType === 'LowStock' && (
                  <Badge tone="warning" withDot>
                    Sắp hết hàng
                  </Badge>
                )}
                {item.alertType === 'Overstock' && (
                  <Badge tone="info" withDot>
                    {item.recommendedAction === 'SetPriceAndOpen'
                      ? 'Tồn · Chưa duyệt giá'
                      : 'Tồn kho cao / Chậm bán'}
                  </Badge>
                )}
                <Badge tone={saleStatusMeta.tone}>{saleStatusMeta.label}</Badge>
              </div>
              {item.dimensionsLabel && (
                <span style={{ fontSize: '0.75rem', color: 'var(--admin-ink-muted)' }}>
                  {item.dimensionsLabel}
                </span>
              )}
            </div>
            <p className={styles.snapshotReason}>{item.reason}</p>

            <div className={styles.snapshotMetrics}>
              <div className={styles.metricBox}>
                <span className={styles.metricLabel}>Tồn / Ngưỡng</span>
                <span className={styles.metricValue}>
                  {formatNumberVi(item.stockQuantity)} / {formatNumberVi(item.lowStockThreshold)}
                </span>
              </div>
              <div className={styles.metricBox}>
                <span className={styles.metricLabel}>Bán hôm nay / 7N</span>
                <span className={styles.metricValue}>
                  {formatNumberVi(item.soldToday)} / {formatNumberVi(item.soldLast7Days)}
                </span>
              </div>
              <div className={styles.metricBox}>
                <span className={styles.metricLabel}>Giá hiện tại</span>
                <span className={styles.metricValue}>{formatVnd(item.priceVnd)}</span>
              </div>
            </div>
          </div>

          {feedback && (
            <Alert tone={feedback.tone} title={feedback.title} description={feedback.detail} />
          )}

          {/* Handling Mode Selector */}
          <div>
            <p
              style={{
                fontSize: '0.75rem',
                fontWeight: 700,
                color: 'var(--admin-ink-secondary)',
                marginBottom: 8,
              }}
            >
              Chọn phương án xử lý trực tiếp
            </p>
            <div className={styles.modeGrid} role="tablist" aria-label="Phương án xử lý">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'Import'}
                className={`${styles.modeBtn} ${mode === 'Import' ? styles.modeBtnActive : ''}`}
                onClick={() => handleSwitchMode('Import')}
              >
                <span className={styles.modeBtnTitle}>+ Nhập thêm kho</span>
                <span className={styles.modeBtnDesc}>Bổ sung hàng thiếu &amp; mở bán lại</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={mode === 'Export'}
                className={`${styles.modeBtn} ${mode === 'Export' ? styles.modeBtnActive : ''}`}
                onClick={() => handleSwitchMode('Export')}
                disabled={item.stockQuantity <= 0}
              >
                <span className={styles.modeBtnTitle}>− Xuất / Xả tồn</span>
                <span className={styles.modeBtnDesc}>Chuyển kênh, xả lô hoặc xuất tặng</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={mode === 'Adjustment'}
                className={`${styles.modeBtn} ${mode === 'Adjustment' ? styles.modeBtnActive : ''}`}
                onClick={() => handleSwitchMode('Adjustment')}
              >
                <span className={styles.modeBtnTitle}>Kiểm kê / Ngưỡng</span>
                <span className={styles.modeBtnDesc}>Chốt lại số tồn &amp; mức cảnh báo</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={mode === 'PricingStatus'}
                className={`${styles.modeBtn} ${mode === 'PricingStatus' ? styles.modeBtnActive : ''}`}
                onClick={() => handleSwitchMode('PricingStatus')}
              >
                <span className={styles.modeBtnTitle}>Giá &amp; Trạng thái bán</span>
                <span className={styles.modeBtnDesc}>Duyệt giá, giảm giá xả tồn, tạm khóa</span>
              </button>
            </div>
          </div>

          {mode !== 'PricingStatus' ? (
            <>
              <FormField
                id="handle-stock-qty"
                label={
                  mode === 'Import'
                    ? 'Số lượng nhập thêm'
                    : mode === 'Export'
                      ? 'Số lượng xuất / xả tồn'
                      : 'Số lượng tồn kho thực tế sau kiểm kê'
                }
                required
              >
                <input
                  id="handle-stock-qty"
                  type="number"
                  min={mode === 'Adjustment' ? 0 : 1}
                  max={mode === 'Export' ? item.stockQuantity : 1_000_000}
                  step="1"
                  className="admin-input mono"
                  value={quantityInput}
                  onChange={(e) => setQuantityInput(e.target.value)}
                  disabled={isSubmitting}
                />
                <div className={styles.quickChips}>
                  {mode === 'Import' && (
                    <>
                      {item.suggestedRestockQuantity > 0 && (
                        <button
                          type="button"
                          className={styles.quickChip}
                          onClick={() => setQuantityInput(String(item.suggestedRestockQuantity))}
                        >
                          Gợi ý +{item.suggestedRestockQuantity}
                        </button>
                      )}
                      {[10, 20, 50, 100].map((val) => (
                        <button
                          key={val}
                          type="button"
                          className={styles.quickChip}
                          onClick={() => setQuantityInput(String(val))}
                        >
                          +{val}
                        </button>
                      ))}
                    </>
                  )}

                  {mode === 'Export' && (
                    <>
                      {[5, 10, 20, 50]
                        .filter((val) => val <= item.stockQuantity)
                        .map((val) => (
                          <button
                            key={val}
                            type="button"
                            className={styles.quickChip}
                            onClick={() => setQuantityInput(String(val))}
                          >
                            −{val}
                          </button>
                        ))}
                      {item.stockQuantity >= 4 && (
                        <button
                          type="button"
                          className={styles.quickChip}
                          onClick={() =>
                            setQuantityInput(String(Math.floor(item.stockQuantity / 2)))
                          }
                        >
                          Xả 50% (−{Math.floor(item.stockQuantity / 2)})
                        </button>
                      )}
                    </>
                  )}

                  {mode === 'Adjustment' && (
                    <>
                      <button
                        type="button"
                        className={styles.quickChip}
                        onClick={() => setQuantityInput('0')}
                      >
                        Đặt về 0
                      </button>
                      <button
                        type="button"
                        className={styles.quickChip}
                        onClick={() => setQuantityInput(String(item.lowStockThreshold))}
                      >
                        = Ngưỡng ({item.lowStockThreshold})
                      </button>
                      <button
                        type="button"
                        className={styles.quickChip}
                        onClick={() => setQuantityInput(String(item.lowStockThreshold * 2))}
                      >
                        = 2× Ngưỡng ({item.lowStockThreshold * 2})
                      </button>
                    </>
                  )}
                </div>
              </FormField>

              <div className={styles.previewResult}>
                <span style={{ color: 'var(--admin-ink-muted)', fontWeight: 600 }}>
                  Dự kiến sau xử lý
                </span>
                <span className={styles.previewNumbers}>
                  <span>{formatNumberVi(item.stockQuantity)}</span>
                  <span style={{ color: 'var(--admin-ink-subtle)' }}>→</span>
                  <span>{formatNumberVi(Math.max(0, previewStock.after))} sp</span>
                  <Badge
                    tone={
                      previewStock.delta > 0
                        ? 'success'
                        : previewStock.delta < 0
                          ? 'warning'
                          : 'neutral'
                    }
                    mono
                  >
                    {previewStock.delta >= 0 ? `+${previewStock.delta}` : previewStock.delta}
                  </Badge>
                </span>
              </div>

              <div className={styles.formGrid}>
                <FormField
                  id="handle-threshold"
                  label="Ngưỡng cảnh báo sắp hết"
                  hint="Cảnh báo khi tồn ≤ mức này."
                >
                  <input
                    id="handle-threshold"
                    type="number"
                    min="0"
                    max="1000000"
                    className="admin-input mono"
                    value={thresholdInput}
                    onChange={(e) => setThresholdInput(e.target.value)}
                    disabled={isSubmitting}
                  />
                </FormField>

                <FormField
                  id="handle-ref-code"
                  label="Mã phiếu / chứng từ"
                  hint="Tùy chọn (VD: PNK-0912)."
                >
                  <input
                    id="handle-ref-code"
                    type="text"
                    className="admin-input mono"
                    placeholder={mode === 'Import' ? 'PNK-20261209' : 'PXT-20261209'}
                    value={referenceCode}
                    onChange={(e) => setReferenceCode(e.target.value)}
                    disabled={isSubmitting}
                  />
                </FormField>
              </div>

              <FormField id="handle-note" label="Ghi chú xử lý kho">
                <input
                  id="handle-note"
                  type="text"
                  className="admin-input"
                  placeholder={
                    mode === 'Import'
                      ? 'VD: Nhập bổ sung lô túi mới từ xưởng'
                      : mode === 'Export'
                        ? 'VD: Xuất xả tồn sang kênh đại lý / khuyến mãi'
                        : 'VD: Kiểm kê thực tế cuối ca'
                  }
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  disabled={isSubmitting}
                />
              </FormField>

              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={autoSyncSaleStatus}
                  onChange={(e) => setAutoSyncSaleStatus(e.target.checked)}
                  disabled={isSubmitting}
                  style={{ marginTop: 3 }}
                />
                <span>
                  <strong>Tự động đồng bộ trạng thái bán</strong>
                  <span className={styles.checkboxHint}>
                    Tự mở bán lại khi tồn &gt; 0 (nếu đã có giá) hoặc chuyển Tạm hết hàng khi tồn về 0.
                  </span>
                </span>
              </label>
            </>
          ) : (
            <>
              <FormField
                id="handle-price-vnd"
                label="Giá bán mới (VND)"
                hint="Duyệt giá chính thức cho SKU chờ giá hoặc giảm giá đẩy hàng tồn."
              >
                <input
                  id="handle-price-vnd"
                  type="number"
                  min="0"
                  step="100"
                  className="admin-input mono"
                  placeholder="VD: 55000"
                  value={priceInput}
                  onChange={(e) => setPriceInput(e.target.value)}
                  disabled={isSubmitting}
                />
                {item.priceVnd !== null && item.priceVnd > 0 && (
                  <div className={styles.quickChips}>
                    {[10, 15, 20].map((pct) => {
                      const discounted = Math.max(
                        1000,
                        Math.round((item.priceVnd! * (100 - pct)) / 100 / 1000) * 1000,
                      );
                      return (
                        <button
                          key={pct}
                          type="button"
                          className={styles.quickChip}
                          onClick={() => {
                            setPriceInput(String(discounted));
                            setIsSamplePrice(false);
                          }}
                        >
                          Giảm {pct}% ({formatVnd(discounted)})
                        </button>
                      );
                    })}
                  </div>
                )}
              </FormField>

              <FormField id="handle-sale-status" label="Trạng thái bán trên cửa hàng" required>
                <select
                  id="handle-sale-status"
                  className="admin-select"
                  value={saleStatus}
                  onChange={(e) => setSaleStatus(e.target.value as ProductSaleStatus)}
                  disabled={isSubmitting}
                >
                  <option value="Available">Đang mở bán (Available)</option>
                  <option value="PendingPrice">Chờ duyệt giá (PendingPrice)</option>
                  <option value="OutOfStock">Tạm hết hàng (OutOfStock)</option>
                  <option value="Discontinued">Ngừng kinh doanh (Discontinued)</option>
                </select>
              </FormField>

              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={isSamplePrice}
                  onChange={(e) => setIsSamplePrice(e.target.checked)}
                  disabled={isSubmitting}
                  style={{ marginTop: 3 }}
                />
                <span>
                  <strong>Gắn nhãn Giá mẫu (chưa chốt chính thức)</strong>
                  <span className={styles.checkboxHint}>
                    Bỏ chọn nếu đây là giá bán chính thức đã được chủ cửa hàng duyệt.
                  </span>
                </span>
              </label>
            </>
          )}
        </form>

        <footer className={styles.footer}>
          <div className={styles.footerLinks}>
            <Link to="/kho-hang" onClick={onClose}>
              Mở sổ kho
            </Link>
            <Link to="/san-pham" onClick={onClose}>
              Sản phẩm
            </Link>
          </div>
          <div className={styles.footerActions}>
            <Button variant="secondary" size="md" onClick={onClose} disabled={isSubmitting}>
              Đóng
            </Button>
            <Button
              type="submit"
              form="stock-alert-handle-form"
              variant="primary"
              size="md"
              isLoading={isSubmitting}
            >
              {mode === 'Import'
                ? 'Xác nhận nhập kho'
                : mode === 'Export'
                  ? 'Xác nhận xuất / xả tồn'
                  : mode === 'Adjustment'
                    ? 'Lưu kiểm kê'
                    : 'Lưu giá & trạng thái'}
            </Button>
          </div>
        </footer>
      </div>
    </div>
  );
});
