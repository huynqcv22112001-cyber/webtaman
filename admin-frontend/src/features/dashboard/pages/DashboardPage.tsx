import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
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
  AlertIcon,
  Badge,
  Button,
  CatalogIcon,
  ChevronRightIcon,
  ClockIcon,
  CreditCardIcon,
  OrdersIcon,
  PageHeader,
  Panel,
  RefreshIcon,
  ReportsIcon,
  StatCard,
  TruckIcon,
  WarehouseIcon,
} from '@/shared/components';
import type { AdminDashboardSummaryDto } from '@/shared/types';
import { formatNumberVi, formatVnd } from '@/shared/utils';
import {
  dailyOperationsApi,
  dailyOperationsQueryKey,
  getVietnamDateInputValue,
} from '../api/dailyOperationsApi';
import {
  StockAlertHandleDrawer,
  type StockHandleMode,
} from '../components/StockAlertHandleDrawer';
import { StockAlertsSection } from '../components/StockAlertsSection';
import { TodayRevenueOrdersSection } from '../components/TodayRevenueOrdersSection';
import { TopItemsTodayPanel } from '../components/TopItemsTodayPanel';
import type {
  AdminDailyOperationsDto,
  AdminStockAlertItemDto,
} from '../types/dailyOperations';
import styles from './DashboardPage.module.css';

