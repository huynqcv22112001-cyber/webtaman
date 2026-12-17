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
import { useAdminAuth } from '@/features/auth/store/AdminAuthContext';
import type { AdminDashboardSummaryDto } from '@/shared/types';
import { formatNumberVi, formatVnd } from '@/shared/utils';
import { PREVIEW_DASHBOARD_SUMMARY } from '@/features/orders/data/previewOrders';
import {
  dailyOperationsApi,
  dailyOperationsQueryKey,
  getVietnamDateInputValue,
} from '../api/dailyOperationsApi';
import {
  StockAlertHandleDrawer,
  type PreviewStockHandleUpdate,
  type StockHandleMode,
} from '../components/StockAlertHandleDrawer';
import { StockAlertsSection } from '../components/StockAlertsSection';
import { TodayRevenueOrdersSection } from '../components/TodayRevenueOrdersSection';
import { TopItemsTodayPanel } from '../components/TopItemsTodayPanel';
import { createPreviewDailyOperations } from '../data/previewDailyOperations';
import type {
  AdminDailyOperationsDto,
  AdminStockAlertItemDto,
} from '../types/dailyOperations';
import styles from './DashboardPage.module.css';

function applyPreviewStockUpdate(
  current: AdminDailyOperationsDto,
  update: PreviewStockHandleUpdate,
): AdminDailyOperationsDto {
  const nextTopItems = current.topItemsToday.map((item) =>
    item.productId === update.productId
      ? {
          ...item,
          currentStockQuantity: update.nextStockQuantity,
          lowStockThreshold: update.nextLowStockThreshold,
          saleStatus: update.nextSaleStatus,
        }
      : item,
  );

  const nextAlertItems: AdminStockAlertItemDto[] = [];
  for (const item of current.stockAlerts.items) {
    if (item.productId !== update.productId) {
      nextAlertItems.push(item);
      continue;
    }

    if (update.nextSaleStatus === 'Discontinued') {
      continue;
    }

    const stockQty = update.nextStockQuantity;
    const threshold = update.nextLowStockThreshold;
    const priceVnd = update.nextPriceVnd;
    const saleStatus = update.nextSaleStatus;
    const estimatedValue = (priceVnd ?? 0) * Math.max(0, stockQty);
    const isPurchasable = saleStatus === 'Available' && (priceVnd ?? 0) > 0 && stockQty > 0;

    if (saleStatus === 'OutOfStock' || stockQty <= 0) {
      nextAlertItems.push({
        ...item,
        stockQuantity: stockQty,
        lowStockThreshold: threshold,
        priceVnd,
        isSamplePrice: update.nextIsSamplePrice,
        saleStatus,
        isPurchasable,
        estimatedStockValueVnd: estimatedValue,
        alertGroup: 'Shortage',
        alertType: 'OutOfStock',
        recommendedAction: 'Restock',
        suggestedRestockQuantity: Math.max(Math.max(threshold, 5) * 2, 20),
        reason:
          stockQty <= 0
            ? 'Tồn kho bằng 0, sản phẩm đang bị khóa mua trên cửa hàng.'
            : `Đang gắn trạng thái Tạm hết hàng (tồn hiện tại ${stockQty} sp).`,
        updatedAtUtc: new Date().toISOString(),
      });
      continue;
    }

    if (stockQty <= threshold) {
      const targetSafe = Math.max(threshold * 2, threshold + 10);
      nextAlertItems.push({
        ...item,
        stockQuantity: stockQty,
        lowStockThreshold: threshold,
        priceVnd,
        isSamplePrice: update.nextIsSamplePrice,
        saleStatus,
        isPurchasable,
        estimatedStockValueVnd: estimatedValue,
        alertGroup: 'Shortage',
        alertType: 'LowStock',
        recommendedAction: 'Restock',
        suggestedRestockQuantity: Math.max(targetSafe - stockQty, 10),
        reason: `Chỉ còn ${stockQty} sp (ngưỡng cảnh báo ≤ ${threshold}).`,
        updatedAtUtc: new Date().toISOString(),
      });
      continue;
    }

    const isPendingPriceWithStock = saleStatus === 'PendingPrice' || priceVnd === null || priceVnd <= 0;
    const isHighStock = stockQty >= Math.max(threshold * 3, 40);
    const isSlowMoving = item.soldLast7Days === 0 && stockQty >= Math.max(threshold * 2, 20);

    if (isPendingPriceWithStock || isHighStock || isSlowMoving) {
      nextAlertItems.push({
        ...item,
        stockQuantity: stockQty,
        lowStockThreshold: threshold,
        priceVnd,
        isSamplePrice: update.nextIsSamplePrice,
        saleStatus,
        isPurchasable,
        estimatedStockValueVnd: estimatedValue,
        alertGroup: 'Overstock',
        alertType: 'Overstock',
        recommendedAction: isPendingPriceWithStock ? 'SetPriceAndOpen' : 'ClearanceOrExport',
        suggestedRestockQuantity: 0,
        reason: isPendingPriceWithStock
          ? `Đang tồn ${stockQty} sp trong kho nhưng chưa duyệt giá mở bán.`
          : isHighStock
            ? `Tồn cao ${stockQty} sp · bán ${item.soldLast7Days} sp trong 7 ngày.`
            : `Chậm luân chuyển: tồn ${stockQty} sp · 0 đơn bán trong 7 ngày qua.`,
        updatedAtUtc: new Date().toISOString(),
      });
    }
  }

  let outOfStockCount = 0;
  let lowStockCount = 0;
  let overstockCount = 0;
  let overstockUnits = 0;
  let overstockValueVnd = 0;

  for (const item of nextAlertItems) {
    if (item.alertType === 'OutOfStock') outOfStockCount += 1;
    else if (item.alertType === 'LowStock') lowStockCount += 1;
    else {
      overstockCount += 1;
      overstockUnits += item.stockQuantity;
      overstockValueVnd += item.estimatedStockValueVnd;
    }
  }

  return {
    ...current,
    topItemsToday: nextTopItems,
    stockAlerts: {
      outOfStockCount,
      lowStockCount,
      shortageCount: outOfStockCount + lowStockCount,
      overstockCount,
      overstockUnits,
      overstockValueVnd,
      totalAttentionCount: outOfStockCount + lowStockCount + overstockCount,
      items: nextAlertItems,
    },
  };
}

