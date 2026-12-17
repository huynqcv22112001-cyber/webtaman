import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  adminApi,
  adminQueryKeys,
  ApiError,
  fetchCachedQuery,
  getCachedQuery,
  invalidateQueryKey,
  invalidateQueryPrefix,
  isAbortError,
  prefetchProductDetail,
  setCachedQuery,
} from '@/shared/api';
import {
  Alert,
  AlertIcon,
  Badge,
  Button,
  CatalogIcon,
  CheckCircleIcon,
  ChevronRightIcon,
  ComboIcon,
  DataTableShell,
  EditIcon,
  FilterTabs,
  PageHeader,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  StatCard,
  WarehouseIcon,
} from '@/shared/components';
import { useAdminAuth } from '@/features/auth/store/AdminAuthContext';
import type {
  AdminProductDetailDto,
  AdminProductListResponse,
  AdminProductSummaryDto,
  UpsertAdminProductRequest,
} from '@/shared/types';
import {
  formatNumberVi,
  formatVnd,
  PRODUCT_TYPE_META,
  type BadgeTone,
} from '@/shared/utils';
import { ProductEditorDrawer } from '../components/ProductEditorDrawer';
import { PREVIEW_PRODUCTS } from '../data/previewProducts';
import styles from './ProductsPage.module.css';

type TypeFilterKey = 'All' | 'SingleBag' | 'Pump' | 'Accessory';
type StatusFilterKey =
  | 'All'
  | 'NeedsPrice'
  | 'PendingPrice'
  | 'SamplePrice'
  | 'LowOrOut'
  | 'Available';

const CATALOG_COLUMNS = [
  { key: 'product', label: 'Sản phẩm' },
  { key: 'price', label: 'Giá bán' },
  { key: 'stock', label: 'Tồn kho hiện tại' },
  { key: 'webStatus', label: 'Hiển thị trên web' },
  { key: 'actions', label: 'Thao tác', align: 'right' as const },
];

function getStockLevel(product: AdminProductSummaryDto): 'OutOfStock' | 'LowStock' | 'InStock' {
  const qty = product.stockQuantity ?? 0;
  const threshold = product.lowStockThreshold ?? 10;
  if (qty <= 0 || product.saleStatus === 'OutOfStock') return 'OutOfStock';
  if (qty <= threshold) return 'LowStock';
  return 'InStock';
}

function getUnifiedWebStatus(product: AdminProductSummaryDto): {
  label: string;
  sub: string;
  tone: BadgeTone;
} {
  if (product.saleStatus === 'Discontinued') {
    return {
      label: 'Đang ẩn (Ngừng bán)',
      sub: 'Không hiển thị trên cửa hàng',
      tone: 'neutral',
    };
  }
  if (product.priceVnd === null || product.saleStatus === 'PendingPrice') {
    return {
      label: 'Khóa mua · Chưa có giá',
      sub: 'Cần nhập giá để khách bấm mua',
      tone: 'warning',
    };
  }
  if ((product.stockQuantity ?? 0) <= 0 || product.saleStatus === 'OutOfStock') {
    return {
      label: 'Khóa mua · Hết hàng',
      sub: 'Cần nhập thêm hàng để mở bán lại',
      tone: 'danger',
    };
  }
  if (!product.isPurchasable) {
    return {
      label: 'Đang khóa mua',
      sub: 'Kiểm tra lại giá và tồn kho',
      tone: 'neutral',
    };
  }
  return {
    label: 'Đang mở bán',
    sub: 'Khách đặt mua bình thường',
    tone: 'success',
  };
}

function resolveInitialFilters(param: string | null): {
  type: TypeFilterKey;
  status: StatusFilterKey;
  showCombos: boolean;
} {
  switch (param) {
    case 'SingleBag':
      return { type: 'SingleBag', status: 'All', showCombos: false };
    case 'Pump':
      return { type: 'Pump', status: 'All', showCombos: false };
    case 'Accessory':
      return { type: 'Accessory', status: 'All', showCombos: false };
    case 'Combo':
      return { type: 'All', status: 'All', showCombos: true };
    case 'PendingPrice':
      return { type: 'All', status: 'PendingPrice', showCombos: false };
    case 'SamplePrice':
      return { type: 'All', status: 'SamplePrice', showCombos: false };
    case 'OutOfStock':
    case 'LowOrOut':
      return { type: 'All', status: 'LowOrOut', showCombos: false };
    case 'NeedsPrice':
      return { type: 'All', status: 'NeedsPrice', showCombos: false };
    case 'Available':
      return { type: 'All', status: 'Available', showCombos: false };
    default:
      return { type: 'All', status: 'All', showCombos: false };
  }
}

