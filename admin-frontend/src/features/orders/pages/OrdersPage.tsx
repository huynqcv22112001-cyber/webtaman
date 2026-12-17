import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  adminApi,
  adminQueryKeys,
  ApiError,
  fetchCachedQuery,
  getCachedQuery,
  isAbortError,
  prefetchOrderDetail,
} from '@/shared/api';
import {
  Alert,
  Badge,
  Button,
  ChevronRightIcon,
  DataTableShell,
  FilterTabs,
  PageHeader,
  RefreshIcon,
  SearchIcon,
} from '@/shared/components';
import { useAdminAuth } from '@/features/auth/store/AdminAuthContext';
import type {
  AdminOrderListResponse,
  AdminOrdersQuery,
  AdminOrderSummaryDto,
  OrderOperationalStatus,
  PaymentMethod,
  PaymentStatus,
} from '@/shared/types';
import {
  formatDateTimeVi,
  formatPhoneVi,
  formatVnd,
  ORDER_STATUS_META,
  ORDER_STATUS_ORDER,
  PAYMENT_METHOD_META,
  PAYMENT_STATUS_META,
} from '@/shared/utils';
import { PREVIEW_ORDERS_LIST } from '../data/previewOrders';
import styles from './OrdersPage.module.css';

const ORDER_TABLE_COLUMNS = [
  { key: 'code', label: 'Mã đơn' },
  { key: 'customer', label: 'Người nhận / SĐT' },
  { key: 'payment', label: 'PTTT & Thanh toán' },
  { key: 'status', label: 'Trạng thái vận hành' },
  { key: 'tracking', label: 'Mã vận đơn' },
  { key: 'total', label: 'Tổng cộng', align: 'right' as const },
  { key: 'createdAt', label: 'Ngày đặt' },
  { key: 'actions', label: 'Thao tác', align: 'right' as const },
];

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 250;

function filterPreviewOrders(query: {
  status: OrderOperationalStatus | '';
  paymentStatus: PaymentStatus | '';
  paymentMethod: PaymentMethod | '';
  search: string;
}): AdminOrderSummaryDto[] {
  const keyword = query.search.trim().toLowerCase();
  return PREVIEW_ORDERS_LIST.filter((item) => {
    if (query.status && item.operationalStatus !== query.status) return false;
    if (query.paymentStatus && item.paymentStatus !== query.paymentStatus) return false;
    if (query.paymentMethod && item.paymentMethod !== query.paymentMethod) return false;
    if (keyword) {
      const haystack = [
        item.publicOrderCode,
        item.recipientName,
        item.recipientPhone,
        item.trackingNumber ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(keyword)) return false;
    }
    return true;
  });
}

interface OrderTableRowProps {
  order: AdminOrderSummaryDto;
  canPrefetch: boolean;
}

const OrderTableRow = memo(function OrderTableRow({ order, canPrefetch }: OrderTableRowProps) {
  const statusMeta = ORDER_STATUS_META[order.operationalStatus];
  const payStatusMeta = PAYMENT_STATUS_META[order.paymentStatus];
  const payMethodMeta = PAYMENT_METHOD_META[order.paymentMethod];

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
          className={styles.codeLink}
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
        <div className={styles.paymentCell}>
          <Badge tone={payMethodMeta.tone}>{payMethodMeta.shortLabel}</Badge>
          <Badge tone={payStatusMeta.tone} withDot>
            {payStatusMeta.shortLabel}
          </Badge>
        </div>
      </td>
      <td>
        <Badge tone={statusMeta.tone} withDot>
          {statusMeta.label}
        </Badge>
      </td>
      <td>
        {order.trackingNumber ? (
          <span className={styles.trackingCode}>{order.trackingNumber}</span>
        ) : (
          <span className={styles.mutedText}>Chưa gắn mã</span>
        )}
      </td>
      <td className={styles.amountCell}>{formatVnd(order.totalVnd)}</td>
      <td className={styles.timeCell}>{formatDateTimeVi(order.createdAtUtc)}</td>
      <td className={styles.actionCell}>
        <Link to={`/don-hang/${order.id}`} onFocus={handlePrefetch}>
          <Button variant="secondary" size="sm">
            Chi tiết
          </Button>
        </Link>
      </td>
    </tr>
  );
});