export function DashboardPage() {
  const { status: authStatus, apiHealth } = useAdminAuth();
  const isPreviewAuth = authStatus === 'preview';

  const todayDate = getVietnamDateInputValue(0);
  const [selectedDate, setSelectedDate] = useState<string>(todayDate);

  const summaryKey = adminQueryKeys.dashboardSummary();
  const dailyOpsKey = dailyOperationsQueryKey(selectedDate);

  const initialSummaryCache = getCachedQuery<AdminDashboardSummaryDto>(summaryKey);
  const initialDailyOpsCache = getCachedQuery<AdminDailyOperationsDto>(dailyOpsKey);
  const hasInitialCache = Boolean(initialSummaryCache && initialDailyOpsCache);

  const [summary, setSummary] = useState<AdminDashboardSummaryDto | null>(() => {
    if (initialSummaryCache) return initialSummaryCache.data;
    return isPreviewAuth ? PREVIEW_DASHBOARD_SUMMARY : null;
  });
  const [dailyOps, setDailyOps] = useState<AdminDailyOperationsDto | null>(() => {
    if (initialDailyOpsCache) return initialDailyOpsCache.data;
    return isPreviewAuth ? createPreviewDailyOperations(selectedDate) : null;
  });
  const [hasLoaded, setHasLoaded] = useState<boolean>(
    hasInitialCache || isPreviewAuth,
  );
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isUsingPreview, setIsUsingPreview] = useState<boolean>(
    !hasInitialCache && isPreviewAuth,
  );
  const [apiNotice, setApiNotice] = useState<string | null>(() =>
    !hasInitialCache && isPreviewAuth
      ? `Đang hiển thị dữ liệu khung vận hành (Preview) vì Store.Admin.Api ở trạng thái ${apiHealth}.`
      : null,
  );

  const [handlingState, setHandlingState] = useState<{
    item: AdminStockAlertItemDto;
    mode?: StockHandleMode;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const loadDashboard = useCallback(
    async (dateStr: string, options?: { force?: boolean }) => {
      const force = options?.force ?? false;
      const targetDailyOpsKey = dailyOperationsQueryKey(dateStr);

      if (!force && isPreviewAuth) {
        setSummary(PREVIEW_DASHBOARD_SUMMARY);
        setDailyOps((prev) =>
          prev && prev.revenue.dateLabel === dateStr
            ? prev
            : createPreviewDailyOperations(dateStr),
        );
        setHasLoaded(true);
        setIsRefreshing(false);
        setIsUsingPreview(true);
        setApiNotice(
          'Đang hiển thị dữ liệu khung vận hành (Preview) vì chưa đăng nhập Store.Admin.Api.',
        );
        return;
      }

      const cachedSummary = getCachedQuery<AdminDashboardSummaryDto>(summaryKey);
      const cachedDailyOps = getCachedQuery<AdminDailyOperationsDto>(targetDailyOpsKey);

      if (!force && cachedSummary?.isFresh && cachedDailyOps?.isFresh) {
        setSummary(cachedSummary.data);
        setDailyOps(cachedDailyOps.data);
        setHasLoaded(true);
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
        setIsUsingPreview(false);
        setApiNotice(null);
      } catch (error: unknown) {
        if (isAbortError(error) || controller.signal.aborted) {
          return;
        }

        setSummary(PREVIEW_DASHBOARD_SUMMARY);
        setDailyOps(createPreviewDailyOperations(dateStr));
        setHasLoaded(true);
        setIsUsingPreview(true);

        if (error instanceof ApiError) {
          setApiNotice(
            `Đang hiển thị dữ liệu khung vận hành (Preview) vì Store.Admin.Api phản hồi HTTP ${error.status || 'OFFLINE'} (${error.errorCode ?? 'UNAVAILABLE'}).`,
          );
        } else {
          setApiNotice(
            'Đang hiển thị dữ liệu khung vận hành (Preview) do chưa kết nối được API.',
          );
        }
      } finally {
        if (abortRef.current === controller) {
          setIsRefreshing(false);
        }
      }
    },
    [isPreviewAuth, summaryKey],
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

  const handleStockHandledPreview = useCallback((update: PreviewStockHandleUpdate) => {
    setDailyOps((prev) => (prev ? applyPreviewStockUpdate(prev, update) : prev));
  }, []);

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
        badge={
          isUsingPreview ? (
            <Badge tone="warning" withDot>
              Dữ liệu khung (Preview)
            </Badge>
          ) : (
            <Badge tone="success" withDot>
              Dữ liệu trực tiếp
            </Badge>
          )
        }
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
        <Alert
          tone="info"
          title="Chế độ xem khung giao diện quản trị"
          description={apiNotice}
          action={
            <Link to="/dang-nhap">
              <Button variant="secondary" size="sm">
                Đăng nhập API
              </Button>
            </Link>
          }
        />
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
        canPrefetch={!isUsingPreview}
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
          isUsingPreview={isUsingPreview}
          onClose={handleCloseStockDrawer}
          onHandledLive={handleStockHandledLive}
          onHandledPreview={handleStockHandledPreview}
        />
      )}
    </div>
  );
}
