import {
  dailyOperationsApi,
  dailyOperationsQueryKey,
  getVietnamDateInputValue,
} from '@/features/dashboard/api/dailyOperationsApi';
import { adminApi } from './adminApi';
import { adminQueryKeys, fetchCachedQuery } from './queryCache';

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDefaultReportsRange(): { fromDate: string; toDate: string } {
  const now = new Date();
  const start = new Date(now);
  start.setDate(start.getDate() - 29);
  return {
    fromDate: toDateInputValue(start),
    toDate: toDateInputValue(now),
  };
}

export function prefetchDashboard(): void {
  void fetchCachedQuery(adminQueryKeys.dashboardSummary(), (signal) =>
    adminApi.getDashboardSummary({ signal }),
  ).catch(() => {});

  const today = getVietnamDateInputValue(0);
  void fetchCachedQuery(dailyOperationsQueryKey(today), (signal) =>
    dailyOperationsApi.getDailyOperations(today, { signal }),
  ).catch(() => {});
}

export function prefetchOrdersDefault(): void {
  const defaultQuery = { page: 1, pageSize: 20 };
  void fetchCachedQuery(adminQueryKeys.ordersList(defaultQuery), (signal) =>
    adminApi.listOrders(defaultQuery, { signal }),
  ).catch(() => {});
}

export function prefetchOrderDetail(id: string): void {
  if (!id || id === 'demo-order') return;
  void fetchCachedQuery(adminQueryKeys.orderDetail(id), (signal) =>
    adminApi.getOrderById(id, { signal }),
  ).catch(() => {});
}

export function prefetchProducts(): void {
  void fetchCachedQuery(adminQueryKeys.productsList(), (signal) =>
    adminApi.listProducts(undefined, { signal }),
  ).catch(() => {});
}

export function prefetchCombos(): void {
  prefetchProducts();
  void fetchCachedQuery(adminQueryKeys.storefrontContent(), (signal) =>
    adminApi.getStorefrontContent({ signal }),
  ).catch(() => {});
}

export function prefetchInventory(): void {
  void fetchCachedQuery(adminQueryKeys.inventoryList(), (signal) =>
    adminApi.listInventory(undefined, { signal }),
  ).catch(() => {});
}

export function prefetchProductDetail(id: string): void {
  if (!id) return;
  void fetchCachedQuery(
    adminQueryKeys.productDetail(id),
    (signal) => adminApi.getProductById(id, { signal }),
    { staleMs: 60_000 },
  ).catch(() => {});
}

export function prefetchReportsDefault(): void {
  const { fromDate, toDate } = getDefaultReportsRange();
  const query = {
    fromUtc: `${fromDate}T00:00:00+07:00`,
    toUtc: `${toDate}T23:59:59+07:00`,
  };
  void fetchCachedQuery(adminQueryKeys.reportsOverview(query), (signal) =>
    adminApi.getReportsOverview(query, { signal }),
  ).catch(() => {});
}
