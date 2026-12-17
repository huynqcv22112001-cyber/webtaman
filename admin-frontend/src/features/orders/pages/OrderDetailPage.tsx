import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  adminApi,
  adminQueryKeys,
  ApiError,
  fetchCachedQuery,
  getCachedQuery,
  isAbortError,
} from '@/shared/api';
import {
  Alert,
  ArrowLeftIcon,
  Badge,
  Button,
  ClockIcon,
  CopyIcon,
  GiftIcon,
  OrdersIcon,
  Panel,
  RefreshIcon,
  TruckIcon,
} from '@/shared/components';
import { useAdminAuth } from '@/features/auth/store/AdminAuthContext';
import type { AdminOrderDetailDto } from '@/shared/types';
import {
  ALLOWED_NEXT_ORDER_STATUSES,
  formatDateTimeVi,
  formatPhoneVi,
  formatVnd,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  SHIPMENT_DELIVERY_STATUS_META,
} from '@/shared/utils';
import {
  CancelOrderModal,
  OrderActionRail,
} from '../components/OrderActionPanels';
import { PREVIEW_ORDER_DETAILS } from '../data/previewOrders';
import styles from './OrderDetailPage.module.css';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatHistorySource(source: string): string {
  const normalized = source.trim().toLowerCase();
  if (!normalized || normalized === 'storefrontcheckout' || normalized === 'storefront') {
    return 'Khách đặt trên web';
  }
  if (normalized.includes('payos')) {
    return 'Hệ thống PayOS';
  }
  if (normalized.includes('nhanh')) {
    return 'Vận chuyển Nhanh.vn';
  }
  if (normalized.includes('warehouse') || normalized.includes('kho')) {
    return 'Kho hàng';
  }
  if (normalized.includes('admin')) {
    return 'Quản trị viên';
  }
  return source;
}

function getActiveShipment(order: AdminOrderDetailDto) {
  return order.shipments.find((s) => s.isActive !== false) ?? order.shipments[0] ?? null;
}

interface OrderProgressStepperProps {
  order: AdminOrderDetailDto;
}

