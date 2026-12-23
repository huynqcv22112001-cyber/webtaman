import { memo, useEffect, useMemo, useState, type FormEvent } from 'react';
import { adminApi, ApiError, invalidateQueryPrefix } from '@/shared/api';
import {
  Alert,
  Button,
  CloseIcon,
  ExternalLinkIcon,
  FormField,
  PlusIcon,
} from '@/shared/components';
import type { AdminInventoryItemDto, AdminInventoryReceiptResponse } from '@/shared/types';
import { formatNumberVi } from '@/shared/utils';
import styles from '../pages/InventoryPage.module.css';

const STOREFRONT_URL = (import.meta.env.VITE_STOREFRONT_URL || 'http://localhost:5173').replace(
  /\/+$/,
  '',
);

interface ReceiptDraftRow {
  rowKey: string;
  productId: string;
  quantityInput: string;
}

export interface StockReceiptDrawerProps {
  physicalItems: AdminInventoryItemDto[];
  initialOnlyUrgent?: boolean;
  isUsingPreview: boolean;
  onClose: () => void;
  onReceiptCreated: (response: AdminInventoryReceiptResponse) => void;
}

let nextRowCounter = 1;
function makeRowKey(): string {
  nextRowCounter += 1;
  return `receipt-row-${nextRowCounter}`;
}

