import { memo, useMemo, useState } from 'react';
import {
  Badge,
  Button,
  DataTableShell,
  PlusIcon,
} from '@/shared/components';
import {
  formatNumberVi,
  formatVnd,
  PRODUCT_TYPE_META,
} from '@/shared/utils';
import type {
  AdminStockAlertItemDto,
  AdminTopTodayItemDto,
} from '../types/dailyOperations';
import styles from './DailyOperationsSections.module.css';

type TopSortBy = 'revenue' | 'quantity';

const TOP_TODAY_COLUMNS = [
  { key: 'rank', label: '#' },
  { key: 'product', label: 'Sản phẩm / SKU' },
  { key: 'qty', label: 'SL bán', align: 'right' as const },
  { key: 'revenue', label: 'Doanh thu', align: 'right' as const },
  { key: 'share', label: 'Tỷ trọng' },
  { key: 'stock', label: 'Tồn hiện tại', align: 'right' as const },
];

export interface TopItemsTodayPanelProps {
  items: AdminTopTodayItemDto[];
  stockAlertItems: AdminStockAlertItemDto[];
  isToday: boolean;
  dateLabel: string;
  isLoading: boolean;
  isRefreshing: boolean;
  onQuickRestock: (item: AdminStockAlertItemDto) => void;
}

