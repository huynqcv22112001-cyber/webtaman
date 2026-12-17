import type {
  AdminInventoryMovementsQuery,
  AdminOrdersQuery,
  AdminReportsQuery,
} from '@/shared/types';
import { buildQueryString } from '@/shared/utils';

const DEFAULT_STALE_MS = 30_000;
const MAX_CACHE_ENTRIES = 80;

interface CacheEntry<T = unknown> {
  data: T;
  updatedAt: number;
}

interface InFlightEntry<T = unknown> {
  promise: Promise<T>;
  controller: AbortController;
  subscribers: number;
}

const cacheStore = new Map<string, CacheEntry>();
const inFlightStore = new Map<string, InFlightEntry>();

function touchEntry(key: string, entry: CacheEntry) {
  cacheStore.delete(key);
  cacheStore.set(key, entry);

  if (cacheStore.size > MAX_CACHE_ENTRIES) {
    const oldestKey = cacheStore.keys().next().value;
    if (oldestKey !== undefined) {
      cacheStore.delete(oldestKey);
    }
  }
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const maybeDomError = error as { name?: string };
  return maybeDomError.name === 'AbortError';
}

export function getCachedQuery<T>(key: string, staleMs = DEFAULT_STALE_MS): {
  data: T;
  updatedAt: number;
  isFresh: boolean;
} | null {
  const entry = cacheStore.get(key);
  if (!entry) {
    return null;
  }
  return {
    data: entry.data as T,
    updatedAt: entry.updatedAt,
    isFresh: Date.now() - entry.updatedAt < staleMs,
  };
}

export function setCachedQuery<T>(key: string, data: T): void {
  touchEntry(key, { data, updatedAt: Date.now() });
}

export function invalidateQueryKey(key: string): void {
  cacheStore.delete(key);
}

export function invalidateQueryPrefix(prefix: string): void {
  for (const key of Array.from(cacheStore.keys())) {
    if (key.startsWith(prefix)) {
      cacheStore.delete(key);
    }
  }
}

export function clearQueryCache(): void {
  cacheStore.clear();
  for (const entry of inFlightStore.values()) {
    entry.controller.abort();
  }
  inFlightStore.clear();
}

export interface FetchQueryOptions {
  staleMs?: number;
  force?: boolean;
  signal?: AbortSignal;
}

/**
 * Fetches with in-memory SWR caching, in-flight request deduplication,
 * and reference-counted AbortController cancellation.
 */
export function fetchCachedQuery<T>(
  key: string,
  fetcher: (signal: AbortSignal) => Promise<T>,
  options?: FetchQueryOptions,
): Promise<T> {
  const staleMs = options?.staleMs ?? DEFAULT_STALE_MS;
  const force = options?.force ?? false;
  const externalSignal = options?.signal;

  if (externalSignal?.aborted) {
    return Promise.reject(
      externalSignal.reason instanceof Error
        ? externalSignal.reason
        : new DOMException('Yêu cầu đã bị hủy.', 'AbortError'),
    );
  }

  if (!force) {
    const cached = getCachedQuery<T>(key, staleMs);
    if (cached?.isFresh) {
      return Promise.resolve(cached.data);
    }
  }

  let inFlight = !force ? (inFlightStore.get(key) as InFlightEntry<T> | undefined) : undefined;
  if (inFlight && inFlight.controller.signal.aborted) {
    inFlightStore.delete(key);
    inFlight = undefined;
  }

  if (!inFlight) {
    const controller = new AbortController();
    const entry: InFlightEntry<T> = {
      controller,
      subscribers: 0,
      promise: Promise.resolve() as Promise<T>,
    };

    entry.promise = fetcher(controller.signal)
      .then((result) => {
        setCachedQuery(key, result);
        return result;
      })
      .finally(() => {
        if (inFlightStore.get(key) === entry) {
          inFlightStore.delete(key);
        }
      });

    inFlight = entry;
    if (!force) {
      inFlightStore.set(key, entry);
    }
  }

  const activeEntry = inFlight;
  activeEntry.subscribers += 1;

  if (!externalSignal) {
    return activeEntry.promise.finally(() => {
      activeEntry.subscribers = Math.max(0, activeEntry.subscribers - 1);
    });
  }

  return new Promise<T>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      externalSignal.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      activeEntry.subscribers = Math.max(0, activeEntry.subscribers - 1);
      if (activeEntry.subscribers === 0) {
        if (inFlightStore.get(key) === activeEntry) {
          inFlightStore.delete(key);
        }
        activeEntry.controller.abort(externalSignal.reason);
      }
      reject(
        externalSignal.reason instanceof Error
          ? externalSignal.reason
          : new DOMException('Yêu cầu đã bị hủy.', 'AbortError'),
      );
    };

    externalSignal.addEventListener('abort', onAbort, { once: true });

    activeEntry.promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        activeEntry.subscribers = Math.max(0, activeEntry.subscribers - 1);
        resolve(value);
      },
      (error: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        activeEntry.subscribers = Math.max(0, activeEntry.subscribers - 1);
        reject(error);
      },
    );
  });
}

export const adminQueryKeys = {
  dashboardSummary: () => 'dashboard:summary',
  ordersList: (query?: AdminOrdersQuery) =>
    `orders:list${buildQueryString({
      status: query?.status,
      paymentStatus: query?.paymentStatus,
      paymentMethod: query?.paymentMethod,
      search: query?.search?.trim(),
      page: query?.page ?? 1,
      pageSize: query?.pageSize ?? 20,
    })}`,
  orderDetail: (id: string) => `orders:detail:${id}`,
  productsList: () => 'products:list',
  productDetail: (id: string) => `products:detail:${id}`,
  inventoryList: () => 'inventory:list',
  inventoryMovements: (query?: AdminInventoryMovementsQuery) =>
    `inventory:movements${buildQueryString({
      productId: query?.productId,
      movementType: query?.movementType,
      search: query?.search?.trim(),
      page: query?.page ?? 1,
      pageSize: query?.pageSize ?? 25,
    })}`,
  reportsOverview: (query?: AdminReportsQuery) =>
    `reports:overview${buildQueryString({
      fromUtc: query?.fromUtc,
      toUtc: query?.toUtc,
    })}`,
  storefrontContent: () => 'cms:storefront',
  infoPages: () => 'cms:info-pages',
  wholesaleOverview: () => 'wholesale:overview',
  wholesaleOrders: () => 'wholesale:orders',
};