const OrderProgressStepper = memo(function OrderProgressStepper({
  order,
}: OrderProgressStepperProps) {
  const statusMeta = ORDER_STATUS_META[order.operationalStatus];

  if (order.operationalStatus === 'Cancelled' || order.operationalStatus === 'Returned') {
    return (
      <div className={styles.terminalBar} role="status">
        <div className={styles.terminalBarMain}>
          <Badge tone="danger" withDot>
            {statusMeta.label}
          </Badge>
          <span>{statusMeta.description}</span>
        </div>
      </div>
    );
  }

  const activeShipment = getActiveShipment(order);
  const paidAmount = order.paidAmountVnd ?? (order.paymentStatus === 'Paid' ? order.totalVnd : 0);
  const isPaid = order.paymentStatus === 'Paid' && paidAmount >= order.totalVnd;

  let currentStep = 0;
  if (order.operationalStatus === 'Confirmed' || order.operationalStatus === 'Packing') {
    currentStep = 1;
  } else if (order.operationalStatus === 'HandedToCarrier') {
    currentStep = 2;
  } else if (order.operationalStatus === 'Completed') {
    currentStep = 4;
  }

  const carrierStatusLabel = activeShipment
    ? activeShipment.carrierStatusLabel ||
      SHIPMENT_DELIVERY_STATUS_META[activeShipment.deliveryStatus ?? 'WaybillCreated'].label
    : 'Chờ bàn giao';

  const steps = [
    {
      title: 'Tiếp nhận',
      sub:
        order.paymentMethod === 'VietQr'
          ? isPaid
            ? 'Đã nhận tiền'
            : 'Chờ VietQR'
          : order.operationalStatus === 'New'
            ? 'Chờ xác nhận'
            : 'Đã xác nhận',
    },
    {
      title: 'Đóng gói',
      sub: activeShipment
        ? activeShipment.trackingNumber
        : order.packageConfirmedAtUtc
          ? 'Đã cân kiện'
          : 'Chưa tạo mã',
    },
    {
      title: 'Đang giao',
      sub: carrierStatusLabel,
    },
    {
      title: 'Hoàn tất',
      sub:
        order.operationalStatus === 'Completed'
          ? 'Đã giao xong'
          : order.paymentMethod === 'Cod'
            ? 'Giao & đối soát'
            : 'Giao xong',
    },
  ];

  return (
    <nav className={styles.stepperCard} aria-label="Tiến độ xử lý đơn hàng">
      <ol className={styles.stepperGrid}>
        {steps.map((step, idx) => {
          const isDone = idx < currentStep;
          const isActive = idx === currentStep;
          return (
            <li key={step.title} className={styles.stepperItem}>
              <div className={styles.stepperTrackRow}>
                <span
                  className={[
                    styles.stepperDot,
                    isDone ? styles.stepperDotDone : isActive ? styles.stepperDotActive : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  aria-current={isActive ? 'step' : undefined}
                >
                  {isDone ? '✓' : idx + 1}
                </span>
                {idx < steps.length - 1 && (
                  <span
                    className={`${styles.stepperLine} ${isDone ? styles.stepperLineDone : ''}`}
                    aria-hidden="true"
                  />
                )}
              </div>
              <div className={styles.stepperText}>
                <span
                  className={[
                    styles.stepperTitle,
                    isDone ? styles.stepperTitleDone : isActive ? styles.stepperTitleActive : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {step.title}
                </span>
                <span className={styles.stepperSub}>{step.sub}</span>
              </div>
            </li>
          );
        })}
      </ol>
    </nav>
  );
});

interface OrderSnapshotColumnProps {
  order: AdminOrderDetailDto;
}

const OrderSnapshotColumn = memo(function OrderSnapshotColumn({
  order,
}: OrderSnapshotColumnProps) {
  const [copiedField, setCopiedField] = useState<'phone' | 'address' | null>(null);
  const [showAllHistory, setShowAllHistory] = useState(false);

  const fullAddress = useMemo(
    () =>
      [
        order.shippingAddress.streetAddress,
        order.shippingAddress.wardName,
        order.shippingAddress.districtName,
        order.shippingAddress.provinceName,
      ]
        .filter(Boolean)
        .join(', '),
    [order.shippingAddress],
  );

  const sortedHistory = useMemo(
    () =>
      [...order.statusHistory].sort(
        (a, b) =>
          new Date(b.recordedAtUtc).getTime() - new Date(a.recordedAtUtc).getTime(),
      ),
    [order.statusHistory],
  );

  const visibleHistory = showAllHistory ? sortedHistory : sortedHistory.slice(0, 3);

  const handleCopyField = useCallback(async (field: 'phone' | 'address', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      globalThis.setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  }, []);

  return (
    <div className={styles.column}>
      {/* 1. Products & Totals */}
      <Panel
        title="Sản phẩm & Quà tặng"
        icon={<OrdersIcon size={17} />}
        actions={<span className={styles.panelCount}>{order.items.length} dòng</span>}
        noPadding
        footer={
          <div className={styles.totalsBox}>
            <div className={styles.totalRow}>
              <span>Tạm tính</span>
              <span className="mono">{formatVnd(order.subtotalVnd)}</span>
            </div>
            <div className={styles.totalRow}>
              <span>Phí giao hàng</span>
              <span className="mono">{formatVnd(order.shippingFeeVnd)}</span>
            </div>
            <div className={`${styles.totalRow} ${styles.totalFinal}`}>
              <span>Tổng thanh toán</span>
              <span className={styles.totalFinalValue}>{formatVnd(order.totalVnd)}</span>
            </div>
          </div>
        }
      >
        {/* Desktop 4-column table */}
        <div className={styles.desktopItemsWrap}>
          <table className={styles.itemsTable}>
            <thead>
              <tr>
                <th>Sản phẩm</th>
                <th style={{ textAlign: 'right' }}>Đơn giá</th>
                <th style={{ textAlign: 'right' }}>SL</th>
                <th style={{ textAlign: 'right' }}>Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item, index) => {
                const isGift = item.lineType === 'Gift';
                return (
                  <tr
                    key={`${item.sku}-${item.lineType}-${index}`}
                    className={isGift ? styles.giftRow : undefined}
                  >
                    <td>
                      <div className={styles.productName}>{item.productName}</div>
                      <div className={styles.itemMetaRow}>
                        <span className={styles.skuCode}>{item.sku}</span>
                        {isGift && (
                          <span className={styles.giftPill}>
                            <GiftIcon size={13} />
                            Quà tặng · 0 ₫
                          </span>
                        )}
                      </div>
                    </td>
                    <td className={styles.numCell}>{formatVnd(item.unitPriceVnd)}</td>
                    <td className={styles.numCell}>×{item.quantity}</td>
                    <td className={styles.numCell} style={{ fontWeight: 700 }}>
                      {formatVnd(item.lineTotalVnd)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile stacked list (no horizontal overflow) */}
        <div className={styles.mobileItemsList}>
          {order.items.map((item, index) => {
            const isGift = item.lineType === 'Gift';
            return (
              <div
                key={`m-${item.sku}-${item.lineType}-${index}`}
                className={`${styles.mobileItemCard} ${isGift ? styles.giftRow : ''}`}
              >
                <div className={styles.productName}>{item.productName}</div>
                <div className={styles.itemMetaRow}>
                  <span className={styles.skuCode}>{item.sku}</span>
                  {isGift && (
                    <span className={styles.giftPill}>
                      <GiftIcon size={13} />
                      Quà tặng · 0 ₫
                    </span>
                  )}
                </div>
                <div className={styles.mobileItemPriceRow}>
                  <span className={styles.mobileItemUnit}>
                    {formatVnd(item.unitPriceVnd)} × {item.quantity}
                  </span>
                  <span className={styles.mobileItemTotal}>{formatVnd(item.lineTotalVnd)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </Panel>

      {/* 2. Recipient & Delivery */}
      <Panel title="Người nhận & Giao hàng" icon={<TruckIcon size={17} />}>
        <div className={styles.infoGrid}>
          <div className={styles.infoBlock}>
            <span className={styles.infoLabel}>Người nhận</span>
            <span className={styles.infoValue}>{order.recipientName}</span>
          </div>

          <div className={styles.infoBlock}>
            <span className={styles.infoLabel}>Số điện thoại</span>
            <div className={styles.infoValueRow}>
              <a
                href={`tel:${order.recipientPhone}`}
                className={`${styles.infoValue} mono`}
              >
                {formatPhoneVi(order.recipientPhone)}
              </a>
              <button
                type="button"
                className={styles.inlineActionLink}
                onClick={() => void handleCopyField('phone', order.recipientPhone)}
              >
                {copiedField === 'phone' ? 'Đã chép' : 'Sao chép'}
              </button>
            </div>
          </div>

          <div className={`${styles.infoBlock} ${styles.infoFull}`}>
            <div className={styles.infoLabelRow}>
              <span className={styles.infoLabel}>Địa chỉ nhận hàng</span>
              <button
                type="button"
                className={styles.inlineActionLink}
                onClick={() => void handleCopyField('address', fullAddress)}
              >
                {copiedField === 'address' ? 'Đã chép địa chỉ' : 'Sao chép địa chỉ'}
              </button>
            </div>
            <span className={styles.infoValue}>{fullAddress}</span>
          </div>
        </div>

        {order.note && (
          <div className={styles.noteBox}>
            <strong>Ghi chú khách hàng:</strong> {order.note}
          </div>
        )}
      </Panel>

      {/* 3. Compact Status History */}
      <Panel
        title="Lịch sử đơn hàng"
        icon={<ClockIcon size={17} />}
        actions={<span className={styles.panelCount}>{sortedHistory.length} mốc</span>}
      >
        <ol className={styles.timeline}>
          {visibleHistory.map((entry, idx) => {
            const entryMeta = ORDER_STATUS_META[entry.status];
            return (
              <li
                key={`${entry.status}-${entry.recordedAtUtc}-${idx}`}
                className={styles.timelineItem}
              >
                <span className={styles.timelineDot} aria-hidden="true" />
                <div className={styles.timelineHeader}>
                  <div className={styles.timelineLead}>
                    <Badge tone={entryMeta.tone} withDot>
                      {entryMeta.label}
                    </Badge>
                    <span className={styles.timelineSource}>
                      {formatHistorySource(entry.updatedBySource)}
                    </span>
                  </div>
                  <span className={styles.timelineTime}>
                    {formatDateTimeVi(entry.recordedAtUtc)}
                  </span>
                </div>
                {entry.note && <p className={styles.timelineNote}>{entry.note}</p>}
              </li>
            );
          })}
        </ol>

        {sortedHistory.length > 3 && (
          <button
            type="button"
            className={styles.timelineToggleBtn}
            onClick={() => setShowAllHistory((prev) => !prev)}
          >
            {showAllHistory ? 'Thu gọn lịch sử' : `Xem tất cả (${sortedHistory.length} mốc)`}
          </button>
        )}
      </Panel>
    </div>
  );
});

export function OrderDetailPage() {
  const { id = 'demo-order' } = useParams();
  const { status: authStatus } = useAdminAuth();
  const isPreviewAuth = authStatus === 'preview';

  const detailKey = adminQueryKeys.orderDetail(id);
  const isKnownDemoRoute = !UUID_REGEX.test(id);
  const fallbackOrder = PREVIEW_ORDER_DETAILS[id] ?? PREVIEW_ORDER_DETAILS['demo-order'];
  const initialCache = isKnownDemoRoute
    ? null
    : getCachedQuery<AdminOrderDetailDto>(detailKey);

  const [order, setOrder] = useState<AdminOrderDetailDto>(
    () => initialCache?.data ?? fallbackOrder,
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isUsingPreview, setIsUsingPreview] = useState(
    isKnownDemoRoute || (!initialCache && isPreviewAuth),
  );
  const [apiNotice, setApiNotice] = useState<string | null>(() => {
    if (isKnownDemoRoute) {
      return `Đang xem đơn hàng mẫu (${fallbackOrder.publicOrderCode}) để duyệt luồng thao tác.`;
    }
    if (!initialCache && isPreviewAuth) {
      return `Chưa đăng nhập phiên quản trị — đang hiển thị đơn mẫu (${fallbackOrder.publicOrderCode}).`;
    }
    return null;
  });
  const [copiedCode, setCopiedCode] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  const loadOrder = useCallback(
    async (options?: { force?: boolean }) => {
      const force = options?.force ?? false;
      const preview = PREVIEW_ORDER_DETAILS[id] ?? PREVIEW_ORDER_DETAILS['demo-order'];

      if (!force && (isKnownDemoRoute || isPreviewAuth)) {
        setOrder(preview);
        setIsRefreshing(false);
        setIsUsingPreview(true);
        setApiNotice(
          isKnownDemoRoute
            ? `Đang xem đơn hàng mẫu (${preview.publicOrderCode}) để duyệt luồng thao tác.`
            : `Chưa đăng nhập phiên quản trị — đang hiển thị đơn mẫu (${preview.publicOrderCode}).`,
        );
        return;
      }

      const cached = getCachedQuery<AdminOrderDetailDto>(detailKey);
      if (!force && cached?.isFresh) {
        setOrder(cached.data);
        setIsRefreshing(false);
        setIsUsingPreview(false);
        setApiNotice(null);
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsRefreshing(true);
      try {
        const detail = await fetchCachedQuery(
          detailKey,
          (signal) => adminApi.getOrderById(id, { signal }),
          { force, signal: controller.signal },
        );

        if (controller.signal.aborted) return;

        setOrder(detail);
        setIsUsingPreview(false);
        setApiNotice(null);
      } catch (error: unknown) {
        if (isAbortError(error) || controller.signal.aborted) {
          return;
        }

        setOrder(preview);
        setIsUsingPreview(true);
        if (error instanceof ApiError) {
          setApiNotice(
            `Không tải được đơn từ API (HTTP ${error.status || 'OFFLINE'}). Đang hiển thị đơn mẫu (${preview.publicOrderCode}).`,
          );
        } else {
          setApiNotice(`Không kết nối được API — đang hiển thị đơn mẫu (${preview.publicOrderCode}).`);
        }
      } finally {
        if (abortRef.current === controller) {
          setIsRefreshing(false);
        }
      }
    },
    [isPreviewAuth, detailKey, id, isKnownDemoRoute],
  );

  useEffect(() => {
    void loadOrder();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadOrder]);

  const handleCopyOrderCode = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(order.publicOrderCode);
      setCopiedCode(true);
      globalThis.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  }, [order.publicOrderCode]);

  const handleOrderUpdated = useCallback((updated: AdminOrderDetailDto) => {
    setOrder(updated);
  }, []);

  const statusMeta = ORDER_STATUS_META[order.operationalStatus];
  const paymentStatusMeta = PAYMENT_STATUS_META[order.paymentStatus];
  const canCancel = ALLOWED_NEXT_ORDER_STATUSES[order.operationalStatus].includes('Cancelled');

  return (
    <div className={styles.stack}>
      {/* Compact Header */}
      <header className={styles.orderHeader}>
        <div className={styles.headerMeta}>
          <Link to="/don-hang" className={styles.backLink}>
            <ArrowLeftIcon size={15} />
            <span>Đơn hàng</span>
          </Link>

          <div className={styles.titleRow}>
            <h1 className={styles.orderCodeTitle}>{order.publicOrderCode}</h1>
            <button
              type="button"
              className={styles.copyCodeBtn}
              onClick={() => void handleCopyOrderCode()}
            >
              <CopyIcon size={13} />
              <span>{copiedCode ? 'Đã chép' : 'Sao chép'}</span>
            </button>
            <div className={styles.headerBadges}>
              <Badge tone={statusMeta.tone} withDot>
                {statusMeta.label}
              </Badge>
              <Badge tone={paymentStatusMeta.tone} withDot>
                {paymentStatusMeta.label}
              </Badge>
              {isUsingPreview && <Badge tone="warning">Khung mẫu</Badge>}
            </div>
          </div>

          <p className={styles.headerSubtitle}>
            Đặt lúc {formatDateTimeVi(order.createdAtUtc)} · Cập nhật{' '}
            {formatDateTimeVi(order.updatedAtUtc)}
          </p>
        </div>

        <div className={styles.headerActions}>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshIcon size={14} />}
            onClick={() => void loadOrder({ force: true })}
            isLoading={isRefreshing}
          >
            Tải lại
          </Button>
          {canCancel && (
            <Button
              variant="danger-outline"
              size="sm"
              onClick={() => setCancelModalOpen(true)}
            >
              Hủy đơn
            </Button>
          )}
        </div>
      </header>

      {apiNotice && <Alert tone="info" title="Chế độ xem mẫu" description={apiNotice} />}

      {/* 4-Step Visual Progress */}
      <OrderProgressStepper order={order} />

      {/* Balanced 2-Column Workspace */}
      <div className={styles.cockpitGrid}>
        <OrderSnapshotColumn order={order} />

        <div className={`${styles.column} ${styles.actionColumn}`}>
          <OrderActionRail order={order} onOrderUpdated={handleOrderUpdated} />
        </div>
      </div>

      {cancelModalOpen && (
        <CancelOrderModal
          orderId={order.id}
          publicOrderCode={order.publicOrderCode}
          onClose={() => setCancelModalOpen(false)}
          onOrderUpdated={(updated) => {
            handleOrderUpdated(updated);
            setCancelModalOpen(false);
          }}
        />
      )}
    </div>
  );
}
