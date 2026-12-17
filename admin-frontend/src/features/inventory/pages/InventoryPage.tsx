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
  isAbortError,
} from '@/shared/api';
import {
  Alert,
  AlertIcon,
  Badge,
  Button,
  CheckCircleIcon,
  ClockIcon,
  ComboIcon,
  DataTableShell,
  EditIcon,
  FilterTabs,
  InfoIcon,
  PageHeader,
  Panel,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  StatCard,
  WarehouseIcon,
} from '@/shared/components';
import { useAdminAuth } from '@/features/auth/store/AdminAuthContext';
import type {
  AdminComboComponentStockDto,
  AdminComboInventoryItemDto,
  AdminInventoryItemDto,
  AdminInventoryListResponse,
  AdminInventoryMovementDto,
  AdminInventoryMovementListResponse,
  AdminInventoryReceiptResponse,
  InventoryMovementType,
  ProductType,
} from '@/shared/types';
import {
  formatDateTimeVi,
  formatMovementActorLabel,
  formatNumberVi,
  formatVnd,
  INVENTORY_MOVEMENT_TYPE_META,
  PRODUCT_TYPE_META,
  STOCK_STATE_META,
  type BadgeTone,
} from '@/shared/utils';
import { PREVIEW_PRODUCTS } from '@/features/products/data/previewProducts';
import { StockAdjustDrawer, type AdjustMode } from '../components/StockAdjustDrawer';
import { StockReceiptDrawer } from '../components/StockReceiptDrawer';
import styles from './InventoryPage.module.css';

type InventoryTabView = 'stock' | 'combos' | 'movements';
type StockFilterKey = 'All' | 'NeedsRestock' | 'OutOfStock' | 'LowStock' | 'InStock';
type TypeFilterKey = 'All' | Exclude<ProductType, 'Combo'>;
type ComboFilterKey = 'All' | 'OutOfStock' | 'LowStock' | 'InStock';
type MovementFilterKey = 'All' | InventoryMovementType;

const PHYSICAL_COLUMNS = [
  { key: 'name', label: 'Sản phẩm trong kho' },
  { key: 'stock', label: 'Mức tồn hiện tại' },
  { key: 'threshold', label: 'Báo sắp hết khi' },
  { key: 'webStatus', label: 'Trạng thái trên web' },
  { key: 'actions', label: 'Nhập / Kiểm kho', align: 'right' as const },
];

const MOVEMENT_COLUMNS = [
  { key: 'time', label: 'Thời gian' },
  { key: 'product', label: 'Sản phẩm' },
  { key: 'type', label: 'Hoạt động' },
  { key: 'delta', label: 'Thay đổi', align: 'right' as const },
  { key: 'beforeAfter', label: 'Tồn trước → sau', align: 'right' as const },
  { key: 'note', label: 'Lý do & Chứng từ' },
];

const MOVEMENT_FILTER_CHIPS: Array<{ key: MovementFilterKey; label: string }> = [
  { key: 'All', label: 'Tất cả' },
  { key: 'Import', label: 'Nhập kho' },
  { key: 'OrderDeduction', label: 'Trừ đơn bán' },
  { key: 'Adjustment', label: 'Kiểm kê' },
  { key: 'Export', label: 'Xuất kho' },
  { key: 'OrderCancellationRestore', label: 'Hoàn hủy đơn' },
];

const STOCK_PRIORITY: Record<AdminInventoryItemDto['stockState'], number> = {
  OutOfStock: 0,
  LowStock: 1,
  InStock: 2,
};

function getWebStatusForItem(item: AdminInventoryItemDto): { label: string; tone: BadgeTone } {
  if (item.saleStatus === 'Discontinued') {
    return { label: 'Đang ẩn (Ngừng bán)', tone: 'neutral' };
  }
  if (item.priceVnd === null || item.saleStatus === 'PendingPrice') {
    return { label: 'Khóa mua · Chưa có giá', tone: 'warning' };
  }
  if (item.stockQuantity <= 0 || item.saleStatus === 'OutOfStock') {
    return { label: 'Khóa mua · Hết hàng', tone: 'danger' };
  }
  return item.isPurchasable
    ? { label: 'Đang mở bán', tone: 'success' }
    : { label: 'Đang khóa mua', tone: 'neutral' };
}

function getShortComponentName(
  name: string,
  type: ProductType,
  dimensionsLabel: string | null,
): string {
  if (type === 'SingleBag' && dimensionsLabel) return `Túi ${dimensionsLabel}`;
  return name.replace(/\s*hút chân không/i, '');
}

