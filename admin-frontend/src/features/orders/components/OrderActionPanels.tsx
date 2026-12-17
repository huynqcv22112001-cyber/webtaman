import { memo, useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  adminApi,
  adminQueryKeys,
  ApiError,
  invalidateQueryPrefix,
  setCachedQuery,
} from '@/shared/api';
import {
  Alert,
  Badge,
  Button,
  CheckCircleIcon,
  CloseIcon,
  CopyIcon,
  CreditCardIcon,
  FormField,
  TruckIcon,
} from '@/shared/components';
import type {
  AdminOrderDetailDto,
  CodReconciliationStatus,
  OrderOperationalStatus,
  PaymentStatus,
  ReconciliationSource,
  ShipmentDto,
  WaybillLabelDto,
} from '@/shared/types';
import {
  ALLOWED_NEXT_ORDER_STATUSES,
  COD_RECONCILIATION_STATUS_META,
  formatDateTimeVi,
  formatPhoneVi,
  formatVnd,
  ORDER_STATUS_META,
  PAYMENT_METHOD_META,
  PAYMENT_STATUS_META,
  RECONCILIATION_SOURCE_META,
  SHIPMENT_DELIVERY_STATUS_META,
} from '@/shared/utils';
import styles from '../pages/OrderDetailPage.module.css';

interface ActionFeedback {
  tone: 'success' | 'warning' | 'danger';
  title: string;
  detail: string;
}

const NHANH_CARRIER_OPTIONS = [
  { id: 2, name: 'Giao Hàng Nhanh (GHN)' },
  { id: 5, name: 'Giao Hàng Tiết Kiệm (GHTK)' },
  { id: 18, name: 'J&T Express' },
  { id: 8, name: 'Viettel Post' },
];

