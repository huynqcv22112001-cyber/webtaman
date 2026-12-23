import { memo, useEffect, useMemo, useState, type FormEvent } from 'react';
import { adminApi, ApiError, invalidateQueryPrefix } from '@/shared/api';
import {
  Alert,
  Badge,
  Button,
  CloseIcon,
  ExternalLinkIcon,
  FormField,
} from '@/shared/components';
import type { AdminComboInventoryItemDto, AdminInventoryItemDto } from '@/shared/types';
import { formatNumberVi, PRODUCT_SALE_STATUS_META } from '@/shared/utils';
import styles from '../pages/InventoryPage.module.css';

const STOREFRONT_URL = (import.meta.env.VITE_STOREFRONT_URL || 'http://localhost:5173').replace(
  /\/+$/,
  '',
);

export type AdjustMode = 'Import' | 'Export' | 'Adjustment';

const IMPORT_PRESETS = [10, 20, 50, 100];
const EXPORT_PRESETS = [1, 5, 10, 20];

export interface StockAdjustDrawerProps {
  item: AdminInventoryItemDto;
  initialMode: AdjustMode;
  combos?: AdminComboInventoryItemDto[];
  isUsingPreview: boolean;
  onClose: () => void;
  onUpdated: (updated: AdminInventoryItemDto) => void;
}