function recalculatePreviewInventory(
  physicalItems: AdminInventoryItemDto[],
): AdminInventoryListResponse {
  const bySku = new Map<string, AdminInventoryItemDto>();
  for (const item of physicalItems) {
    bySku.set(item.sku.toUpperCase(), item);
  }

  const combos: AdminComboInventoryItemDto[] = PREVIEW_PRODUCTS.filter(
    (p) => p.type === 'Combo',
  ).map((p) => {
    const rawComponents = p.comboComponents ?? [];
    let minSets = Number.POSITIVE_INFINITY;
    let limiting: AdminInventoryItemDto | null = null;

    const compDtos: AdminComboComponentStockDto[] = rawComponents.map((c) => {
      const matched = bySku.get(c.sku.toUpperCase());
      const stockQty = matched?.stockQuantity ?? 0;
      const maxCombos = c.quantity > 0 ? Math.floor(stockQty / c.quantity) : 0;
      if (maxCombos < minSets) {
        minSets = maxCombos;
        limiting = matched ?? null;
      }
      return {
        componentProductId: matched?.productId ?? null,
        componentSku: c.sku,
        componentName: matched?.name ?? c.name,
        componentSlug: matched?.slug ?? c.slug,
        componentType: matched?.type ?? c.type,
        dimensionsLabel: matched?.dimensionsLabel ?? c.dimensionsLabel,
        requiredPerCombo: c.quantity,
        componentStockQuantity: stockQty,
        maxCombosFromComponent: maxCombos,
        isBottleneck: false,
      };
    });

    const availableStock = Number.isFinite(minSets) ? minSets : 0;
    const finalComps = compDtos.map((c) => ({
      ...c,
      isBottleneck: c.maxCombosFromComponent === availableStock,
    }));

    const threshold = p.lowStockThreshold ?? 5;
    const stockState =
      availableStock <= 0 ? 'OutOfStock' : availableStock <= threshold ? 'LowStock' : 'InStock';
    const limitItem = limiting as AdminInventoryItemDto | null;

    return {
      productId: p.id,
      sku: p.sku,
      slug: p.slug,
      name: p.name,
      dimensionsLabel: p.dimensionsLabel,
      priceVnd: p.priceVnd,
      saleStatus: p.saleStatus,
      isPurchasable: p.saleStatus === 'Available' && (p.priceVnd ?? 0) > 0 && availableStock > 0,
      availableStock,
      lowStockThreshold: threshold,
      stockState,
      limitingComponentSku: limitItem?.sku ?? null,
      limitingComponentName: limitItem?.name ?? null,
      limitingComponentProductId: limitItem?.productId ?? null,
      primaryImageUrl: p.primaryImageUrl ?? null,
      components: finalComps,
      updatedAtUtc: p.updatedAtUtc,
    };
  });

  let totalUnitsInStock = 0;
  let estimatedStockValueVnd = 0;
  let inStockSkusCount = 0;
  let lowStockSkusCount = 0;
  let outOfStockSkusCount = 0;

  for (const item of physicalItems) {
    totalUnitsInStock += item.stockQuantity;
    if (item.priceVnd && item.priceVnd > 0) {
      estimatedStockValueVnd += item.priceVnd * item.stockQuantity;
    }
    if (item.stockState === 'InStock') inStockSkusCount += 1;
    else if (item.stockState === 'LowStock') lowStockSkusCount += 1;
    else outOfStockSkusCount += 1;
  }

  return {
    summary: {
      totalSkus: physicalItems.length,
      totalUnitsInStock,
      inStockSkusCount,
      lowStockSkusCount,
      outOfStockSkusCount,
      estimatedStockValueVnd,
      totalCombosCount: combos.length,
      availableCombosCount: combos.filter((c) => c.availableStock > 0).length,
      outOfStockCombosCount: combos.filter((c) => c.availableStock <= 0).length,
    },
    items: physicalItems,
    totalCount: physicalItems.length,
    combos,
  };
}

function buildPreviewInventoryResponse(): AdminInventoryListResponse {
  const physicalItems: AdminInventoryItemDto[] = PREVIEW_PRODUCTS.filter(
    (p) => p.type !== 'Combo',
  ).map((p) => {
    const qty = p.stockQuantity ?? 50;
    const threshold = p.lowStockThreshold ?? 15;
    const stockState = qty <= 0 ? 'OutOfStock' : qty <= threshold ? 'LowStock' : 'InStock';
    return {
      productId: p.id,
      sku: p.sku,
      slug: p.slug,
      name: p.name,
      type: p.type,
      dimensionsLabel: p.dimensionsLabel,
      priceVnd: p.priceVnd,
      saleStatus: p.saleStatus,
      isPurchasable: p.isPurchasable && qty > 0,
      stockQuantity: qty,
      lowStockThreshold: threshold,
      stockState,
      primaryImageUrl: p.primaryImageUrl ?? null,
      updatedAtUtc: p.updatedAtUtc,
    };
  });

  return recalculatePreviewInventory(physicalItems);
}

interface InventoryTableRowProps {
  item: AdminInventoryItemDto;
  onOpenAdjust: (item: AdminInventoryItemDto, mode: AdjustMode) => void;
}

const InventoryTableRow = memo(function InventoryTableRow({
  item,
  onOpenAdjust,
}: InventoryTableRowProps) {
  const typeMeta = PRODUCT_TYPE_META[item.type];
  const stockMeta = STOCK_STATE_META[item.stockState];
  const webSt = getWebStatusForItem(item);
  const [thumbFailed, setThumbFailed] = useState(false);

  useEffect(() => {
    setThumbFailed(false);
  }, [item.primaryImageUrl]);

  const showThumb = Boolean(item.primaryImageUrl) && !thumbFailed;
  const maxBar = Math.max(item.lowStockThreshold * 4, 60);
  const meterPct = Math.min(100, Math.round((item.stockQuantity / maxBar) * 100));

  const stockNumberClass =
    item.stockState === 'OutOfStock'
      ? `${styles.stockNumber} ${styles.stockNumberZero}`
      : item.stockState === 'LowStock'
        ? `${styles.stockNumber} ${styles.stockNumberLow}`
        : styles.stockNumber;

  const fillClass =
    item.stockState === 'OutOfStock'
      ? `${styles.stockFill} ${styles.stockFillZero}`
      : item.stockState === 'LowStock'
        ? `${styles.stockFill} ${styles.stockFillLow}`
        : `${styles.stockFill} ${styles.stockFillOk}`;

  return (
    <tr>
      <td>
        <div className={styles.productRowIdentity}>
          <div className={styles.productRowThumb} aria-hidden="true">
            {showThumb && item.primaryImageUrl ? (
              <img
                src={item.primaryImageUrl}
                alt=""
                loading="lazy"
                onError={() => setThumbFailed(true)}
              />
            ) : (
              <span>Ảnh</span>
            )}
          </div>
          <div className={styles.productCell}>
            <span className={styles.productName}>{item.name}</span>
            <span className={styles.productSub}>
              {typeMeta.label}
              {item.priceVnd !== null ? ` · ${formatVnd(item.priceVnd)}` : ' · Chưa có giá'} ·{' '}
              <span className={styles.skuCode}>{item.sku}</span>
            </span>
          </div>
        </div>
      </td>

      <td>
        <div className={styles.stockMeterCell}>
          <div className={styles.stockMeterHead}>
            <span className={stockNumberClass}>{formatNumberVi(item.stockQuantity)} cái</span>
            <Badge tone={stockMeta.tone}>{stockMeta.shortLabel}</Badge>
          </div>
          <div className={styles.stockTrack} aria-hidden="true">
            <div className={fillClass} style={{ width: `${meterPct}%` }} />
          </div>
        </div>
      </td>

      <td className={styles.thresholdCell}>
        Dưới <strong className="mono">{formatNumberVi(item.lowStockThreshold)}</strong> cái
      </td>

      <td>
        <Badge tone={webSt.tone} withDot>
          {webSt.label}
        </Badge>
      </td>

      <td>
        <div className={styles.rowActions}>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<PlusIcon size={14} />}
            onClick={() => onOpenAdjust(item, 'Import')}
          >
            Nhập thêm
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<EditIcon size={14} />}
            onClick={() => onOpenAdjust(item, 'Adjustment')}
          >
            Kiểm kho
          </Button>
        </div>
      </td>
    </tr>
  );
});

