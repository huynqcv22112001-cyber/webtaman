import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  adminApi,
  adminQueryKeys,
  ApiError,
  fetchCachedQuery,
  getCachedQuery,
  getDefaultReportsRange,
  isAbortError,
} from '@/shared/api';
import {
  Alert,
  Badge,
  Button,
  CheckCircleIcon,
  CreditCardIcon,
  DataTableShell,
  FilterTabs,
  OrdersIcon,
  PageHeader,
  Panel,
  RefreshIcon,
  ReportsIcon,
  StatCard,
} from '@/shared/components';
import { useAdminAuth } from '@/features/auth/store/AdminAuthContext';
import type { AdminReportsOverviewDto } from '@/shared/types';
import {
  formatDateShortVi,
  formatNumberVi,
  formatPercent,
  formatVnd,
} from '@/shared/utils';
import styles from './ReportsPage.module.css';

type RangePreset = 'today' | '7d' | '30d' | 'month' | 'custom';

const RANGE_PRESET_ITEMS: ReadonlyArray<{ key: Exclude<RangePreset, 'custom'>; label: string }> = [
  { key: 'today', label: 'Hôm nay' },
  { key: '7d', label: '7 ngày qua' },
  { key: '30d', label: '30 ngày qua' },
  { key: 'month', label: 'Tháng này' },
];

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function computePresetDates(preset: Exclude<RangePreset, 'custom'>): {
  fromDate: string;
  toDate: string;
} {
  if (preset === '30d') {
    return getDefaultReportsRange();
  }

  const now = new Date();
  const end = toDateInputValue(now);

  if (preset === 'today') {
    return { fromDate: end, toDate: end };
  }

  if (preset === '7d') {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    return { fromDate: toDateInputValue(start), toDate: end };
  }

  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  return { fromDate: toDateInputValue(start), toDate: end };
}

const PREVIEW_REPORTS_OVERVIEW: AdminReportsOverviewDto = {
  fromUtc: '2026-03-10T00:00:00Z',
  toUtc: '2026-04-08T23:59:59Z',
  totalOrders: 68,
  completedOrders: 57,
  cancelledOrders: 4,
  grossRevenueVnd: 18_640_000,
  codOrdersCount: 41,
  vietQrOrdersCount: 27,
  topSkus: [
    {
      sku: 'COMBO-GIA-DINH',
      productName: 'Combo Gia Đình Toàn Diện',
      quantitySold: 19,
      revenueVnd: 6_251_000,
    },
    {
      sku: 'COMBO-CHAN-GA',
      productName: 'Combo Cất Chăn Ga Chuyển Mùa',
      quantitySold: 16,
      revenueVnd: 4_304_000,
    },
    {
      sku: 'COMBO-DU-LICH',
      productName: 'Combo Du Lịch Gọn Nhẹ',
      quantitySold: 24,
      revenueVnd: 2_856_000,
    },
    {
      sku: 'BAG-70X50',
      productName: 'Túi hút chân không 70×50 cm',
      quantitySold: 112,
      revenueVnd: 2_732_800,
    },
    {
      sku: 'COMBO-CHUYEN-NHA',
      productName: 'Combo Chuyển Nhà & Du Học',
      quantitySold: 7,
      revenueVnd: 2_233_000,
    },
  ],
};

const TOP_SKU_COLUMNS = [
  { key: 'rank', label: '#' },
  { key: 'sku', label: 'SKU' },
  { key: 'name', label: 'Tên sản phẩm' },
  { key: 'qty', label: 'SL bán', align: 'right' as const },
  { key: 'revenue', label: 'Doanh thu (VND)', align: 'right' as const },
  { key: 'share', label: 'Tỷ trọng' },
];