interface ProductTableRowProps {
  product: AdminProductSummaryDto;
  canPrefetch: boolean;
  isInlineEditing: boolean;
  inlinePriceValue: string;
  isBusyRow: boolean;
  onStartInlinePrice: (product: AdminProductSummaryDto) => void;
  onChangeInlinePrice: (value: string) => void;
  onSaveInlinePrice: (product: AdminProductSummaryDto) => void;
  onCancelInlinePrice: () => void;
  onApproveSamplePrice: (product: AdminProductSummaryDto) => void;
  onEdit: (product: AdminProductSummaryDto) => void;
}

const ProductTableRow = memo(function ProductTableRow({
  product,
  canPrefetch,
  isInlineEditing,
  inlinePriceValue,
  isBusyRow,
  onStartInlinePrice,
  onChangeInlinePrice,
  onSaveInlinePrice,
  onCancelInlinePrice,
  onApproveSamplePrice,
  onEdit,
}: ProductTableRowProps) {
  const typeMeta = PRODUCT_TYPE_META[product.type];
  const webStatus = getUnifiedWebStatus(product);
  const stockLevel = getStockLevel(product);
  const [thumbFailed, setThumbFailed] = useState(false);

  useEffect(() => {
    setThumbFailed(false);
  }, [product.primaryImageUrl]);

  const handlePrefetch = useCallback(() => {
    if (canPrefetch) {
      prefetchProductDetail(product.id);
    }
  }, [canPrefetch, product.id]);

  const showThumb = Boolean(product.primaryImageUrl) && !thumbFailed;
  const qty = product.stockQuantity ?? 0;
  const threshold = product.lowStockThreshold ?? 10;
  const maxBar = Math.max(threshold * 4, 60);
  const meterPct = Math.min(100, Math.round((qty / maxBar) * 100));

  const qtyClass =
    stockLevel === 'OutOfStock'
      ? `${styles.stockQty} ${styles.stockQtyZero}`
      : stockLevel === 'LowStock'
        ? `${styles.stockQty} ${styles.stockQtyLow}`
        : `${styles.stockQty} ${styles.stockQtyOk}`;

  const fillClass =
    stockLevel === 'OutOfStock'
      ? `${styles.stockFill} ${styles.stockFillZero}`
      : stockLevel === 'LowStock'
        ? `${styles.stockFill} ${styles.stockFillLow}`
        : `${styles.stockFill} ${styles.stockFillOk}`;

  return (
    <tr onPointerEnter={handlePrefetch}>
      {/* Col 1: Product */}
      <td>
        <div className={styles.productRowIdentity}>
          <div className={styles.productRowThumb} aria-hidden="true">
            {showThumb && product.primaryImageUrl ? (
              <img
                src={product.primaryImageUrl}
                alt=""
                loading="lazy"
                onError={() => setThumbFailed(true)}
              />
            ) : (
              <span>Ảnh</span>
            )}
          </div>
          <div className={styles.productCell}>
            <span className={styles.productName}>{product.name}</span>
            <span className={styles.productSub}>
              <span>{typeMeta.label}</span>
              {product.dimensionsLabel ? (
                <>
                  <span>·</span>
                  <span>{product.dimensionsLabel}</span>
                </>
              ) : null}
              <span>·</span>
              <span className={styles.skuMuted}>{product.sku}</span>
            </span>
          </div>
        </div>
      </td>

      {/* Col 2: Price with 1-click inline input / approve */}
      <td>
        {isInlineEditing ? (
          <div className={styles.inlinePriceForm}>
            <input
              type="number"
              min="1000"
              step="1000"
              aria-label={`Nhập giá bán cho ${product.name}`}
              className={`admin-input ${styles.inlinePriceInput}`}
              placeholder="VD: 55000"
              value={inlinePriceValue}
              autoFocus
              disabled={isBusyRow}
              onChange={(e) => onChangeInlinePrice(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onSaveInlinePrice(product);
                } else if (e.key === 'Escape') {
                  onCancelInlinePrice();
                }
              }}
            />
            <Button
              variant="primary"
              size="sm"
              isLoading={isBusyRow}
              onClick={() => onSaveInlinePrice(product)}
            >
              Lưu
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={isBusyRow}
              onClick={onCancelInlinePrice}
            >
              Hủy
            </Button>
          </div>
        ) : product.priceVnd === null ? (
          <Button
            variant="primary"
            size="sm"
            leftIcon={<PlusIcon size={13} />}
            disabled={isBusyRow}
            onClick={() => onStartInlinePrice(product)}
          >
            Nhập giá ngay
          </Button>
        ) : (
          <div className={styles.priceBlock}>
            <div className={styles.priceValueRow}>
              <span className={styles.priceValue}>{formatVnd(product.priceVnd)}</span>
              {product.isSamplePrice ? <Badge tone="warning">Giá tạm</Badge> : null}
            </div>
            <div className={styles.priceActionRow}>
              {product.isSamplePrice ? (
                <>
                  <button
                    type="button"
                    className={styles.inlineApproveBtn}
                    disabled={isBusyRow}
                    onClick={() => onApproveSamplePrice(product)}
                  >
                    {isBusyRow ? 'Đang chốt...' : '✓ Chốt giá này'}
                  </button>
                  <span style={{ color: 'var(--admin-ink-subtle)' }}>·</span>
                  <button
                    type="button"
                    className={styles.inlineLinkBtn}
                    disabled={isBusyRow}
                    onClick={() => onStartInlinePrice(product)}
                  >
                    Đổi giá
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={styles.inlineLinkBtn}
                  disabled={isBusyRow}
                  onClick={() => onStartInlinePrice(product)}
                >
                  Sửa giá nhanh
                </button>
              )}
            </div>
          </div>
        )}
      </td>

      {/* Col 3: Stock Meter Bar */}
      <td>
        <div className={styles.stockMeterWrap}>
          <div className={styles.stockMeterTop}>
            <span className={qtyClass}>
              {formatNumberVi(qty)} {product.type === 'Combo' ? 'bộ' : 'cái'}
            </span>
            <span className={styles.stockHint}>
              {product.type === 'Combo'
                ? qty <= 0
                  ? 'Hết đồ ghép'
                  : 'Tự tính'
                : stockLevel === 'OutOfStock'
                  ? 'Hết'
                  : stockLevel === 'LowStock'
                    ? 'Sắp hết'
                    : 'Đủ'}
            </span>
          </div>
          <div className={styles.stockTrack} aria-hidden="true">
            <div className={fillClass} style={{ width: `${meterPct}%` }} />
          </div>
        </div>
      </td>

      {/* Col 4: Single Unified Storefront Status */}
      <td>
        <div className={styles.statusCell}>
          <Badge tone={webStatus.tone} withDot>
            {webStatus.label}
          </Badge>
          <span className={styles.statusSub}>{webStatus.sub}</span>
        </div>
      </td>

      {/* Col 5: Actions */}
      <td>
        <div className={styles.rowActions}>
          {product.type !== 'Combo' && stockLevel !== 'InStock' ? (
            <Link
              to={`/kho-hang?filter=${stockLevel === 'OutOfStock' ? 'OutOfStock' : 'LowStock'}`}
            >
              <Button variant="secondary" size="sm" leftIcon={<PlusIcon size={13} />}>
                Nhập kho
              </Button>
            </Link>
          ) : null}
          {product.type === 'Combo' ? (
            <Link to="/combo">
              <Button variant="secondary" size="sm" leftIcon={<ComboIcon size={14} />}>
                Mở ở Gói Combo
              </Button>
            </Link>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<EditIcon size={14} />}
              onFocus={handlePrefetch}
              onClick={() => onEdit(product)}
            >
              Chỉnh sửa
            </Button>
          )}
        </div>
      </td>
    </tr>
  );
});

