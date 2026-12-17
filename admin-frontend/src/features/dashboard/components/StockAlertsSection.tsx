import { memo, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Badge,
  Button,
  ChevronRightIcon,
  DataTableShell,
  EditIcon,
  FilterTabs,
  MinusIcon,
  PlusIcon,
  WarehouseIcon,
} from '@/shared/components';
import {
  formatNumberVi,
  formatVnd,
  PRODUCT_TYPE_META,
} from '@/shared/utils';
import type {
  AdminStockAlertItemDto,
  AdminStockAlertsSummaryDto,
} from '../types/dailyOperations';
import type { StockHandleMode } from './StockAlertHandleDrawer';
import styles from './DailyOperationsSections.module.css';

type StockAlertTabKey = 'all' | 'shortage' | 'overstock';

const STOCK_ALERT_COLUMNS = [
  { key: 'product', label: 'Mặt hàng / SKU' },
  { key: 'category', label: 'Tình trạng' },
  { key: 'stock', label: 'Tồn kho / Ngưỡng' },
  { key: 'velocity', label: 'Bán hôm nay / 7N', align: 'right' as const },
  { key: 'value', label: 'Giá trị tồn', align: 'right' as const },
  { key: 'reason', label: 'Chi tiết cảnh báo' },
  { key: 'actions', label: 'Xử lý ngay', align: 'right' as const },
];

export interface StockAlertsSectionProps {
  stockAlerts: AdminStockAlertsSummaryDto | null;
  isLoading: boolean;
  isRefreshing: boolean;
  onHandleItem: (item: AdminStockAlertItemDto, mode?: StockHandleMode) => void;
}