export const StockAdjustDrawer = memo(function StockAdjustDrawer({
  item,
  initialMode,
  combos = [],
  isUsingPreview,
  onClose,
  onUpdated,
}: StockAdjustDrawerProps) {
  const [mode, setMode] = useState<AdjustMode>(initialMode);
  const [quantityInput, setQuantityInput] = useState<string>(() =>
    initialMode === 'Adjustment' ? String(item.stockQuantity) : '20',
  );
  const [thresholdInput, setThresholdInput] = useState<string>(String(item.lowStockThreshold));
  const [referenceCode, setReferenceCode] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [autoSyncSaleStatus, setAutoSyncSaleStatus] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'warning' | 'danger';
    title: string;
    detail: string;
  } | null>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isSaving) {
        onClose();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isSaving, onClose]);

  function handleSelectMode(nextMode: AdjustMode) {
    setMode(nextMode);
    setFeedback(null);
    if (nextMode === 'Adjustment') {
      setQuantityInput(String(item.stockQuantity));
    } else if (nextMode === 'Export') {
      setQuantityInput(item.stockQuantity > 0 ? '1' : '0');
    } else {
      setQuantityInput('20');
    }
  }

  const parsedQty = Number.parseInt(quantityInput, 10);
  const hasValidNumber = !Number.isNaN(parsedQty);

  let projectedStock = item.stockQuantity;
  let projectedDelta = 0;
  let validationHint: string | null = null;

  if (!hasValidNumber) {
    validationHint = 'Nhập số nguyên hợp lệ.';
  } else if (mode === 'Import') {
    if (parsedQty <= 0) {
      validationHint = 'Số lượng nhập kho phải lớn hơn 0.';
    } else {
      projectedStock = item.stockQuantity + parsedQty;
      projectedDelta = parsedQty;
    }
  } else if (mode === 'Export') {
    if (parsedQty <= 0) {
      validationHint = 'Số lượng xuất kho phải lớn hơn 0.';
    } else if (parsedQty > item.stockQuantity) {
      validationHint = `Không đủ tồn kho để xuất ${parsedQty} (chỉ còn ${item.stockQuantity}).`;
      projectedStock = item.stockQuantity - parsedQty;
      projectedDelta = -parsedQty;
    } else {
      projectedStock = item.stockQuantity - parsedQty;
      projectedDelta = -parsedQty;
    }
  } else {
    if (parsedQty < 0) {
      validationHint = 'Tồn kho kiểm kê không được âm.';
    } else {
      projectedStock = parsedQty;
      projectedDelta = parsedQty - item.stockQuantity;
    }
  }

  const parsedThreshold = Number.parseInt(thresholdInput, 10);
  const validThreshold = !Number.isNaN(parsedThreshold) && parsedThreshold >= 0;

  // Live preview of how this stock adjustment affects Combo capacities
  const impactedCombos = useMemo(() => {
    if (projectedStock < 0 || combos.length === 0) return [];
    const upperSku = item.sku.toUpperCase();
    const results: Array<{ id: string; name: string; before: number; after: number }> = [];

    for (const combo of combos) {
      const hasThisComp = combo.components.some(
        (c) => c.componentSku.toUpperCase() === upperSku,
      );
      if (!hasThisComp) continue;

      let afterMin = Number.POSITIVE_INFINITY;
      for (const comp of combo.components) {
        const nextCompStock =
          comp.componentSku.toUpperCase() === upperSku
            ? projectedStock
            : comp.componentStockQuantity;
        const possible =
          comp.requiredPerCombo > 0 ? Math.floor(nextCompStock / comp.requiredPerCombo) : 0;
        if (possible < afterMin) afterMin = possible;
      }

      results.push({
        id: combo.productId,
        name: combo.name,
        before: combo.availableStock,
        after: Number.isFinite(afterMin) ? afterMin : 0,
      });
    }

    return results;
  }, [combos, item.sku, projectedStock]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    if (validationHint || !hasValidNumber) {
      setFeedback({
        tone: 'danger',
        title: 'Số lượng chưa hợp lệ',
        detail: validationHint ?? 'Vui lòng nhập số lượng hợp lệ.',
      });
      return;
    }

    if (!validThreshold) {
      setFeedback({
        tone: 'danger',
        title: 'Mức báo sắp hết không hợp lệ',
        detail: 'Mức báo sắp hết hàng phải là số nguyên lớn hơn hoặc bằng 0.',
      });
      return;
    }

    if (isUsingPreview) {
      const nextState =
        projectedStock <= 0
          ? 'OutOfStock'
          : projectedStock <= parsedThreshold
            ? 'LowStock'
            : 'InStock';
      const nextSaleStatus = autoSyncSaleStatus
        ? projectedStock <= 0
          ? 'OutOfStock'
          : item.priceVnd !== null && item.saleStatus === 'OutOfStock'
            ? 'Available'
            : item.saleStatus
        : item.saleStatus;

      onUpdated({
        ...item,
        stockQuantity: projectedStock,
        lowStockThreshold: parsedThreshold,
        stockState: nextState,
        saleStatus: nextSaleStatus,
        isPurchasable: nextSaleStatus === 'Available' && (item.priceVnd ?? 0) > 0 && projectedStock > 0,
        updatedAtUtc: new Date().toISOString(),
      });
      setFeedback({
        tone: 'warning',
        title: 'Đã cập nhật thử trên chế độ xem trước',
        detail: `Tồn kho mô phỏng là ${formatNumberVi(projectedStock)} cái. Hãy tải lại dữ liệu kho trước khi điều chỉnh.`,
      });
      return;
    }

    setIsSaving(true);
    try {
      const updated = await adminApi.adjustInventory(item.productId, {
        mode,
        quantity: parsedQty,
        lowStockThreshold: parsedThreshold,
        autoSyncSaleStatus,
        referenceCode: referenceCode.trim() || null,
        note: note.trim() || null,
      });

      invalidateQueryPrefix('inventory:');
      invalidateQueryPrefix('products:');
      invalidateQueryPrefix('dashboard:');

      onUpdated(updated);
      setFeedback({
        tone: 'success',
        title: 'Đã cập nhật tồn kho thành công',
        detail: `${updated.name} hiện còn ${formatNumberVi(updated.stockQuantity)} cái và đã tự tính lại các Gói Combo liên quan.`,
      });
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        setFeedback({
          tone: 'danger',
          title: 'Không thể cập nhật kho',
          detail: `${error.message}${error.errorCode ? ` [${error.errorCode}]` : ''}`,
        });
      } else {
        setFeedback({
          tone: 'danger',
          title: 'Lỗi cập nhật tồn kho',
          detail: 'Không thể gửi yêu cầu cập nhật kho tới hệ thống.',
        });
      }
    } finally {
      setIsSaving(false);
    }
  }

  const storefrontProductUrl = `${STOREFRONT_URL}/san-pham/${encodeURIComponent(item.slug)}`;
  const saleStatusMeta = PRODUCT_SALE_STATUS_META[item.saleStatus];

  const drawerHeading =
    mode === 'Import'
      ? 'Nhập thêm hàng vào kho'
      : mode === 'Export'
        ? 'Xuất hàng khỏi kho'
        : 'Kiểm kê lại tồn thực tế';

  return (
    <div
      className={styles.drawerBackdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="stock-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <div className={styles.drawer}>
        <header className={styles.drawerHeader}>
          <div>
            <h2 id="stock-drawer-title" className={styles.drawerTitle}>
              {drawerHeading}
            </h2>
            <p className={styles.drawerSubtitle}>
              {item.name} — Tự động đồng bộ cửa hàng và các Gói Combo liên quan
            </p>
          </div>
          <button
            type="button"
            className={styles.drawerClose}
            onClick={onClose}
            aria-label="Đóng bảng điều chỉnh kho"
          >
            <CloseIcon size={18} />
          </button>
        </header>

        <form id="admin-stock-adjust-form" className={styles.drawerBody} onSubmit={handleSubmit}>
          {feedback && (
            <Alert
              tone={feedback.tone}
              title={feedback.title}
              description={feedback.detail}
              action={
                feedback.tone === 'success' ? (
                  <a
                    href={storefrontProductUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.storefrontLink}
                  >
                    <span>Xem trang bán hàng</span>
                    <ExternalLinkIcon size={13} />
                  </a>
                ) : undefined
              }
            />
          )}

          {/* Product & Live Before -> After Projection */}
          <div className={styles.previewBanner}>
            <div className={styles.previewSkuRow}>
              <div>
                <div className={styles.productName}>{item.name}</div>
                <div className={styles.productSub}>
                  <span className="mono">{item.sku}</span>
                  {item.dimensionsLabel ? ` · ${item.dimensionsLabel}` : ''}
                </div>
              </div>
              <Badge tone={saleStatusMeta.tone} withDot>
                {saleStatusMeta.label}
              </Badge>
            </div>

            <div className={styles.previewMetrics}>
              <div className={styles.previewMetricBox}>
                <span className={styles.previewMetricLabel}>Hiện có</span>
                <span className={styles.previewMetricValue}>
                  {formatNumberVi(item.stockQuantity)}
                </span>
              </div>
              <div className={styles.previewMetricBox}>
                <span className={styles.previewMetricLabel}>Thay đổi</span>
                <span
                  className={
                    projectedDelta > 0
                      ? styles.deltaPositive
                      : projectedDelta < 0
                        ? styles.deltaNegative
                        : styles.deltaZero
                  }
                  style={{ fontSize: '1.05rem' }}
                >
                  {projectedDelta > 0
                    ? `+${formatNumberVi(projectedDelta)}`
                    : formatNumberVi(projectedDelta)}
                </span>
              </div>
              <div className={styles.previewMetricBox}>
                <span className={styles.previewMetricLabel}>Tồn sau lưu</span>
                <span
                  className={`${styles.previewMetricValue} ${
                    projectedStock <= 0
                      ? styles.stockNumberZero
                      : projectedStock <= (validThreshold ? parsedThreshold : item.lowStockThreshold)
                        ? styles.stockNumberLow
                        : ''
                  }`}
                >
                  {projectedStock >= 0 ? formatNumberVi(projectedStock) : 'Không hợp lệ'}
                </span>
              </div>
            </div>
          </div>

          {/* Operation Mode Selector */}
          <FormField id="stock-mode" label="Chọn thao tác kho" required>
            <div className={styles.modeGrid} role="radiogroup" aria-label="Chọn loại thao tác kho">
              <button
                type="button"
                role="radio"
                aria-checked={mode === 'Import'}
                className={`${styles.modeBtn} ${mode === 'Import' ? styles.modeBtnActive : ''}`}
                onClick={() => handleSelectMode('Import')}
                disabled={isSaving}
              >
                <span className={styles.modeBtnTitle}>+ Nhập kho</span>
                <span className={styles.modeBtnSub}>Cộng thêm hàng về</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={mode === 'Export'}
                className={`${styles.modeBtn} ${mode === 'Export' ? styles.modeBtnActive : ''}`}
                onClick={() => handleSelectMode('Export')}
                disabled={isSaving}
              >
                <span className={styles.modeBtnTitle}>− Xuất kho</span>
                <span className={styles.modeBtnSub}>Trừ hàng mẫu / lỗi</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={mode === 'Adjustment'}
                className={`${styles.modeBtn} ${mode === 'Adjustment' ? styles.modeBtnActive : ''}`}
                onClick={() => handleSelectMode('Adjustment')}
                disabled={isSaving}
              >
                <span className={styles.modeBtnTitle}>= Kiểm kê</span>
                <span className={styles.modeBtnSub}>Đặt lại số đếm thật</span>
              </button>
            </div>
          </FormField>

          <div className={styles.formGrid}>
            <FormField
              id="stock-quantity-input"
              label={
                mode === 'Import'
                  ? 'Số lượng nhập thêm'
                  : mode === 'Export'
                    ? 'Số lượng xuất đi'
                    : 'Số lượng đếm thực tế'
              }
              required
              error={validationHint ?? undefined}
            >
              <input
                id="stock-quantity-input"
                type="number"
                min={mode === 'Adjustment' ? '0' : '1'}
                max="1000000"
                className="admin-input mono"
                value={quantityInput}
                onChange={(e) => setQuantityInput(e.target.value)}
                disabled={isSaving}
              />
            </FormField>

            <FormField
              id="stock-threshold-input"
              label="Báo sắp hết khi dưới"
              hint="Đánh dấu vàng khi tồn ≤ mức này."
            >
              <input
                id="stock-threshold-input"
                type="number"
                min="0"
                max="1000000"
                className="admin-input mono"
                value={thresholdInput}
                onChange={(e) => setThresholdInput(e.target.value)}
                disabled={isSaving}
              />
            </FormField>
          </div>

          {mode !== 'Adjustment' && (
            <div className={styles.quickChips} aria-label="Chọn nhanh số lượng">
              {(mode === 'Import' ? IMPORT_PRESETS : EXPORT_PRESETS).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={styles.quickChip}
                  disabled={isSaving || (mode === 'Export' && preset > item.stockQuantity)}
                  onClick={() => setQuantityInput(String(preset))}
                >
                  {mode === 'Import' ? `+${preset}` : `−${preset}`}
                </button>
              ))}
            </div>
          )}

          {/* LIVE COMBO IMPACT PREVIEW */}
          {impactedCombos.length > 0 && (
            <div className={styles.comboImpactBox}>
              <div className={styles.comboImpactTitle}>
                Ảnh hưởng trực tiếp đến các Gói Combo:
              </div>
              {impactedCombos.map((ic) => (
                <div key={ic.id} className={styles.comboImpactRow}>
                  <span>{ic.name}</span>
                  <span className={styles.comboImpactDelta}>
                    {formatNumberVi(ic.before)} bộ → {formatNumberVi(ic.after)} bộ
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className={styles.formGrid}>
            <FormField
              id="stock-ref-code"
              label="Mã phiếu / Chứng từ"
              hint="Tùy chọn (VD: PN-1216-01)"
            >
              <input
                id="stock-ref-code"
                type="text"
                className="admin-input mono"
                placeholder="PN-20261216-01"
                value={referenceCode}
                onChange={(e) => setReferenceCode(e.target.value)}
                disabled={isSaving}
              />
            </FormField>

            <FormField id="stock-note" label="Ghi chú xuất nhập">
              <input
                id="stock-note"
                type="text"
                className="admin-input"
                placeholder={
                  mode === 'Import'
                    ? 'Nhập lô hàng xưởng...'
                    : mode === 'Export'
                      ? 'Loại hàng lỗi đường hàn...'
                      : 'Kiểm kê cuối ngày...'
                }
                value={note}
                onChange={(e) => setNote(e.target.value)}
                disabled={isSaving}
              />
            </FormField>
          </div>

          <label className={styles.syncToggle}>
            <input
              type="checkbox"
              checked={autoSyncSaleStatus}
              onChange={(e) => setAutoSyncSaleStatus(e.target.checked)}
              disabled={isSaving}
              style={{ marginTop: 3 }}
            />
            <span>
              <strong>Tự động đồng bộ mở bán / hết hàng trên cửa hàng</strong>
              <br />
              Khi tồn về <strong>0</strong> sẽ tự khóa mua; khi nhập thêm (&gt; 0) và đã có giá sẽ tự
              mở bán lại ngay.
            </span>
          </label>
        </form>

        <footer className={styles.drawerFooter}>
          <a
            href={storefrontProductUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.storefrontLink}
          >
            <span>Xem trên cửa hàng</span>
            <ExternalLinkIcon size={13} />
          </a>

          <div className={styles.drawerFooterActions}>
            <Button variant="secondary" size="md" onClick={onClose} disabled={isSaving}>
              Đóng
            </Button>
            <Button
              type="submit"
              form="admin-stock-adjust-form"
              variant="primary"
              size="md"
              isLoading={isSaving}
              disabled={Boolean(validationHint) || !validThreshold}
            >
              Xác nhận lưu kho
            </Button>
          </div>
        </footer>
      </div>
    </div>
  );
});