export function DashboardPage() {
  const todayDate = getVietnamDateInputValue(0);
  const [selectedDate, setSelectedDate] = useState<string>(todayDate);

  const summaryKey = adminQueryKeys.dashboardSummary();
  const dailyOpsKey = dailyOperationsQueryKey(selectedDate);

  const initialSummaryCache = getCachedQuery<AdminDashboardSummaryDto>(summaryKey);
  const initialDailyOpsCache = getCachedQuery<AdminDailyOperationsDto>(dailyOpsKey);
  const hasInitialCache = Boolean(initialSummaryCache && initialDailyOpsCache);

  const [summary, setSummary] = useState<AdminDashboardSummaryDto | null>(initialSummaryCache?.data ?? null);
  const [dailyOps, setDailyOps] = useState<AdminDailyOperationsDto | null>(initialDailyOpsCache?.data ?? null);
  const [hasLoaded, setHasLoaded] = useState(hasInitialCache);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [apiNotice, setApiNotice] = useState<string | null>(null);

  const [handlingState, setHandlingState] = useState<{
    item: AdminStockAlertItemDto;
    mode?: StockHandleMode;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const loadDashboard = useCallback(
    async (dateStr: string, options?: { force?: boolean }) => {
      const force = options?.force ?? false;
      const targetDailyOpsKey = dailyOperationsQueryKey(dateStr);

      const cachedSummary = getCachedQuery<AdminDashboardSummaryDto>(summaryKey);
      const cachedDailyOps = getCachedQuery<AdminDailyOperationsDto>(targetDailyOpsKey);

      if (!force && cachedSummary?.isFresh && cachedDailyOps?.isFresh) {
        setSummary(cachedSummary.data);
        setDailyOps(cachedDailyOps.data);
        setHasLoaded(true);
        setIsRefreshing(false);
        setApiNotice(null);
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsRefreshing(true);
      try {
        const [summaryRes, dailyOpsRes] = await Promise.all([
          fetchCachedQuery(
            summaryKey,
            (signal) => adminApi.getDashboardSummary({ signal }),
            { force, signal: controller.signal },
          ),
          fetchCachedQuery(
            targetDailyOpsKey,
            (signal) => dailyOperationsApi.getDailyOperations(dateStr, { signal }),
            { force, signal: controller.signal },
          ),
        ]);

        if (controller.signal.aborted) return;

        setSummary(summaryRes);
        setDailyOps(dailyOpsRes);
        setHasLoaded(true);
        setApiNotice(null);
      } catch (error: unknown) {
        if (isAbortError(error) || controller.signal.aborted) {
          return;
        }

        setSummary(null);
        setDailyOps(null);
        setHasLoaded(true);
        setApiNotice(error instanceof ApiError ? error.message : 'Vui lòng thử làm mới số liệu.');
      } finally {
        if (abortRef.current === controller) {
          setIsRefreshing(false);
        }
      }
    },
    [summaryKey],
  );

  useEffect(() => {
    void loadDashboard(selectedDate);
    return () => {
      abortRef.current?.abort();
    };
  }, [loadDashboard, selectedDate]);

  const handleOpenStockDrawer = useCallback(
    (item: AdminStockAlertItemDto, mode?: StockHandleMode) => {
      setHandlingState({ item, mode });
    },
    [],
  );

  const handleCloseStockDrawer = useCallback(() => {
    setHandlingState(null);
  }, []);

  const handleQuickRestockFromTop = useCallback((item: AdminStockAlertItemDto) => {
    setHandlingState({ item, mode: 'Import' });
  }, []);

  const handleStockHandledLive = useCallback(() => {
    void loadDashboard(selectedDate, { force: true });
  }, [loadDashboard, selectedDate]);

  const pendingPriceAlertItem = useMemo(
    () =>
      dailyOps?.stockAlerts.items.find(
        (item) => item.recommendedAction === 'SetPriceAndOpen',
      ) ?? null,
    [dailyOps],
  );

  const activeHandlingItem = useMemo(() => {
    if (!handlingState) return null;
    const latest = dailyOps?.stockAlerts.items.find(
      (item) => item.productId === handlingState.item.productId,
    );
    return latest ?? handlingState.item;
  }, [dailyOps, handlingState]);

  const isInitialLoading = !hasLoaded;
  const isToday = selectedDate === todayDate;
  const stockAlerts = dailyOps?.stockAlerts ?? null;
  const todayRevenueValue = isToday && dailyOps
    ? dailyOps.revenue.grossRevenueVnd
    : summary?.todayRevenueVnd ?? 0;

  return (
    <div className={styles.stack}>
      <PageHeader
        eyebrow="Trung tâm điều phối · Tâm An"
        title="Tổng quan vận hành"
        badge={dailyOps ? <Badge tone="success" withDot>Dữ liệu trực tiếp</Badge> : undefined}
        subtitle="Theo dõi bảng doanh thu & đơn hôm nay, top món bán chạy và xử lý trực tiếp các mặt hàng đang tồn nhiều hoặc thiếu hàng."
        actions={
          <>
            <Button
              variant="secondary"
              size="md"
              leftIcon={<RefreshIcon size={15} />}
              onClick={() => void loadDashboard(selectedDate, { force: true })}
              isLoading={isRefreshing}
            >
              Làm mới số liệu
            </Button>
            <Link to="/kho-hang">
              <Button variant="secondary" size="md" leftIcon={<WarehouseIcon size={15} />}>
                Quản lý kho
              </Button>
            </Link>
            <Link to="/don-hang">
              <Button variant="primary" size="md" leftIcon={<OrdersIcon size={16} />}>
                Xử lý đơn hàng
              </Button>
            </Link>
          </>
        }
      />

      {apiNotice && (
        <Alert tone="warning" title="Không thể tải số liệu vận hành" description={apiNotice} />
      )}

      {/* 6 KPI Stat Cards */}
      <section className={styles.kpiGrid} aria-label="Chỉ số vận hành chính">
        <StatCard
          label="Doanh thu hôm nay"
          value={summary || dailyOps ? formatVnd(todayRevenueValue) : '—'}
          caption={
            dailyOps && isToday
              ? `${formatNumberVi(dailyOps.revenue.validOrdersCount)} đơn hợp lệ · đã thu ${formatVnd(dailyOps.revenue.paidRevenueVnd)}`
              : 'Tổng giá trị đơn hợp lệ ghi nhận trong ngày'
          }
          tone="success"
          icon={<ReportsIcon size={16} />}
          to="/bao-cao"
        />
        <StatCard
          label="Đơn mới chờ xác nhận"
          value={summary ? formatNumberVi(summary.newOrdersCount) : '—'}
          caption="Cần kiểm tra địa chỉ & xác nhận xử lý"
          tone="info"
          icon={<OrdersIcon size={16} />}
          to="/don-hang?status=New"
        />
        <StatCard
          label="Chờ đối soát VietQR"
          value={summary ? formatNumberVi(summary.pendingTransferCount) : '—'}
          caption="Đơn chuyển khoản chưa xác nhận tiền về"
          tone="warning"
          icon={<CreditCardIcon size={16} />}
          to="/don-hang?paymentStatus=PendingTransferConfirmation"
        />
        <StatCard
          label="Đang đóng gói tại kho"
          value={summary ? formatNumberVi(summary.packingOrdersCount) : '—'}
          caption="Chờ hoàn tất đóng thùng & bàn giao VC"
          tone="warning"
          icon={<TruckIcon size={16} />}
          to="/don-hang?status=Packing"
        />
        <StatCard
          label="Mặt hàng thiếu / Đang tồn"
          value={
            stockAlerts
              ? `${formatNumberVi(stockAlerts.shortageCount)} thiếu / ${formatNumberVi(stockAlerts.overstockCount)} tồn`
              : '—'
          }
          caption={
            stockAlerts
              ? `${stockAlerts.outOfStockCount} hết · ${stockAlerts.lowStockCount} sắp hết · ${formatNumberVi(stockAlerts.overstockUnits)} sp tồn cao`
              : 'Đang kiểm tra trạng thái kho hàng...'
          }
          tone={
            stockAlerts && stockAlerts.shortageCount > 0
              ? 'danger'
              : stockAlerts && stockAlerts.overstockCount > 0
                ? 'warning'
                : 'success'
          }
          icon={<WarehouseIcon size={16} />}
          to="/kho-hang"
        />
        <StatCard
          label="Doanh thu tháng này"
          value={summary ? formatVnd(summary.monthRevenueVnd) : '—'}
          caption="Lũy kế đơn hàng hợp lệ trong tháng"
          tone="success"
          icon={<ClockIcon size={16} />}
          to="/bao-cao"
        />
      </section>

      {/* SECTION 1: Revenue Table & Today's Orders */}
      <TodayRevenueOrdersSection
        selectedDate={selectedDate}
        onChangeDate={setSelectedDate}
        revenue={dailyOps?.revenue ?? null}
        orders={dailyOps?.todayOrders ?? []}
        isLoading={isInitialLoading}
        isRefreshing={isRefreshing}
        canPrefetch
      />

      {/* SECTION 2: Top Items Today + Operational Attention Queue */}
      <div className={styles.workspaceGrid}>
        <TopItemsTodayPanel
          items={dailyOps?.topItemsToday ?? []}
          stockAlertItems={stockAlerts?.items ?? []}
          isToday={isToday}
          dateLabel={dailyOps?.revenue.dateLabel ?? selectedDate}
          isLoading={isInitialLoading}
          isRefreshing={isRefreshing}
          onQuickRestock={handleQuickRestockFromTop}
        />

        <Panel
          title="Hàng đợi cần xử lý ngay"
          subtitle="Ưu tiên đối soát tiền, đóng gói, nhập kho và duyệt giá"
          icon={<AlertIcon size={17} />}
          noPadding
        >
          <ul className={styles.queueList}>
            <li className={styles.queueItem}>
              <div className={styles.queueLeft}>
                <span className={`${styles.queueIndicator} ${styles.indicatorWarning}`}>
                  <CreditCardIcon size={16} />
                </span>
                <div>
                  <p className={styles.queueTitle}>
                    {summary ? summary.pendingTransferCount : '—'} đơn chờ đối soát VietQR
                  </p>
                  <p className={styles.queueDesc}>
                    Kiểm tra sao kê theo nội dung mã đơn trước khi xác nhận Đã thanh toán.
                  </p>
                </div>
              </div>
              <Link
                to="/don-hang?paymentStatus=PendingTransferConfirmation"
                className={styles.queueAction}
              >
                Đối soát <ChevronRightIcon size={14} />
              </Link>
            </li>

            <li className={styles.queueItem}>
              <div className={styles.queueLeft}>
                <span className={`${styles.queueIndicator} ${styles.indicatorInfo}`}>
                  <TruckIcon size={16} />
                </span>
                <div>
                  <p className={styles.queueTitle}>
                    {summary ? summary.packingOrdersCount : '—'} đơn đang chờ đóng gói &amp; gắn mã
                    vận đơn
                  </p>
                  <p className={styles.queueDesc}>
                    Kiểm đủ bơm tay quà tặng 0 ₫ cho đơn có từ 6 túi lẻ trở lên.
                  </p>
                </div>
              </div>
              <Link to="/don-hang?status=Packing" className={styles.queueAction}>
                Mở đơn <ChevronRightIcon size={14} />
              </Link>
            </li>

            <li className={styles.queueItem}>
              <div className={styles.queueLeft}>
                <span
                  className={`${styles.queueIndicator} ${
                    (stockAlerts?.shortageCount ?? 0) > 0
                      ? styles.indicatorDanger
                      : styles.indicatorInfo
                  }`}
                >
                  <WarehouseIcon size={16} />
                </span>
                <div>
                  <p className={styles.queueTitle}>
                    Kho hàng:{' '}
                    {summary?.totalStockUnits !== undefined
                      ? `${formatNumberVi(summary.totalStockUnits)} sp tồn`
                      : 'Theo dõi tồn kho'}
                    {stockAlerts && stockAlerts.shortageCount > 0
                      ? ` · ${stockAlerts.shortageCount} SKU thiếu`
                      : ''}
                  </p>
                  <p className={styles.queueDesc}>
                    {stockAlerts && stockAlerts.overstockCount > 0
                      ? `${stockAlerts.overstockCount} SKU đang tồn nhiều (${formatNumberVi(stockAlerts.overstockUnits)} sp).`
                      : 'Nhập kho, xuất xả tồn và đồng bộ mở bán trực tiếp lên cửa hàng.'}
                  </p>
                </div>
              </div>
              <Link to="/kho-hang" className={styles.queueAction}>
                Sổ kho <ChevronRightIcon size={14} />
              </Link>
            </li>

            <li className={styles.queueItem}>
              <div className={styles.queueLeft}>
                <span className={`${styles.queueIndicator} ${styles.indicatorDanger}`}>
                  <CatalogIcon size={16} />
                </span>
                <div>
                  <p className={styles.queueTitle}>
                    {summary ? summary.pendingPriceProductsCount : '—'} SKU đang chờ duyệt giá bán
                  </p>
                  <p className={styles.queueDesc}>
                    Sản phẩm chưa có giá đang bị khóa mua trên storefront dù còn tồn kho.
                  </p>
                </div>
              </div>
              {pendingPriceAlertItem ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleOpenStockDrawer(pendingPriceAlertItem, 'PricingStatus')}
                >
                  Duyệt giá
                </Button>
              ) : (
                <Link to="/san-pham?filter=PendingPrice" className={styles.queueAction}>
                  Danh mục <ChevronRightIcon size={14} />
                </Link>
              )}
            </li>
          </ul>
        </Panel>
      </div>

      {/* SECTION 3: Overstock & Shortage Items with Direct Handling Actions */}
      <StockAlertsSection
        stockAlerts={stockAlerts}
        isLoading={isInitialLoading}
        isRefreshing={isRefreshing}
        onHandleItem={handleOpenStockDrawer}
      />

      {/* In-Place Stock / Overstock / Pricing Handling Drawer */}
      {handlingState && activeHandlingItem && (
        <StockAlertHandleDrawer
          key={`${handlingState.item.productId}_${handlingState.mode ?? 'auto'}`}
          item={activeHandlingItem}
          initialMode={handlingState.mode}
          onClose={handleCloseStockDrawer}
          onHandledLive={handleStockHandledLive}
        />
      )}
    </div>
  );
}