const MovementTableRow = memo(function MovementTableRow({
  movement,
}: {
  movement: AdminInventoryMovementDto;
}) {
  const typeMeta = INVENTORY_MOVEMENT_TYPE_META[movement.movementType];
  const deltaClass =
    movement.quantityDelta > 0
      ? styles.deltaPositive
      : movement.quantityDelta < 0
        ? styles.deltaNegative
        : styles.deltaZero;

  return (
    <tr>
      <td className="mono" style={{ fontSize: '0.76rem', whiteSpace: 'nowrap' }}>
        {formatDateTimeVi(movement.createdAtUtc)}
      </td>
      <td>
        <div className={styles.productCell}>
          <span className={styles.productName}>{movement.productName}</span>
          <span className={styles.skuCode}>{movement.productSku}</span>
        </div>
      </td>
      <td>
        <Badge tone={typeMeta.tone}>{typeMeta.label}</Badge>
      </td>
      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
        <span className={deltaClass}>
          {movement.quantityDelta > 0
            ? `+${formatNumberVi(movement.quantityDelta)}`
            : formatNumberVi(movement.quantityDelta)}
        </span>
      </td>
      <td
        className="mono"
        style={{ textAlign: 'right', fontSize: '0.78rem', whiteSpace: 'nowrap' }}
      >
        {formatNumberVi(movement.stockBefore)} →{' '}
        <strong>{formatNumberVi(movement.stockAfter)}</strong>
      </td>
      <td>
        <div className={styles.productCell}>
          <span style={{ fontSize: '0.82rem', color: 'var(--admin-ink)' }}>
            {movement.note || 'Cập nhật tồn kho'}
          </span>
          <span className={styles.productSub}>
            {movement.referenceCode ? `${movement.referenceCode} · ` : ''}
            {formatMovementActorLabel(movement.createdBySource)}
          </span>
        </div>
      </td>
    </tr>
  );
});

function resolveTabFromParams(param: string | null): InventoryTabView {
  if (param === 'combos') return 'combos';
  if (param === 'movements') return 'movements';
  return 'stock';
}

function resolveInitialFilters(param: string | null): {
  status: StockFilterKey;
  type: TypeFilterKey;
} {
  if (param === 'SingleBag' || param === 'Pump' || param === 'Accessory') {
    return { status: 'All', type: param };
  }
  if (
    param === 'NeedsRestock' ||
    param === 'OutOfStock' ||
    param === 'LowStock' ||
    param === 'InStock'
  ) {
    return { status: param, type: 'All' };
  }
  return { status: 'All', type: 'All' };
}