export function ReportsPage() {
  const { status: authStatus } = useAdminAuth();
  const isPreviewAuth = authStatus === 'preview';
  const defaultRange = useMemo(() => computePresetDates('30d'), []);

  const [preset, setPreset] = useState<RangePreset>('30d');
  const [fromDate, setFromDate] = useState(defaultRange.fromDate);
  const [toDate, setToDate] = useState(defaultRange.toDate);

  const defaultQuery = useMemo(
    () => ({
      fromUtc: `${defaultRange.fromDate}T00:00:00+07:00`,
      toUtc: `${defaultRange.toDate}T23:59:59+07:00`,
    }),
    [defaultRange.fromDate, defaultRange.toDate],
  );
  const initialCache = getCachedQuery<AdminReportsOverviewDto>(
    adminQueryKeys.reportsOverview(defaultQuery),
  );

  const [report, setReport] = useState<AdminReportsOverviewDto | null>(() => {
    if (initialCache) return initialCache.data;
    if (isPreviewAuth) {
      return { ...PREVIEW_REPORTS_OVERVIEW, ...defaultQuery };
    }
    return null;
  });
  const [hasLoaded, setHasLoaded] = useState<boolean>(
    Boolean(initialCache) || isPreviewAuth,
  );
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isUsingPreview, setIsUsingPreview] = useState<boolean>(
    !initialCache && isPreviewAuth,
  );
  const [apiNotice, setApiNotice] = useState<string | null>(() =>
    !initialCache && isPreviewAuth
      ? 'Đang hiển thị báo cáo khung mẫu (Preview).'
      : null,
  );

  const abortRef = useRef<AbortController | null>(null);

  const loadReports = useCallback(
    async (fromStr: string, toStr: string, options?: { force?: boolean }) => {
      const force = options?.force ?? false;
      const fromUtc = `${fromStr}T00:00:00+07:00`;
      const toUtc = `${toStr}T23:59:59+07:00`;
      const query = { fromUtc, toUtc };
      const queryKey = adminQueryKeys.reportsOverview(query);

      if (!force && isPreviewAuth) {
        setReport({ ...PREVIEW_REPORTS_OVERVIEW, fromUtc, toUtc });
        setHasLoaded(true);
        setIsRefreshing(false);
        setIsUsingPreview(true);
        setApiNotice('Đang hiển thị báo cáo khung mẫu (Preview).');
        return;
      }

      const cached = getCachedQuery<AdminReportsOverviewDto>(queryKey);
      if (!force && cached?.isFresh) {
        setReport(cached.data);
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
        const overview = await fetchCachedQuery(
          queryKey,
          (signal) => adminApi.getReportsOverview(query, { signal }),
          { force, signal: controller.signal },
        );

        if (controller.signal.aborted) return;

        setReport(overview);
        setHasLoaded(true);
        setIsUsingPreview(false);
        setApiNotice(null);
      } catch (error: unknown) {
        if (isAbortError(error) || controller.signal.aborted) {
          return;
        }

        setReport({
          ...PREVIEW_REPORTS_OVERVIEW,
          fromUtc,
          toUtc,
        });
        setHasLoaded(true);
        setIsUsingPreview(true);

        if (error instanceof ApiError) {
          setApiNotice(
            `Endpoint GET /api/admin/reports/overview phản hồi HTTP ${error.status || 'OFFLINE'} (${error.errorCode ?? 'UNAVAILABLE'}). Đang hiển thị báo cáo khung mẫu theo kỳ đã chọn.`,
          );
        } else {
          setApiNotice('Đang hiển thị báo cáo khung mẫu (Preview).');
        }
      } finally {
        if (abortRef.current === controller) {
          setIsRefreshing(false);
        }
      }
    },
    [isPreviewAuth],
  );

  useEffect(() => {
    void loadReports(defaultRange.fromDate, defaultRange.toDate);
    return () => {
      abortRef.current?.abort();
    };
  }, [defaultRange.fromDate, defaultRange.toDate, loadReports]);

  function handleSelectPreset(nextPreset: Exclude<RangePreset, 'custom'>) {
    const dates = computePresetDates(nextPreset);
    setPreset(nextPreset);
    setFromDate(dates.fromDate);
    setToDate(dates.toDate);
    void loadReports(dates.fromDate, dates.toDate);
  }

  function handleApplyDates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPreset('custom');
    void loadReports(fromDate, toDate);
  }

  const totalPaymentOrders = report ? report.codOrdersCount + report.vietQrOrdersCount : 0;
  const codRatio =
    report && totalPaymentOrders > 0 ? (report.codOrdersCount / totalPaymentOrders) * 100 : 0;
  const vietQrRatio =
    report && totalPaymentOrders > 0 ? (report.vietQrOrdersCount / totalPaymentOrders) * 100 : 0;

  const topSkus = report?.topSkus ?? [];
  const topSkuRevenueTotal = useMemo(
    () => topSkus.reduce((sum, item) => sum + item.revenueVnd, 0),
    [topSkus],
  );

  const isInitialLoading = !hasLoaded;

  return (
    <div className={styles.stack}>
      <PageHeader
        eyebrow="Thống kê kinh doanh · Store.Admin.Api"
        title="Báo cáo doanh thu & kênh thanh toán"
        badge={
          <Badge tone={isUsingPreview ? 'warning' : 'success'} withDot>
            {isUsingPreview ? 'Báo cáo khung mẫu' : 'Dữ liệu trực tiếp'}
          </Badge>
        }
        subtitle={`Kỳ thống kê từ ${formatDateShortVi(report?.fromUtc ?? `${fromDate}T00:00:00Z`)} đến ${formatDateShortVi(report?.toUtc ?? `${toDate}T23:59:59Z`)} — theo dõi tỷ lệ hoàn tất đơn, phân bổ COD vs VietQR và nhóm SKU bán chạy.`}
        actions={
          <Button
            variant="secondary"
            size="md"
            leftIcon={<RefreshIcon size={15} />}
            onClick={() => void loadReports(fromDate, toDate, { force: true })}
            isLoading={isRefreshing}
          >
            Làm mới báo cáo
          </Button>
        }
      />

      {apiNotice && (
        <Alert tone="info" title="Chế độ xem khung báo cáo vận hành" description={apiNotice} />
      )}

      {/* Date-Range Toolbar */}
      <section className={styles.toolbarCard} aria-label="Chọn khoảng thời gian báo cáo">
        <FilterTabs
          items={RANGE_PRESET_ITEMS}
          activeKey={preset === 'custom' ? null : preset}
          onChange={handleSelectPreset}
          ariaLabel="Khoảng thời gian nhanh"
        />

        <form className={styles.dateForm} onSubmit={handleApplyDates}>
          <label className={styles.dateField}>
            <span>Từ ngày</span>
            <input
              type="date"
              className="admin-input mono"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              required
            />
          </label>
          <label className={styles.dateField}>
            <span>Đến ngày</span>
            <input
              type="date"
              className="admin-input mono"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              required
            />
          </label>
          <Button type="submit" variant="primary" size="md" isLoading={isRefreshing}>
            Áp dụng
          </Button>
        </form>
      </section>

      {/* Gross Revenue & Completion KPI Strip */}
      <section className={styles.kpiStrip} aria-label="Chỉ số doanh thu và tỷ lệ đơn">
        <StatCard
          label="Tổng doanh thu gộp"
          value={report ? formatVnd(report.grossRevenueVnd) : '—'}
          caption="Tổng giá trị các đơn hợp lệ trong kỳ"
          tone="success"
          icon={<ReportsIcon size={16} />}
        />
        <StatCard
          label="Tổng số đơn hàng"
          value={report ? formatNumberVi(report.totalOrders) : '—'}
          caption="Gồm đơn đang xử lý, hoàn tất & đã hủy"
          tone="info"
          icon={<OrdersIcon size={16} />}
        />
        <StatCard
          label="Đơn hoàn tất"
          value={report ? formatNumberVi(report.completedOrders) : '—'}
          caption={
            report
              ? `Tỷ lệ hoàn tất: ${formatPercent(report.completedOrders, report.totalOrders)}`
              : 'Đang tải số liệu...'
          }
          tone="success"
          icon={<CheckCircleIcon size={16} />}
        />
        <StatCard
          label="Đơn đã hủy"
          value={report ? formatNumberVi(report.cancelledOrders) : '—'}
          caption={
            report
              ? `Tỷ lệ hủy: ${formatPercent(report.cancelledOrders, report.totalOrders)}`
              : 'Đang tải số liệu...'
          }
          tone={report && report.cancelledOrders > 0 ? 'danger' : 'neutral'}
        />
      </section>

      <div className={styles.reportGrid}>
        {/* COD vs VietQR Breakdown */}
        <Panel
          title="Phân bổ thanh toán COD vs VietQR"
          subtitle="So sánh tỷ trọng đơn thu hộ COD và chuyển khoản VietQR"
          icon={<CreditCardIcon size={17} />}
          footer={
            <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--admin-ink-subtle)' }}>
              GET /api/admin/reports/overview
            </span>
          }
        >
          <div className={styles.barTrack} aria-label="Biểu đồ tỷ lệ COD và VietQR">
            <div
              className={styles.barCod}
              style={{ width: `${codRatio}%` }}
              title={`COD: ${formatPercent(report?.codOrdersCount ?? 0, totalPaymentOrders)}`}
            />
            <div
              className={styles.barVietQr}
              style={{ width: `${vietQrRatio}%` }}
              title={`VietQR: ${formatPercent(report?.vietQrOrdersCount ?? 0, totalPaymentOrders)}`}
            />
          </div>

          <div className={styles.breakdownCards}>
            <div className={styles.breakdownCard}>
              <div className={styles.breakdownHead}>
                <span className={styles.legendDot} style={{ backgroundColor: '#334155' }} />
                <span>Thu hộ COD</span>
              </div>
              <div className={styles.breakdownNumber}>
                {report ? formatNumberVi(report.codOrdersCount) : '—'}
              </div>
              <p className={styles.breakdownCaption}>
                Chiếm{' '}
                <strong>
                  {formatPercent(report?.codOrdersCount ?? 0, totalPaymentOrders)}
                </strong>{' '}
                tổng đơn đặt
              </p>
            </div>

            <div className={styles.breakdownCard}>
              <div className={styles.breakdownHead}>
                <span
                  className={styles.legendDot}
                  style={{ backgroundColor: 'var(--admin-info)' }}
                />
                <span>Chuyển khoản VietQR</span>
              </div>
              <div className={styles.breakdownNumber}>
                {report ? formatNumberVi(report.vietQrOrdersCount) : '—'}
              </div>
              <p className={styles.breakdownCaption}>
                Chiếm{' '}
                <strong>
                  {formatPercent(report?.vietQrOrdersCount ?? 0, totalPaymentOrders)}
                </strong>{' '}
                tổng đơn đặt
              </p>
            </div>
          </div>
        </Panel>

        {/* Top SKUs Table */}
        <DataTableShell
          columns={TOP_SKU_COLUMNS}
          isLoading={isInitialLoading}
          isRefreshing={isRefreshing}
          isEmpty={topSkus.length === 0}
          emptyTitle="Chưa có dữ liệu SKU bán chạy trong khoảng thời gian này"
          emptyDescription="Thử mở rộng khoảng ngày thống kê để xem bảng xếp hạng doanh thu SKU."
          minWidth={620}
          transitionKey={`${fromDate}_${toDate}`}
          toolbar={
            <div>
              <h2 style={{ fontSize: '0.95rem', fontWeight: 700 }}>
                Top SKU theo doanh thu &amp; số lượng bán
              </h2>
              <p style={{ fontSize: '0.78rem', color: 'var(--admin-ink-muted)' }}>
                Xếp hạng các combo và cỡ túi đóng góp doanh thu cao nhất trong kỳ
              </p>
            </div>
          }
        >
          {topSkus.map((item, idx) => {
            const sharePct =
              topSkuRevenueTotal > 0
                ? Math.round((item.revenueVnd / topSkuRevenueTotal) * 100)
                : 0;

            return (
              <tr key={item.sku}>
                <td>
                  <span className={`${styles.rankBadge} ${idx < 3 ? styles.rankTop : ''}`}>
                    {idx + 1}
                  </span>
                </td>
                <td>
                  <code className="mono" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                    {item.sku}
                  </code>
                </td>
                <td style={{ fontWeight: 600 }}>{item.productName}</td>
                <td className={styles.numCell}>{formatNumberVi(item.quantitySold)}</td>
                <td className={styles.numCell}>{formatVnd(item.revenueVnd)}</td>
                <td>
                  <div className={styles.shareWrap}>
                    <div className={styles.shareBarBg}>
                      <div className={styles.shareBarFill} style={{ width: `${sharePct}%` }} />
                    </div>
                    <span className="mono" style={{ fontSize: '0.75rem', minWidth: 34 }}>
                      {sharePct}%
                    </span>
                  </div>
                </td>
              </tr>
            );
          })}
        </DataTableShell>
      </div>
    </div>
  );
}