function invalidateOrderRelatedCaches(updated: AdminOrderDetailDto) {
  setCachedQuery(adminQueryKeys.orderDetail(updated.id), updated);
  invalidateQueryPrefix('orders:list');
  invalidateQueryPrefix('dashboard:');
  invalidateQueryPrefix('reports:');
  if (updated.operationalStatus === 'Cancelled') {
    invalidateQueryPrefix('inventory:');
    invalidateQueryPrefix('products:');
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function openPrintableWaybillLabel(label: WaybillLabelDto) {
  const popup = window.open('', '_blank', 'width=520,height=720');
  if (!popup) {
    return;
  }

  const itemsHtml = label.items
    .map(
      (i) =>
        `<tr>
          <td>${escapeHtml(i.sku)}</td>
          <td>${escapeHtml(i.productName)}${i.lineType === 'Gift' ? ' <strong>(Quà tặng)</strong>' : ''}</td>
          <td style="text-align:right">×${i.quantity}</td>
        </tr>`,
    )
    .join('');

  const codBadgeText =
    label.codAmountVnd === 0
      ? '0 ₫ (VietQR đã thanh toán)'
      : `${label.codAmountVnd.toLocaleString('vi-VN')} ₫ (THU HỘ COD)`;

  popup.document.write(`<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>Tem vận đơn ${escapeHtml(label.carrierCode)} - ${escapeHtml(label.publicOrderCode)}</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 16px; color: #111827; font-size: 13px; }
    .box { border: 2px solid #111827; padding: 14px; max-width: 440px; margin: 0 auto; }
    .row { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
    .code { font-family: monospace; font-size: 20px; font-weight: 800; letter-spacing: 0.04em; margin: 6px 0; }
    .divider { border-top: 1px dashed #6B7280; margin: 10px 0; }
    .cod { font-size: 16px; font-weight: 800; padding: 8px; border: 1.5px solid #111827; text-align: center; margin: 10px 0; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { padding: 4px 2px; border-bottom: 1px solid #E5E7EB; text-align: left; }
    @media print { .no-print { display: none; } body { margin: 0; } }
  </style>
</head>
<body>
  <div class="box">
    <div class="row">
      <strong>TÂM AN × NHANH.VN</strong>
      <span>${escapeHtml(label.carrierName)}</span>
    </div>
    <div class="code">${escapeHtml(label.carrierCode)}</div>
    <div class="row" style="font-size:12px;color:#4B5563">
      <span>Mã đơn: <strong>${escapeHtml(label.publicOrderCode)}</strong></span>
      <span>Kiện: ${label.weightGrams}g · ${label.lengthCm}×${label.widthCm}×${label.heightCm} cm</span>
    </div>
    ${label.nhanhOrderId ? `<div style="font-size:11px;color:#6B7280;margin-top:2px">Nhanh.vn ID: ${escapeHtml(label.nhanhOrderId)}</div>` : ''}
    <div class="divider"></div>
    <div><strong>Người nhận:</strong> ${escapeHtml(label.recipientName)} · ${escapeHtml(label.recipientPhone)}</div>
    <div style="margin-top:4px"><strong>Địa chỉ:</strong> ${escapeHtml(label.fullAddress)}</div>
    ${label.note ? `<div style="margin-top:4px"><strong>Ghi chú:</strong> ${escapeHtml(label.note)}</div>` : ''}
    <div class="cod">Tiền thu hộ: ${escapeHtml(codBadgeText)}</div>
    <table>
      <thead><tr><th>SKU</th><th>Sản phẩm</th><th style="text-align:right">SL</th></tr></thead>
      <tbody>${itemsHtml}</tbody>
    </table>
    <div style="margin-top:12px;text-align:center" class="no-print">
      <button onclick="window.print()" style="padding:8px 16px;font-weight:700;cursor:pointer">In tem kho</button>
    </div>
  </div>
</body>
</html>`);
  popup.document.close();
}

function buildFallbackLabel(
  order: AdminOrderDetailDto,
  shipment: ShipmentDto,
  codAmountVnd: number,
): WaybillLabelDto {
  return {
    publicOrderCode: order.publicOrderCode,
    carrierName: shipment.carrierName,
    carrierCode: shipment.trackingNumber,
    nhanhOrderId: shipment.nhanhOrderId ?? null,
    recipientName: order.recipientName,
    recipientPhone: order.recipientPhone,
    fullAddress: [
      order.shippingAddress.streetAddress,
      order.shippingAddress.wardName,
      order.shippingAddress.districtName,
      order.shippingAddress.provinceName,
    ]
      .filter(Boolean)
      .join(', '),
    paymentMethod: order.paymentMethod,
    codAmountVnd: shipment.codAmountVnd ?? codAmountVnd,
    weightGrams: shipment.weightGrams ?? order.packageWeightGrams ?? 800,
    lengthCm: shipment.lengthCm ?? order.packageLengthCm ?? 30,
    widthCm: shipment.widthCm ?? order.packageWidthCm ?? 22,
    heightCm: shipment.heightCm ?? order.packageHeightCm ?? 12,
    note: order.note,
    labelPrintUrl: shipment.labelPrintUrl ?? null,
    createdAtUtc: shipment.createdAtUtc,
    items: order.items,
  };
}

function toErrorFeedback(error: unknown, fallbackTitle: string): ActionFeedback {
  if (error instanceof ApiError) {
    return {
      tone: error.status === 501 ? 'warning' : 'danger',
      title: `${fallbackTitle} (HTTP ${error.status || 'OFFLINE'})`,
      detail: `${error.message}${error.errorCode ? ` [${error.errorCode}]` : ''}`,
    };
  }
  return {
    tone: 'danger',
    title: fallbackTitle,
    detail: 'Không thể kết nối tới Store.Admin.Api.',
  };
}

/* -------------------------------------------------------------------------- */
/*  1. HERO CARD: CONTEXTUAL "BƯỚC TIẾP THEO"                                 */
/* -------------------------------------------------------------------------- */

interface OrderNextActionCardProps {
  order: AdminOrderDetailDto;
  activeShipment: ShipmentDto | null;
  paidAmount: number;
  codToSend: number;
  isVietQrWaiting: boolean;
  isCodUnconfirmed: boolean;
  onOrderUpdated: (updated: AdminOrderDetailDto) => void;
}

const OrderNextActionCard = memo(function OrderNextActionCard({
  order,
  activeShipment,
  codToSend,
  isVietQrWaiting,
  isCodUnconfirmed,
  onOrderUpdated,
}: OrderNextActionCardProps) {
  const [note, setNote] = useState('');
  const [showNote, setShowNote] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null);

  // Packaging & Waybill state
  const [weightGrams, setWeightGrams] = useState(
    String(order.packageWeightGrams ?? activeShipment?.weightGrams ?? 800),
  );
  const [lengthCm, setLengthCm] = useState(
    String(order.packageLengthCm ?? activeShipment?.lengthCm ?? 30),
  );
  const [widthCm, setWidthCm] = useState(
    String(order.packageWidthCm ?? activeShipment?.widthCm ?? 22),
  );
  const [heightCm, setHeightCm] = useState(
    String(order.packageHeightCm ?? activeShipment?.heightCm ?? 12),
  );
  const [carrierId, setCarrierId] = useState<number>(
    activeShipment?.carrierId ?? NHANH_CARRIER_OPTIONS[0].id,
  );
  const [reconciliationSource, setReconciliationSource] = useState<ReconciliationSource>(
    activeShipment?.reconciliationSource && activeShipment.reconciliationSource !== 'None'
      ? activeShipment.reconciliationSource
      : 'NhanhVn',
  );

  // Manual status fallback toggle
  const nonCancelTransitions = ALLOWED_NEXT_ORDER_STATUSES[order.operationalStatus].filter(
    (s) => s !== 'Cancelled',
  );
  const [showManualStatus, setShowManualStatus] = useState(false);
  const [manualStatus, setManualStatus] = useState<OrderOperationalStatus>(
    nonCancelTransitions[0] ?? order.operationalStatus,
  );

  // Loading states
  const [isBusy, setIsBusy] = useState(false);
  const [isSavingPackage, setIsSavingPackage] = useState(false);
  const [isPrintingLabel, setIsPrintingLabel] = useState(false);

  useEffect(() => {
    setWeightGrams(String(order.packageWeightGrams ?? activeShipment?.weightGrams ?? 800));
    setLengthCm(String(order.packageLengthCm ?? activeShipment?.lengthCm ?? 30));
    setWidthCm(String(order.packageWidthCm ?? activeShipment?.widthCm ?? 22));
    setHeightCm(String(order.packageHeightCm ?? activeShipment?.heightCm ?? 12));
    setNote('');
    setShowNote(false);
    setShowManualStatus(false);
    const nextAllowed = ALLOWED_NEXT_ORDER_STATUSES[order.operationalStatus].filter(
      (s) => s !== 'Cancelled',
    );
    setManualStatus(nextAllowed[0] ?? order.operationalStatus);
  }, [
    order.id,
    order.operationalStatus,
    order.paymentStatus,
    order.packageWeightGrams,
    order.packageLengthCm,
    order.packageWidthCm,
    order.packageHeightCm,
    activeShipment?.id,
    activeShipment?.weightGrams,
    activeShipment?.lengthCm,
    activeShipment?.widthCm,
    activeShipment?.heightCm,
  ]);

  const handleCopy = useCallback(async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      globalThis.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard unavailable
    }
  }, []);

  const handleConfirmVietQrPaid = useCallback(async () => {
    setFeedback(null);
    setIsBusy(true);
    try {
      const updated = await adminApi.confirmOrderPayment(order.id, {
        nextPaymentStatus: 'Paid',
        note: note.trim() || null,
      });
      invalidateOrderRelatedCaches(updated);
      onOrderUpdated(updated);
      setNote('');
      setShowNote(false);
      setFeedback({
        tone: 'success',
        title: 'Đã xác nhận nhận đủ tiền VietQR',
        detail: 'Bước Đóng gói & Tạo vận đơn đã được mở khóa.',
      });
    } catch (error: unknown) {
      setFeedback(toErrorFeedback(error, 'Không thể xác nhận thanh toán'));
    } finally {
      setIsBusy(false);
    }
  }, [note, onOrderUpdated, order.id]);

  const handleAdvanceStatus = useCallback(
    async (nextStatus: OrderOperationalStatus, customNote?: string) => {
      setFeedback(null);
      setIsBusy(true);
      try {
        const updated = await adminApi.updateOrderStatus(order.id, {
          nextStatus,
          note: (customNote ?? note).trim() || null,
        });
        invalidateOrderRelatedCaches(updated);
        onOrderUpdated(updated);
        setNote('');
        setShowNote(false);
        setShowManualStatus(false);
        setFeedback({
          tone: 'success',
          title: `Đã chuyển sang "${ORDER_STATUS_META[updated.operationalStatus].label}"`,
          detail: `Trạng thái đơn ${updated.publicOrderCode} đã được cập nhật.`,
        });
      } catch (error: unknown) {
        setFeedback(toErrorFeedback(error, 'Không thể chuyển trạng thái'));
      } finally {
        setIsBusy(false);
      }
    },
    [note, onOrderUpdated, order.id],
  );

  const handleSavePackage = useCallback(async () => {
    setFeedback(null);
    setIsSavingPackage(true);
    try {
      const updated = await adminApi.confirmOrderPackage(order.id, {
        weightGrams: Number(weightGrams),
        lengthCm: Number(lengthCm),
        widthCm: Number(widthCm),
        heightCm: Number(heightCm),
        note: note.trim() || null,
      });
      invalidateOrderRelatedCaches(updated);
      onOrderUpdated(updated);
      setNote('');
      setShowNote(false);
      setFeedback({
        tone: 'success',
        title: 'Đã lưu thông số kiện hàng',
        detail: `Kiện ${updated.packageWeightGrams}g (${updated.packageLengthCm}×${updated.packageWidthCm}×${updated.packageHeightCm} cm) sẵn sàng tạo vận đơn.`,
      });
    } catch (error: unknown) {
      setFeedback(toErrorFeedback(error, 'Không thể lưu thông số kiện'));
    } finally {
      setIsSavingPackage(false);
    }
  }, [heightCm, lengthCm, note, onOrderUpdated, order.id, weightGrams, widthCm]);

  const handleCreateWaybill = useCallback(async () => {
    setFeedback(null);
    setIsBusy(true);
    const chosenCarrier =
      NHANH_CARRIER_OPTIONS.find((c) => c.id === carrierId) ?? NHANH_CARRIER_OPTIONS[0];
    try {
      const result = await adminApi.createNhanhWaybill(order.id, {
        carrierId: chosenCarrier.id,
        carrierName: chosenCarrier.name,
        weightGrams: Number(weightGrams),
        lengthCm: Number(lengthCm),
        widthCm: Number(widthCm),
        heightCm: Number(heightCm),
        reconciliationSource: codToSend > 0 ? reconciliationSource : 'None',
        note: note.trim() || null,
      });
      invalidateOrderRelatedCaches(result.order);
      onOrderUpdated(result.order);
      setNote('');
      setShowNote(false);
      const suffix = result.isIdempotentReplay
        ? ' (giữ nguyên mã đang có)'
        : result.recoveredFromNhanhLookup
          ? ' (khôi phục từ Nhanh.vn)'
          : '';
      setFeedback({
        tone: 'success',
        title: `Đã tạo vận đơn ${result.shipment.trackingNumber}`,
        detail: `${result.shipment.carrierName} · Thu hộ: ${formatVnd(result.shipment.codAmountVnd ?? codToSend)}${suffix}`,
      });
    } catch (error: unknown) {
      setFeedback(toErrorFeedback(error, 'Không thể tạo vận đơn Nhanh.vn'));
    } finally {
      setIsBusy(false);
    }
  }, [
    carrierId,
    codToSend,
    heightCm,
    lengthCm,
    note,
    onOrderUpdated,
    order.id,
    reconciliationSource,
    weightGrams,
    widthCm,
  ]);

  const handlePrintLabel = useCallback(async () => {
    if (!activeShipment) return;
    setIsPrintingLabel(true);
    setFeedback(null);
    try {
      const label = await adminApi.getWaybillLabel(order.id);
      openPrintableWaybillLabel(label);
    } catch {
      openPrintableWaybillLabel(buildFallbackLabel(order, activeShipment, codToSend));
    } finally {
      setIsPrintingLabel(false);
    }
  }, [activeShipment, codToSend, order]);

  const statusMeta = ORDER_STATUS_META[order.operationalStatus];
  const isTerminal =
    order.operationalStatus === 'Completed' ||
    order.operationalStatus === 'Cancelled' ||
    order.operationalStatus === 'Returned';

  /* --- CASE 1: TERMINAL STATES (Completed / Cancelled / Returned) --- */
  if (isTerminal) {
    const isSuccess = order.operationalStatus === 'Completed';
    return (
      <section
        className={`${styles.heroCard} ${isSuccess ? '' : styles.heroCardDanger}`}
      >
        <div className={styles.heroHeader}>
          <div className={styles.heroTitleGroup}>
            <span
              className={`${styles.heroEyebrow} ${isSuccess ? '' : styles.heroEyebrowDanger}`}
            >
              Trạng thái kết thúc
            </span>
            <h2 className={styles.heroTitle}>{statusMeta.label}</h2>
          </div>
          <Badge tone={statusMeta.tone} withDot>
            {statusMeta.shortLabel}
          </Badge>
        </div>

        <p className={styles.heroDesc}>{statusMeta.description}</p>

        {feedback && (
          <Alert tone={feedback.tone} title={feedback.title} description={feedback.detail} />
        )}

        {activeShipment && (
          <Button
            variant="secondary"
            fullWidth
            leftIcon={<TruckIcon size={15} />}
            isLoading={isPrintingLabel}
            onClick={() => void handlePrintLabel()}
          >
            In lại tem vận đơn ({activeShipment.trackingNumber})
          </Button>
        )}
      </section>
    );
  }

  /* --- CASE 2: VIETQR WAITING FOR PAYMENT --- */
  if (isVietQrWaiting) {
    return (
      <section className={`${styles.heroCard} ${styles.heroCardWarning}`}>
        <div className={styles.heroHeader}>
          <div className={styles.heroTitleGroup}>
            <span className={`${styles.heroEyebrow} ${styles.heroEyebrowWarning}`}>
              Bước tiếp theo
            </span>
            <h2 className={styles.heroTitle}>Chờ thanh toán VietQR</h2>
          </div>
          <Badge tone="warning" withDot>
            Chưa trả tiền
          </Badge>
        </div>

        <p className={styles.heroDesc}>
          PayOS tự động xác nhận khi khách chuyển đủ{' '}
          <strong className="mono">{formatVnd(order.totalVnd)}</strong>. Nếu đã thấy tiền về
          tài khoản, bạn có thể xác nhận ngay bên dưới.
        </p>

        <div className={styles.highlightRow}>
          <span className={styles.highlightLabel}>Nội dung CK</span>
          <div className={styles.highlightValueGroup}>
            <code className={styles.highlightCode}>{order.publicOrderCode}</code>
            <button
              type="button"
              className={styles.inlineActionLink}
              onClick={() => void handleCopy('ck', order.publicOrderCode)}
            >
              {copiedKey === 'ck' ? 'Đã chép' : 'Sao chép'}
            </button>
          </div>
        </div>

        {feedback && (
          <Alert tone={feedback.tone} title={feedback.title} description={feedback.detail} />
        )}

        {showNote ? (
          <input
            type="text"
            className="admin-input"
            placeholder="Ghi chú xác nhận (VD: Khớp sao kê VCB 09:20)..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={isBusy}
          />
        ) : (
          <button
            type="button"
            className={styles.textToggleBtn}
            onClick={() => setShowNote(true)}
          >
            + Thêm ghi chú xác nhận
          </button>
        )}

        <Button
          variant="primary"
          fullWidth
          leftIcon={<CheckCircleIcon size={16} />}
          isLoading={isBusy}
          onClick={() => void handleConfirmVietQrPaid()}
        >
          Xác nhận đã nhận đủ {formatVnd(order.totalVnd)}
        </Button>
      </section>
    );
  }

  /* --- CASE 3: COD ORDER STILL NEW (NEEDS CONFIRMATION) --- */
  if (isCodUnconfirmed) {
    return (
      <section className={styles.heroCard}>
        <div className={styles.heroHeader}>
          <div className={styles.heroTitleGroup}>
            <span className={`${styles.heroEyebrow} ${styles.heroEyebrowInfo}`}>
              Bước tiếp theo
            </span>
            <h2 className={styles.heroTitle}>Xác nhận đơn COD</h2>
          </div>
          <Badge tone="info" withDot>
            Cần xác nhận
          </Badge>
        </div>

        <p className={styles.heroDesc}>
          Gọi xác nhận địa chỉ nhận hàng và số tiền thu hộ{' '}
          <strong className="mono">{formatVnd(codToSend)}</strong> trước khi chuyển kho đóng
          gói.
        </p>

        <div className={styles.highlightRow}>
          <span className={styles.highlightLabel}>SĐT khách</span>
          <div className={styles.highlightValueGroup}>
            <span className={styles.highlightCode}>{formatPhoneVi(order.recipientPhone)}</span>
            <button
              type="button"
              className={styles.inlineActionLink}
              onClick={() => void handleCopy('cod-phone', order.recipientPhone)}
            >
              {copiedKey === 'cod-phone' ? 'Đã chép' : 'Sao chép'}
            </button>
          </div>
        </div>

        {feedback && (
          <Alert tone={feedback.tone} title={feedback.title} description={feedback.detail} />
        )}

        {showNote ? (
          <input
            type="text"
            className="admin-input"
            placeholder="VD: Đã gọi xác nhận giao giờ hành chính..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={isBusy}
          />
        ) : (
          <button
            type="button"
            className={styles.textToggleBtn}
            onClick={() => setShowNote(true)}
          >
            + Thêm ghi chú cuộc gọi
          </button>
        )}

        <Button
          variant="primary"
          fullWidth
          leftIcon={<CheckCircleIcon size={16} />}
          isLoading={isBusy}
          onClick={() => void handleAdvanceStatus('Confirmed')}
        >
          Xác nhận đơn &amp; chuyển kho đóng gói
        </Button>
      </section>
    );
  }

  /* --- CASE 4: READY TO PACK & CREATE NHANH.VN WAYBILL --- */
  if (!activeShipment) {
    return (
      <section className={styles.heroCard}>
        <div className={styles.heroHeader}>
          <div className={styles.heroTitleGroup}>
            <span className={styles.heroEyebrow}>Bước tiếp theo</span>
            <h2 className={styles.heroTitle}>Đóng gói &amp; Tạo vận đơn Nhanh.vn</h2>
          </div>
          <Badge tone="success" withDot>
            {order.packageConfirmedAtUtc ? 'Đã cân kiện' : 'Sẵn sàng'}
          </Badge>
        </div>

        {feedback && (
          <Alert tone={feedback.tone} title={feedback.title} description={feedback.detail} />
        )}

        <div className={styles.dimsBlock}>
          <span className={styles.fieldMiniLabel}>Thông số kiện hàng</span>
          <div className={styles.dimsRow}>
            <label className={styles.dimCell}>
              <span className={styles.dimSubLabel}>Nặng (g)</span>
              <input
                type="number"
                min={10}
                max={100000}
                className={`admin-input mono ${styles.compactInput}`}
                value={weightGrams}
                onChange={(e) => setWeightGrams(e.target.value)}
                disabled={isBusy || isSavingPackage}
              />
            </label>
            <label className={styles.dimCell}>
              <span className={styles.dimSubLabel}>Dài (cm)</span>
              <input
                type="number"
                min={1}
                max={200}
                className={`admin-input mono ${styles.compactInput}`}
                value={lengthCm}
                onChange={(e) => setLengthCm(e.target.value)}
                disabled={isBusy || isSavingPackage}
              />
            </label>
            <label className={styles.dimCell}>
              <span className={styles.dimSubLabel}>Rộng (cm)</span>
              <input
                type="number"
                min={1}
                max={200}
                className={`admin-input mono ${styles.compactInput}`}
                value={widthCm}
                onChange={(e) => setWidthCm(e.target.value)}
                disabled={isBusy || isSavingPackage}
              />
            </label>
            <label className={styles.dimCell}>
              <span className={styles.dimSubLabel}>Cao (cm)</span>
              <input
                type="number"
                min={1}
                max={200}
                className={`admin-input mono ${styles.compactInput}`}
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                disabled={isBusy || isSavingPackage}
              />
            </label>
          </div>
        </div>

        <FormField id="nhanh-carrier" label="Hãng vận chuyển">
          <select
            id="nhanh-carrier"
            className="admin-select"
            value={carrierId}
            onChange={(e) => setCarrierId(Number(e.target.value))}
            disabled={isBusy}
          >
            {NHANH_CARRIER_OPTIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </FormField>

        {codToSend > 0 && (
          <FormField id="reconcil-source" label="Nguồn đối soát COD">
            <select
              id="reconcil-source"
              className="admin-select"
              value={reconciliationSource}
              onChange={(e) => setReconciliationSource(e.target.value as ReconciliationSource)}
              disabled={isBusy}
            >
              <option value="NhanhVn">{RECONCILIATION_SOURCE_META.NhanhVn}</option>
              <option value="DirectCarrier">{RECONCILIATION_SOURCE_META.DirectCarrier}</option>
            </select>
          </FormField>
        )}

        <div className={styles.highlightRow}>
          <span className={styles.highlightLabel}>Thu hộ COD gửi hãng</span>
          <strong
            className={`mono ${codToSend === 0 ? styles.kvValueSuccess : ''}`}
          >
            {formatVnd(codToSend)}
            {order.paymentMethod === 'VietQr' ? ' (Đã trả VietQR)' : ''}
          </strong>
        </div>

        {showNote ? (
          <input
            type="text"
            className="admin-input"
            placeholder="Ghi chú đóng gói (VD: Đủ combo + bơm tay)..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={isBusy || isSavingPackage}
          />
        ) : (
          <button
            type="button"
            className={styles.textToggleBtn}
            onClick={() => setShowNote(true)}
          >
            + Thêm ghi chú đóng gói
          </button>
        )}

        <div className={styles.buttonSplitRow}>
          <Button
            variant="secondary"
            isLoading={isSavingPackage}
            disabled={isBusy}
            onClick={() => void handleSavePackage()}
          >
            {order.packageConfirmedAtUtc ? 'Cập nhật kiện' : 'Lưu kiện'}
          </Button>
          <Button
            variant="primary"
            className={styles.buttonGrow}
            leftIcon={<TruckIcon size={15} />}
            isLoading={isBusy}
            disabled={isSavingPackage}
            onClick={() => void handleCreateWaybill()}
          >
            Tạo vận đơn Nhanh.vn
          </Button>
        </div>

        {nonCancelTransitions.length > 0 && (
          <div>
            <button
              type="button"
              className={styles.textToggleBtn}
              onClick={() => setShowManualStatus((prev) => !prev)}
            >
              {showManualStatus ? 'Ẩn chuyển trạng thái thủ công' : 'Hoặc chuyển trạng thái thủ công'}
            </button>

            {showManualStatus && (
              <div className={styles.expandSection}>
                <select
                  className="admin-select"
                  value={manualStatus}
                  onChange={(e) => setManualStatus(e.target.value as OrderOperationalStatus)}
                  disabled={isBusy}
                >
                  {nonCancelTransitions.map((st) => (
                    <option key={st} value={st}>
                      Chuyển sang: {ORDER_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
                <Button
                  variant="secondary"
                  size="sm"
                  fullWidth
                  isLoading={isBusy}
                  onClick={() => void handleAdvanceStatus(manualStatus)}
                >
                  Lưu trạng thái
                </Button>
              </div>
            )}
          </div>
        )}
      </section>
    );
  }

  /* --- CASE 5: ACTIVE SHIPMENT EXISTS (PRINT LABEL + COMPLETE / RETURN) --- */
  const deliveryMeta =
    SHIPMENT_DELIVERY_STATUS_META[activeShipment.deliveryStatus ?? 'WaybillCreated'];
  const canComplete = nonCancelTransitions.includes('Completed');
  const canReturn = nonCancelTransitions.includes('Returned');

  return (
    <section className={styles.heroCard}>
      <div className={styles.heroHeader}>
        <div className={styles.heroTitleGroup}>
          <span className={styles.heroEyebrow}>Vận đơn hiệu lực</span>
          <h2 className={styles.heroTitle}>{activeShipment.carrierName}</h2>
        </div>
        <button
          type="button"
          className={styles.trackingCopyBtn}
          onClick={() => void handleCopy('tracking', activeShipment.trackingNumber)}
          title="Bấm để sao chép mã vận đơn"
        >
          <span>{activeShipment.trackingNumber}</span>
          <CopyIcon size={12} />
        </button>
      </div>

      {copiedKey === 'tracking' && (
        <span className={styles.fieldMiniLabel}>Đã sao chép mã vận đơn vào bộ nhớ tạm.</span>
      )}

      <div className={styles.summaryBox}>
        <div className={styles.kvRow}>
          <span className={styles.kvLabel}>Trạng thái hãng</span>
          <Badge tone={deliveryMeta.tone} withDot>
            {activeShipment.carrierStatusLabel || deliveryMeta.label}
          </Badge>
        </div>
        <div className={styles.kvRow}>
          <span className={styles.kvLabel}>Thu hộ COD gửi hãng</span>
          <strong className="mono">{formatVnd(activeShipment.codAmountVnd ?? codToSend)}</strong>
        </div>
        {(activeShipment.weightGrams ?? 0) > 0 && (
          <div className={styles.kvRow}>
            <span className={styles.kvLabel}>Kiện hàng</span>
            <span className="mono">
              {activeShipment.weightGrams}g · {activeShipment.lengthCm}×{activeShipment.widthCm}×
              {activeShipment.heightCm} cm
            </span>
          </div>
        )}
        {activeShipment.carrierUpdatedAtUtc && (
          <div className={styles.kvRow}>
            <span className={styles.kvLabel}>Cập nhật hãng</span>
            <span className="mono">{formatDateTimeVi(activeShipment.carrierUpdatedAtUtc)}</span>
          </div>
        )}
      </div>

      {feedback && (
        <Alert tone={feedback.tone} title={feedback.title} description={feedback.detail} />
      )}

      <Button
        variant="primary"
        fullWidth
        leftIcon={<TruckIcon size={15} />}
        isLoading={isPrintingLabel}
        onClick={() => void handlePrintLabel()}
      >
        In tem vận đơn ({activeShipment.trackingNumber})
      </Button>

      {(canComplete || canReturn) && (
        <>
          {showNote ? (
            <input
              type="text"
              className="admin-input"
              placeholder="Ghi chú giao hàng / hoàn hàng (tùy chọn)..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={isBusy}
            />
          ) : (
            <button
              type="button"
              className={styles.textToggleBtn}
              onClick={() => setShowNote(true)}
            >
              + Thêm ghi chú giao hàng
            </button>
          )}

          <div className={styles.actionGridTwo}>
            {canComplete && (
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<CheckCircleIcon size={14} />}
                isLoading={isBusy}
                onClick={() => void handleAdvanceStatus('Completed')}
              >
                Hoàn tất đơn
              </Button>
            )}
            {canReturn && (
              <Button
                variant="danger-outline"
                size="sm"
                isLoading={isBusy}
                onClick={() => void handleAdvanceStatus('Returned')}
              >
                Báo hoàn hàng
              </Button>
            )}
          </div>
        </>
      )}

      {!canComplete && !canReturn && nonCancelTransitions.length > 0 && (
        <Button
          variant="secondary"
          fullWidth
          isLoading={isBusy}
          onClick={() => void handleAdvanceStatus(nonCancelTransitions[0])}
        >
          Chuyển sang: {ORDER_STATUS_META[nonCancelTransitions[0]].label}
        </Button>
      )}
    </section>
  );
});

/* -------------------------------------------------------------------------- */
/*  2. COMPACT PAYMENT SUMMARY CARD (MANUAL OVERRIDE COLLAPSED BY DEFAULT)    */
/* -------------------------------------------------------------------------- */

interface OrderPaymentSummaryCardProps {
  order: AdminOrderDetailDto;
  paidAmount: number;
  codToSend: number;
  onOrderUpdated: (updated: AdminOrderDetailDto) => void;
}

const OrderPaymentSummaryCard = memo(function OrderPaymentSummaryCard({
  order,
  paidAmount,
  codToSend,
  onOrderUpdated,
}: OrderPaymentSummaryCardProps) {
  const paymentMethodMeta = PAYMENT_METHOD_META[order.paymentMethod];
  const isPaidFull = paidAmount >= order.totalVnd && order.paymentStatus === 'Paid';

  const [expanded, setExpanded] = useState(false);
  const [nextPaymentStatus, setNextPaymentStatus] = useState<PaymentStatus>(
    order.paymentMethod === 'VietQr' ? 'Paid' : order.paymentStatus,
  );
  const [paymentNote, setPaymentNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null);

  useEffect(() => {
    setNextPaymentStatus(order.paymentMethod === 'VietQr' ? 'Paid' : order.paymentStatus);
    setExpanded(false);
  }, [order.id, order.paymentMethod, order.paymentStatus]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setIsSaving(true);
    try {
      const updated = await adminApi.confirmOrderPayment(order.id, {
        nextPaymentStatus,
        note: paymentNote.trim() || null,
      });
      invalidateOrderRelatedCaches(updated);
      onOrderUpdated(updated);
      setPaymentNote('');
      setExpanded(false);
      setFeedback({
        tone: 'success',
        title: 'Đã cập nhật thanh toán',
        detail: `Trạng thái mới: "${PAYMENT_STATUS_META[updated.paymentStatus].label}".`,
      });
    } catch (error: unknown) {
      setFeedback(toErrorFeedback(error, 'Không thể cập nhật thanh toán'));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className={styles.compactCard}>
      <div className={styles.compactCardHeader}>
        <span className={styles.compactCardTitle}>
          <CreditCardIcon size={15} />
          <span>Thanh toán</span>
        </span>
        <button
          type="button"
          className={styles.inlineActionLink}
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? 'Đóng' : 'Chỉnh thủ công'}
        </button>
      </div>

      <div className={styles.compactCardBody}>
        <div className={styles.kvList}>
          <div className={styles.kvRow}>
            <span className={styles.kvLabel}>Phương thức</span>
            <span className={styles.kvValue}>{paymentMethodMeta.shortLabel}</span>
          </div>
          <div className={styles.kvRow}>
            <span className={styles.kvLabel}>Đã xác nhận thu</span>
            <span
              className={`${styles.kvValue} mono ${isPaidFull ? styles.kvValueSuccess : ''}`}
            >
              {formatVnd(paidAmount)} / {formatVnd(order.totalVnd)}
            </span>
          </div>
          <div className={styles.kvRow}>
            <span className={styles.kvLabel}>Thu hộ COD gửi hãng</span>
            <span className={`${styles.kvValue} mono`}>{formatVnd(codToSend)}</span>
          </div>
          {order.paymentTransactionReference && (
            <div className={styles.kvRow}>
              <span className={styles.kvLabel}>Mã giao dịch</span>
              <code className={`${styles.kvValue} mono`}>
                {order.paymentTransactionReference}
              </code>
            </div>
          )}
        </div>

        {feedback && (
          <Alert tone={feedback.tone} title={feedback.title} description={feedback.detail} />
        )}

        {expanded && (
          <form className={styles.expandSection} onSubmit={handleSubmit}>
            <FormField id="manual-payment-status" label="Trạng thái thanh toán" required>
              <select
                id="manual-payment-status"
                className="admin-select"
                value={nextPaymentStatus}
                onChange={(e) => setNextPaymentStatus(e.target.value as PaymentStatus)}
                disabled={isSaving}
              >
                <option value="Paid">Đã thanh toán (PayOS đủ / Tiền COD về TK)</option>
                <option value="PendingTransferConfirmation">Chờ thanh toán VietQR</option>
                <option value="PendingCod">Chờ thu hộ COD</option>
                <option value="CodCollectedPendingReconciliation">
                  Đã thu COD · Chờ đối soát
                </option>
              </select>
            </FormField>

            <FormField id="manual-payment-note" label="Ghi chú (mã GD / ca trực)">
              <input
                id="manual-payment-note"
                type="text"
                className="admin-input"
                placeholder="VD: Khớp PayOS / VCB lúc 09:20"
                value={paymentNote}
                onChange={(e) => setPaymentNote(e.target.value)}
                disabled={isSaving}
              />
            </FormField>

            <Button type="submit" variant="secondary" fullWidth isLoading={isSaving}>
              Lưu trạng thái thanh toán
            </Button>
          </form>
        )}
      </div>
    </section>
  );
});

/* -------------------------------------------------------------------------- */
/*  3. COMPACT COD RECONCILIATION CARD (SHOWN WHEN COD HAS ACTIVE SHIPMENT)   */
/* -------------------------------------------------------------------------- */

interface OrderCodReconciliationCardProps {
  order: AdminOrderDetailDto;
  activeShipment: ShipmentDto;
  onOrderUpdated: (updated: AdminOrderDetailDto) => void;
}

const OrderCodReconciliationCard = memo(function OrderCodReconciliationCard({
  order,
  activeShipment,
  onOrderUpdated,
}: OrderCodReconciliationCardProps) {
  const currentStage: CodReconciliationStatus =
    activeShipment.codReconciliationStatus ?? 'PendingCollection';

  const [expanded, setExpanded] = useState(false);
  const [nextStage, setNextStage] = useState<CodReconciliationStatus>(
    currentStage === 'PendingCollection'
      ? 'CollectedByCarrier'
      : currentStage === 'CollectedByCarrier'
        ? 'PendingReconciliation'
        : 'Settled',
  );
  const [codCollected, setCodCollected] = useState(
    String(activeShipment.codCollectedAmountVnd || activeShipment.codAmountVnd || order.totalVnd),
  );
  const [shippingFee, setShippingFee] = useState(
    String(activeShipment.carrierShippingFeeVnd ?? order.shippingFeeVnd),
  );
  const [codFee, setCodFee] = useState(String(activeShipment.carrierCodFeeVnd ?? 0));
  const [returnFee, setReturnFee] = useState(String(activeShipment.returnFeeVnd ?? 0));
  const [source, setSource] = useState<ReconciliationSource>(
    activeShipment.reconciliationSource && activeShipment.reconciliationSource !== 'None'
      ? activeShipment.reconciliationSource
      : 'NhanhVn',
  );
  const [bankRef, setBankRef] = useState(activeShipment.bankStatementReference ?? '');
  const [note, setNote] = useState(activeShipment.reconciliationNote ?? '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null);

  useEffect(() => {
    setCodCollected(
      String(
        activeShipment.codCollectedAmountVnd || activeShipment.codAmountVnd || order.totalVnd,
      ),
    );
    setShippingFee(String(activeShipment.carrierShippingFeeVnd ?? order.shippingFeeVnd));
    setCodFee(String(activeShipment.carrierCodFeeVnd ?? 0));
    setReturnFee(String(activeShipment.returnFeeVnd ?? 0));
    setBankRef(activeShipment.bankStatementReference ?? '');
    setNote(activeShipment.reconciliationNote ?? '');
    if (currentStage === 'PendingCollection') {
      setNextStage('CollectedByCarrier');
    } else if (currentStage === 'CollectedByCarrier') {
      setNextStage('PendingReconciliation');
    } else if (currentStage === 'PendingReconciliation') {
      setNextStage('Settled');
    }
  }, [
    order.id,
    order.totalVnd,
    order.shippingFeeVnd,
    activeShipment.id,
    activeShipment.codCollectedAmountVnd,
    activeShipment.codAmountVnd,
    activeShipment.carrierShippingFeeVnd,
    activeShipment.carrierCodFeeVnd,
    activeShipment.returnFeeVnd,
    activeShipment.bankStatementReference,
    activeShipment.reconciliationNote,
    currentStage,
  ]);

  const netReceivable =
    Number(codCollected || 0) -
    Number(shippingFee || 0) -
    Number(codFee || 0) -
    Number(returnFee || 0);

  const rank =
    currentStage === 'CollectedByCarrier'
      ? 1
      : currentStage === 'PendingReconciliation'
        ? 2
        : currentStage === 'Settled'
          ? 3
          : 0;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeShipment.id) {
      setFeedback({
        tone: 'warning',
        title: 'Thiếu mã vận đơn hệ thống',
        detail: 'Vận đơn khung mẫu chưa có ID để gửi cập nhật đối soát.',
      });
      return;
    }

    setFeedback(null);
    setIsSubmitting(true);
    try {
      const updated = await adminApi.updateCodReconciliation(order.id, activeShipment.id, {
        nextStage,
        codCollectedAmountVnd: Number(codCollected || 0),
        carrierShippingFeeVnd: Number(shippingFee || 0),
        carrierCodFeeVnd: Number(codFee || 0),
        returnFeeVnd: Number(returnFee || 0),
        reconciliationSource: source,
        bankStatementReference: bankRef.trim() || null,
        note: note.trim() || null,
      });
      invalidateOrderRelatedCaches(updated);
      onOrderUpdated(updated);
      setExpanded(false);
      setFeedback({
        tone: 'success',
        title: `Đã cập nhật: ${COD_RECONCILIATION_STATUS_META[nextStage].label}`,
        detail:
          nextStage === 'Settled'
            ? `Đã xác nhận tiền COD về tài khoản (${bankRef.trim()}).`
            : 'Đã lưu tiến độ đối soát COD.',
      });
    } catch (error: unknown) {
      setFeedback(toErrorFeedback(error, 'Không thể cập nhật đối soát COD'));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className={styles.compactCard}>
      <div className={styles.compactCardHeader}>
        <span className={styles.compactCardTitle}>
          <CreditCardIcon size={15} />
          <span>Đối soát tiền COD</span>
        </span>
        <Badge tone={COD_RECONCILIATION_STATUS_META[currentStage].tone} withDot>
          {COD_RECONCILIATION_STATUS_META[currentStage].label}
        </Badge>
      </div>

      <div className={styles.compactCardBody}>
        <div className={styles.codSteps}>
          <div
            className={`${styles.codStep} ${
              rank > 1 ? styles.codStepDone : rank === 1 ? styles.codStepActive : ''
            }`}
          >
            1. Đã thu COD
          </div>
          <div
            className={`${styles.codStep} ${
              rank > 2 ? styles.codStepDone : rank === 2 ? styles.codStepActive : ''
            }`}
          >
            2. Chờ đối soát
          </div>
          <div className={`${styles.codStep} ${rank === 3 ? styles.codStepDone : ''}`}>
            3. Về TK
          </div>
        </div>

        <div className={styles.highlightRow}>
          <span className={styles.highlightLabel}>Thực nhận dự kiến</span>
          <strong className={`mono ${styles.kvValueSuccess}`}>{formatVnd(netReceivable)}</strong>
        </div>

        {activeShipment.bankStatementReference && (
          <div className={styles.kvRow} style={{ fontSize: 'var(--admin-text-sm)' }}>
            <span className={styles.kvLabel}>Mã sao kê</span>
            <code className={`${styles.kvValue} mono`}>
              {activeShipment.bankStatementReference}
            </code>
          </div>
        )}

        {feedback && (
          <Alert tone={feedback.tone} title={feedback.title} description={feedback.detail} />
        )}

        {!expanded ? (
          <Button
            variant="secondary"
            size="sm"
            fullWidth
            onClick={() => setExpanded(true)}
          >
            Cập nhật đối soát COD
          </Button>
        ) : (
          <form className={styles.expandSection} onSubmit={handleSubmit}>
            <FormField id="cod-next-stage" label="Bước tiếp theo" required>
              <select
                id="cod-next-stage"
                className="admin-select"
                value={nextStage}
                onChange={(e) => setNextStage(e.target.value as CodReconciliationStatus)}
                disabled={isSubmitting}
              >
                <option value="CollectedByCarrier">1. Hãng xác nhận đã thu COD</option>
                <option value="PendingReconciliation">
                  2. Chờ đối soát (khớp vận đơn, tiền &amp; phí)
                </option>
                <option value="Settled">3. Tiền COD đã về tài khoản (theo sao kê)</option>
                <option value="ReturnIncurred">Hoàn hàng COD · Theo dõi phí phát sinh</option>
              </select>
            </FormField>

            <FormField id="cod-source" label="Đơn vị đối soát">
              <select
                id="cod-source"
                className="admin-select"
                value={source}
                onChange={(e) => setSource(e.target.value as ReconciliationSource)}
                disabled={isSubmitting}
              >
                <option value="NhanhVn">{RECONCILIATION_SOURCE_META.NhanhVn}</option>
                <option value="DirectCarrier">{RECONCILIATION_SOURCE_META.DirectCarrier}</option>
              </select>
            </FormField>

            <div className={styles.feesGrid}>
              <FormField id="cod-collected" label="Tiền hãng thu (₫)">
                <input
                  id="cod-collected"
                  type="number"
                  min={0}
                  className={`admin-input mono ${styles.compactInput}`}
                  value={codCollected}
                  onChange={(e) => setCodCollected(e.target.value)}
                  disabled={isSubmitting}
                />
              </FormField>
              <FormField id="cod-ship-fee" label="Phí vận chuyển (₫)">
                <input
                  id="cod-ship-fee"
                  type="number"
                  min={0}
                  className={`admin-input mono ${styles.compactInput}`}
                  value={shippingFee}
                  onChange={(e) => setShippingFee(e.target.value)}
                  disabled={isSubmitting}
                />
              </FormField>
              <FormField id="cod-fee" label="Phí thu hộ COD (₫)">
                <input
                  id="cod-fee"
                  type="number"
                  min={0}
                  className={`admin-input mono ${styles.compactInput}`}
                  value={codFee}
                  onChange={(e) => setCodFee(e.target.value)}
                  disabled={isSubmitting}
                />
              </FormField>
              <FormField id="cod-return-fee" label="Phí hoàn (₫)">
                <input
                  id="cod-return-fee"
                  type="number"
                  min={0}
                  className={`admin-input mono ${styles.compactInput}`}
                  value={returnFee}
                  onChange={(e) => setReturnFee(e.target.value)}
                  disabled={isSubmitting}
                />
              </FormField>
            </div>

            <FormField
              id="cod-bank-ref"
              label="Mã sao kê ngân hàng"
              required={nextStage === 'Settled'}
              hint={nextStage === 'Settled' ? 'Bắt buộc khi xác nhận tiền về TK.' : undefined}
            >
              <input
                id="cod-bank-ref"
                type="text"
                className="admin-input mono"
                placeholder="VD: VCB-SK-20261215-0891"
                value={bankRef}
                onChange={(e) => setBankRef(e.target.value)}
                disabled={isSubmitting}
              />
            </FormField>

            <FormField id="cod-note" label="Ghi chú đối soát">
              <input
                id="cod-note"
                type="text"
                className="admin-input"
                placeholder="VD: Khớp bảng kê Nhanh.vn kỳ 15/12"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                disabled={isSubmitting}
              />
            </FormField>

            <div className={styles.buttonSplitRow}>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setExpanded(false)}
                disabled={isSubmitting}
              >
                Đóng
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                className={styles.buttonGrow}
                isLoading={isSubmitting}
              >
                Lưu đối soát COD
              </Button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
});

/* -------------------------------------------------------------------------- */
/*  PUBLIC EXPORTS: ORDER ACTION RAIL & CANCEL ORDER MODAL                    */
/* -------------------------------------------------------------------------- */

export interface OrderActionRailProps {
  order: AdminOrderDetailDto;
  onOrderUpdated: (updated: AdminOrderDetailDto) => void;
}

export const OrderActionRail = memo(function OrderActionRail({
  order,
  onOrderUpdated,
}: OrderActionRailProps) {
  const activeShipment =
    order.shipments.find((s) => s.isActive !== false) ?? order.shipments[0] ?? null;

  const paidAmount = order.paidAmountVnd ?? (order.paymentStatus === 'Paid' ? order.totalVnd : 0);
  const codToSend =
    order.paymentMethod === 'VietQr' ? 0 : Math.max(0, order.totalVnd - paidAmount);

  const isVietQrWaiting =
    order.paymentMethod === 'VietQr' &&
    (order.paymentStatus !== 'Paid' || paidAmount < order.totalVnd);
  const isCodUnconfirmed =
    order.paymentMethod === 'Cod' && order.operationalStatus === 'New';
  const isTerminal =
    order.operationalStatus === 'Completed' ||
    order.operationalStatus === 'Cancelled' ||
    order.operationalStatus === 'Returned';

  return (
    <>
      <OrderNextActionCard
        order={order}
        activeShipment={activeShipment}
        paidAmount={paidAmount}
        codToSend={codToSend}
        isVietQrWaiting={isVietQrWaiting}
        isCodUnconfirmed={isCodUnconfirmed}
        onOrderUpdated={onOrderUpdated}
      />

      <OrderPaymentSummaryCard
        order={order}
        paidAmount={paidAmount}
        codToSend={codToSend}
        onOrderUpdated={onOrderUpdated}
      />

      {!isTerminal && !activeShipment && (isVietQrWaiting || isCodUnconfirmed) && (
        <section className={styles.lockedCard} aria-label="Bước đóng gói đang khóa">
          <span className={styles.lockedTitle}>Đóng gói &amp; Tạo vận đơn</span>
          <span className={styles.lockedDesc}>
            {isVietQrWaiting
              ? 'Mở khóa tự động sau khi nhận đủ tiền VietQR.'
              : 'Mở khóa sau khi xác nhận đơn COD ở trên.'}
          </span>
        </section>
      )}

      {order.paymentMethod === 'Cod' && activeShipment && (
        <OrderCodReconciliationCard
          order={order}
          activeShipment={activeShipment}
          onOrderUpdated={onOrderUpdated}
        />
      )}
    </>
  );
});

export interface CancelOrderModalProps {
  orderId: string;
  publicOrderCode: string;
  onClose: () => void;
  onOrderUpdated: (updated: AdminOrderDetailDto) => void;
}

export function CancelOrderModal({
  orderId,
  publicOrderCode,
  onClose,
  onOrderUpdated,
}: CancelOrderModalProps) {
  const [reason, setReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isCancelling) {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCancelling, onClose]);

  async function handleConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setIsCancelling(true);
    try {
      const updated = await adminApi.updateOrderStatus(orderId, {
        nextStatus: 'Cancelled',
        note: reason.trim() || null,
      });
      invalidateOrderRelatedCaches(updated);
      onOrderUpdated(updated);
    } catch (error: unknown) {
      setFeedback(toErrorFeedback(error, 'Không thể hủy đơn hàng'));
      setIsCancelling(false);
    }
  }

  return (
    <div
      className={styles.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-order-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isCancelling) {
          onClose();
        }
      }}
    >
      <form className={styles.modalDialog} onSubmit={handleConfirm}>
        <div className={styles.modalHeader}>
          <div>
            <h2 id="cancel-order-modal-title" className={styles.modalTitle}>
              Hủy đơn hàng {publicOrderCode}?
            </h2>
            <p className={styles.modalDesc}>
              Đơn sẽ chuyển sang <strong>Đã hủy</strong> và tự động hoàn lại số lượng linh kiện về
              kho hàng.
            </p>
          </div>
          <button
            type="button"
            className={styles.modalCloseBtn}
            onClick={onClose}
            disabled={isCancelling}
            aria-label="Đóng hộp thoại"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        {feedback && (
          <Alert tone={feedback.tone} title={feedback.title} description={feedback.detail} />
        )}

        <FormField id="cancel-order-reason" label="Lý do hủy đơn (tùy chọn)">
          <input
            id="cancel-order-reason"
            type="text"
            className="admin-input"
            placeholder="VD: Khách đổi sang combo lớn hơn..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={isCancelling}
            autoFocus
          />
        </FormField>

        <div className={styles.modalActions}>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={isCancelling}>
            Quay lại
          </Button>
          <Button type="submit" variant="danger" size="sm" isLoading={isCancelling}>
            Xác nhận hủy đơn
          </Button>
        </div>
      </form>
    </div>
  );
}