export function InventoryPage() {
  const { status: authStatus } = useAdminAuth();
  const isPreviewAuth = authStatus === 'preview';
  const [searchParams, setSearchParams] = useSearchParams();

  const inventoryKey = adminQueryKeys.inventoryList();
  const initialCache = getCachedQuery<AdminInventoryListResponse>(inventoryKey);

  const initialParsed = useMemo(
    () => resolveInitialFilters(searchParams.get('filter')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [activeTab, setActiveTab] = useState<InventoryTabView>(() =>
    resolveTabFromParams(searchParams.get('tab')),
  );
  const [statusFilter, setStatusFilter] = useState<StockFilterKey>(initialParsed.status);
  const [typeFilter, setTypeFilter] = useState<TypeFilterKey>(initialParsed.type);
  const [comboFilter, setComboFilter] = useState<ComboFilterKey>('All');
  const [searchInput, setSearchInput] = useState('');
  const deferredSearch = useDeferredValue(searchInput);

  useEffect(() => {
    setActiveTab(resolveTabFromParams(searchParams.get('tab')));
    const parsed = resolveInitialFilters(searchParams.get('filter'));
    if (searchParams.get('filter')) {
      setStatusFilter(parsed.status);
      setTypeFilter(parsed.type);
    }
  }, [searchParams]);

  const [inventoryData, setInventoryData] = useState<AdminInventoryListResponse>(() => {
    if (initialCache) return initialCache.data;
    return isPreviewAuth
      ? buildPreviewInventoryResponse()
      : {
          summary: {
            totalSkus: 0,
            totalUnitsInStock: 0,
            inStockSkusCount: 0,
            lowStockSkusCount: 0,
            outOfStockSkusCount: 0,
            estimatedStockValueVnd: 0,
            totalCombosCount: 0,
            availableCombosCount: 0,
            outOfStockCombosCount: 0,
          },
          items: [],
          totalCount: 0,
          combos: [],
        };
  });
  const [hasLoaded, setHasLoaded] = useState<boolean>(Boolean(initialCache) || isPreviewAuth);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isUsingPreview, setIsUsingPreview] = useState<boolean>(!initialCache && isPreviewAuth);
  const [apiNotice, setApiNotice] = useState<string | null>(() =>
    !initialCache && isPreviewAuth
      ? 'Đang hiển thị dữ liệu kho mẫu để xem trước giao diện.'
      : null,
  );

  // Movements ledger state
  const [movementFilter, setMovementFilter] = useState<MovementFilterKey>('All');
  const [movementSearch, setMovementSearch] = useState('');
  const deferredMovementSearch = useDeferredValue(movementSearch);
  const [movementPage, setMovementPage] = useState(1);
  const [movementsData, setMovementsData] = useState<AdminInventoryMovementListResponse>({
    items: [],
    totalCount: 0,
    page: 1,
    pageSize: 25,
  });
  const [isLoadingMovements, setIsLoadingMovements] = useState(false);

  // Drawers
  const [adjustDrawer, setAdjustDrawer] = useState<
    | { open: false }
    | { open: true; item: AdminInventoryItemDto; mode: AdjustMode }
  >({ open: false });
  const [receiptDrawer, setReceiptDrawer] = useState<{ open: boolean; onlyUrgent: boolean }>({
    open: false,
    onlyUrgent: false,
  });

  const abortRef = useRef<AbortController | null>(null);
  const movementsAbortRef = useRef<AbortController | null>(null);

  const loadInventory = useCallback(
    async (options?: { force?: boolean }) => {
      const force = options?.force ?? false;

      if (!force && isPreviewAuth) {
        setInventoryData(buildPreviewInventoryResponse());
        setHasLoaded(true);
        setIsRefreshing(false);
        setIsUsingPreview(true);
        setApiNotice('Đang hiển thị dữ liệu kho mẫu để xem trước giao diện.');
        return;
      }

      const cached = getCachedQuery<AdminInventoryListResponse>(inventoryKey);
      if (!force && cached?.isFresh) {
        setInventoryData(cached.data);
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
          inventoryKey,
          (signal) => adminApi.listInventory(undefined, { signal }),
          { force, signal: controller.signal },
        );

        if (controller.signal.aborted) return;

        setInventoryData(response);
        setHasLoaded(true);
        setIsUsingPreview(false);
        setApiNotice(null);
      } catch (error: unknown) {
        if (isAbortError(error) || controller.signal.aborted) return;

        setInventoryData(buildPreviewInventoryResponse());
        setHasLoaded(true);
        setIsUsingPreview(true);
        if (error instanceof ApiError) {
          setApiNotice(
            `Chưa kết nối được hệ thống kho (HTTP ${error.status || 'OFFLINE'}). Đang hiển thị dữ liệu mẫu để xem trước.`,
          );
        } else {
          setApiNotice('Đang hiển thị dữ liệu kho mẫu để xem trước.');
        }
      } finally {
        if (abortRef.current === controller) {
          setIsRefreshing(false);
        }
      }
    },
    [inventoryKey, isPreviewAuth],
  );

  const loadMovements = useCallback(
    async (options?: { force?: boolean }) => {
      if (isPreviewAuth || isUsingPreview) {
        setMovementsData({ items: [], totalCount: 0, page: 1, pageSize: 25 });
        setIsLoadingMovements(false);
        return;
      }

      const query = {
        movementType: movementFilter === 'All' ? ('' as const) : movementFilter,
        search: deferredMovementSearch.trim() || undefined,
        page: movementPage,
        pageSize: 25,
      };
      const key = adminQueryKeys.inventoryMovements(query);

      movementsAbortRef.current?.abort();
      const controller = new AbortController();
      movementsAbortRef.current = controller;

      setIsLoadingMovements(true);
      try {
        const res = await fetchCachedQuery(
          key,
          (signal) => adminApi.listInventoryMovements(query, { signal }),
          { force: options?.force ?? false, signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        setMovementsData(res);
      } catch (error: unknown) {
        if (isAbortError(error) || controller.signal.aborted) return;
        setMovementsData({ items: [], totalCount: 0, page: movementPage, pageSize: 25 });
      } finally {
        if (movementsAbortRef.current === controller) {
          setIsLoadingMovements(false);
        }
      }
    },
    [deferredMovementSearch, isPreviewAuth, isUsingPreview, movementFilter, movementPage],
  );

  useEffect(() => {
    void loadInventory();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadInventory]);

  useEffect(() => {
    if (activeTab === 'movements') {
      void loadMovements();
    }
    return () => {
      movementsAbortRef.current?.abort();
    };
  }, [activeTab, loadMovements]);

  const physicalById = useMemo(() => {
    const map = new Map<string, AdminInventoryItemDto>();
    for (const item of inventoryData.items) {
      map.set(item.productId, item);
    }
    return map;
  }, [inventoryData.items]);

  const combosList = useMemo(() => inventoryData.combos ?? [], [inventoryData.combos]);

  const statusCounts = useMemo(() => {
    let inStock = 0;
    let lowStock = 0;
    let outOfStock = 0;

    for (const item of inventoryData.items) {
      if (item.stockState === 'InStock') inStock += 1;
      else if (item.stockState === 'LowStock') lowStock += 1;
      else outOfStock += 1;
    }

    return {
      All: inventoryData.items.length,
      NeedsRestock: lowStock + outOfStock,
      OutOfStock: outOfStock,
      LowStock: lowStock,
      InStock: inStock,
    };
  }, [inventoryData.items]);

  const comboCounts = useMemo(() => {
    let inStock = 0;
    let lowStock = 0;
    let outOfStock = 0;

    for (const combo of combosList) {
      if (combo.stockState === 'InStock') inStock += 1;
      else if (combo.stockState === 'LowStock') lowStock += 1;
      else outOfStock += 1;
    }

    return {
      All: combosList.length,
      OutOfStock: outOfStock,
      LowStock: lowStock,
      InStock: inStock,
    };
  }, [combosList]);

  // Sort urgent items (OutOfStock -> LowStock -> InStock) to the top!
  const filteredPhysicalItems = useMemo(() => {
    const keyword = deferredSearch.trim().toLowerCase();
    return inventoryData.items
      .filter((item) => {
        if (statusFilter === 'NeedsRestock' && item.stockState === 'InStock') return false;
        if (statusFilter === 'OutOfStock' && item.stockState !== 'OutOfStock') return false;
        if (statusFilter === 'LowStock' && item.stockState !== 'LowStock') return false;
        if (statusFilter === 'InStock' && item.stockState !== 'InStock') return false;
        if (typeFilter !== 'All' && item.type !== typeFilter) return false;

        if (keyword) {
          const hay = [item.sku, item.name, item.slug, item.dimensionsLabel ?? '']
            .join(' ')
            .toLowerCase();
          if (!hay.includes(keyword)) return false;
        }
        return true;
      })
      .sort((a, b) => STOCK_PRIORITY[a.stockState] - STOCK_PRIORITY[b.stockState]);
  }, [deferredSearch, inventoryData.items, statusFilter, typeFilter]);

  const filteredCombos = useMemo(() => {
    const keyword = deferredSearch.trim().toLowerCase();
    return combosList
      .filter((combo) => {
        if (comboFilter !== 'All' && combo.stockState !== comboFilter) return false;
        if (keyword) {
          const hay = [
            combo.sku,
            combo.name,
            combo.dimensionsLabel ?? '',
            ...combo.components.map((c) => `${c.componentSku} ${c.componentName}`),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(keyword)) return false;
        }
        return true;
      })
      .sort((a, b) => STOCK_PRIORITY[a.stockState] - STOCK_PRIORITY[b.stockState]);
  }, [comboFilter, combosList, deferredSearch]);

  const handleSelectStatus = useCallback(
    (nextStatus: StockFilterKey) => {
      setActiveTab('stock');
      setStatusFilter(nextStatus);
      if (nextStatus === 'All') {
        setSearchParams({}, { replace: true });
      } else {
        setSearchParams({ filter: nextStatus }, { replace: true });
      }
    },
    [setSearchParams],
  );

  const handleSwitchTab = useCallback(
    (tab: InventoryTabView) => {
      setActiveTab(tab);
      if (tab === 'combos') {
        setSearchParams({ tab: 'combos' }, { replace: true });
      } else if (tab === 'movements') {
        setSearchParams({ tab: 'movements' }, { replace: true });
      } else if (statusFilter !== 'All') {
        setSearchParams({ filter: statusFilter }, { replace: true });
      } else {
        setSearchParams({}, { replace: true });
      }
    },
    [setSearchParams, statusFilter],
  );

  const handleOpenAdjust = useCallback((item: AdminInventoryItemDto, mode: AdjustMode) => {
    setAdjustDrawer({ open: true, item, mode });
  }, []);

  const handleCloseAdjust = useCallback(() => {
    setAdjustDrawer({ open: false });
  }, []);

  const handleInventoryUpdated = useCallback(
    (updated: AdminInventoryItemDto) => {
      setAdjustDrawer((prev) => (prev.open ? { ...prev, item: updated } : prev));
      if (isUsingPreview) {
        setInventoryData((prev) =>
          recalculatePreviewInventory(
            prev.items.map((it) => (it.productId === updated.productId ? updated : it)),
          ),
        );
      } else {
        void loadInventory({ force: true });
      }
    },
    [isUsingPreview, loadInventory],
  );

  const handleReceiptCreated = useCallback(
    (response: AdminInventoryReceiptResponse) => {
      if (isUsingPreview) {
        const updatedMap = new Map(response.updatedItems.map((it) => [it.productId, it]));
        setInventoryData((prev) =>
          recalculatePreviewInventory(
            prev.items.map((it) => updatedMap.get(it.productId) ?? it),
          ),
        );
      } else {
        void loadInventory({ force: true });
        if (activeTab === 'movements') {
          void loadMovements({ force: true });
        }
      }
    },
    [activeTab, isUsingPreview, loadInventory, loadMovements],
  );

  const stockStatusTabs = useMemo(
    () => [
      { key: 'All' as StockFilterKey, label: 'Tất cả', count: statusCounts.All },
      { key: 'NeedsRestock' as StockFilterKey, label: 'Cần nhập ngay', count: statusCounts.NeedsRestock },
      { key: 'OutOfStock' as StockFilterKey, label: 'Hết hàng (0)', count: statusCounts.OutOfStock },
      { key: 'LowStock' as StockFilterKey, label: 'Sắp hết', count: statusCounts.LowStock },
      { key: 'InStock' as StockFilterKey, label: 'Đủ hàng', count: statusCounts.InStock },
    ],
    [statusCounts],
  );

  const comboFilterTabs = useMemo(
    () => [
      { key: 'All' as ComboFilterKey, label: 'Tất cả Combo', count: comboCounts.All },
      { key: 'OutOfStock' as ComboFilterKey, label: 'Đang thiếu hàng', count: comboCounts.OutOfStock },
      { key: 'LowStock' as ComboFilterKey, label: 'Sắp hết bộ', count: comboCounts.LowStock },
      { key: 'InStock' as ComboFilterKey, label: 'Đủ hàng ghép', count: comboCounts.InStock },
    ],
    [comboCounts],
  );

  const movementTabItems = useMemo(
    () =>
      MOVEMENT_FILTER_CHIPS.map((chip) => ({
        key: chip.key,
        label: chip.label,
      })),
    [],
  );

  const totalMovementPages = Math.max(
    1,
    Math.ceil(movementsData.totalCount / movementsData.pageSize),
  );
  const { summary } = inventoryData;
  const totalCombos = summary.totalCombosCount ?? combosList.length;
  const availableCombos =
    summary.availableCombosCount ?? combosList.filter((c) => c.availableStock > 0).length;
  const needRestockTotal = summary.outOfStockSkusCount + summary.lowStockSkusCount;
  const hasActiveFilter =
    statusFilter !== 'All' || typeFilter !== 'All' || Boolean(searchInput.trim());

  return (
    <div className={styles.stack}>
      <PageHeader
        eyebrow="Hàng hóa & Kho · Tâm An"
        title="Kho hàng"
        badge={
          <Badge tone={isUsingPreview ? 'warning' : 'success'} withDot>
            {isUsingPreview
              ? 'Dữ liệu xem trước'
              : `${formatNumberVi(summary.totalUnitsInStock)} cái trong kho`}
          </Badge>
        }
        subtitle="Theo dõi số lượng tồn kho thực tế, xem khả năng ghép từng Gói Combo và tra cứu lịch sử nhập/xuất."
        actions={
          <>
            <Button
              variant="secondary"
              size="md"
              leftIcon={<RefreshIcon size={15} />}
              onClick={() => {
                void loadInventory({ force: true });
                if (activeTab === 'movements') {
                  void loadMovements({ force: true });
                }
              }}
              isLoading={isRefreshing || isLoadingMovements}
            >
              Tải lại
            </Button>
            {needRestockTotal > 0 && (
              <Button
                variant="secondary"
                size="md"
                leftIcon={<AlertIcon size={15} />}
                onClick={() => setReceiptDrawer({ open: true, onlyUrgent: true })}
              >
                Nhập nhanh {needRestockTotal} món sắp hết
              </Button>
            )}
            <Button
              variant="primary"
              size="md"
              leftIcon={<PlusIcon size={16} />}
              onClick={() => setReceiptDrawer({ open: true, onlyUrgent: false })}
            >
              Tạo phiếu nhập nhiều món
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

      {/* 1-Line Friendly Explanation of Shared Inventory */}
      <div className={styles.infoStrip}>
        <span className={styles.infoStripIcon}>
          <InfoIcon size={17} />
        </span>
        <span>
          <strong>Cách hoạt động kho chung:</strong> Bạn chỉ cần nhập &amp; kiểm kho cho{' '}
          <strong>Túi lẻ &amp; Bơm</strong>. Khi khách đặt Gói Combo, hệ thống tự trừ đúng số túi và
          bơm bên trong — không cần nhập kho riêng cho Combo.
        </span>
      </div>

      {/* 4 Clear Single-Concept KPI Cards */}
      <section className={styles.summaryStrip} aria-label="Tóm tắt tình trạng kho hàng">
        <StatCard
          label="Tổng hàng trong kho"
          value={hasLoaded ? `${formatNumberVi(summary.totalUnitsInStock)} cái` : '—'}
          caption={`Giá trị ước tính: ${formatVnd(summary.estimatedStockValueVnd)}`}
          tone="info"
          icon={<WarehouseIcon size={16} />}
          active={activeTab === 'stock' && statusFilter === 'All'}
          onClick={() => handleSelectStatus('All')}
        />
        <StatCard
          label="Đủ hàng bán"
          value={
            hasLoaded ? `${formatNumberVi(summary.inStockSkusCount)} / ${summary.totalSkus} món` : '—'
          }
          caption="An toàn, nằm trên mức báo sắp hết"
          tone="success"
          icon={<CheckCircleIcon size={16} />}
          active={activeTab === 'stock' && statusFilter === 'InStock'}
          onClick={() => handleSelectStatus('InStock')}
        />
        <StatCard
          label="Cần nhập thêm"
          value={hasLoaded ? `${formatNumberVi(needRestockTotal)} mặt hàng` : '—'}
          caption={`${formatNumberVi(summary.outOfStockSkusCount)} hết hàng · ${formatNumberVi(summary.lowStockSkusCount)} sắp hết`}
          tone={
            summary.outOfStockSkusCount > 0
              ? 'danger'
              : summary.lowStockSkusCount > 0
                ? 'warning'
                : 'success'
          }
          icon={<AlertIcon size={16} />}
          active={activeTab === 'stock' && statusFilter === 'NeedsRestock'}
          onClick={() => handleSelectStatus('NeedsRestock')}
        />
        <StatCard
          label="Gói Combo đủ hàng ghép"
          value={
            hasLoaded ? `${formatNumberVi(availableCombos)} / ${totalCombos} gói` : '—'
          }
          caption="Tự động tính từ kho túi lẻ & bơm"
          tone={availableCombos < totalCombos ? 'warning' : 'success'}
          icon={<ComboIcon size={16} />}
          active={activeTab === 'combos'}
          onClick={() => handleSwitchTab('combos')}
        />
      </section>

      {/* 3 Plain-Vietnamese Tabs */}
      <div className={styles.sectionSwitchRow}>
        <div className={styles.viewSwitch} role="tablist" aria-label="Chế độ xem kho hàng">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'stock'}
            className={`${styles.viewSwitchBtn} ${
              activeTab === 'stock' ? styles.viewSwitchBtnActive : ''
            }`}
            onClick={() => handleSwitchTab('stock')}
          >
            <WarehouseIcon size={15} />
            <span>Hàng trong kho ({summary.totalSkus})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'combos'}
            className={`${styles.viewSwitchBtn} ${
              activeTab === 'combos' ? styles.viewSwitchBtnActive : ''
            }`}
            onClick={() => handleSwitchTab('combos')}
          >
            <ComboIcon size={15} />
            <span>Khả năng ghép Combo ({totalCombos})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'movements'}
            className={`${styles.viewSwitchBtn} ${
              activeTab === 'movements' ? styles.viewSwitchBtnActive : ''
            }`}
            onClick={() => handleSwitchTab('movements')}
          >
            <ClockIcon size={15} />
            <span>Lịch sử xuất nhập</span>
          </button>
        </div>
      </div>

      {/* TAB 1: HÀNG TRONG KHO */}
      {activeTab === 'stock' ? (
        <>
          <section className={styles.filterCard} aria-label="Bộ lọc hàng trong kho">
            <FilterTabs
              items={stockStatusTabs}
              activeKey={statusFilter}
              onChange={handleSelectStatus}
              ariaLabel="Lọc theo mức tồn kho"
            />

            <div className={styles.filterRight}>
              <select
                aria-label="Lọc theo loại sản phẩm"
                className={`admin-select ${styles.typeSelect}`}
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as TypeFilterKey)}
              >
                <option value="All">Mọi loại hàng</option>
                <option value="SingleBag">Chỉ Túi lẻ</option>
                <option value="Pump">Chỉ Bơm hút</option>
                <option value="Accessory">Chỉ Phụ kiện</option>
              </select>

              <div className={styles.searchWrap}>
                <SearchIcon size={15} className={styles.searchIcon} />
                <input
                  type="search"
                  aria-label="Tìm tên túi lẻ, bơm hoặc mã SKU"
                  className={`admin-input ${styles.searchInput}`}
                  placeholder="Tìm tên túi, bơm..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
              </div>

              {hasActiveFilter && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setStatusFilter('All');
                    setTypeFilter('All');
                    setSearchInput('');
                    setSearchParams({}, { replace: true });
                  }}
                >
                  Xóa lọc
                </Button>
              )}
            </div>
          </section>

          <DataTableShell
            columns={PHYSICAL_COLUMNS}
            isLoading={!hasLoaded}
            isRefreshing={isRefreshing}
            isEmpty={filteredPhysicalItems.length === 0}
            emptyTitle="Không có mặt hàng nào khớp bộ lọc"
            emptyDescription="Thử chọn thẻ 'Tất cả' hoặc xóa từ khóa tìm kiếm."
            emptyAction={
              hasActiveFilter ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setStatusFilter('All');
                    setTypeFilter('All');
                    setSearchInput('');
                    setSearchParams({}, { replace: true });
                  }}
                >
                  Xem toàn bộ kho hàng
                </Button>
              ) : undefined
            }
            minWidth={760}
            transitionKey={`${statusFilter}-${typeFilter}`}
            footer={
              <>
                <span>
                  Hiển thị <strong className="mono">{filteredPhysicalItems.length}</strong> /{' '}
                  <strong className="mono">{inventoryData.items.length}</strong> mặt hàng trong kho
                </span>
                <span style={{ fontSize: '0.78rem', color: 'var(--admin-ink-subtle)' }}>
                  Hàng hết &amp; sắp hết tự động đưa lên đầu danh sách để dễ ưu tiên nhập
                </span>
              </>
            }
          >
            {filteredPhysicalItems.map((item) => (
              <InventoryTableRow
                key={item.productId}
                item={item}
                onOpenAdjust={handleOpenAdjust}
              />
            ))}
          </DataTableShell>
        </>
      ) : activeTab === 'combos' ? (
        /* TAB 2: KHẢ NĂNG GHÉP COMBO (Visual Capacity Cards) */
        <>
          <section className={styles.filterCard} aria-label="Bộ lọc khả năng ghép Combo">
            <FilterTabs
              items={comboFilterTabs}
              activeKey={comboFilter}
              onChange={setComboFilter}
              ariaLabel="Lọc Gói Combo theo khả năng ghép"
            />

            <div className={styles.filterRight}>
              <div className={styles.searchWrap}>
                <SearchIcon size={15} className={styles.searchIcon} />
                <input
                  type="search"
                  aria-label="Tìm theo tên Gói Combo hoặc thành phần"
                  className={`admin-input ${styles.searchInput}`}
                  placeholder="Tìm tên Combo, cỡ túi, bơm..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
              </div>
              {(comboFilter !== 'All' || searchInput.trim()) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setComboFilter('All');
                    setSearchInput('');
                  }}
                >
                  Xóa lọc
                </Button>
              )}
            </div>
          </section>

          {filteredCombos.length === 0 ? (
            <Panel title="Không có Gói Combo nào khớp bộ lọc">
              <p style={{ color: 'var(--admin-ink-muted)', fontSize: 'var(--admin-text-sm)' }}>
                Thử chọn lại “Tất cả Combo” hoặc xóa từ khóa tìm kiếm.
              </p>
            </Panel>
          ) : (
            <div className={styles.comboCardsStack}>
              {filteredCombos.map((combo) => {
                const countBoxClass =
                  combo.stockState === 'OutOfStock'
                    ? `${styles.comboCapCountBox} ${styles.comboCapCountZero}`
                    : combo.stockState === 'LowStock'
                      ? `${styles.comboCapCountBox} ${styles.comboCapCountLow}`
                      : `${styles.comboCapCountBox} ${styles.comboCapCountOk}`;

                const limitingPhysical = combo.limitingComponentProductId
                  ? physicalById.get(combo.limitingComponentProductId)
                  : undefined;

                const limitingShortName = limitingPhysical
                  ? getShortComponentName(
                      limitingPhysical.name,
                      limitingPhysical.type,
                      limitingPhysical.dimensionsLabel,
                    )
                  : combo.limitingComponentName ?? combo.limitingComponentSku;

                const maxPossible = Math.max(
                  ...combo.components.map((c) => c.maxCombosFromComponent),
                  20,
                );

                return (
                  <article key={combo.productId} className={styles.comboCapCard}>
                    <div className={styles.comboCapHeader}>
                      <div className={styles.comboCapLeft}>
                        <div className={countBoxClass}>
                          <div className={styles.comboCapNum}>
                            {formatNumberVi(combo.availableStock)} bộ
                          </div>
                          <div className={styles.comboCapUnit}>ghép được</div>
                        </div>

                        <div className={styles.comboCapMeta}>
                          <div className={styles.comboCapTitleRow}>
                            <h2 className={styles.comboCapTitle}>{combo.name}</h2>
                            <Badge
                              tone={
                                combo.isPurchasable
                                  ? 'success'
                                  : combo.availableStock <= 0
                                    ? 'danger'
                                    : 'neutral'
                              }
                              withDot
                            >
                              {combo.isPurchasable
                                ? 'Đang mở bán'
                                : combo.availableStock <= 0
                                  ? 'Hết hàng ghép'
                                  : 'Đang khóa mua'}
                            </Badge>
                          </div>
                          <div className={styles.comboCapExplain}>
                            {limitingShortName ? (
                              combo.availableStock <= 0 ? (
                                <>
                                  Không thể bán vì{' '}
                                  <strong style={{ color: 'var(--admin-danger)' }}>
                                    {limitingShortName}
                                  </strong>{' '}
                                  đang hết hàng trong kho.
                                </>
                              ) : (
                                <>
                                  Món giới hạn số bộ nhiều nhất:{' '}
                                  <strong style={{ color: 'var(--admin-ink)' }}>
                                    {limitingShortName}
                                  </strong>
                                  {limitingPhysical
                                    ? ` (còn ${formatNumberVi(limitingPhysical.stockQuantity)} cái → đủ ${formatNumberVi(combo.availableStock)} bộ).`
                                    : '.'}
                                </>
                              )
                            ) : (
                              'Tự động tính số bộ từ kho túi lẻ & bơm.'
                            )}
                          </div>
                        </div>
                      </div>

                      {limitingPhysical ? (
                        <Button
                          variant={combo.stockState !== 'InStock' ? 'primary' : 'secondary'}
                          size="sm"
                          leftIcon={<PlusIcon size={14} />}
                          onClick={() => handleOpenAdjust(limitingPhysical, 'Import')}
                        >
                          Nhập thêm {limitingShortName}
                        </Button>
                      ) : null}
                    </div>

                    {combo.components.length > 0 && (
                      <div className={styles.comboCompGrid}>
                        {combo.components.map((comp) => {
                          const isOut = comp.maxCombosFromComponent <= 0;
                          const tileClass = isOut
                            ? `${styles.comboCompTile} ${styles.comboCompTileOut}`
                            : comp.isBottleneck
                              ? `${styles.comboCompTile} ${styles.comboCompTileBottleneck}`
                              : styles.comboCompTile;

                          const fillClass = isOut
                            ? `${styles.stockFill} ${styles.stockFillZero}`
                            : comp.isBottleneck
                              ? `${styles.stockFill} ${styles.stockFillLow}`
                              : `${styles.stockFill} ${styles.stockFillOk}`;

                          const barPct =
                            maxPossible > 0
                              ? Math.min(100, Math.round((comp.maxCombosFromComponent / maxPossible) * 100))
                              : 0;

                          const shortTitle = getShortComponentName(
                            comp.componentName,
                            comp.componentType,
                            comp.dimensionsLabel,
                          );

                          return (
                            <div key={comp.componentSku} className={tileClass}>
                              <div className={styles.comboCompHead}>
                                <span className={styles.comboCompName} title={comp.componentName}>
                                  {shortTitle}
                                </span>
                                <span
                                  className={styles.comboCompSets}
                                  style={{
                                    color: isOut
                                      ? 'var(--admin-danger)'
                                      : comp.isBottleneck
                                        ? 'var(--admin-warning)'
                                        : 'var(--admin-success)',
                                  }}
                                >
                                  đủ {formatNumberVi(comp.maxCombosFromComponent)} bộ
                                </span>
                              </div>
                              <div className={styles.stockTrack} aria-hidden="true">
                                <div className={fillClass} style={{ width: `${barPct}%` }} />
                              </div>
                              <div className={styles.comboCompFoot}>
                                <span>Cần {comp.requiredPerCombo} cái / bộ</span>
                                <span>
                                  Kho còn{' '}
                                  <strong className="mono" style={{ color: 'var(--admin-ink)' }}>
                                    {formatNumberVi(comp.componentStockQuantity)}
                                  </strong>
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* TAB 3: LỊCH SỬ XUẤT NHẬP */
        <>
          <section className={styles.filterCard} aria-label="Bộ lọc lịch sử xuất nhập">
            <FilterTabs
              items={movementTabItems}
              activeKey={movementFilter}
              onChange={(next) => {
                setMovementFilter(next);
                setMovementPage(1);
              }}
              ariaLabel="Lọc theo loại hoạt động kho"
            />

            <div className={styles.filterRight}>
              <div className={styles.searchWrap}>
                <SearchIcon size={15} className={styles.searchIcon} />
                <input
                  type="search"
                  aria-label="Tìm theo tên sản phẩm, mã đơn hàng hoặc mã phiếu"
                  className={`admin-input ${styles.searchInput}`}
                  placeholder="Tìm sản phẩm, mã đơn, mã phiếu..."
                  value={movementSearch}
                  onChange={(e) => {
                    setMovementSearch(e.target.value);
                    setMovementPage(1);
                  }}
                />
              </div>
              {(movementFilter !== 'All' || movementSearch.trim()) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setMovementFilter('All');
                    setMovementSearch('');
                    setMovementPage(1);
                  }}
                >
                  Xóa lọc
                </Button>
              )}
            </div>
          </section>

          <DataTableShell
            columns={MOVEMENT_COLUMNS}
            isLoading={isLoadingMovements && movementsData.items.length === 0}
            isRefreshing={isLoadingMovements}
            isEmpty={movementsData.items.length === 0}
            emptyTitle="Chưa có lịch sử xuất nhập kho phù hợp"
            emptyDescription="Mọi phiếu nhập kho, kiểm kê, trừ kho đơn bán (gồm thành phần của Combo) và hoàn hủy đơn sẽ hiển thị tại đây."
            minWidth={780}
            transitionKey={`${movementFilter}-${movementPage}`}
            footer={
              <>
                <span>
                  Tổng <strong className="mono">{formatNumberVi(movementsData.totalCount)}</strong>{' '}
                  giao dịch · Trang <strong className="mono">{movementPage}</strong> /{' '}
                  <strong className="mono">{totalMovementPages}</strong>
                </span>
                <div className={styles.paginationRow}>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={movementPage <= 1 || isLoadingMovements}
                    onClick={() => setMovementPage((p) => Math.max(1, p - 1))}
                  >
                    Trang trước
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={movementPage >= totalMovementPages || isLoadingMovements}
                    onClick={() => setMovementPage((p) => Math.min(totalMovementPages, p + 1))}
                  >
                    Trang sau
                  </Button>
                </div>
              </>
            }
          >
            {movementsData.items.map((movement) => (
              <MovementTableRow key={movement.id} movement={movement} />
            ))}
          </DataTableShell>
        </>
      )}

      {adjustDrawer.open && (
        <StockAdjustDrawer
          key={`${adjustDrawer.item.productId}-${adjustDrawer.mode}`}
          item={adjustDrawer.item}
          initialMode={adjustDrawer.mode}
          combos={combosList}
          isUsingPreview={isUsingPreview}
          onClose={handleCloseAdjust}
          onUpdated={handleInventoryUpdated}
        />
      )}

      {receiptDrawer.open && (
        <StockReceiptDrawer
          key={receiptDrawer.onlyUrgent ? 'urgent' : 'normal'}
          physicalItems={inventoryData.items}
          initialOnlyUrgent={receiptDrawer.onlyUrgent}
          isUsingPreview={isUsingPreview}
          onClose={() => setReceiptDrawer({ open: false, onlyUrgent: false })}
          onReceiptCreated={handleReceiptCreated}
        />
      )}
    </div>
  );
}
