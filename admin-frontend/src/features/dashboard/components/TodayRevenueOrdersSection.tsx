import { memo, useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { prefetchOrderDetail } from '@/shared/api';
import {
  Badge,
  Button,
  ChevronRightIcon,
  DataTableShell,
  FilterTabs,
  Panel,
  ReportsIcon,
} from '@/shared/components';
import {
  formatNumberVi,
  formatPercent,
  formatPhoneVi,
  formatVnd,
  ORDER_STATUS_META,
  PAYMENT_METHOD_META,
  PAYMENT_STATUS_META,
} from '@/shared/utils';
import { getVietnamDateInputValue } from '../api/dailyOperationsApi';
import type {
  AdminTodayOrderItemDto,
  AdminTodayRevenueSummaryDto,
} from '../types/dailyOperations';
import styles from './DailyOperationsSections.module.css';

type TodayOrderFilterKey = 'all' | 'pending' | 'unpaid' | 'completed' | 'cancelled';

const TODAY_ORDER_COLUMNS = [
  { key: 'code', label: 'Mã đơn' },
  { key: 'customer', label: 'Khách hàng' },
  { key: 'items', label: 'Món đặt' },
  { key: 'payment', label: 'Thanh toán' },
  { key: 'status', label: 'Vận hành' },
  { key: 'total', label: 'Doanh thu đơn', align: 'right' as const },
  { key: 'time', label: 'Giờ đặt' },
  { key: 'action', label: 'Xử lý', align: 'right' as const },
];

function formatTimeOnlyVi(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

function formatDateHeading(dateLabel: string): string {
  const parts = dateLabel.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateLabel;
}

interface TodayOrderRowProps {
  order: AdminTodayOrderItemDto;
  canPrefetch: boolean;
}

const TodayOrderRow = memo(function TodayOrderRow({
  order,
  canPrefetch,
}: TodayOrderRowProps) {
  const statusMeta = ORDER_STATUS_META[order.operationalStatus];
  const payStatusMeta = PAYMENT_STATUS_META[order.paymentStatus];
  const payMethodMeta = PAYMENT_METHOD_META[order.paymentMethod];
  const isCancelled = order.operationalStatus === 'Cancelled';

  const handlePrefetch = useCallback(() => {
    if (canPrefetch) {
      prefetchOrderDetail(order.id);
    }
  }, [canPrefetch, order.id]);

  return (
    <tr onPointerEnter={handlePrefetch}>
      <td>
        <Link
          to={`/don-hang/${order.id}`}
          className={styles.orderCodeLink}
          onFocus={handlePrefetch}
        >
          {order.publicOrderCode}
        </Link>
      </td>
      <td>
        <div className={styles.customerCell}>
          <span className={styles.customerName}>{order.recipientName}</span>
          <span className={styles.customerPhone}>{formatPhoneVi(order.recipientPhone)}</span>
        </div>
      </td>
      <td>
        <div className={styles.itemsPreviewCell}>
          <span className={styles.itemsPreviewText} title={order.itemsPreview}>
            {order.itemsPreview}
          </span>
          <span className={styles.itemsCountHint}>
            {formatNumberVi(order.itemsCount)} sp
            {order.trackingNumber ? ` · ${order.trackingNumber}` : ''}
          </span>
        </div>
      </td>
      <td>
        <div className={styles.badgeStack}>
          <Badge tone={payMethodMeta.tone}>{payMethodMeta.shortLabel}</Badge>
          <Badge tone={payStatusMeta.tone} withDot>
            {payStatusMeta.shortLabel}
          </Badge>
        </div>
      </td>
      <td>
        <Badge tone={statusMeta.tone} withDot>
          {statusMeta.shortLabel}
        </Badge>
      </td>
      <td className={`${styles.numCell} ${isCancelled ? styles.cancelledAmount : ''}`}>
        {formatVnd(order.totalVnd)}
      </td>
      <td className={styles.timeCell}>{formatTimeOnlyVi(order.createdAtUtc)}</td>
      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
        <Link to={`/don-hang/${order.id}`} onFocus={handlePrefetch}>
          <Button
            variant={
              !isCancelled &&
              (order.operationalStatus === 'New' ||
                order.paymentStatus === 'PendingTransferConfirmation')
                ? 'primary'
                : 'secondary'
            }
            size="sm"
          >
            Xử lý
          </Button>
        </Link>
      </td>
    </tr>
  );
});

export interface TodayRevenueOrdersSectionProps {
  selectedDate: string;
  onChangeDate: (nextDate: string) => void;
  revenue: AdminTodayRevenueSummaryDto | null;
  orders: AdminTodayOrderItemDto[];
  isLoading: boolean;
  isRefreshing: boolean;
  canPrefetch: boolean;
}

export const TodayRevenueOrdersSection = memo(function TodayRevenueOrdersSection({
  selectedDate,
  onChangeDate,
  revenue,
  orders,
  isLoading,
  isRefreshing,
  canPrefetch,
}: TodayRevenueOrdersSectionProps) {
  const [orderFilter, setOrderFilter] = useState<TodayOrderFilterKey>('all');

  const todayDate = getVietnamDateInputValue(0);
  const yesterdayDate = getVietnamDateInputValue(-1);
  const isToday = selectedDate === todayDate;
  const dateDisplay = formatDateHeading(revenue?.dateLabel ?? selectedDate);

  const filterCounts = useMemo(() => {
    let pending = 0;
    let unpaid = 0;
    let completed = 0;
    let cancelled = 0;

    for (const order of orders) {
      if (order.operationalStatus === 'Cancelled') {
        cancelled += 1;
        continue;
      }
      if (
        order.operationalStatus === 'New' ||
        order.operationalStatus === 'Confirmed' ||
        order.operationalStatus === 'Packing'
      ) {
        pending += 1;
      }
      if (order.operationalStatus === 'Completed') {
        completed += 1;
      }
      if (order.paymentStatus !== 'Paid') {
        unpaid += 1;
      }
    }

    return {
      all: orders.length,
      pending,
      unpaid,
      completed,
      cancelled,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      if (orderFilter === 'all') return true;
      if (orderFilter === 'cancelled') return order.operationalStatus === 'Cancelled';
      if (order.operationalStatus === 'Cancelled') return false;
      if (orderFilter === 'pending') {
        return (
          order.operationalStatus === 'New' ||
          order.operationalStatus === 'Confirmed' ||
          order.operationalStatus === 'Packing'
        );
      }
      if (orderFilter === 'unpaid') return order.paymentStatus !== 'Paid';
      if (orderFilter === 'completed') return order.operationalStatus === 'Completed';
      return true;
    });
  }, [orderFilter, orders]);

  const filterTabItems = useMemo(
    () => [
      { key: 'all' as const, label: 'Tất cả đơn', count: filterCounts.all },
      { key: 'pending' as const, label: 'Cần xử lý', count: filterCounts.pending },
      { key: 'unpaid' as const, label: 'Chờ thu tiền', count: filterCounts.unpaid },
      { key: 'completed' as const, label: 'Hoàn tất', count: filterCounts.completed },
      { key: 'cancelled' as const, label: 'Đã hủy', count: filterCounts.cancelled },
    ],
    [filterCounts],
  );

  const filteredValidRevenue = useMemo(
    () =>
      filteredOrders
        .filter((o) => o.operationalStatus !== 'Cancelled')
        .reduce((sum, o) => sum + o.totalVnd, 0),
    [filteredOrders],
  );

  return (
    <div className={styles.sectionStack}>
      {/* Day Selector Bar */}
      <div className={styles.dayToolbar}>
        <div className={styles.dayToolbarLeft}>
          <ReportsIcon size={18} style={{ color: 'var(--admin-accent)' }} />
          <div>
            <h2 className={styles.dayTitle}>
              Bảng doanh thu &amp; đơn {isToday ? 'hôm nay' : `ngày ${dateDisplay}`}
            </h2>
            <p className={styles.daySubtitle}>
              Đối chiếu doanh thu theo kênh thanh toán (VietQR / COD) và danh sách đơn phát sinh
              trong ngày ({dateDisplay} · giờ VN)
            </p>
          </div>
        </div>

        <div className={styles.dayToolbarRight}>
          <Button
            variant={selectedDate === todayDate ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => onChangeDate(todayDate)}
          >
            Hôm nay
          </Button>
          <Button
            variant={selectedDate === yesterdayDate ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => onChangeDate(yesterdayDate)}
          >
            Hôm qua
          </Button>
          <input
            type="date"
            aria-label="Chọn ngày xem doanh thu và đơn"
            className={`admin-input mono ${styles.dateInputCompact}`}
            value={selectedDate}
            max={todayDate}
            onChange={(e) => {
              if (e.target.value) {
                onChangeDate(e.target.value);
              }
            }}
          />
        </div>
      </div>

      {/* Revenue Breakdown Table Panel */}
      <Panel
        title={`Bảng tổng hợp doanh thu ${isToday ? 'hôm nay' : dateDisplay}`}
        subtitle="Tách rõ tiền đã thu thực tế, tiền chờ thu / chờ đối soát và đơn hủy"
        icon={<ReportsIcon size={17} />}
        actions={
          <Link to="/bao-cao">
            <Button variant="ghost" size="sm" rightIcon={<ChevronRightIcon size={14} />}>
              Báo cáo theo kỳ
            </Button>
          </Link>
        }
      >
        <div className={styles.revenueMetricGrid}>
          <div className={`${styles.revenueMetricTile} ${styles.revenueMetricPrimary}`}>
            <span className={styles.revenueMetricLabel}>Doanh thu hợp lệ</span>
            <span className={styles.revenueMetricValue}>
              {revenue ? formatVnd(revenue.grossRevenueVnd) : '—'}
            </span>
            <span className={styles.revenueMetricSub}>
              {revenue
                ? `Hàng ${formatVnd(revenue.subtotalRevenueVnd)} + Ship ${formatVnd(revenue.shippingFeeRevenueVnd)}`
                : 'Đang tải...'}
            </span>
          </div>

          <div className={styles.revenueMetricTile}>
            <span className={styles.revenueMetricLabel}>Đã thu tiền thực tế</span>
            <span className={styles.revenueMetricValue}>
              {revenue ? formatVnd(revenue.paidRevenueVnd) : '—'}
            </span>
            <span className={styles.revenueMetricSub}>
              {revenue
                ? `Chiếm ${formatPercent(revenue.paidRevenueVnd, revenue.grossRevenueVnd)} doanh thu ngày`
                : 'Đang tải...'}
            </span>
          </div>

          <div
            className={`${styles.revenueMetricTile} ${
              revenue && revenue.unpaidRevenueVnd > 0 ? styles.revenueMetricWarning : ''
            }`}
          >
            <span className={styles.revenueMetricLabel}>Chờ thu COD / đối soát CK</span>
            <span className={styles.revenueMetricValue}>
              {revenue ? formatVnd(revenue.unpaidRevenueVnd) : '—'}
            </span>
            <span className={styles.revenueMetricSub}>
              {revenue
                ? `${formatNumberVi(revenue.pendingOrdersCount)} đơn đang xử lý · ${formatNumberVi(revenue.handedToCarrierCount)} đang giao`
                : 'Đang tải...'}
            </span>
          </div>

          <div className={styles.revenueMetricTile}>
            <span className={styles.revenueMetricLabel}>Giá trị đơn TB / SL bán</span>
            <span className={styles.revenueMetricValue}>
              {revenue ? formatVnd(revenue.averageOrderValueVnd) : '—'}
            </span>
            <span className={styles.revenueMetricSub}>
              {revenue
                ? `${formatNumberVi(revenue.validOrdersCount)} đơn hợp lệ · ${formatNumberVi(revenue.totalItemsSold)} sp bán ra`
                : 'Đang tải...'}
            </span>
          </div>
        </div>

        {/* Channel Revenue Breakdown Table */}
        <div className={styles.miniTableWrap}>
          <table className={styles.miniTable}>
            <thead>
              <tr>
                <th>Kênh thanh toán</th>
                <th className={styles.alignRight}>Số đơn</th>
                <th className={styles.alignRight}>Đã thu tiền</th>
                <th className={styles.alignRight}>Chờ thu / ĐS</th>
                <th className={styles.alignRight}>Tiền đã thu</th>
                <th className={styles.alignRight}>Tổng doanh thu</th>
              </tr>
            </thead>
            <tbody>
              {(revenue?.paymentBreakdown ?? []).map((channel) => {
                const methodMeta = PAYMENT_METHOD_META[channel.paymentMethod];
                return (
                  <tr key={channel.paymentMethod}>
                    <td>
                      <Badge tone={methodMeta.tone}>{methodMeta.label}</Badge>
                    </td>
                    <td className={styles.numCell}>{formatNumberVi(channel.ordersCount)}</td>
                    <td className={styles.numCell}>{formatNumberVi(channel.paidOrdersCount)}</td>
                    <td className={styles.numCell}>{formatNumberVi(channel.pendingOrdersCount)}</td>
                    <td className={styles.numCell}>{formatVnd(channel.paidRevenueVnd)}</td>
                    <td className={styles.numCell}>{formatVnd(channel.revenueVnd)}</td>
                  </tr>
                );
              })}
              <tr className={styles.miniTableTotalRow}>
                <td>Tổng đơn hợp lệ trong ngày</td>
                <td className={styles.numCell}>
                  {revenue ? formatNumberVi(revenue.validOrdersCount) : '—'}
                </td>
                <td className={styles.numCell}>
                  {revenue
                    ? formatNumberVi(
                        revenue.paymentBreakdown.reduce((s, c) => s + c.paidOrdersCount, 0),
                      )
                    : '—'}
                </td>
                <td className={styles.numCell}>
                  {revenue
                    ? formatNumberVi(
                        revenue.paymentBreakdown.reduce((s, c) => s + c.pendingOrdersCount, 0),
                      )
                    : '—'}
                </td>
                <td className={styles.numCell}>
                  {revenue ? formatVnd(revenue.paidRevenueVnd) : '—'}
                </td>
                <td className={styles.numCell}>
                  {revenue ? formatVnd(revenue.grossRevenueVnd) : '—'}
                </td>
              </tr>
              {revenue && revenue.cancelledOrdersCount > 0 && (
                <tr className={styles.miniTableMutedRow}>
                  <td>Đơn đã hủy (không tính vào doanh thu)</td>
                  <td className={styles.numCell}>
                    {formatNumberVi(revenue.cancelledOrdersCount)}
                  </td>
                  <td className={styles.numCell}>0</td>
                  <td className={styles.numCell}>0</td>
                  <td className={styles.numCell}>0 ₫</td>
                  <td className={`${styles.numCell} ${styles.cancelledAmount}`}>
                    {formatVnd(revenue.cancelledValueVnd)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Today's Orders Table */}
      <DataTableShell
        columns={TODAY_ORDER_COLUMNS}
        isLoading={isLoading}
        isRefreshing={isRefreshing}
        isEmpty={filteredOrders.length === 0}
        emptyTitle={
          orders.length === 0
            ? `Chưa có đơn hàng nào trong ${isToday ? 'hôm nay' : `ngày ${dateDisplay}`}`
            : 'Không có đơn nào khớp bộ lọc đang chọn'
        }
        emptyDescription={
          orders.length === 0
            ? 'Khi khách đặt hàng từ cửa hàng bán lẻ, đơn mới sẽ hiển thị ngay tại đây.'
            : 'Thử chọn tab "Tất cả đơn" để xem đầy đủ danh sách đơn trong ngày.'
        }
        emptyAction={
          orderFilter !== 'all' ? (
            <Button variant="secondary" size="sm" onClick={() => setOrderFilter('all')}>
              Xem tất cả đơn trong ngày
            </Button>
          ) : undefined
        }
        minWidth={860}
        transitionKey={`${selectedDate}_${orderFilter}`}
        toolbar={
          <div className={styles.toolbarBlock}>
            <div className={styles.toolbarTopRow}>
              <div>
                <h3 className={styles.tableTitle}>
                  Danh sách đơn hàng {isToday ? 'hôm nay' : dateDisplay}
                </h3>
                <p className={styles.tableSubtitle}>
                  Hiển thị chi tiết món đặt, trạng thái tiền &amp; vận hành — bấm Xử lý để mở buồng
                  thao tác đơn
                </p>
              </div>
              <Link to="/don-hang">
                <Button variant="ghost" size="sm" rightIcon={<ChevronRightIcon size={15} />}>
                  Tất cả đơn hàng
                </Button>
              </Link>
            </div>

            <FilterTabs
              items={filterTabItems}
              activeKey={orderFilter}
              onChange={setOrderFilter}
              ariaLabel="Lọc đơn hàng hôm nay"
            />
          </div>
        }
        footer={
          <>
            <span>
              Hiển thị <strong className="mono">{filteredOrders.length}</strong> /{' '}
              <strong className="mono">{orders.length}</strong> đơn trong ngày
            </span>
            <span>
              Doanh thu nhóm đang xem:{' '}
              <strong className="mono" style={{ color: 'var(--admin-success)' }}>
                {formatVnd(filteredValidRevenue)}
              </strong>
            </span>
          </>
        }
      >
        {filteredOrders.map((order) => (
          <TodayOrderRow key={order.id} order={order} canPrefetch={canPrefetch} />
        ))}
      </DataTableShell>
    </div>
  );
});