export function ProductsPage() {
  const { status: authStatus } = useAdminAuth();
  const isPreviewAuth = authStatus === 'preview';
  const [searchParams, setSearchParams] = useSearchParams();
  const initialParsed = useMemo(
    () => resolveInitialFilters(searchParams.get('filter')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const productsKey = adminQueryKeys.productsList();
  const initialCache = getCachedQuery<AdminProductListResponse>(productsKey);

  const [typeFilter, setTypeFilter] = useState<TypeFilterKey>(initialParsed.type);
  const [statusFilter, setStatusFilter] = useState<StatusFilterKey>(initialParsed.status);
  const [showCombos, setShowCombos] = useState<boolean>(initialParsed.showCombos);
  const [searchInput, setSearchInput] = useState('');
  const deferredSearch = useDeferredValue(searchInput);

  const [products, setProducts] = useState<AdminProductSummaryDto[]>(() => {
    if (initialCache) return initialCache.data.items;
    return isPreviewAuth ? PREVIEW_PRODUCTS : [];
  });
  const [hasLoaded, setHasLoaded] = useState<boolean>(Boolean(initialCache) || isPreviewAuth);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isUsingPreview, setIsUsingPreview] = useState<boolean>(!initialCache && isPreviewAuth);
  const [apiNotice, setApiNotice] = useState<string | null>(() =>
    !initialCache && isPreviewAuth
      ? 'Đang hiển thị dữ liệu mẫu để xem trước giao diện. Hãy đăng nhập quản trị để lưu thay đổi thật.'
      : null,
  );
  const [actionFeedback, setActionFeedback] = useState<{
    tone: 'success' | 'warning' | 'danger';
    title: string;
    detail: string;
  } | null>(null);

  // Inline price quick-edit state
  const [inlinePriceId, setInlinePriceId] = useState<string | null>(null);
  const [inlinePriceValue, setInlinePriceValue] = useState<string>('');
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [isBulkApproving, setIsBulkApproving] = useState<boolean>(false);

  // Full 2-column Editor Modal state
  const [drawerState, setDrawerState] = useState<
    | { open: false }
    | { open: true; editingProduct: AdminProductSummaryDto | null }
  >({ open: false });

  const abortRef = useRef<AbortController | null>(null);

  const loadProducts = useCallback(
    async (options?: { force?: boolean }) => {
      const force = options?.force ?? false;

      if (!force && isPreviewAuth) {
        setProducts(PREVIEW_PRODUCTS);
        setHasLoaded(true);
        setIsRefreshing(false);
        setIsUsingPreview(true);
        setApiNotice(
          'Đang hiển thị dữ liệu mẫu để xem trước giao diện. Hãy đăng nhập quản trị để lưu thay đổi thật.',
        );
        return;
      }

      const cached = getCachedQuery<AdminProductListResponse>(productsKey);
      if (!force && cached?.isFresh) {
        setProducts(cached.data.items);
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
          productsKey,
          (signal) => adminApi.listProducts(undefined, { signal }),
          { force, signal: controller.signal },
        );

        if (controller.signal.aborted) return;

        setProducts(response.items);
        setHasLoaded(true);
        setIsUsingPreview(false);
        setApiNotice(null);
      } catch (error: unknown) {
        if (isAbortError(error) || controller.signal.aborted) {
          return;
        }

        setProducts(PREVIEW_PRODUCTS);
        setHasLoaded(true);
        setIsUsingPreview(true);
        if (error instanceof ApiError) {
          setApiNotice(
            `Chưa kết nối được hệ thống quản trị (HTTP ${error.status || 'OFFLINE'}). Đang hiển thị danh mục mẫu để xem trước.`,
          );
        } else {
          setApiNotice('Đang hiển thị dữ liệu mẫu do chưa kết nối được hệ thống.');
        }
      } finally {
        if (abortRef.current === controller) {
          setIsRefreshing(false);
        }
      }
    },
    [isPreviewAuth, productsKey],
  );

  useEffect(() => {
    void loadProducts();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadProducts]);

  // Separate retail items (SingleBag, Pump, Accessory) from Combos by default
  const combosCount = useMemo(
    () => products.filter((p) => p.type === 'Combo').length,
    [products],
  );

  const retailProducts = useMemo(
    () => products.filter((p) => p.type !== 'Combo'),
    [products],
  );

  const visibleBaseList = useMemo(
    () => (showCombos ? products : retailProducts),
    [products, retailProducts, showCombos],
  );

  const metrics = useMemo(() => {
    let singleBag = 0;
    let pump = 0;
    let accessory = 0;
    let pendingPrice = 0;
    let samplePrice = 0;
    let lowOrOut = 0;
    let available = 0;

    for (const p of visibleBaseList) {
      if (p.type === 'SingleBag') singleBag += 1;
      else if (p.type === 'Pump') pump += 1;
      else if (p.type === 'Accessory') accessory += 1;

      const isPending = p.priceVnd === null || p.saleStatus === 'PendingPrice';
      if (isPending) pendingPrice += 1;
      if (p.priceVnd !== null && p.isSamplePrice) samplePrice += 1;
      if (getStockLevel(p) !== 'InStock') lowOrOut += 1;
      if (getUnifiedWebStatus(p).tone === 'success') available += 1;
    }

    return {
      total: visibleBaseList.length,
      singleBag,
      pump,
      accessory,
      pendingPrice,
      samplePrice,
      needsPrice: pendingPrice + samplePrice,
      lowOrOut,
      available,
    };
  }, [visibleBaseList]);

  const filteredProducts = useMemo(() => {
    const keyword = deferredSearch.trim().toLowerCase();
    return visibleBaseList
      .filter((p) => {
        if (typeFilter !== 'All' && p.type !== typeFilter) return false;
        if (statusFilter === 'NeedsPrice' && !(p.priceVnd === null || p.isSamplePrice)) {
          return false;
        }
        if (
          statusFilter === 'PendingPrice' &&
          p.priceVnd !== null &&
          p.saleStatus !== 'PendingPrice'
        ) {
          return false;
        }
        if (statusFilter === 'SamplePrice' && !(p.priceVnd !== null && p.isSamplePrice)) {
          return false;
        }
        if (statusFilter === 'LowOrOut' && getStockLevel(p) === 'InStock') {
          return false;
        }
        if (statusFilter === 'Available' && getUnifiedWebStatus(p).tone !== 'success') {
          return false;
        }

        if (keyword) {
          const hay = [p.sku, p.name, p.slug, p.dimensionsLabel ?? '']
            .join(' ')
            .toLowerCase();
          if (!hay.includes(keyword)) return false;
        }
        return true;
      })
      .sort((a, b) => a.displayOrder - b.displayOrder);
  }, [visibleBaseList, typeFilter, statusFilter, deferredSearch]);

  const syncUrlFilter = useCallback(
    (nextType: TypeFilterKey, nextStatus: StatusFilterKey) => {
      if (nextStatus !== 'All') {
        setSearchParams({ filter: nextStatus }, { replace: true });
      } else if (nextType !== 'All') {
        setSearchParams({ filter: nextType }, { replace: true });
      } else {
        setSearchParams({}, { replace: true });
      }
    },
    [setSearchParams],
  );

  const handleSelectType = useCallback(
    (nextType: TypeFilterKey) => {
      setTypeFilter(nextType);
      syncUrlFilter(nextType, statusFilter);
    },
    [statusFilter, syncUrlFilter],
  );

  const handleSelectStatus = useCallback(
    (nextStatus: StatusFilterKey) => {
      setStatusFilter((prev) => {
        const resolved = prev === nextStatus && nextStatus !== 'All' ? 'All' : nextStatus;
        syncUrlFilter(typeFilter, resolved);
        return resolved;
      });
    },
    [syncUrlFilter, typeFilter],
  );

  const clearFilters = useCallback(() => {
    setTypeFilter('All');
    setStatusFilter('All');
    setSearchInput('');
    setSearchParams({}, { replace: true });
  }, [setSearchParams]);

  // Safe helper to update price/approval while preserving ALL existing detail fields
  const updateProductPriceSafe = useCallback(
    async (
      product: AdminProductSummaryDto,
      patch: { priceVnd: number; isSamplePrice: boolean },
    ): Promise<AdminProductSummaryDto> => {
      const nextStatus =
        product.saleStatus === 'PendingPrice' && (product.stockQuantity ?? 0) > 0
          ? 'Available'
          : product.saleStatus;

      if (isUsingPreview) {
        return {
          ...product,
          priceVnd: patch.priceVnd,
          isSamplePrice: patch.isSamplePrice,
          saleStatus: nextStatus,
          isPurchasable: nextStatus === 'Available' && (product.stockQuantity ?? 0) > 0,
          updatedAtUtc: new Date().toISOString(),
        };
      }

      const detailKey = adminQueryKeys.productDetail(product.id);
      const detail: AdminProductDetailDto = await fetchCachedQuery(
        detailKey,
        (signal) => adminApi.getProductById(product.id, { signal }),
        { staleMs: 30_000 },
      );

      const payload: UpsertAdminProductRequest = {
        sku: detail.sku,
        slug: detail.slug,
        name: detail.name,
        type: detail.type,
        usageNeeds: detail.usageNeeds ?? [],
        dimensionsLabel: detail.dimensionsLabel,
        shortDescription: detail.shortDescription,
        description: detail.description,
        usageGuide: detail.usageGuide,
        warrantyInfo: detail.warrantyInfo,
        priceVnd: patch.priceVnd,
        isSamplePrice: patch.isSamplePrice,
        saleStatus: nextStatus,
        displayOrder: detail.displayOrder,
        comboComponents:
          detail.type === 'Combo'
            ? (detail.comboComponents ?? []).map((c) => ({
                componentSku: c.sku,
                quantity: c.quantity,
              }))
            : undefined,
        stockQuantity: detail.type === 'Combo' ? undefined : (detail.stockQuantity ?? 0),
        lowStockThreshold: detail.lowStockThreshold ?? 10,
        suitableItems: detail.suitableItems,
        detailTabs: detail.detailTabs,
      };

      const saved = await adminApi.updateProduct(product.id, payload);
      invalidateQueryKey(detailKey);
      invalidateQueryPrefix('inventory:');
      invalidateQueryPrefix('dashboard:');
      return saved;
    },
    [isUsingPreview],
  );

  const applySavedToState = useCallback(
    (saved: AdminProductSummaryDto, isEdit: boolean) => {
      setProducts((prev) => {
        const exists = prev.some((item) => item.id === saved.id);
        const next =
          isEdit || exists
            ? prev.map((item) => (item.id === saved.id ? saved : item))
            : [saved, ...prev];

        setCachedQuery<AdminProductListResponse>(productsKey, {
          items: next,
          totalCount: next.length,
        });
        return next;
      });
    },
    [productsKey],
  );

  const handleStartInlinePrice = useCallback((product: AdminProductSummaryDto) => {
    setActionFeedback(null);
    setInlinePriceId(product.id);
    setInlinePriceValue(product.priceVnd !== null ? String(product.priceVnd) : '');
  }, []);

  const handleCancelInlinePrice = useCallback(() => {
    setInlinePriceId(null);
    setInlinePriceValue('');
  }, []);

  const handleSaveInlinePrice = useCallback(
    async (product: AdminProductSummaryDto) => {
      const parsed = Number(inlinePriceValue.trim());
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setActionFeedback({
          tone: 'danger',
          title: 'Giá bán chưa hợp lệ',
          detail: 'Vui lòng nhập số tiền lớn hơn 0 (VD: 55000).',
        });
        return;
      }

      setBusyProductId(product.id);
      setActionFeedback(null);
      try {
        const saved = await updateProductPriceSafe(product, {
          priceVnd: Math.round(parsed),
          isSamplePrice: false,
        });
        applySavedToState(saved, true);
        setInlinePriceId(null);
        setInlinePriceValue('');
        setActionFeedback({
          tone: 'success',
          title: `Đã chốt giá bán cho ${saved.name}`,
          detail: `Giá chính thức: ${formatVnd(saved.priceVnd ?? parsed)}${
            saved.isPurchasable ? ' — Đã tự động mở bán trên cửa hàng.' : '.'
          }`,
        });
      } catch (error: unknown) {
        setActionFeedback({
          tone: 'danger',
          title: 'Không thể lưu giá nhanh',
          detail:
            error instanceof ApiError
              ? error.message
              : 'Đã xảy ra lỗi khi gửi cập nhật giá bán.',
        });
      } finally {
        setBusyProductId(null);
      }
    },
    [applySavedToState, inlinePriceValue, updateProductPriceSafe],
  );

  const handleApproveSamplePrice = useCallback(
    async (product: AdminProductSummaryDto) => {
      if (product.priceVnd === null) return;
      setBusyProductId(product.id);
      setActionFeedback(null);
      try {
        const saved = await updateProductPriceSafe(product, {
          priceVnd: product.priceVnd,
          isSamplePrice: false,
        });
        applySavedToState(saved, true);
        setActionFeedback({
          tone: 'success',
          title: `Đã chốt giá chính thức: ${saved.name}`,
          detail: `Mức giá ${formatVnd(saved.priceVnd ?? product.priceVnd)} đã chuyển từ Giá tạm sang Giá chính thức.`,
        });
      } catch (error: unknown) {
        setActionFeedback({
          tone: 'danger',
          title: 'Không thể chốt giá',
          detail:
            error instanceof ApiError ? error.message : 'Lỗi khi cập nhật trạng thái giá bán.',
        });
      } finally {
        setBusyProductId(null);
      }
    },
    [applySavedToState, updateProductPriceSafe],
  );

  const handleApproveAllSamplePrices = useCallback(async () => {
    const targets = visibleBaseList.filter((p) => p.priceVnd !== null && p.isSamplePrice);
    if (targets.length === 0) return;

    setIsBulkApproving(true);
    setActionFeedback(null);
    let updatedCount = 0;
    try {
      for (const product of targets) {
        if (product.priceVnd === null) continue;
        const saved = await updateProductPriceSafe(product, {
          priceVnd: product.priceVnd,
          isSamplePrice: false,
        });
        applySavedToState(saved, true);
        updatedCount += 1;
      }
      setActionFeedback({
        tone: 'success',
        title: `Đã chốt nhanh ${updatedCount} sản phẩm giá tạm`,
        detail: 'Tất cả sản phẩm đã có giá nay mang trạng thái Giá bán chính thức.',
      });
    } catch (error: unknown) {
      setActionFeedback({
        tone: 'danger',
        title: `Đã chốt ${updatedCount}/${targets.length} sản phẩm`,
        detail: error instanceof ApiError ? error.message : 'Có lỗi xảy ra khi duyệt hàng loạt.',
      });
    } finally {
      setIsBulkApproving(false);
    }
  }, [applySavedToState, updateProductPriceSafe, visibleBaseList]);

  const openCreateDrawer = useCallback(() => {
    setDrawerState({ open: true, editingProduct: null });
  }, []);

  const openEditDrawer = useCallback((product: AdminProductSummaryDto) => {
    setDrawerState({ open: true, editingProduct: product });
  }, []);

  const closeDrawer = useCallback(() => {
    setDrawerState({ open: false });
  }, []);

  const handleProductImagesChanged = useCallback(
    (productId: string, primaryImageUrl: string | null) => {
      setProducts((prev) => {
        const next = prev.map((item) =>
          item.id === productId ? { ...item, primaryImageUrl } : item,
        );
        setCachedQuery<AdminProductListResponse>(productsKey, {
          items: next,
          totalCount: next.length,
        });
        return next;
      });
    },
    [productsKey],
  );

  const handleProductDeleted = useCallback(
    (productId: string) => {
      setProducts((prev) => {
        const next = prev.filter((item) => item.id !== productId);
        setCachedQuery<AdminProductListResponse>(productsKey, {
          items: next,
          totalCount: next.length,
        });
        return next;
      });
      setDrawerState({ open: false });
    },
    [productsKey],
  );

  const typeTabItems = useMemo(
    () => [
      { key: 'All' as TypeFilterKey, label: showCombos ? 'Tất cả' : 'Tất cả hàng lẻ', count: metrics.total },
      { key: 'SingleBag' as TypeFilterKey, label: 'Túi lẻ', count: metrics.singleBag },
      { key: 'Pump' as TypeFilterKey, label: 'Bơm hút', count: metrics.pump },
      { key: 'Accessory' as TypeFilterKey, label: 'Phụ kiện', count: metrics.accessory },
    ],
    [metrics.accessory, metrics.pump, metrics.singleBag, metrics.total, showCombos],
  );

  const hasActiveFilter =
    typeFilter !== 'All' || statusFilter !== 'All' || Boolean(searchInput.trim());
  const isInitialLoading = !hasLoaded;

  return (
    <div className={styles.stack}>
      <PageHeader
        eyebrow="Hàng hóa & Kho · Tâm An"
        title="Sản phẩm lẻ & Giá"
        badge={
          <Badge tone={isUsingPreview ? 'warning' : 'success'} withDot>
            {isUsingPreview ? 'Dữ liệu xem trước' : `${retailProducts.length} sản phẩm lẻ`}
          </Badge>
        }
        subtitle="Quản lý túi lẻ, bơm hút, phụ kiện và chốt giá bán trực tiếp ngay trên bảng. Gói Combo được quản lý riêng cho gọn."
        actions={
          <>
            <Button
              variant="secondary"
              size="md"
              leftIcon={<RefreshIcon size={15} />}
              onClick={() => void loadProducts({ force: true })}
              isLoading={isRefreshing}
            >
              Tải lại
            </Button>
            <Link to="/combo">
              <Button
                variant="secondary"
                size="md"
                leftIcon={<ComboIcon size={15} />}
                rightIcon={<ChevronRightIcon size={14} />}
              >
                Quản lý {combosCount} Gói Combo
              </Button>
            </Link>
            <Button
              variant="primary"
              size="md"
              leftIcon={<PlusIcon size={16} />}
              onClick={openCreateDrawer}
            >
              Thêm sản phẩm lẻ
            </Button>
          </>
        }
      />

      {apiNotice && (
        <Alert
          tone="info"
          title="Đang ở chế độ xem trước"
          description={apiNotice}
          action={
            <Link to="/dang-nhap">
              <Button variant="secondary" size="sm">
                Đăng nhập quản trị
              </Button>
            </Link>
          }
        />
      )}

      {actionFeedback && (
        <Alert
          tone={actionFeedback.tone}
          title={actionFeedback.title}
          description={actionFeedback.detail}
        />
      )}

      {/* Smart Action Banner when prices need attention */}
      {hasLoaded && (metrics.pendingPrice > 0 || metrics.samplePrice > 0) && (
        <div className={styles.attentionBanner} role="region" aria-label="Nhắc việc xử lý giá bán">
          <div className={styles.attentionLeft}>
            <span className={styles.attentionIcon}>
              <AlertIcon size={18} />
            </span>
            <div className={styles.attentionText}>
              <strong>Cần xử lý giá bán: </strong>
              {metrics.pendingPrice > 0 ? (
                <>
                  <strong>{metrics.pendingPrice} món chưa có giá</strong> (đang tự động khóa nút mua
                  trên cửa hàng)
                </>
              ) : null}
              {metrics.pendingPrice > 0 && metrics.samplePrice > 0 ? ' · ' : null}
              {metrics.samplePrice > 0 ? (
                <>
                  <strong>{metrics.samplePrice} món đang dùng giá tạm</strong> chờ chốt chính thức.
                </>
              ) : null}
            </div>
          </div>

          <div className={styles.attentionActions}>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleSelectStatus('NeedsPrice')}
            >
              Lọc xem ngay
            </Button>
            {metrics.samplePrice > 0 && (
              <Button
                variant="primary"
                size="sm"
                leftIcon={<CheckCircleIcon size={14} />}
                isLoading={isBulkApproving}
                onClick={() => void handleApproveAllSamplePrices()}
              >
                Chốt nhanh {metrics.samplePrice} giá tạm
              </Button>
            )}
          </div>
        </div>
      )}

      {/* 3 Clickable Single-Concept KPI Cards */}
      <section className={styles.summaryStrip} aria-label="Tóm tắt tình trạng sản phẩm lẻ">
        <StatCard
          label="Đang mở bán trên web"
          value={hasLoaded ? `${metrics.available} / ${metrics.total}` : '—'}
          caption="Đã có giá bán & còn hàng cho khách đặt mua"
          tone="success"
          icon={<CatalogIcon size={16} />}
          active={statusFilter === 'Available'}
          onClick={() => handleSelectStatus('Available')}
        />
        <StatCard
          label="Cần nhập / chốt giá"
          value={hasLoaded ? metrics.needsPrice : '—'}
          caption={`${metrics.pendingPrice} chưa có giá · ${metrics.samplePrice} đang dùng giá tạm`}
          tone={metrics.needsPrice > 0 ? 'warning' : 'success'}
          icon={<AlertIcon size={16} />}
          active={statusFilter === 'NeedsPrice'}
          onClick={() => handleSelectStatus('NeedsPrice')}
        />
        <StatCard
          label="Sắp hết / Hết hàng"
          value={hasLoaded ? metrics.lowOrOut : '—'}
          caption="Ảnh hưởng trực tiếp tới số bộ Gói Combo ghép được"
          tone={metrics.lowOrOut > 0 ? 'danger' : 'success'}
          icon={<WarehouseIcon size={16} />}
          active={statusFilter === 'LowOrOut'}
          onClick={() => handleSelectStatus('LowOrOut')}
        />
      </section>

      {/* 2-Axis Clean Filter Toolbar */}
      <section className={styles.filterCard} aria-label="Bộ lọc sản phẩm lẻ">
        <div className={styles.filterTopRow}>
          <div className={styles.axisGroup}>
            <span className={styles.axisLabel}>Loại hàng:</span>
            <FilterTabs
              items={typeTabItems}
              activeKey={typeFilter}
              onChange={handleSelectType}
              ariaLabel="Lọc theo loại sản phẩm"
            />
          </div>

          <div className={styles.searchWrap}>
            <SearchIcon size={16} className={styles.searchIcon} />
            <input
              type="search"
              aria-label="Tìm theo tên sản phẩm, kích thước hoặc mã SKU"
              className={`admin-input ${styles.searchInput}`}
              placeholder="Tìm tên sản phẩm, kích thước, SKU..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
        </div>

        <div className={styles.statusRow}>
          <div className={styles.statusPills} role="group" aria-label="Lọc theo tình trạng">
            <span className={styles.axisLabel}>Tình trạng:</span>
            {(
              [
                { key: 'All', label: 'Tất cả', count: metrics.total },
                { key: 'PendingPrice', label: 'Chưa có giá', count: metrics.pendingPrice },
                { key: 'SamplePrice', label: 'Giá tạm', count: metrics.samplePrice },
                { key: 'LowOrOut', label: 'Sắp hết / Hết hàng', count: metrics.lowOrOut },
                { key: 'Available', label: 'Đang mở bán', count: metrics.available },
              ] as Array<{ key: StatusFilterKey; label: string; count: number }>
            ).map((pill) => (
              <button
                key={pill.key}
                type="button"
                className={`${styles.statusPill} ${
                  statusFilter === pill.key ? styles.statusPillActive : ''
                }`}
                onClick={() => {
                  setStatusFilter(pill.key);
                  syncUrlFilter(typeFilter, pill.key);
                }}
              >
                <span>{pill.label}</span>
                <span className={styles.statusPillCount}>({pill.count})</span>
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <label className={styles.toggleComboBtn}>
              <input
                type="checkbox"
                checked={showCombos}
                onChange={(e) => setShowCombos(e.target.checked)}
              />
              <span>Hiện thêm {combosCount} Gói Combo</span>
            </label>

            {hasActiveFilter && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                Xóa bộ lọc
              </Button>
            )}
          </div>
        </div>
      </section>

      {/* Clean 5-Column Catalog Table */}
      <DataTableShell
        columns={CATALOG_COLUMNS}
        isLoading={isInitialLoading}
        isRefreshing={isRefreshing}
        isEmpty={filteredProducts.length === 0}
        emptyTitle="Không có sản phẩm nào khớp bộ lọc hiện tại"
        emptyDescription="Thử chọn lại 'Tất cả' hoặc xóa từ khóa tìm kiếm."
        emptyAction={
          hasActiveFilter ? (
            <Button variant="secondary" size="sm" onClick={clearFilters}>
              Xem tất cả sản phẩm
            </Button>
          ) : undefined
        }
        minWidth={780}
        transitionKey={`${typeFilter}-${statusFilter}-${showCombos}`}
        footer={
          <>
            <span>
              Đang hiển thị <strong className="mono">{filteredProducts.length}</strong> /{' '}
              <strong className="mono">{visibleBaseList.length}</strong>{' '}
              {showCombos ? 'sản phẩm & combo' : 'sản phẩm lẻ'}
            </span>
            <span style={{ fontSize: '0.78rem', color: 'var(--admin-ink-subtle)' }}>
              Mọi thay đổi giá &amp; trạng thái bán sẽ tự động đồng bộ lên trang chủ bán lẻ
            </span>
          </>
        }
      >
        {filteredProducts.map((product) => (
          <ProductTableRow
            key={product.id}
            product={product}
            canPrefetch={!isUsingPreview}
            isInlineEditing={inlinePriceId === product.id}
            inlinePriceValue={inlinePriceValue}
            isBusyRow={busyProductId === product.id}
            onStartInlinePrice={handleStartInlinePrice}
            onChangeInlinePrice={setInlinePriceValue}
            onSaveInlinePrice={(p) => void handleSaveInlinePrice(p)}
            onCancelInlinePrice={handleCancelInlinePrice}
            onApproveSamplePrice={(p) => void handleApproveSamplePrice(p)}
            onEdit={openEditDrawer}
          />
        ))}
      </DataTableShell>

      {/* Wide 2-Column Full-Field Product Editor Modal */}
      {drawerState.open && (
        <ProductEditorDrawer
          key={drawerState.editingProduct?.id ?? '__create__'}
          editingProduct={drawerState.editingProduct}
          allProducts={products}
          isUsingPreview={isUsingPreview}
          onClose={closeDrawer}
          onSaved={applySavedToState}
          onImagesChanged={handleProductImagesChanged}
          onDeleted={handleProductDeleted}
        />
      )}
    </div>
  );
}