export function OrdersPage() {
  const { status: authStatus } = useAdminAuth();
  const isPreviewAuth = authStatus === 'preview';
  const [searchParams, setSearchParams] = useSearchParams();

  const initialStatus = (searchParams.get('status') ?? '') as OrderOperationalStatus | '';
  const initialPaymentStatus = (searchParams.get('paymentStatus') ?? '') as PaymentStatus | '';
  const initialPaymentMethod = (searchParams.get('paymentMethod') ?? '') as PaymentMethod | '';
  const initialSearch = searchParams.get('search') ?? '';

  const [statusFilter, setStatusFilter] = useState<OrderOperationalStatus | ''>(initialStatus);
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<PaymentStatus | ''>(
    initialPaymentStatus,
  );
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<PaymentMethod | ''>(
    initialPaymentMethod,
  );
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const [page, setPage] = useState(1);

  const queryObject = useMemo<AdminOrdersQuery>(
    () => ({
      status: statusFilter,
      paymentStatus: paymentStatusFilter,
      paymentMethod: paymentMethodFilter,
      search: debouncedSearch,
      page,
      pageSize: PAGE_SIZE,
    }),
    [statusFilter, paymentStatusFilter, paymentMethodFilter, debouncedSearch, page],
  );

  const queryKey = useMemo(() => adminQueryKeys.ordersList(queryObject), [queryObject]);

  const initialCache = getCachedQuery<AdminOrderListResponse>(queryKey);
  const initialPreviewRows = useMemo(
    () =>
      !initialCache && isPreviewAuth
        ? filterPreviewOrders({
            status: initialStatus,
            paymentStatus: initialPaymentStatus,
            paymentMethod: initialPaymentMethod,
            search: initialSearch,
          })
        : [],
    // Only evaluated for first mount initialization
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [orders, setOrders] = useState<AdminOrderSummaryDto[]>(() => {
    if (initialCache) return initialCache.data.items;
    return initialPreviewRows;
  });
  const [totalCount, setTotalCount] = useState<number>(() => {
    if (initialCache) return initialCache.data.totalCount;
    return initialPreviewRows.length;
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
      ? 'Đang hiển thị danh sách khung mẫu (có thể lọc trực tiếp).'
      : null,
  );

  const abortRef = useRef<AbortController | null>(null);

  // Debounce search text before firing API requests or rewriting URL searchParams
  useEffect(() => {
    if (searchInput === debouncedSearch) return;
    if (searchInput.trim() === '') {
      setDebouncedSearch('');
      setPage(1);
      return;
    }

    const timer = globalThis.setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);

    return () => globalThis.clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

  // Keep URL query params synced with committed filters (not on every keystroke)
  useEffect(() => {
    const nextParams = new URLSearchParams();
    if (statusFilter) nextParams.set('status', statusFilter);
    if (paymentStatusFilter) nextParams.set('paymentStatus', paymentStatusFilter);
    if (paymentMethodFilter) nextParams.set('paymentMethod', paymentMethodFilter);
    if (debouncedSearch.trim()) nextParams.set('search', debouncedSearch.trim());

    if (nextParams.toString() !== searchParams.toString()) {
      setSearchParams(nextParams, { replace: true });
    }
  }, [
    statusFilter,
    paymentStatusFilter,
    paymentMethodFilter,
    debouncedSearch,
    searchParams,
    setSearchParams,
  ]);

  const loadOrders = useCallback(
    async (options?: { force?: boolean }) => {
      const force = options?.force ?? false;

      if (!force && isPreviewAuth) {
        const filtered = filterPreviewOrders({
          status: statusFilter,
          paymentStatus: paymentStatusFilter,
          paymentMethod: paymentMethodFilter,
          search: debouncedSearch,
        });
        setOrders(filtered);
        setTotalCount(filtered.length);
        setHasLoaded(true);
        setIsRefreshing(false);
        setIsUsingPreview(true);
        setApiNotice('Đang hiển thị danh sách khung mẫu (có thể lọc trực tiếp).');
        return;
      }

      const cached = getCachedQuery<AdminOrderListResponse>(queryKey);
      if (!force && cached?.isFresh) {
        setOrders(cached.data.items);
        setTotalCount(cached.data.totalCount);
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
        const response = await fetchCachedQuery(
          queryKey,
          (signal) => adminApi.listOrders(queryObject, { signal }),
          { force, signal: controller.signal },
        );

        if (controller.signal.aborted) return;

        setOrders(response.items);
        setTotalCount(response.totalCount);
        setHasLoaded(true);
        setIsUsingPreview(false);
        setApiNotice(null);
      } catch (error: unknown) {
        if (isAbortError(error) || controller.signal.aborted) {
          return;
        }

        const filtered = filterPreviewOrders({
          status: statusFilter,
          paymentStatus: paymentStatusFilter,
          paymentMethod: paymentMethodFilter,
          search: debouncedSearch,
        });

        setOrders(filtered);
        setTotalCount(filtered.length);
        setHasLoaded(true);
        setIsUsingPreview(true);

        if (error instanceof ApiError) {
          setApiNotice(
            `Endpoint GET /api/admin/orders trả về HTTP ${error.status || 'OFFLINE'} (${error.errorCode ?? 'UNAVAILABLE'}). Đang hiển thị danh sách khung mẫu (có thể lọc trực tiếp).`,
          );
        } else {
          setApiNotice('Đang hiển thị danh sách đơn hàng khung mẫu (Preview).');
        }
      } finally {
        if (abortRef.current === controller) {
          setIsRefreshing(false);
        }
      }
    },
    [
      isPreviewAuth,
      debouncedSearch,
      paymentMethodFilter,
      paymentStatusFilter,
      queryKey,
      queryObject,
      statusFilter,
    ],
  );

  useEffect(() => {
    void loadOrders();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadOrders]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: PREVIEW_ORDERS_LIST.length };
    for (const st of ORDER_STATUS_ORDER) {
      counts[st] = PREVIEW_ORDERS_LIST.filter((o) => o.operationalStatus === st).length;
    }
    return counts;
  }, []);

  const handleSelectStatus = useCallback((nextStatus: OrderOperationalStatus | '') => {
    setStatusFilter(nextStatus);
    setPage(1);
  }, []);

  const handleResetFilters = useCallback(() => {
    setStatusFilter('');
    setPaymentStatusFilter('');
    setPaymentMethodFilter('');
    setSearchInput('');
    setDebouncedSearch('');
    setPage(1);
  }, []);

  const hasActiveFilter = Boolean(
    statusFilter || paymentStatusFilter || paymentMethodFilter || searchInput.trim(),
  );

  const statusTabItems = useMemo(
    () => [
      {
        key: '' as OrderOperationalStatus | '',
        label: 'Tất cả',
        count: isUsingPreview ? statusCounts.ALL : undefined,
      },
      ...ORDER_STATUS_ORDER.map((status) => ({
        key: status as OrderOperationalStatus | '',
        label: ORDER_STATUS_META[status].shortLabel,
        count: isUsingPreview ? (statusCounts[status] ?? 0) : undefined,
      })),
    ],
    [isUsingPreview, statusCounts],
  );

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const isInitialLoading = !hasLoaded;

  return (
    <div className={styles.stack}>
      <PageHeader
        eyebrow="Xử lý đơn bán lẻ · Store.Admin.Api"
        title="Quản lý đơn hàng"
        badge={
          <Badge tone={isUsingPreview ? 'warning' : 'success'} withDot>
            {isUsingPreview ? 'Chế độ khung mẫu' : `${totalCount} đơn trực tiếp`}
          </Badge>
        }
        subtitle="Tra cứu theo mã đơn hoặc số điện thoại, tách bạch trạng thái vận hành (6 mốc) với trạng thái đối soát COD / VietQR."
        actions={
          <>
            <Link to="/don-hang/demo-order">
              <Button variant="secondary" size="md" rightIcon={<ChevronRightIcon size={15} />}>
                Mở buồng xử lý đơn mẫu
              </Button>
            </Link>
            <Button
              variant="primary"
              size="md"
              leftIcon={<RefreshIcon size={15} />}
              onClick={() => void loadOrders({ force: true })}
              isLoading={isRefreshing}
            >
              Tải lại
            </Button>
          </>
        }
      />

      {apiNotice && (
        <Alert tone="info" title="Chế độ xem khung danh sách đơn hàng" description={apiNotice} />
      )}

      {/* Dense Filter Bar */}
      <section className={styles.filterCard} aria-label="Bộ lọc đơn hàng">
        <div className={styles.tabRow}>
          <FilterTabs
            items={statusTabItems}
            activeKey={statusFilter}
            onChange={handleSelectStatus}
            ariaLabel="Lọc theo trạng thái vận hành"
          />
        </div>

        <div className={styles.controlsRow}>
          <div className={styles.searchWrap}>
            <SearchIcon size={16} className={styles.searchIcon} />
            <input
              type="search"
              aria-label="Tìm theo mã đơn, số điện thoại hoặc tên người nhận"
              className={`admin-input ${styles.searchInput}`}
              placeholder="Tìm mã đơn (TA-...), SĐT hoặc tên khách..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setDebouncedSearch(searchInput);
                  setPage(1);
                }
              }}
            />
          </div>

          <select
            aria-label="Lọc trạng thái thanh toán"
            className="admin-select"
            value={paymentStatusFilter}
            onChange={(e) => {
              setPaymentStatusFilter(e.target.value as PaymentStatus | '');
              setPage(1);
            }}
          >
            <option value="">Tất cả trạng thái tiền</option>
            <option value="PendingTransferConfirmation">Chờ thanh toán VietQR</option>
            <option value="PendingCod">Chờ thu hộ COD</option>
            <option value="CodCollectedPendingReconciliation">Đã thu COD · Chờ đối soát</option>
            <option value="Paid">Đã thanh toán / COD về TK</option>
          </select>

          <select
            aria-label="Lọc phương thức thanh toán"
            className="admin-select"
            value={paymentMethodFilter}
            onChange={(e) => {
              setPaymentMethodFilter(e.target.value as PaymentMethod | '');
              setPage(1);
            }}
          >
            <option value="">Mọi phương thức</option>
            <option value="VietQr">Chuyển khoản VietQR</option>
            <option value="Cod">Thu hộ COD</option>
          </select>

          <Button
            variant="ghost"
            size="md"
            onClick={handleResetFilters}
            disabled={!hasActiveFilter}
          >
            Xóa lọc
          </Button>
        </div>
      </section>

      {/* Operational Orders Table */}
      <DataTableShell
        columns={ORDER_TABLE_COLUMNS}
        isLoading={isInitialLoading}
        isRefreshing={isRefreshing}
        isEmpty={orders.length === 0}
        emptyTitle="Không tìm thấy đơn hàng khớp bộ lọc"
        emptyDescription="Thử xóa bớt điều kiện trạng thái hoặc kiểm tra lại mã đơn / số điện thoại."
        emptyAction={
          hasActiveFilter ? (
            <Button variant="secondary" size="sm" onClick={handleResetFilters}>
              Đặt lại bộ lọc
            </Button>
          ) : undefined
        }
        minWidth={940}
        transitionKey={statusFilter || 'ALL'}
        footer={
          <>
            <span>
              Hiển thị <strong className="mono">{orders.length}</strong> /{' '}
              <strong className="mono">{totalCount}</strong> đơn hàng
            </span>
            <div className={styles.pagination}>
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Trang trước
              </Button>
              <span className="mono" style={{ fontSize: '0.8rem' }}>
                {page} / {totalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Trang sau
              </Button>
            </div>
          </>
        }
      >
        {orders.map((order) => (
          <OrderTableRow key={order.id} order={order} canPrefetch={!isUsingPreview} />
        ))}
      </DataTableShell>
    </div>
  );
}