export const StockAlertsSection = memo(function StockAlertsSection({
  stockAlerts,
  isLoading,
  isRefreshing,
  onHandleItem,
}: StockAlertsSectionProps) {
  const [activeTab, setActiveTab] = useState<StockAlertTabKey>('all');

  const items = stockAlerts?.items ?? [];

  const filteredItems = useMemo(() => {
    if (activeTab === 'shortage') {
      return items.filter((item) => item.alertGroup === 'Shortage');
    }
    if (activeTab === 'overstock') {
      return items.filter((item) => item.alertGroup === 'Overstock');
    }
    return items;
  }, [activeTab, items]);

  const tabItems = useMemo(
    () => [
      {
        key: 'all' as const,
        label: 'Tất cả cần xử lý',
        count: stockAlerts?.totalAttentionCount ?? 0,
      },
      {
        key: 'shortage' as const,
        label: 'Đang thiếu / Hết hàng',
        count: stockAlerts?.shortageCount ?? 0,
      },
      {
        key: 'overstock' as const,
        label: 'Đang tồn nhiều / Chậm bán',
        count: stockAlerts?.overstockCount ?? 0,
      },
    ],
    [stockAlerts],
  );

  return (
    <div className={styles.sectionStack}>
      {/* Compact Stock Alert Summary Strip */}
      <div className={styles.alertSummaryBar}>
        <div
          className={`${styles.alertSummaryCard} ${
            (stockAlerts?.outOfStockCount ?? 0) > 0 ? styles.alertSummaryDanger : ''
          }`}
        >
          <div>
            <p className={styles.alertSummaryLabel}>Hết hàng (khóa mua)</p>
            <p className={styles.alertSummaryDesc}>Tồn = 0 hoặc gắn trạng thái hết hàng</p>
          </div>
          <span className={styles.alertSummaryNum}>
            {stockAlerts ? `${formatNumberVi(stockAlerts.outOfStockCount)} SKU` : '—'}
          </span>
        </div>

        <div
          className={`${styles.alertSummaryCard} ${
            (stockAlerts?.lowStockCount ?? 0) > 0 ? styles.alertSummaryWarning : ''
          }`}
        >
          <div>
            <p className={styles.alertSummaryLabel}>Sắp hết hàng</p>
            <p className={styles.alertSummaryDesc}>Tồn kho đã chạm hoặc thấp hơn ngưỡng cảnh báo</p>
          </div>
          <span className={styles.alertSummaryNum}>
            {stockAlerts ? `${formatNumberVi(stockAlerts.lowStockCount)} SKU` : '—'}
          </span>
        </div>

        <div
          className={`${styles.alertSummaryCard} ${
            (stockAlerts?.overstockCount ?? 0) > 0 ? styles.alertSummaryInfo : ''
          }`}
        >
          <div>
            <p className={styles.alertSummaryLabel}>Đang tồn nhiều / Chậm bán</p>
            <p className={styles.alertSummaryDesc}>
              {stockAlerts
                ? `${formatNumberVi(stockAlerts.overstockUnits)} sp · ước tính ${formatVnd(stockAlerts.overstockValueVnd)}`
                : 'Tồn cao vượt ngưỡng hoặc chưa duyệt giá'}
            </p>
          </div>
          <span className={styles.alertSummaryNum}>
            {stockAlerts ? `${formatNumberVi(stockAlerts.overstockCount)} SKU` : '—'}
          </span>
        </div>
      </div>

      {/* Actionable Table */}
      <DataTableShell
        columns={STOCK_ALERT_COLUMNS}
        isLoading={isLoading}
        isRefreshing={isRefreshing}
        isEmpty={filteredItems.length === 0}
        emptyTitle="Kho hàng ở nhóm này đang cân bằng ổn định"
        emptyDescription="Không có mặt hàng nào đang thiếu hàng hoặc tồn kho cao bất thường trong bộ lọc hiện tại."
        minWidth={960}
        transitionKey={activeTab}
        toolbar={
          <div className={styles.toolbarBlock}>
            <div className={styles.toolbarTopRow}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <WarehouseIcon size={18} style={{ color: 'var(--admin-accent)' }} />
                <div>
                  <h2 className={styles.tableTitle}>
                    Mặt hàng đang tồn hoặc thiếu cần xử lý
                  </h2>
                  <p className={styles.tableSubtitle}>
                    Nhập kho ngay cho hàng thiếu/hết, hoặc xuất xả tồn / duyệt giá / giảm giá trực
                    tiếp ngay tại đây
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Link to="/kho-hang">
                  <Button variant="secondary" size="sm" rightIcon={<ChevronRightIcon size={14} />}>
                    Quản lý kho
                  </Button>
                </Link>
                <Link to="/san-pham">
                  <Button variant="ghost" size="sm" rightIcon={<ChevronRightIcon size={14} />}>
                    Danh mục &amp; Giá
                  </Button>
                </Link>
              </div>
            </div>

            <FilterTabs
              items={tabItems}
              activeKey={activeTab}
              onChange={setActiveTab}
              ariaLabel="Lọc mặt hàng đang tồn hoặc thiếu"
            />
          </div>
        }
        footer={
          <>
            <span>
              Đang hiển thị <strong className="mono">{filteredItems.length}</strong> mặt hàng cần
              xử lý
            </span>
            <span style={{ fontSize: '0.75rem', color: 'var(--admin-ink-muted)' }}>
              Thao tác xử lý ghi nhận trực tiếp vào sổ xuất nhập kho &amp; đồng bộ cửa hàng
            </span>
          </>
        }
      >
        {filteredItems.map((item) => {
          const typeMeta = PRODUCT_TYPE_META[item.type];
          const isOut = item.alertType === 'OutOfStock';
          const isLow = item.alertType === 'LowStock';
          const isPendingPrice = item.recommendedAction === 'SetPriceAndOpen';

          // Visual fill ratio relative to 3x threshold (capped 0-100%)
          const gaugeCap = Math.max(item.lowStockThreshold * 3, 40);
          const barPct =
            item.stockQuantity <= 0
              ? 4
              : Math.min(100, Math.max(8, Math.round((item.stockQuantity / gaugeCap) * 100)));
          const barClass = isOut
            ? styles.stockBarDanger
            : isLow
              ? styles.stockBarWarning
              : styles.stockBarInfo;

          return (
            <tr key={item.productId}>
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
                    <span className={styles.productName}>{item.name}</span>
                    <span className={styles.productSub}>
                      <code className="mono">{item.sku}</code>
                      <Badge tone={typeMeta.tone}>{typeMeta.label}</Badge>
                      {item.dimensionsLabel && <span>{item.dimensionsLabel}</span>}
                    </span>
                  </div>
                </div>
              </td>
              <td>
                {isOut ? (
                  <Badge tone="danger" withDot>
                    Hết hàng
                  </Badge>
                ) : isLow ? (
                  <Badge tone="warning" withDot>
                    Sắp hết
                  </Badge>
                ) : isPendingPrice ? (
                  <Badge tone="warning" withDot>
                    Tồn · Chờ giá
                  </Badge>
                ) : (
                  <Badge tone="info" withDot>
                    Tồn nhiều
                  </Badge>
                )}
              </td>
              <td>
                <div className={styles.stockCell}>
                  <span className={styles.stockNumbers}>
                    {formatNumberVi(item.stockQuantity)} sp{' '}
                    <span className={styles.stockThreshold}>
                      / ngưỡng {formatNumberVi(item.lowStockThreshold)}
                    </span>
                  </span>
                  <div className={styles.stockBarTrack} aria-hidden="true">
                    <div
                      className={`${styles.stockBarFill} ${barClass}`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              </td>
              <td className={styles.numCell}>
                <span>{formatNumberVi(item.soldToday)}</span>
                <span style={{ color: 'var(--admin-ink-subtle)', fontWeight: 400 }}>
                  {' '}
                  / {formatNumberVi(item.soldLast7Days)}
                </span>
              </td>
              <td className={styles.numCell}>
                {item.priceVnd === null ? (
                  <Badge tone="warning">Chưa có giá</Badge>
                ) : (
                  formatVnd(item.estimatedStockValueVnd)
                )}
              </td>
              <td>
                <p className={styles.reasonText}>{item.reason}</p>
              </td>
              <td>
                <div className={styles.actionGroup}>
                  {isOut || isLow ? (
                    <Button
                      variant="primary"
                      size="sm"
                      leftIcon={<PlusIcon size={14} />}
                      onClick={() => onHandleItem(item, 'Import')}
                    >
                      Nhập kho
                      {item.suggestedRestockQuantity > 0
                        ? ` (+${item.suggestedRestockQuantity})`
                        : ''}
                    </Button>
                  ) : isPendingPrice ? (
                    <Button
                      variant="primary"
                      size="sm"
                      leftIcon={<EditIcon size={14} />}
                      onClick={() => onHandleItem(item, 'PricingStatus')}
                    >
                      Duyệt giá &amp; bán
                    </Button>
                  ) : (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<MinusIcon size={14} />}
                        onClick={() => onHandleItem(item, 'Export')}
                      >
                        Xử lý tồn
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        leftIcon={<EditIcon size={14} />}
                        onClick={() => onHandleItem(item, 'PricingStatus')}
                        title="Giảm giá xả tồn hoặc đổi trạng thái bán"
                      >
                        Giá
                      </Button>
                    </>
                  )}
                </div>
              </td>
            </tr>
          );
        })}
      </DataTableShell>
    </div>
  );
});