export const StockReceiptDrawer = memo(function StockReceiptDrawer({
  physicalItems,
  initialOnlyUrgent = false,
  isUsingPreview,
  onClose,
  onReceiptCreated,
}: StockReceiptDrawerProps) {
  const urgentItems = useMemo(
    () => physicalItems.filter((item) => item.stockState !== 'InStock'),
    [physicalItems],
  );

  const [rows, setRows] = useState<ReceiptDraftRow[]>(() => {
    const initialSource =
      initialOnlyUrgent && urgentItems.length > 0 ? urgentItems : physicalItems.slice(0, 1);
    return initialSource.map((item) => {
      const suggested = Math.max(
        20,
        item.lowStockThreshold * 2 - item.stockQuantity,
      );
      return {
        rowKey: makeRowKey(),
        productId: item.productId,
        quantityInput: String(initialOnlyUrgent ? suggested : 20),
      };
    });
  });
  const [referenceCode, setReferenceCode] = useState('');
  const [note, setNote] = useState('');
  const [autoSyncSaleStatus, setAutoSyncSaleStatus] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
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

  const itemById = useMemo(() => {
    const map = new Map<string, AdminInventoryItemDto>();
    for (const item of physicalItems) {
      map.set(item.productId, item);
    }
    return map;
  }, [physicalItems]);

  const selectedIds = useMemo(
    () => new Set(rows.map((r) => r.productId).filter(Boolean)),
    [rows],
  );

  const unselectedItems = useMemo(
    () => physicalItems.filter((item) => !selectedIds.has(item.productId)),
    [physicalItems, selectedIds],
  );

  const totals = useMemo(() => {
    let validLines = 0;
    let totalUnits = 0;
    for (const row of rows) {
      const qty = Number.parseInt(row.quantityInput, 10);
      if (row.productId && !Number.isNaN(qty) && qty > 0) {
        validLines += 1;
        totalUnits += qty;
      }
    }
    return { validLines, totalUnits };
  }, [rows]);

  function handleAddRow(preselectedProductId?: string) {
    const fallbackId = preselectedProductId ?? unselectedItems[0]?.productId ?? '';
    setRows((prev) => [
      ...prev,
      {
        rowKey: makeRowKey(),
        productId: fallbackId,
        quantityInput: '20',
      },
    ]);
  }

  function handleUpdateRow(rowKey: string, patch: Partial<ReceiptDraftRow>) {
    setRows((prev) => prev.map((r) => (r.rowKey === rowKey ? { ...r, ...patch } : r)));
  }

  function handleRemoveRow(rowKey: string) {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.rowKey !== rowKey) : prev));
  }

  function handleFillUrgent() {
    if (urgentItems.length === 0) return;
    setRows(
      urgentItems.map((item) => ({
        rowKey: makeRowKey(),
        productId: item.productId,
        quantityInput: String(Math.max(20, item.lowStockThreshold * 2 - item.stockQuantity)),
      })),
    );
  }

  function handleFillAllPhysical() {
    setRows(
      physicalItems.map((item) => {
        const existing = rows.find((r) => r.productId === item.productId);
        return {
          rowKey: existing?.rowKey ?? makeRowKey(),
          productId: item.productId,
          quantityInput: existing?.quantityInput ?? '20',
        };
      }),
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const parsedLines: Array<{ productId: string; quantity: number }> = [];
    for (const row of rows) {
      if (!row.productId) {
        setFeedback({
          tone: 'danger',
          title: 'Chưa chọn sản phẩm',
          detail: 'Vui lòng chọn túi lẻ hoặc bơm cho tất cả các dòng hoặc xóa dòng trống.',
        });
        return;
      }
      const qty = Number.parseInt(row.quantityInput, 10);
      if (Number.isNaN(qty) || qty <= 0) {
        const prod = itemById.get(row.productId);
        setFeedback({
          tone: 'danger',
          title: 'Số lượng nhập chưa hợp lệ',
          detail: `Số lượng nhập cho ${prod?.name ?? 'sản phẩm'} phải lớn hơn 0.`,
        });
        return;
      }
      parsedLines.push({ productId: row.productId, quantity: qty });
    }

    if (parsedLines.length === 0) {
      setFeedback({
        tone: 'danger',
        title: 'Phiếu nhập đang trống',
        detail: 'Vui lòng thêm ít nhất 1 sản phẩm và số lượng nhập kho.',
      });
      return;
    }

    if (isUsingPreview) {
      const updatedItems: AdminInventoryItemDto[] = [];
      let totalImported = 0;
      for (const line of parsedLines) {
        const prod = itemById.get(line.productId);
        if (!prod) continue;
        const nextQty = prod.stockQuantity + line.quantity;
        totalImported += line.quantity;
        const nextState =
          nextQty <= 0 ? 'OutOfStock' : nextQty <= prod.lowStockThreshold ? 'LowStock' : 'InStock';
        const nextSale =
          autoSyncSaleStatus && prod.saleStatus === 'OutOfStock' && prod.priceVnd !== null
            ? 'Available'
            : prod.saleStatus;
        updatedItems.push({
          ...prod,
          stockQuantity: nextQty,
          stockState: nextState,
          saleStatus: nextSale,
          isPurchasable: nextSale === 'Available' && (prod.priceVnd ?? 0) > 0 && nextQty > 0,
        });
      }
      onReceiptCreated({
        referenceCode: referenceCode.trim() || 'PN-PREVIEW',
        totalLines: updatedItems.length,
        totalUnitsImported: totalImported,
        updatedItems,
        createdAtUtc: new Date().toISOString(),
      });
      setFeedback({
        tone: 'warning',
        title: `Đã nhập thử +${formatNumberVi(totalImported)} món trên khung xem trước`,
        detail: 'Hãy tải lại dữ liệu kho trước khi lập phiếu nhập chính thức.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const response = await adminApi.createInventoryReceipt({
        lines: parsedLines,
        referenceCode: referenceCode.trim() || null,
        note: note.trim() || null,
        autoSyncSaleStatus,
      });

      invalidateQueryPrefix('inventory:');
      invalidateQueryPrefix('products:');
      invalidateQueryPrefix('dashboard:');

      onReceiptCreated(response);
      setFeedback({
        tone: 'success',
        title: `Đã lưu phiếu nhập ${response.referenceCode}`,
        detail: `Đã nhập +${formatNumberVi(response.totalUnitsImported)} món cho ${response.totalLines} mặt hàng. Số bộ ghép được của tất cả Gói Combo đã tự động tăng!`,
      });
      setReferenceCode('');
      setNote('');
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        setFeedback({
          tone: 'danger',
          title: 'Không thể lưu phiếu nhập kho',
          detail: `${error.message}${error.errorCode ? ` [${error.errorCode}]` : ''}`,
        });
      } else {
        setFeedback({
          tone: 'danger',
          title: 'Lỗi tạo phiếu nhập kho',
          detail: 'Không thể gửi phiếu nhập kho tới hệ thống.',
        });
      }
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div
      className={styles.drawerBackdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="stock-receipt-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <div className={`${styles.drawer} ${styles.drawerWide}`}>
        <header className={styles.drawerHeader}>
          <div>
            <h2 id="stock-receipt-title" className={styles.drawerTitle}>
              Phiếu nhập kho nhiều món
            </h2>
            <p className={styles.drawerSubtitle}>
              Nhập nhiều cỡ túi lẻ &amp; bơm cùng lúc — các Gói Combo sẽ tự cập nhật số bộ ghép được
            </p>
          </div>
          <button
            type="button"
            className={styles.drawerClose}
            onClick={onClose}
            aria-label="Đóng phiếu nhập kho"
          >
            <CloseIcon size={18} />
          </button>
        </header>

        <form id="admin-stock-receipt-form" className={styles.drawerBody} onSubmit={handleSubmit}>
          {feedback && (
            <Alert
              tone={feedback.tone}
              title={feedback.title}
              description={feedback.detail}
              action={
                feedback.tone === 'success' ? (
                  <a
                    href={STOREFRONT_URL}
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

          <div className={styles.formGrid}>
            <FormField
              id="receipt-ref-code"
              label="Mã phiếu nhập (tùy chọn)"
              hint="Để trống hệ thống tự tạo mã phiếu."
            >
              <input
                id="receipt-ref-code"
                type="text"
                className="admin-input mono"
                placeholder="VD: PN-20261216-01"
                value={referenceCode}
                onChange={(e) => setReferenceCode(e.target.value)}
                disabled={isSaving}
              />
            </FormField>

            <FormField id="receipt-note" label="Ghi chú lô nhập">
              <input
                id="receipt-note"
                type="text"
                className="admin-input"
                placeholder="VD: Nhập lô hàng xưởng đợt 2 tháng 12..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
                disabled={isSaving}
              />
            </FormField>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <strong style={{ fontSize: '0.88rem', color: 'var(--admin-ink)' }}>
              Danh sách sản phẩm nhập vào ({rows.length} dòng)
            </strong>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {urgentItems.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleFillUrgent}
                  disabled={isSaving}
                >
                  Điền {urgentItems.length} món sắp hết
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleFillAllPhysical}
                disabled={isSaving || physicalItems.length === 0}
              >
                Chọn đủ {physicalItems.length} món
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={<PlusIcon size={14} />}
                onClick={() => handleAddRow()}
                disabled={isSaving}
              >
                Thêm dòng
              </Button>
            </div>
          </div>

          <div className={styles.receiptLines}>
            {rows.map((row, idx) => {
              const selectedProduct = row.productId ? itemById.get(row.productId) : undefined;
              const qtyNum = Number.parseInt(row.quantityInput, 10);
              const validQty = !Number.isNaN(qtyNum) && qtyNum > 0;
              const projectedAfter =
                selectedProduct && validQty ? selectedProduct.stockQuantity + qtyNum : null;

              return (
                <div key={row.rowKey} className={styles.receiptLineCard}>
                  <div className={styles.receiptLineTop}>
                    <select
                      aria-label={`Chọn sản phẩm dòng ${idx + 1}`}
                      className="admin-select"
                      value={row.productId}
                      onChange={(e) => handleUpdateRow(row.rowKey, { productId: e.target.value })}
                      disabled={isSaving}
                    >
                      <option value="">— Chọn túi lẻ hoặc bơm —</option>
                      {physicalItems.map((item) => (
                        <option key={item.productId} value={item.productId}>
                          {item.name} (còn {item.stockQuantity})
                        </option>
                      ))}
                    </select>

                    <input
                      type="number"
                      min="1"
                      max="1000000"
                      aria-label={`Số lượng nhập dòng ${idx + 1}`}
                      className="admin-input mono"
                      placeholder="SL"
                      value={row.quantityInput}
                      onChange={(e) =>
                        handleUpdateRow(row.rowKey, { quantityInput: e.target.value })
                      }
                      disabled={isSaving}
                    />

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isSaving || rows.length <= 1}
                      onClick={() => handleRemoveRow(row.rowKey)}
                    >
                      Xóa
                    </Button>
                  </div>

                  {selectedProduct && (
                    <div className={styles.receiptLineMeta}>
                      <span>
                        Hiện có:{' '}
                        <strong className="mono">
                          {formatNumberVi(selectedProduct.stockQuantity)}
                        </strong>
                        {projectedAfter !== null ? (
                          <>
                            {' '}
                            → Sau nhập:{' '}
                            <strong className={styles.deltaPositive}>
                              {formatNumberVi(projectedAfter)} (+{formatNumberVi(qtyNum)})
                            </strong>
                          </>
                        ) : null}
                      </span>
                      <div className={styles.quickChips}>
                        {[10, 30, 50, 100].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className={styles.quickChip}
                            disabled={isSaving}
                            onClick={() =>
                              handleUpdateRow(row.rowKey, { quantityInput: String(preset) })
                            }
                          >
                            +{preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {unselectedItems.length > 0 && (
            <div>
              <div
                style={{ fontSize: '0.75rem', color: 'var(--admin-ink-muted)', marginBottom: 6 }}
              >
                Bấm nhanh để thêm món chưa có trong phiếu:
              </div>
              <div className={styles.quickChips}>
                {unselectedItems.map((item) => (
                  <button
                    key={item.productId}
                    type="button"
                    className={styles.quickChip}
                    disabled={isSaving}
                    onClick={() => handleAddRow(item.productId)}
                  >
                    + {item.dimensionsLabel || item.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className={styles.receiptSummaryBox}>
            <span>
              Tổng cộng phiếu nhập: <strong>{totals.validLines} dòng hợp lệ</strong>
            </span>
            <strong className="mono" style={{ fontSize: '1.05rem' }}>
              +{formatNumberVi(totals.totalUnits)} sản phẩm
            </strong>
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
              <strong>Tự động mở bán lại các sản phẩm đang tạm hết hàng</strong>
              <br />
              Sản phẩm đã có giá sẽ tự động bật nút mua lại ngay sau khi nhập kho.
            </span>
          </label>
        </form>

        <footer className={styles.drawerFooter}>
          <a
            href={STOREFRONT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.storefrontLink}
          >
            <span>Xem trang bán hàng</span>
            <ExternalLinkIcon size={13} />
          </a>

          <div className={styles.drawerFooterActions}>
            <Button variant="secondary" size="md" onClick={onClose} disabled={isSaving}>
              Đóng
            </Button>
            <Button
              type="submit"
              form="admin-stock-receipt-form"
              variant="primary"
              size="md"
              isLoading={isSaving}
              disabled={totals.validLines === 0}
            >
              Xác nhận nhập (+{formatNumberVi(totals.totalUnits)})
            </Button>
          </div>
        </footer>
      </div>
    </div>
  );
});