export const TopItemsTodayPanel = memo(function TopItemsTodayPanel({
  items,
  stockAlertItems,
  isToday,
  dateLabel,
  isLoading,
  isRefreshing,
  onQuickRestock,
}: TopItemsTodayPanelProps) {
  const [sortBy, setSortBy] = useState<TopSortBy>('revenue');

  const alertBySku = useMemo(() => {
    const map = new Map<string, AdminStockAlertItemDto>();
    for (const alert of stockAlertItems) {
      map.set(alert.sku.toUpperCase(), alert);
    }
    return map;
  }, [stockAlertItems]);

  const sortedItems = useMemo(() => {
    const copy = [...items];
    if (sortBy === 'quantity') {
      copy.sort((a, b) => b.quantitySold - a.quantitySold || b.revenueVnd - a.revenueVnd);
    } else {
      copy.sort((a, b) => b.revenueVnd - a.revenueVnd || b.quantitySold - a.quantitySold);
    }
    return copy;
  }, [items, sortBy]);

  const totalQty = useMemo(
    () => items.reduce((sum, item) => sum + item.quantitySold, 0),
    [items],
  );
  const totalRevenue = useMemo(
    () => items.reduce((sum, item) => sum + item.revenueVnd, 0),
    [items],
  );

  return (
    <DataTableShell
      columns={TOP_TODAY_COLUMNS}
      isLoading={isLoading}
      isRefreshing={isRefreshing}
      isEmpty={sortedItems.length === 0}
      emptyTitle={`Chưa có món nào bán ra ${isToday ? 'hôm nay' : `ngày ${dateLabel}`}`}
      emptyDescription="Bảng xếp hạng tự động cập nhật theo các đơn hợp lệ (không tính đơn đã hủy và quà tặng 0 ₫)."
      minWidth={620}
      transitionKey={`${dateLabel}_${sortBy}`}
      toolbar={
        <div className={styles.toolbarTopRow} style={{ width: '100%' }}>
          <div>
            <h2 className={styles.tableTitle}>
              Top những món bán chạy {isToday ? 'hôm nay' : dateLabel}
            </h2>
            <p className={styles.tableSubtitle}>
              Theo dõi món hút khách trong ngày và cảnh báo ngay nếu tồn kho sắp cạn
            </p>
          </div>

          <div className={styles.sortSwitch} role="group" aria-label="Sắp xếp top món">
            <button
              type="button"
              className={`${styles.sortBtn} ${sortBy === 'revenue' ? styles.sortBtnActive : ''}`}
              onClick={() => setSortBy('revenue')}
            >
              Theo doanh thu
            </button>
            <button
              type="button"
              className={`${styles.sortBtn} ${sortBy === 'quantity' ? styles.sortBtnActive : ''}`}
              onClick={() => setSortBy('quantity')}
            >
              Theo số lượng
            </button>
          </div>
        </div>
      }
      footer={
        <>
          <span>
            Tổng <strong className="mono">{formatNumberVi(sortedItems.length)}</strong> SKU có đơn ·{' '}
            <strong className="mono">{formatNumberVi(totalQty)}</strong> sp bán ra
          </span>
          <span>
            Tiền hàng top món:{' '}
            <strong className="mono">{formatVnd(totalRevenue)}</strong>
          </span>
        </>
      }
    >
      {sortedItems.map((item, idx) => {
        const rank = idx + 1;
        const rankClass =
          rank === 1
            ? styles.rankTop1
            : rank === 2
              ? styles.rankTop2
              : rank === 3
                ? styles.rankTop3
                : '';

        const typeMeta = item.type ? PRODUCT_TYPE_META[item.type] : null;
        const stockQty = item.currentStockQuantity;
        const threshold = item.lowStockThreshold ?? 10;
        const isOut = stockQty !== null && stockQty <= 0;
        const isLow = stockQty !== null && stockQty > 0 && stockQty <= threshold;
        const matchingAlert = alertBySku.get(item.sku.toUpperCase());

        const sharePct =
          sortBy === 'quantity'
            ? totalQty > 0
              ? Math.round((item.quantitySold / totalQty) * 100)
              : 0
            : Math.round(item.revenueSharePercent);

        return (
          <tr key={item.sku}>
            <td>
              <span className={`${styles.rankBadge} ${rankClass}`}>{rank}</span>
            </td>
            <td>
              <div className={styles.productIdentity}>
                <div className={styles.thumb} aria-hidden="true">
                  {item.primaryImageUrl ? (
                    <img src={item.primaryImageUrl} alt="" loading="lazy" />
                  ) : (
                    <span>{item.sku.slice(0, 3)}</span>
                  )}
                </div>
                <div className={styles.productMeta}>
                  <span className={styles.productName}>{item.productName}</span>
                  <span className={styles.productSub}>
                    <code className="mono">{item.sku}</code>
                    {typeMeta && <Badge tone={typeMeta.tone}>{typeMeta.label}</Badge>}
                    <span>{formatNumberVi(item.ordersCount)} đơn</span>
                  </span>
                </div>
              </div>
            </td>
            <td className={styles.numCell}>{formatNumberVi(item.quantitySold)}</td>
            <td className={styles.numCell}>{formatVnd(item.revenueVnd)}</td>
            <td>
              <div className={styles.shareWrap}>
                <div className={styles.shareTrack}>
                  <div className={styles.shareFill} style={{ width: `${Math.min(100, sharePct)}%` }} />
                </div>
                <span className="mono" style={{ fontSize: '0.75rem', minWidth: 34 }}>
                  {sharePct}%
                </span>
              </div>
            </td>
            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
              {stockQty === null ? (
                <span style={{ fontSize: '0.75rem', color: 'var(--admin-ink-subtle)' }}>—</span>
              ) : (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    justifyContent: 'flex-end',
                  }}
                >
                  <Badge tone={isOut ? 'danger' : isLow ? 'warning' : 'success'} mono withDot>
                    {isOut ? 'Hết (0)' : `${formatNumberVi(stockQty)} sp`}
                  </Badge>
                  {(isOut || isLow) && matchingAlert && (
                    <Button
                      variant="primary"
                      size="sm"
                      leftIcon={<PlusIcon size={13} />}
                      onClick={() => onQuickRestock(matchingAlert)}
                    >
                      Nhập
                    </Button>
                  )}
                </div>
              )}
            </td>
          </tr>
        );
      })}
    </DataTableShell>
  );
});
