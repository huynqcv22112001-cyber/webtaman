import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Link } from 'react-router-dom';
import {
  adminApi,
  adminQueryKeys,
  ApiError,
  fetchCachedQuery,
  getCachedQuery,
  invalidateQueryKey,
  invalidateQueryPrefix,
  isAbortError,
  setCachedQuery,
} from '@/shared/api';
import {
  Alert,
  AlertIcon,
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowUpIcon,
  Badge,
  Button,
  CheckCircleIcon,
  ChevronRightIcon,
  CloseIcon,
  ComboIcon,
  CopyIcon,
  EditIcon,
  ExternalLinkIcon,
  FormField,
  PageHeader,
  Panel,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  StatCard,
  TrashIcon,
  UploadIcon,
  WarehouseIcon,
} from '@/shared/components';
import { useAdminAuth } from '@/features/auth/store/AdminAuthContext';
import { PREVIEW_STOREFRONT_CONTENT } from '@/features/cms/data/defaultCmsData';
import { PREVIEW_PRODUCTS } from '@/features/products/data/previewProducts';
import type {
  AdminProductDetailDto,
  AdminProductImageDto,
  AdminProductListResponse,
  AdminProductSummaryDto,
  ProductDetailTabDto,
  ProductSaleStatus,
  StorefrontContentDocument,
  UpsertAdminProductRequest,
  UpsertComboComponentRequest,
  UsageNeed,
} from '@/shared/types';
import { USAGE_NEED_META, type BadgeTone } from '@/shared/utils';
import {
  ComboStorefrontPreview,
  formatCompactVnd,
  getShortPumpName,
  normalizeDimensionLabel,
  type PreviewComponentLine,
} from '../components/ComboStorefrontPreview';
import styles from './CombosAdminPage.module.css';

const STOREFRONT_URL = (import.meta.env.VITE_STOREFRONT_URL || 'http://localhost:5173').replace(
  /\/+$/,
  '',
);

const PRESET_COMBO_IMAGES: ReadonlyArray<{ url: string; label: string }> = [
  { url: '/images/products/combo-du-lich-gon-nhe.jpg', label: 'Combo Du Lịch' },
  { url: '/images/products/combo-don-tu-quan-ao.jpg', label: 'Combo Dọn Tủ' },
  { url: '/images/products/combo-cat-chan-ga-chuyen-mua.jpg', label: 'Combo Chăn Ga' },
  { url: '/images/products/combo-gia-dinh-toan-dien.jpg', label: 'Combo Gia Đình' },
  { url: '/images/products/combo-chuyen-nha-du-hoc.jpg', label: 'Combo Chuyển Nhà' },
];

type OverviewFilterKey = 'all' | 'active' | 'attention' | 'hidden';
type ViewMode = 'grid' | 'editor';

interface ComboFormState {
  sku: string;
  slug: string;
  name: string;
  usageNeeds: UsageNeed[];
  dimensionsLabel: string;
  shortDescription: string;
  description: string;
  usageGuide: string;
  warrantyInfo: string;
  priceInput: string;
  isSamplePrice: boolean;
  saleStatus: ProductSaleStatus;
  displayOrder: string;
  lowStockThreshold: string;
}

function slugifyVietnamese(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[×x]/gi, 'x')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 128);
}

function skuFromComboName(input: string): string {
  const base = slugifyVietnamese(input).toUpperCase().replace(/-+/g, '-');
  if (!base) return 'COMBO-';
  const withPrefix = base.startsWith('COMBO-') ? base : `COMBO-${base}`;
  return withPrefix.slice(0, 48).replace(/-+$/, '');
}

function createEmptyComboForm(nextDisplayOrder: number): ComboFormState {
  return {
    sku: '',
    slug: '',
    name: '',
    usageNeeds: ['wardrobe'],
    dimensionsLabel: '',
    shortDescription: '',
    description: '',
    usageGuide:
      'Gấp gọn quần áo/chăn màn khô sạch, miết kín khóa kéo kép hai lượt rồi hút khí bằng bơm đi kèm và đóng chặt nắp van.',
    warrantyInfo:
      'Đổi mới túi trong 7 ngày nếu lỗi van/đường hàn; bảo hành bơm điện 6 tháng cho lỗi động cơ.',
    priceInput: '',
    isSamplePrice: false,
    saleStatus: 'Available',
    displayOrder: String(nextDisplayOrder),
    lowStockThreshold: '5',
  };
}

function toComboFormState(
  product: AdminProductSummaryDto | AdminProductDetailDto,
): ComboFormState {
  const detail = 'description' in product ? product : undefined;
  const previewMatch = detail ? undefined : PREVIEW_PRODUCTS.find((p) => p.sku === product.sku);
  return {
    sku: product.sku,
    slug: product.slug,
    name: product.name,
    usageNeeds: detail?.usageNeeds ?? product.usageNeeds ?? previewMatch?.usageNeeds ?? [],
    dimensionsLabel: product.dimensionsLabel ?? '',
    shortDescription:
      detail?.shortDescription ?? product.shortDescription ?? previewMatch?.shortDescription ?? '',
    description: detail?.description ?? previewMatch?.description ?? '',
    usageGuide: detail?.usageGuide ?? previewMatch?.usageGuide ?? '',
    warrantyInfo: detail?.warrantyInfo ?? previewMatch?.warrantyInfo ?? '',
    priceInput: product.priceVnd !== null ? String(product.priceVnd) : '',
    isSamplePrice: product.isSamplePrice,
    saleStatus: product.saleStatus,
    displayOrder: String(product.displayOrder),
    lowStockThreshold: String(product.lowStockThreshold ?? 5),
  };
}

function buildAutoDimensionsLabel(components: PreviewComponentLine[]): string {
  const parts: string[] = [];
  const totalBags = components
    .filter((c) => c.type === 'SingleBag')
    .reduce((sum, c) => sum + c.quantity, 0);
  if (totalBags > 0) {
    parts.push(`${totalBags} túi`);
  }
  for (const comp of components) {
    if (comp.type === 'Pump') {
      parts.push(`${comp.quantity} ${getShortPumpName(comp.sku, comp.name)}`);
    } else if (comp.type === 'Accessory') {
      parts.push(`${comp.quantity} ${comp.name.toLowerCase()}`);
    }
  }
  return parts.join(' + ');
}

function buildSuggestedShortDescription(components: PreviewComponentLine[]): string {
  const bags = components.filter((c) => c.type === 'SingleBag');
  const pumps = components.filter((c) => c.type === 'Pump');
  const accessories = components.filter((c) => c.type === 'Accessory');
  const bagParts = bags.map((b) => {
    const dim = normalizeDimensionLabel(b.dimensionsLabel) ?? b.name;
    return `${b.quantity} túi ${dim}`;
  });
  const accParts = accessories.map((a) => `${a.quantity} ${a.name.toLowerCase()}`);
  const pumpParts = pumps.map((p) => `${p.quantity} ${getShortPumpName(p.sku, p.name)}`);

  const clauses: string[] = [];
  if (bagParts.length > 0) clauses.push(bagParts.join(', '));
  if (accParts.length > 0) clauses.push(accParts.join(', '));

  if (clauses.length === 0 && pumpParts.length === 0) return '';
  if (pumpParts.length > 0 && clauses.length > 0) {
    return `Phối sẵn ${clauses.join(', ')} kèm ${pumpParts.join(' và ')} tiện dùng ngay.`;
  }
  if (clauses.length > 0) {
    return `Phối sẵn ${clauses.join(', ')} giúp thu gọn không gian tủ đồ và hành lý.`;
  }
  return `Gồm ${pumpParts.join(' và ')} chính hãng Tâm An.`;
}

function resolvePrimaryImageUrl(images: AdminProductImageDto[]): string | null {
  if (images.length === 0) return null;
  const primary = images.find((img) => img.isPrimary) ?? images[0];
  return primary?.imageUrl ?? null;
}

function computeComboMetrics(
  components: UpsertComboComponentRequest[],
  productBySku: Map<string, AdminProductSummaryDto>,
): {
  lines: PreviewComponentLine[];
  separatePrice: number;
  hasMissingPrice: boolean;
  bomStock: number;
  limitingName: string | null;
} {
  const lines: PreviewComponentLine[] = [];
  let separatePrice = 0;
  let hasMissingPrice = false;
  let minSets = Number.POSITIVE_INFINITY;
  let limitingName: string | null = null;

  for (const item of components) {
    if (item.quantity <= 0) continue;
    const matched = productBySku.get(item.componentSku.toUpperCase());
    const unitPrice = matched?.priceVnd ?? null;
    const stock = Math.max(0, matched?.stockQuantity ?? 0);

    lines.push({
      sku: matched?.sku ?? item.componentSku,
      name: matched?.name ?? item.componentSku,
      type: matched?.type ?? 'SingleBag',
      dimensionsLabel: matched?.dimensionsLabel ?? null,
      quantity: item.quantity,
      unitPriceVnd: unitPrice,
      stockQuantity: stock,
    });

    if (unitPrice === null) {
      hasMissingPrice = true;
    } else {
      separatePrice += unitPrice * item.quantity;
    }

    const sets = Math.floor(stock / item.quantity);
    if (sets < minSets) {
      minSets = sets;
      const shortTitle = matched
        ? matched.type === 'SingleBag' && matched.dimensionsLabel
          ? `Túi ${matched.dimensionsLabel}`
          : matched.name.replace(/\s*hút chân không/i, '')
        : item.componentSku;
      limitingName = `${shortTitle} (còn ${stock})`;
    }
  }

  return {
    lines,
    separatePrice: hasMissingPrice ? 0 : separatePrice,
    hasMissingPrice,
    bomStock: Number.isFinite(minSets) ? minSets : 0,
    limitingName,
  };
}

function resolveComboCardStatus(
  combo: AdminProductSummaryDto,
  availableSets: number,
): { label: string; tone: BadgeTone } {
  if (combo.saleStatus === 'Discontinued') {
    return { label: 'Đang ẩn', tone: 'neutral' };
  }
  if (combo.saleStatus === 'PendingPrice' || combo.priceVnd === null) {
    return { label: 'Chờ chốt giá', tone: 'warning' };
  }
  if (combo.saleStatus === 'OutOfStock' || availableSets <= 0) {
    return { label: 'Hết hàng ghép', tone: 'danger' };
  }
  return { label: 'Đang mở bán', tone: 'success' };
}

export function CombosAdminPage() {
  const { status: authStatus } = useAdminAuth();
  const isPreviewAuth = authStatus === 'preview';

  const productsKey = adminQueryKeys.productsList();
  const initialCache = getCachedQuery<AdminProductListResponse>(productsKey);

  const [allProducts, setAllProducts] = useState<AdminProductSummaryDto[]>(() => {
    if (initialCache) return initialCache.data.items;
    return isPreviewAuth ? PREVIEW_PRODUCTS : [];
  });
  const [hasLoaded, setHasLoaded] = useState<boolean>(Boolean(initialCache) || isPreviewAuth);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isUsingPreview, setIsUsingPreview] = useState<boolean>(!initialCache && isPreviewAuth);

  // View mode: default to intuitive Overview Grid Cards
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [overviewFilter, setOverviewFilter] = useState<OverviewFilterKey>('all');
  const [searchInput, setSearchInput] = useState<string>('');
  const deferredSearch = useDeferredValue(searchInput);
  const [isReordering, setIsReordering] = useState<boolean>(false);

  // Storefront CMS section heading modal
  const [cmsDoc, setCmsDoc] = useState<StorefrontContentDocument>(PREVIEW_STOREFRONT_CONTENT);
  const [sectionTitleDraft, setSectionTitleDraft] = useState<string>(
    PREVIEW_STOREFRONT_CONTENT.home.comboSection.titleTemplate,
  );
  const [sectionSubtitleDraft, setSectionSubtitleDraft] = useState<string>(
    PREVIEW_STOREFRONT_CONTENT.home.comboSection.subtitle,
  );
  const [sectionModalOpen, setSectionModalOpen] = useState<boolean>(false);
  const [isSavingSectionMeta, setIsSavingSectionMeta] = useState<boolean>(false);

  // Selected combo for editing ('__new__' for create)
  const [selectedId, setSelectedId] = useState<string | '__new__'>('__new__');
  const [skuManuallyEdited, setSkuManuallyEdited] = useState<boolean>(false);
  const [slugManuallyEdited, setSlugManuallyEdited] = useState<boolean>(false);
  const [dimensionsManuallyEdited, setDimensionsManuallyEdited] = useState<boolean>(false);

  // Editor form state (ALL sections shown together)
  const [formState, setFormState] = useState<ComboFormState>(() => createEmptyComboForm(6));
  const [comboComponents, setComboComponents] = useState<UpsertComboComponentRequest[]>([]);
  const [images, setImages] = useState<AdminProductImageDto[]>([]);
  const [detailTabs, setDetailTabs] = useState<ProductDetailTabDto[]>([]);
  const [isLoadingDetail, setIsLoadingDetail] = useState<boolean>(false);

  // Image upload & URL state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [pendingImageUrl, setPendingImageUrl] = useState<string>('');
  const [uploadAltText, setUploadAltText] = useState<string>('');
  const [uploadAsPrimary, setUploadAsPrimary] = useState<boolean>(true);
  const [altDrafts, setAltDrafts] = useState<Record<string, string>>({});
  const [brokenImageIds, setBrokenImageIds] = useState<Record<string, boolean>>({});
  const [isMediaBusy, setIsMediaBusy] = useState<boolean>(false);
  const [mediaFeedback, setMediaFeedback] = useState<{
    tone: 'success' | 'warning' | 'danger';
    title: string;
    detail: string;
  } | null>(null);

  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [pageFeedback, setPageFeedback] = useState<{
    tone: 'success' | 'warning' | 'danger' | 'info';
    title: string;
    detail: string;
    storefrontSlug?: string;
  } | null>(() =>
    !initialCache && isPreviewAuth
      ? {
          tone: 'info',
          title: 'Đang hiển thị danh mục Gói Combo mẫu',
          detail:
            'Đăng nhập tài khoản quản trị để tạo mới, sắp xếp hoặc lưu thay đổi lên cửa hàng.',
        }
      : null,
  );

  const listAbortRef = useRef<AbortController | null>(null);
  const detailAbortRef = useRef<AbortController | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!pendingFile) {
      setPendingPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(pendingFile);
    setPendingPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingFile]);

  const combos = useMemo(
    () =>
      allProducts
        .filter((p) => p.type === 'Combo')
        .sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name, 'vi')),
    [allProducts],
  );

  const physicalProducts = useMemo(
    () =>
      allProducts
        .filter((p) => p.type !== 'Combo' && p.saleStatus !== 'Discontinued')
        .sort((a, b) => a.displayOrder - b.displayOrder),
    [allProducts],
  );

  const singleBagOptions = useMemo(
    () => physicalProducts.filter((p) => p.type === 'SingleBag'),
    [physicalProducts],
  );

  const pumpOptions = useMemo(
    () => physicalProducts.filter((p) => p.type === 'Pump'),
    [physicalProducts],
  );

  const accessoryOptions = useMemo(
    () => physicalProducts.filter((p) => p.type === 'Accessory'),
    [physicalProducts],
  );

  const productBySku = useMemo(() => {
    const map = new Map<string, AdminProductSummaryDto>();
    for (const p of allProducts) {
      map.set(p.sku.toUpperCase(), p);
    }
    return map;
  }, [allProducts]);

  const usageNeedOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const chip of cmsDoc.home.singleBagSection.needChips) {
      if (chip.id.trim()) {
        map.set(chip.id.trim().toLowerCase(), chip.title.trim() || chip.id);
      }
    }
    for (const [key, label] of Object.entries(USAGE_NEED_META)) {
      if (!map.has(key)) map.set(key, label);
    }
    for (const activeNeed of formState.usageNeeds) {
      const normalized = activeNeed.trim().toLowerCase();
      if (normalized && !map.has(normalized)) map.set(normalized, normalized);
    }
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [cmsDoc.home.singleBagSection.needChips, formState.usageNeeds]);

  const nextComboOrder = useMemo(() => {
    if (combos.length === 0) return 1;
    return Math.max(...combos.map((c) => c.displayOrder)) + 1;
  }, [combos]);

  const resetUploadInputs = useCallback(() => {
    setPendingFile(null);
    setPendingImageUrl('');
    setUploadAltText('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, []);

  const populateFromDetail = useCallback(
    (detail: AdminProductDetailDto | AdminProductSummaryDto) => {
      setFormState(toComboFormState(detail));
      setComboComponents(
        detail.comboComponents?.map((c) => ({
          componentSku: c.sku,
          quantity: c.quantity,
        })) ?? [],
      );
      if ('images' in detail && detail.images) {
        setImages(detail.images);
      } else if (detail.primaryImageUrl) {
        setImages([
          {
            id: `preview-${detail.id}`,
            imageUrl: detail.primaryImageUrl,
            altText: detail.name,
            sortOrder: 1,
            isPrimary: true,
          },
        ]);
      } else {
        setImages([]);
      }
      setDetailTabs('detailTabs' in detail && detail.detailTabs ? detail.detailTabs : []);
      setSkuManuallyEdited(true);
      setSlugManuallyEdited(true);
      setDimensionsManuallyEdited(Boolean(detail.dimensionsLabel?.trim()));
      setBrokenImageIds({});
      setAltDrafts({});
      setMediaFeedback(null);
      resetUploadInputs();
    },
    [resetUploadInputs],
  );

  const openEditCombo = useCallback(
    (combo: AdminProductSummaryDto) => {
      detailAbortRef.current?.abort();
      setSelectedId(combo.id);
      setViewMode('editor');
      setPageFeedback(null);

      const detailKey = adminQueryKeys.productDetail(combo.id);
      const cached = getCachedQuery<AdminProductDetailDto>(detailKey, 60_000);
      if (cached) {
        populateFromDetail(cached.data);
        if (cached.isFresh || isUsingPreview) {
          setIsLoadingDetail(false);
          return;
        }
      } else {
        populateFromDetail(combo);
      }

      if (isUsingPreview) {
        setIsLoadingDetail(false);
        return;
      }

      const controller = new AbortController();
      detailAbortRef.current = controller;
      setIsLoadingDetail(true);

      void fetchCachedQuery(
        detailKey,
        (signal) => adminApi.getProductById(combo.id, { signal }),
        { staleMs: 60_000, signal: controller.signal },
      )
        .then((detail) => {
          if (!controller.signal.aborted) {
            populateFromDetail(detail);
          }
        })
        .catch((error: unknown) => {
          if (!isAbortError(error)) {
            // keep summary data
          }
        })
        .finally(() => {
          if (detailAbortRef.current === controller) {
            setIsLoadingDetail(false);
          }
        });
    },
    [isUsingPreview, populateFromDetail],
  );

  const openCreateCombo = useCallback(() => {
    detailAbortRef.current?.abort();
    setIsLoadingDetail(false);
    setSelectedId('__new__');
    setViewMode('editor');
    setFormState(createEmptyComboForm(nextComboOrder));
    setComboComponents([]);
    setImages([]);
    setDetailTabs([]);
    setAltDrafts({});
    setBrokenImageIds({});
    setSkuManuallyEdited(false);
    setSlugManuallyEdited(false);
    setDimensionsManuallyEdited(false);
    setPageFeedback(null);
    setMediaFeedback(null);
    resetUploadInputs();
  }, [nextComboOrder, resetUploadInputs]);

  const openDuplicateCombo = useCallback(
    (combo: AdminProductSummaryDto) => {
      detailAbortRef.current?.abort();
      setIsLoadingDetail(false);
      const base = toComboFormState(combo);
      const copyName = `${combo.name} (Mới)`;
      setSelectedId('__new__');
      setViewMode('editor');
      setSkuManuallyEdited(false);
      setSlugManuallyEdited(false);
      setDimensionsManuallyEdited(Boolean(base.dimensionsLabel));
      setFormState({
        ...base,
        name: copyName,
        sku: skuFromComboName(copyName),
        slug: slugifyVietnamese(copyName),
        displayOrder: String(nextComboOrder),
      });
      setComboComponents(
        combo.comboComponents?.map((c) => ({ componentSku: c.sku, quantity: c.quantity })) ?? [],
      );
      setImages([]);
      setDetailTabs([]);
      resetUploadInputs();
      setPendingImageUrl(combo.primaryImageUrl ?? '');
      setPageFeedback({
        tone: 'info',
        title: `Đã nhân bản từ “${combo.name}”`,
        detail: 'Chỉnh lại tên, thành phần hoặc giá bán rồi bấm “Tạo Gói Combo mới”.',
      });
    },
    [nextComboOrder, resetUploadInputs],
  );

  const loadData = useCallback(
    async (options?: { force?: boolean }) => {
      const force = options?.force ?? false;

      if (!force && isPreviewAuth) {
        setAllProducts(PREVIEW_PRODUCTS);
        setCmsDoc(PREVIEW_STOREFRONT_CONTENT);
        setSectionTitleDraft(PREVIEW_STOREFRONT_CONTENT.home.comboSection.titleTemplate);
        setSectionSubtitleDraft(PREVIEW_STOREFRONT_CONTENT.home.comboSection.subtitle);
        setHasLoaded(true);
        setIsRefreshing(false);
        setIsUsingPreview(true);
        return;
      }

      listAbortRef.current?.abort();
      const controller = new AbortController();
      listAbortRef.current = controller;
      setIsRefreshing(true);

      try {
        const [productsRes, cmsRes] = await Promise.all([
          fetchCachedQuery(
            productsKey,
            (signal) => adminApi.listProducts(undefined, { signal }),
            { force, signal: controller.signal },
          ),
          fetchCachedQuery(
            adminQueryKeys.storefrontContent(),
            (signal) => adminApi.getStorefrontContent({ signal }),
            { force, signal: controller.signal },
          ).catch(() => null),
        ]);

        if (controller.signal.aborted) return;

        setAllProducts(productsRes.items);
        setHasLoaded(true);
        setIsUsingPreview(false);

        if (cmsRes) {
          setCmsDoc(cmsRes.content);
          setSectionTitleDraft(cmsRes.content.home.comboSection.titleTemplate);
          setSectionSubtitleDraft(cmsRes.content.home.comboSection.subtitle);
        }
      } catch (error: unknown) {
        if (isAbortError(error) || controller.signal.aborted) return;

        setAllProducts(PREVIEW_PRODUCTS);
        setCmsDoc(PREVIEW_STOREFRONT_CONTENT);
        setSectionTitleDraft(PREVIEW_STOREFRONT_CONTENT.home.comboSection.titleTemplate);
        setSectionSubtitleDraft(PREVIEW_STOREFRONT_CONTENT.home.comboSection.subtitle);
        setHasLoaded(true);
        setIsUsingPreview(true);
        setPageFeedback({
          tone: 'info',
          title: 'Đang hiển thị Gói Combo mẫu để xem trước',
          detail:
            error instanceof ApiError
              ? `Chưa kết nối được máy chủ (HTTP ${error.status || 'OFFLINE'}).`
              : 'Chưa kết nối được hệ thống quản trị.',
        });
      } finally {
        if (listAbortRef.current === controller) {
          setIsRefreshing(false);
        }
      }
    },
    [isPreviewAuth, productsKey],
  );

  useEffect(() => {
    void loadData();
    return () => {
      listAbortRef.current?.abort();
      detailAbortRef.current?.abort();
    };
  }, [loadData]);

  // Precompute metrics per combo card
  const combosWithMetrics = useMemo(
    () =>
      combos.map((combo) => {
        const hasComponents = (combo.comboComponents?.length ?? 0) > 0;
        const computed = computeComboMetrics(
          (combo.comboComponents ?? []).map((c) => ({
            componentSku: c.sku,
            quantity: c.quantity,
          })),
          productBySku,
        );
        const availableSets = hasComponents ? computed.bomStock : (combo.stockQuantity ?? 0);
        const cardStatus = resolveComboCardStatus(combo, availableSets);
        const savingsVnd =
          !computed.hasMissingPrice && combo.priceVnd !== null && computed.separatePrice > combo.priceVnd
            ? computed.separatePrice - combo.priceVnd
            : 0;
        const savingsPct =
          savingsVnd > 0 && computed.separatePrice > 0
            ? Math.round((savingsVnd / computed.separatePrice) * 100)
            : 0;

        return {
          combo,
          computed,
          availableSets,
          cardStatus,
          savingsVnd,
          savingsPct,
        };
      }),
    [combos, productBySku],
  );

  const stats = useMemo(() => {
    let visible = 0;
    let ready = 0;
    let needsAttention = 0;
    let hidden = 0;

    for (const item of combosWithMetrics) {
      if (item.combo.saleStatus === 'Discontinued') {
        hidden += 1;
      } else {
        visible += 1;
        if (item.cardStatus.tone === 'success') ready += 1;
        if (
          item.availableSets <= (item.combo.lowStockThreshold ?? 5) ||
          item.combo.priceVnd === null ||
          item.combo.isSamplePrice ||
          item.combo.saleStatus !== 'Available'
        ) {
          needsAttention += 1;
        }
      }
    }

    return { total: combos.length, visible, ready, needsAttention, hidden };
  }, [combos.length, combosWithMetrics]);

  const resolvedSectionTitle = useMemo(() => {
    const count = stats.visible > 0 ? stats.visible : 5;
    return (sectionTitleDraft || '{count} combo theo nhu cầu').replace(/\{count\}/g, String(count));
  }, [sectionTitleDraft, stats.visible]);

  const filteredCombos = useMemo(() => {
    const kw = deferredSearch.trim().toLowerCase();
    return combosWithMetrics.filter(({ combo, availableSets, cardStatus }) => {
      if (overviewFilter === 'active' && cardStatus.tone !== 'success') return false;
      if (
        overviewFilter === 'attention' &&
        (combo.saleStatus === 'Discontinued' ||
          (availableSets > (combo.lowStockThreshold ?? 5) &&
            combo.priceVnd !== null &&
            !combo.isSamplePrice &&
            combo.saleStatus === 'Available'))
      ) {
        return false;
      }
      if (overviewFilter === 'hidden' && combo.saleStatus !== 'Discontinued') return false;
      if (kw) {
        const hay = [combo.name, combo.sku, combo.dimensionsLabel ?? '', combo.shortDescription ?? '']
          .join(' ')
          .toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [combosWithMetrics, deferredSearch, overviewFilter]);

  const editorMetrics = useMemo(
    () => computeComboMetrics(comboComponents, productBySku),
    [comboComponents, productBySku],
  );

  const componentQtyBySku = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of comboComponents) {
      map.set(item.componentSku.toUpperCase(), item.quantity);
    }
    return map;
  }, [comboComponents]);

  const parsedPriceVnd = useMemo(() => {
    const trimmed = formState.priceInput.trim();
    if (!trimmed) return null;
    const val = Number(trimmed);
    return Number.isFinite(val) && val >= 0 ? Math.round(val) : null;
  }, [formState.priceInput]);

  const previewCardImageUrl = useMemo(() => {
    if (pendingPreviewUrl) return pendingPreviewUrl;
    if (selectedId === '__new__' && pendingImageUrl.trim()) return pendingImageUrl.trim();
    const primary = resolvePrimaryImageUrl(images);
    if (primary) return primary;
    if (pendingImageUrl.trim()) return pendingImageUrl.trim();
    return null;
  }, [images, pendingImageUrl, pendingPreviewUrl, selectedId]);

  const isCreateMode = selectedId === '__new__';

  function setComponentQuantity(componentSku: string, nextQty: number) {
    const clamped = Math.max(0, Math.min(999, Math.round(nextQty)));
    const upper = componentSku.toUpperCase();

    let nextList: UpsertComboComponentRequest[];
    if (clamped === 0) {
      nextList = comboComponents.filter((item) => item.componentSku.toUpperCase() !== upper);
    } else {
      const exists = comboComponents.some((item) => item.componentSku.toUpperCase() === upper);
      nextList = exists
        ? comboComponents.map((item) =>
            item.componentSku.toUpperCase() === upper ? { ...item, quantity: clamped } : item,
          )
        : [...comboComponents, { componentSku: upper, quantity: clamped }];
    }

    setComboComponents(nextList);

    if (!dimensionsManuallyEdited) {
      const previewLines = computeComboMetrics(nextList, productBySku).lines;
      setFormState((prev) => ({ ...prev, dimensionsLabel: buildAutoDimensionsLabel(previewLines) }));
    }
  }

  function handleNameChange(nextName: string) {
    setFormState((prev) => ({
      ...prev,
      name: nextName,
      slug: isCreateMode && !slugManuallyEdited ? slugifyVietnamese(nextName) : prev.slug,
      sku: isCreateMode && !skuManuallyEdited ? skuFromComboName(nextName) : prev.sku,
    }));
  }

  function toggleUsageNeed(needId: string) {
    setFormState((prev) => {
      const exists = prev.usageNeeds.some((n) => n.toLowerCase() === needId.toLowerCase());
      return {
        ...prev,
        usageNeeds: exists
          ? prev.usageNeeds.filter((n) => n.toLowerCase() !== needId.toLowerCase())
          : [...prev.usageNeeds, needId],
      };
    });
  }

  function applyDiscountPreset(percent: number) {
    if (editorMetrics.hasMissingPrice || editorMetrics.separatePrice <= 0) return;
    const discounted = Math.round((editorMetrics.separatePrice * (1 - percent / 100)) / 1000) * 1000;
    setFormState((prev) => ({
      ...prev,
      priceInput: String(Math.max(1000, discounted)),
    }));
  }

  function handleAutoFillShortDescription() {
    const generated = buildSuggestedShortDescription(editorMetrics.lines);
    if (!generated) return;
    setFormState((prev) => ({ ...prev, shortDescription: generated }));
  }

  function handleAutoFillDimensions() {
    const autoLabel = buildAutoDimensionsLabel(editorMetrics.lines);
    setDimensionsManuallyEdited(false);
    setFormState((prev) => ({ ...prev, dimensionsLabel: autoLabel }));
  }

  async function handleSaveSectionMeta() {
    if (isUsingPreview) {
      setSectionModalOpen(false);
      setPageFeedback({
        tone: 'warning',
        title: 'Đã thử thay đổi trên chế độ xem trước',
        detail: 'Đăng nhập quản trị để lưu tiêu đề mục Combo xuống trang chủ thật.',
      });
      return;
    }

    setIsSavingSectionMeta(true);
    setPageFeedback(null);
    try {
      const latestDoc = await adminApi
        .getStorefrontContent()
        .then((r) => r.content)
        .catch(() => cmsDoc);
      const nextDoc: StorefrontContentDocument = {
        ...latestDoc,
        home: {
          ...latestDoc.home,
          comboSection: {
            titleTemplate: sectionTitleDraft.trim() || '{count} combo theo nhu cầu',
            subtitle: sectionSubtitleDraft.trim(),
          },
        },
      };
      const saved = await adminApi.updateStorefrontContent(nextDoc);
      setCmsDoc(saved.content);
      setSectionTitleDraft(saved.content.home.comboSection.titleTemplate);
      setSectionSubtitleDraft(saved.content.home.comboSection.subtitle);
      invalidateQueryKey(adminQueryKeys.storefrontContent());
      setSectionModalOpen(false);
      setPageFeedback({
        tone: 'success',
        title: 'Đã cập nhật tiêu đề mục Combo trên trang chủ',
        detail: `Trang chủ sẽ hiển thị tiêu đề “${saved.content.home.comboSection.titleTemplate.replace(/\{count\}/g, String(stats.visible || 5))}”.`,
      });
    } catch (error: unknown) {
      setPageFeedback({
        tone: 'danger',
        title: 'Không thể lưu tiêu đề mục Combo',
        detail: error instanceof ApiError ? error.message : 'Lỗi kết nối hệ thống.',
      });
    } finally {
      setIsSavingSectionMeta(false);
    }
  }

  async function handleMoveCombo(comboId: string, delta: -1 | 1) {
    const idx = combos.findIndex((c) => c.id === comboId);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= combos.length) return;

    const reorderedCombos = [...combos];
    const [moved] = reorderedCombos.splice(idx, 1);
    reorderedCombos.splice(targetIdx, 0, moved);

    const payloadItems = reorderedCombos.map((c, index) => ({
      id: c.id,
      displayOrder: index + 1,
    }));
    const orderById = new Map(payloadItems.map((i) => [i.id, i.displayOrder]));

    setAllProducts((prev) => {
      const next = prev.map((item) =>
        orderById.has(item.id) ? { ...item, displayOrder: orderById.get(item.id)! } : item,
      );
      setCachedQuery<AdminProductListResponse>(productsKey, {
        items: next,
        totalCount: next.length,
      });
      return next;
    });

    if (isUsingPreview) return;

    setIsReordering(true);
    try {
      await adminApi.reorderProducts({ items: payloadItems });
      invalidateQueryPrefix('products:');
    } catch (error: unknown) {
      if (error instanceof ApiError && (error.status === 404 || error.status === 405)) {
        try {
          const changedIds = [combos[idx].id, combos[targetIdx].id];
          await Promise.all(
            changedIds.map(async (id) => {
              const detail = await adminApi.getProductById(id);
              await adminApi.updateProduct(id, {
                sku: detail.sku,
                slug: detail.slug,
                name: detail.name,
                type: detail.type,
                usageNeeds: detail.usageNeeds,
                dimensionsLabel: detail.dimensionsLabel,
                shortDescription: detail.shortDescription,
                description: detail.description,
                usageGuide: detail.usageGuide,
                warrantyInfo: detail.warrantyInfo,
                priceVnd: detail.priceVnd,
                isSamplePrice: detail.isSamplePrice,
                saleStatus: detail.saleStatus,
                displayOrder: orderById.get(id) ?? detail.displayOrder,
                comboComponents: detail.comboComponents?.map((c) => ({
                  componentSku: c.sku,
                  quantity: c.quantity,
                })),
                lowStockThreshold: detail.lowStockThreshold,
                suitableItems: detail.suitableItems,
                detailTabs: detail.detailTabs,
              });
            }),
          );
          invalidateQueryPrefix('products:');
          return;
        } catch {
          // fall through
        }
      }
      setPageFeedback({
        tone: 'danger',
        title: 'Không thể lưu thứ tự Gói Combo',
        detail: error instanceof ApiError ? error.message : 'Lỗi kết nối hệ thống.',
      });
      void loadData({ force: true });
    } finally {
      setIsReordering(false);
    }
  }

  async function handleSaveCombo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPageFeedback(null);

    if (!formState.name.trim() || !formState.sku.trim() || !formState.slug.trim()) {
      setPageFeedback({
        tone: 'danger',
        title: 'Thiếu thông tin bắt buộc',
        detail: 'Vui lòng nhập đầy đủ Tên Gói Combo, Mã SKU và Đường dẫn URL.',
      });
      return;
    }

    const activeComponents = comboComponents.filter((c) => c.quantity > 0);
    if (activeComponents.length === 0) {
      setPageFeedback({
        tone: 'danger',
        title: 'Chưa chọn túi lẻ hoặc bơm trong gói',
        detail: 'Hãy chọn ít nhất 1 sản phẩm ở mục 1 bên trên.',
      });
      return;
    }

    if (formState.saleStatus === 'Available' && (parsedPriceVnd === null || parsedPriceVnd <= 0)) {
      setPageFeedback({
        tone: 'danger',
        title: 'Thiếu giá bán để mở bán Gói Combo',
        detail: 'Hãy nhập Giá bán lớn hơn 0 VND hoặc đổi trạng thái sang Chờ chốt giá.',
      });
      return;
    }

    if (isUsingPreview) {
      setPageFeedback({
        tone: 'warning',
        title: 'Cần đăng nhập quản trị để lưu Gói Combo',
        detail: 'Hãy đăng nhập quản trị để đồng bộ Gói Combo lên cửa hàng bán lẻ.',
      });
      return;
    }

    const displayOrder = Number.parseInt(formState.displayOrder, 10) || nextComboOrder;
    const lowStockThreshold = Math.max(0, Number.parseInt(formState.lowStockThreshold, 10) || 5);
    const computedDims =
      formState.dimensionsLabel.trim() || buildAutoDimensionsLabel(editorMetrics.lines) || null;

    const payload: UpsertAdminProductRequest = {
      sku: formState.sku.trim().toUpperCase(),
      slug: formState.slug.trim().toLowerCase(),
      name: formState.name.trim(),
      type: 'Combo',
      usageNeeds: formState.usageNeeds,
      dimensionsLabel: computedDims,
      shortDescription: formState.shortDescription.trim() || null,
      description: formState.description.trim() || null,
      usageGuide: formState.usageGuide.trim() || null,
      warrantyInfo: formState.warrantyInfo.trim() || null,
      priceVnd: parsedPriceVnd,
      isSamplePrice: formState.isSamplePrice,
      saleStatus: formState.saleStatus,
      displayOrder,
      comboComponents: activeComponents,
      lowStockThreshold,
      detailTabs: detailTabs
        .filter((tab) => tab.title.trim().length > 0)
        .map((tab, idx) => ({
          id: tab.id.trim() || `tab-${idx + 1}`,
          title: tab.title.trim(),
          content: tab.content,
        })),
    };

    const wasCreate = isCreateMode;
    setIsSaving(true);
    try {
      let saved = wasCreate
        ? await adminApi.createProduct(payload)
        : await adminApi.updateProduct(selectedId, payload);

      let imageWarning: string | null = null;
      if (pendingFile) {
        try {
          const uploaded = await adminApi.uploadProductImage(saved.id, pendingFile, {
            altText: uploadAltText.trim() || saved.name,
            isPrimary: wasCreate ? true : uploadAsPrimary,
          });
          const nextImages =
            wasCreate || uploadAsPrimary
              ? [...images.map((img) => ({ ...img, isPrimary: false })), uploaded]
              : [...images, uploaded];
          setImages(nextImages);
          saved = { ...saved, primaryImageUrl: resolvePrimaryImageUrl(nextImages) };
          resetUploadInputs();
        } catch (uploadError: unknown) {
          imageWarning =
            uploadError instanceof ApiError
              ? uploadError.message
              : 'Đã lưu Combo nhưng tải ảnh lên chưa thành công.';
        }
      } else if (wasCreate && pendingImageUrl.trim()) {
        try {
          const attached = await adminApi.addProductImageByUrl(saved.id, {
            imageUrl: pendingImageUrl.trim(),
            altText: uploadAltText.trim() || saved.name,
            isPrimary: true,
          });
          setImages([attached]);
          saved = { ...saved, primaryImageUrl: attached.imageUrl };
          resetUploadInputs();
        } catch (urlError: unknown) {
          imageWarning =
            urlError instanceof ApiError
              ? urlError.message
              : 'Đã tạo Combo nhưng không thể gắn đường dẫn ảnh.';
        }
      }

      setAllProducts((prev) => {
        const exists = prev.some((item) => item.id === saved.id);
        const next = exists
          ? prev.map((item) => (item.id === saved.id ? saved : item))
          : [...prev, saved];
        setCachedQuery<AdminProductListResponse>(productsKey, {
          items: next,
          totalCount: next.length,
        });
        return next;
      });

      invalidateQueryKey(adminQueryKeys.productDetail(saved.id));
      invalidateQueryPrefix('inventory:');
      invalidateQueryPrefix('dashboard:');

      setSelectedId(saved.id);
      setSkuManuallyEdited(true);
      setSlugManuallyEdited(true);
      setViewMode('grid');

      setPageFeedback({
        tone: imageWarning ? 'warning' : 'success',
        title: imageWarning
          ? wasCreate
            ? 'Đã tạo Gói Combo (cần kiểm tra ảnh)'
            : 'Đã lưu Gói Combo (lỗi ảnh)'
          : wasCreate
            ? `Đã thêm Gói Combo “${saved.name}”`
            : `Đã lưu cập nhật “${saved.name}”`,
        detail:
          imageWarning ??
          (saved.saleStatus === 'Discontinued'
            ? 'Gói Combo đang ở trạng thái Ẩn khỏi trang chủ.'
            : 'Thẻ Gói Combo đã đồng bộ trực tiếp lên trang chủ bán lẻ.'),
        storefrontSlug: saved.slug,
      });
    } catch (error: unknown) {
      setPageFeedback({
        tone: 'danger',
        title: wasCreate ? 'Không thể tạo Gói Combo mới' : 'Không thể lưu thay đổi',
        detail: error instanceof ApiError ? error.message : 'Lỗi kết nối hệ thống.',
      });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeleteCombo() {
    if (isCreateMode || isUsingPreview) return;
    const confirmed = window.confirm(
      `Xác nhận xóa vĩnh viễn Gói Combo "${formState.name}" (${formState.sku})?\n(Nếu gói đã có đơn hàng, hãy đổi trạng thái sang Ẩn khỏi trang chủ.)`,
    );
    if (!confirmed) return;

    setIsDeleting(true);
    setPageFeedback(null);
    try {
      await adminApi.deleteProduct(selectedId);
      setAllProducts((prev) => {
        const next = prev.filter((item) => item.id !== selectedId);
        setCachedQuery<AdminProductListResponse>(productsKey, {
          items: next,
          totalCount: next.length,
        });
        return next;
      });
      invalidateQueryPrefix('products:');
      invalidateQueryPrefix('inventory:');
      invalidateQueryPrefix('dashboard:');
      setViewMode('grid');
      setPageFeedback({
        tone: 'success',
        title: 'Đã xóa Gói Combo khỏi danh mục',
        detail: `Gói ${formState.name} đã được gỡ bỏ khỏi trang chủ.`,
      });
    } catch (error: unknown) {
      setPageFeedback({
        tone: 'danger',
        title: 'Không thể xóa Gói Combo',
        detail:
          error instanceof ApiError
            ? error.message
            : 'Combo đang có trong đơn hàng. Hãy chuyển trạng thái sang Ẩn (Ngừng kinh doanh).',
      });
    } finally {
      setIsDeleting(false);
    }
  }

  // Image handlers for existing combo
  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setMediaFeedback(null);
    setPendingFile(event.target.files?.[0] ?? null);
  }

  const syncPrimaryImageInList = useCallback(
    (productId: string, nextImages: AdminProductImageDto[]) => {
      const nextPrimary = resolvePrimaryImageUrl(nextImages);
      setAllProducts((prev) => {
        const next = prev.map((item) =>
          item.id === productId ? { ...item, primaryImageUrl: nextPrimary } : item,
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

  async function handleUploadImageNow() {
    if (isCreateMode || !pendingFile || isUsingPreview) return;
    setMediaFeedback(null);
    setIsMediaBusy(true);
    try {
      const uploaded = await adminApi.uploadProductImage(selectedId, pendingFile, {
        altText: uploadAltText.trim() || formState.name.trim() || undefined,
        isPrimary: uploadAsPrimary,
      });
      const nextImages = uploadAsPrimary
        ? [...images.map((img) => ({ ...img, isPrimary: false })), uploaded]
        : [...images, uploaded];
      setImages(nextImages);
      syncPrimaryImageInList(selectedId, nextImages);
      invalidateQueryKey(adminQueryKeys.productDetail(selectedId));
      resetUploadInputs();
      setMediaFeedback({
        tone: 'success',
        title: 'Đã tải ảnh lên thành công',
        detail: uploadAsPrimary
          ? 'Ảnh mới đã đặt làm ảnh chính hiển thị trên thẻ trang chủ.'
          : 'Ảnh đã thêm vào thư viện chi tiết Combo.',
      });
    } catch (error: unknown) {
      setMediaFeedback({
        tone: 'danger',
        title: 'Không thể tải ảnh lên',
        detail: error instanceof ApiError ? error.message : 'Lỗi tải ảnh lên hệ thống.',
      });
    } finally {
      setIsMediaBusy(false);
    }
  }

  async function handleAttachUrlNow(urlOverride?: string) {
    const targetUrl = (urlOverride ?? pendingImageUrl).trim();
    if (!targetUrl) return;

    if (isCreateMode) {
      setPendingFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setPendingImageUrl(targetUrl);
      return;
    }

    if (isUsingPreview) return;
    setMediaFeedback(null);
    setIsMediaBusy(true);
    try {
      const added = await adminApi.addProductImageByUrl(selectedId, {
        imageUrl: targetUrl,
        altText: uploadAltText.trim() || formState.name.trim() || undefined,
        isPrimary: uploadAsPrimary,
      });
      const nextImages = uploadAsPrimary
        ? [...images.map((img) => ({ ...img, isPrimary: false })), added]
        : [...images, added];
      setImages(nextImages);
      syncPrimaryImageInList(selectedId, nextImages);
      invalidateQueryKey(adminQueryKeys.productDetail(selectedId));
      setPendingImageUrl('');
      setUploadAltText('');
      setMediaFeedback({
        tone: 'success',
        title: 'Đã gắn ảnh theo đường dẫn',
        detail: 'Ảnh đã lưu vào thư viện Gói Combo.',
      });
    } catch (error: unknown) {
      setMediaFeedback({
        tone: 'danger',
        title: 'Không thể gắn đường dẫn ảnh',
        detail: error instanceof ApiError ? error.message : 'Đường dẫn ảnh không hợp lệ.',
      });
    } finally {
      setIsMediaBusy(false);
    }
  }

  async function handleSetPrimaryImage(imageId: string) {
    if (isCreateMode || isUsingPreview) return;
    setMediaFeedback(null);
    setIsMediaBusy(true);
    try {
      const updated = await adminApi.setPrimaryProductImage(selectedId, imageId);
      setImages(updated);
      syncPrimaryImageInList(selectedId, updated);
      invalidateQueryKey(adminQueryKeys.productDetail(selectedId));
    } catch (error: unknown) {
      setMediaFeedback({
        tone: 'danger',
        title: 'Không thể đặt ảnh chính',
        detail: error instanceof ApiError ? error.message : 'Lỗi cập nhật ảnh chính.',
      });
    } finally {
      setIsMediaBusy(false);
    }
  }

  async function handleSaveImageMeta(imageId: string, nextSortOrder?: number) {
    if (isCreateMode || isUsingPreview) return;
    const current = images.find((img) => img.id === imageId);
    if (!current) return;
    setMediaFeedback(null);
    setIsMediaBusy(true);
    try {
      const updated = await adminApi.updateProductImage(selectedId, imageId, {
        altText: altDrafts[imageId] ?? current.altText,
        sortOrder: nextSortOrder ?? current.sortOrder,
      });
      setImages(updated);
      syncPrimaryImageInList(selectedId, updated);
      invalidateQueryKey(adminQueryKeys.productDetail(selectedId));
    } catch (error: unknown) {
      setMediaFeedback({
        tone: 'danger',
        title: 'Không thể cập nhật ảnh',
        detail: error instanceof ApiError ? error.message : 'Lỗi cập nhật thông tin ảnh.',
      });
    } finally {
      setIsMediaBusy(false);
    }
  }

  async function handleDeleteImage(imageId: string) {
    if (isCreateMode || isUsingPreview) return;
    setMediaFeedback(null);
    setIsMediaBusy(true);
    try {
      await adminApi.deleteProductImage(selectedId, imageId);
      const remaining = images.filter((img) => img.id !== imageId);
      if (remaining.length > 0 && !remaining.some((img) => img.isPrimary)) {
        remaining[0] = { ...remaining[0], isPrimary: true };
      }
      setImages(remaining);
      syncPrimaryImageInList(selectedId, remaining);
      invalidateQueryKey(adminQueryKeys.productDetail(selectedId));
    } catch (error: unknown) {
      setMediaFeedback({
        tone: 'danger',
        title: 'Không thể xóa ảnh',
        detail: error instanceof ApiError ? error.message : 'Lỗi xóa ảnh Combo.',
      });
    } finally {
      setIsMediaBusy(false);
    }
  }

  function jumpToSection(elementId: string) {
    document.getElementById(elementId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // =========================================================================
  // RENDER: EDITOR VIEW (2-Column Spacious, ALL Fields Visible)
  // =========================================================================
  if (viewMode === 'editor') {
    return (
      <div className={styles.stack}>
        <div className={styles.editorTopBar}>
          <div className={styles.editorTopLeft}>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<ArrowLeftIcon size={15} />}
              onClick={() => setViewMode('grid')}
            >
              Danh sách Gói Combo
            </Button>
            <div>
              <h1 className={styles.editorTitle}>
                <span>{isCreateMode ? 'Tạo Gói Combo mới' : formState.name || 'Chỉnh sửa Combo'}</span>
                <Badge tone={isCreateMode ? 'success' : 'info'}>
                  {isCreateMode ? 'Tạo mới' : formState.sku}
                </Badge>
              </h1>
              <p className={styles.editorSub}>
                {isLoadingDetail
                  ? 'Đang tải đầy đủ chi tiết & thư viện ảnh...'
                  : 'Hiển thị đầy đủ tất cả trường trên 1 trang — điền một mạch và xem trước ngay bên phải.'}
              </p>
            </div>
          </div>

          <div className={styles.editorTopActions}>
            {!isCreateMode && formState.slug.trim() ? (
              <a
                href={`${STOREFRONT_URL}/san-pham/${encodeURIComponent(formState.slug.trim())}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  rightIcon={<ExternalLinkIcon size={13} />}
                >
                  Xem trên web
                </Button>
              </a>
            ) : null}
            {!isCreateMode && !isUsingPreview ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={<TrashIcon size={14} />}
                isLoading={isDeleting}
                disabled={isSaving}
                onClick={() => void handleDeleteCombo()}
              >
                Xóa gói
              </Button>
            ) : null}
            <Button
              type="submit"
              form="combo-editor-form"
              variant="primary"
              size="md"
              isLoading={isSaving}
              disabled={isLoadingDetail || isMediaBusy}
            >
              {isCreateMode ? 'Tạo Gói Combo mới' : 'Lưu thay đổi'}
            </Button>
          </div>
        </div>

        {pageFeedback && (
          <Alert
            tone={pageFeedback.tone}
            title={pageFeedback.title}
            description={pageFeedback.detail}
          />
        )}

        {/* Quick-jump navigation pills (all sections stay 100% visible) */}
        <div className={styles.quickJumpBar}>
          <span className={styles.quickJumpLabel}>Đi nhanh tới:</span>
          <button type="button" className={styles.quickJumpBtn} onClick={() => jumpToSection('combo-sec-1')}>
            1. Chọn túi &amp; bơm
          </button>
          <button type="button" className={styles.quickJumpBtn} onClick={() => jumpToSection('combo-sec-2')}>
            2. Tên, Giá &amp; Hiển thị
          </button>
          <button type="button" className={styles.quickJumpBtn} onClick={() => jumpToSection('combo-sec-3')}>
            3. Hình ảnh &amp; Mã quản lý
          </button>
          <button type="button" className={styles.quickJumpBtn} onClick={() => jumpToSection('combo-sec-4')}>
            4. Mô tả, Cách dùng &amp; Bảo hành
          </button>
        </div>

        <form id="combo-editor-form" onSubmit={handleSaveCombo} className={styles.editorWithPreview}>
          <div className={styles.editorFormsStack}>
            {/* SECTION 1: COMPONENTS */}
            <div id="combo-sec-1">
              <Panel
                title="1. Chọn túi lẻ & bơm có trong gói"
                subtitle="Bấm + / − để chọn số lượng. Giá mua lẻ và số bộ ghép tối đa sẽ tự tính ngay bên dưới."
                actions={
                  <Link to="/kho-hang">
                    <Button type="button" variant="ghost" size="sm" leftIcon={<WarehouseIcon size={14} />}>
                      Xem kho hàng
                    </Button>
                  </Link>
                }
              >
                <div className={styles.stack}>
                  <div className={styles.componentGroup}>
                    <span className={styles.componentGroupLabel}>
                      Cỡ túi lẻ ({singleBagOptions.length})
                    </span>
                    <div className={styles.componentGrid}>
                      {singleBagOptions.map((bag) => {
                        const qty = componentQtyBySku.get(bag.sku.toUpperCase()) ?? 0;
                        const sizeLabel = normalizeDimensionLabel(bag.dimensionsLabel) ?? bag.name;
                        return (
                          <div
                            key={bag.sku}
                            className={`${styles.componentTile} ${
                              qty > 0 ? styles.componentTileSelected : ''
                            }`}
                          >
                            <div className={styles.componentTileInfo}>
                              <span className={styles.componentTileName} title={bag.name}>
                                Túi {sizeLabel}
                              </span>
                              <span className={styles.componentTileMeta}>
                                {bag.priceVnd !== null ? formatCompactVnd(bag.priceVnd) : 'Chưa có giá'}{' '}
                                · còn {bag.stockQuantity ?? 0}
                              </span>
                            </div>
                            <div className={styles.stepper}>
                              <button
                                type="button"
                                className={styles.stepperBtn}
                                aria-label={`Giảm ${bag.name}`}
                                disabled={qty <= 0 || isSaving}
                                onClick={() => setComponentQuantity(bag.sku, qty - 1)}
                              >
                                −
                              </button>
                              <input
                                type="number"
                                min="0"
                                max="999"
                                aria-label={`Số lượng ${bag.name}`}
                                className={styles.stepperInput}
                                value={qty}
                                onChange={(e) =>
                                  setComponentQuantity(bag.sku, Number.parseInt(e.target.value, 10) || 0)
                                }
                                disabled={isSaving}
                              />
                              <button
                                type="button"
                                className={styles.stepperBtn}
                                aria-label={`Tăng ${bag.name}`}
                                disabled={isSaving}
                                onClick={() => setComponentQuantity(bag.sku, qty + 1)}
                              >
                                +
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className={styles.componentGroup}>
                    <span className={styles.componentGroupLabel}>
                      Bơm hút kèm theo ({pumpOptions.length})
                    </span>
                    <div className={styles.componentGrid}>
                      {pumpOptions.map((pump) => {
                        const qty = componentQtyBySku.get(pump.sku.toUpperCase()) ?? 0;
                        return (
                          <div
                            key={pump.sku}
                            className={`${styles.componentTile} ${
                              qty > 0 ? styles.componentTileSelected : ''
                            }`}
                          >
                            <div className={styles.componentTileInfo}>
                              <span className={styles.componentTileName} title={pump.name}>
                                {pump.name}
                              </span>
                              <span className={styles.componentTileMeta}>
                                {pump.priceVnd !== null ? formatCompactVnd(pump.priceVnd) : 'Chưa có giá'}{' '}
                                · còn {pump.stockQuantity ?? 0}
                              </span>
                            </div>
                            <div className={styles.stepper}>
                              <button
                                type="button"
                                className={styles.stepperBtn}
                                aria-label={`Giảm ${pump.name}`}
                                disabled={qty <= 0 || isSaving}
                                onClick={() => setComponentQuantity(pump.sku, qty - 1)}
                              >
                                −
                              </button>
                              <input
                                type="number"
                                min="0"
                                max="999"
                                aria-label={`Số lượng ${pump.name}`}
                                className={styles.stepperInput}
                                value={qty}
                                onChange={(e) =>
                                  setComponentQuantity(pump.sku, Number.parseInt(e.target.value, 10) || 0)
                                }
                                disabled={isSaving}
                              />
                              <button
                                type="button"
                                className={styles.stepperBtn}
                                aria-label={`Tăng ${pump.name}`}
                                disabled={isSaving}
                                onClick={() => setComponentQuantity(pump.sku, qty + 1)}
                              >
                                +
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {accessoryOptions.length > 0 && (
                    <div className={styles.componentGroup}>
                      <span className={styles.componentGroupLabel}>
                        Phụ kiện bổ sung ({accessoryOptions.length})
                      </span>
                      <div className={styles.componentGrid}>
                        {accessoryOptions.map((acc) => {
                          const qty = componentQtyBySku.get(acc.sku.toUpperCase()) ?? 0;
                          return (
                            <div
                              key={acc.sku}
                              className={`${styles.componentTile} ${
                                qty > 0 ? styles.componentTileSelected : ''
                              }`}
                            >
                              <div className={styles.componentTileInfo}>
                                <span className={styles.componentTileName} title={acc.name}>
                                  {acc.name}
                                </span>
                                <span className={styles.componentTileMeta}>
                                  {acc.priceVnd !== null ? formatCompactVnd(acc.priceVnd) : 'Chưa có giá'}{' '}
                                  · còn {acc.stockQuantity ?? 0}
                                </span>
                              </div>
                              <div className={styles.stepper}>
                                <button
                                  type="button"
                                  className={styles.stepperBtn}
                                  disabled={qty <= 0 || isSaving}
                                  onClick={() => setComponentQuantity(acc.sku, qty - 1)}
                                >
                                  −
                                </button>
                                <input
                                  type="number"
                                  min="0"
                                  max="999"
                                  className={styles.stepperInput}
                                  value={qty}
                                  onChange={(e) =>
                                    setComponentQuantity(acc.sku, Number.parseInt(e.target.value, 10) || 0)
                                  }
                                  disabled={isSaving}
                                />
                                <button
                                  type="button"
                                  className={styles.stepperBtn}
                                  disabled={isSaving}
                                  onClick={() => setComponentQuantity(acc.sku, qty + 1)}
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className={styles.bomSummaryBar}>
                    <div className={styles.bomMetric}>
                      <span className={styles.bomMetricLabel}>Thành phần đã chọn</span>
                      <span className={styles.bomMetricValue}>
                        {editorMetrics.lines.length === 0
                          ? 'Chưa chọn'
                          : buildAutoDimensionsLabel(editorMetrics.lines)}
                      </span>
                      <span className={styles.bomMetricHint}>
                        {editorMetrics.lines.length} loại sản phẩm
                      </span>
                    </div>

                    <div className={styles.bomMetric}>
                      <span className={styles.bomMetricLabel}>Tổng mua lẻ từng món</span>
                      <span className={styles.bomMetricValue}>
                        {editorMetrics.lines.length === 0
                          ? '0đ'
                          : editorMetrics.hasMissingPrice
                            ? 'Có món chưa có giá'
                            : formatCompactVnd(editorMetrics.separatePrice)}
                      </span>
                      <span className={styles.bomMetricHint}>Dùng để hiện giá gạch ngang so sánh</span>
                    </div>

                    <div className={styles.bomMetric}>
                      <span className={styles.bomMetricLabel}>Kho hiện ghép được tối đa</span>
                      <span className={styles.bomMetricValue}>
                        {editorMetrics.lines.length === 0 ? '—' : `${editorMetrics.bomStock} bộ`}
                      </span>
                      <span className={styles.bomMetricHint}>
                        {editorMetrics.limitingName
                          ? `Giới hạn bởi: ${editorMetrics.limitingName}`
                          : 'Tự tính từ kho túi lẻ & bơm'}
                      </span>
                    </div>
                  </div>
                </div>
              </Panel>
            </div>

            {/* SECTION 2: NAME, PRICING & DISPLAY */}
            <div id="combo-sec-2">
              <Panel
                title="2. Tên gói, Giá bán ưu đãi & Trạng thái hiển thị"
                subtitle="Đặt giá thấp hơn tổng mua lẻ để tự động hiển thị mức tiết kiệm cho khách."
              >
                <div className={styles.stack}>
                  <div className={styles.formGrid2}>
                    <FormField id="combo-name" label="Tên Gói Combo" required>
                      <input
                        ref={nameInputRef}
                        id="combo-name"
                        type="text"
                        className="admin-input"
                        placeholder="VD: Combo Du Lịch Gọn Nhẹ..."
                        value={formState.name}
                        onChange={(e) => handleNameChange(e.target.value)}
                        disabled={isSaving}
                      />
                    </FormField>

                    <div>
                      <div className={styles.fieldRowHeader}>
                        <label
                          htmlFor="combo-dims"
                          style={{ fontSize: 'var(--admin-text-sm)', fontWeight: 600 }}
                        >
                          Quy cách tóm tắt
                        </label>
                        <button
                          type="button"
                          className={styles.inlineHelperBtn}
                          disabled={editorMetrics.lines.length === 0 || isSaving}
                          onClick={handleAutoFillDimensions}
                        >
                          Tự điền
                        </button>
                      </div>
                      <input
                        id="combo-dims"
                        type="text"
                        className="admin-input"
                        style={{ marginTop: 6 }}
                        placeholder="VD: 5 túi + 1 bơm tay"
                        value={formState.dimensionsLabel}
                        onChange={(e) => {
                          setDimensionsManuallyEdited(true);
                          setFormState((prev) => ({ ...prev, dimensionsLabel: e.target.value }));
                        }}
                        disabled={isSaving}
                      />
                    </div>
                  </div>

                  <div>
                    <div className={styles.fieldRowHeader}>
                      <label
                        htmlFor="combo-short-desc"
                        style={{ fontSize: 'var(--admin-text-sm)', fontWeight: 600 }}
                      >
                        Mô tả ngắn hiển thị ngay dưới tên Combo
                      </label>
                      <button
                        type="button"
                        className={styles.inlineHelperBtn}
                        disabled={editorMetrics.lines.length === 0 || isSaving}
                        onClick={handleAutoFillShortDescription}
                      >
                        ✦ Tự viết từ thành phần
                      </button>
                    </div>
                    <textarea
                      id="combo-short-desc"
                      className="admin-textarea"
                      rows={2}
                      style={{ marginTop: 6 }}
                      placeholder="VD: Gói chuẩn cho chuyến đi 3–7 ngày: 3 túi 60×40 cm, 2 túi 70×50 cm kèm 1 bơm tay..."
                      value={formState.shortDescription}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, shortDescription: e.target.value }))
                      }
                      disabled={isSaving || isLoadingDetail}
                    />
                  </div>

                  <div className={styles.formGrid2}>
                    <FormField
                      id="combo-price"
                      label="Giá bán Combo (VND)"
                      hint="VD: 119000, 169000..."
                    >
                      <input
                        id="combo-price"
                        type="number"
                        min="0"
                        step="1000"
                        className="admin-input mono"
                        placeholder="VD: 149000"
                        value={formState.priceInput}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, priceInput: e.target.value }))
                        }
                        disabled={isSaving}
                      />
                      {!editorMetrics.hasMissingPrice && editorMetrics.separatePrice > 0 && (
                        <div className={styles.discountPresetRow}>
                          <span style={{ fontSize: '0.72rem', color: 'var(--admin-ink-muted)' }}>
                            Giảm nhanh:
                          </span>
                          {[10, 15, 20].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              className={styles.discountPresetBtn}
                              disabled={isSaving}
                              onClick={() => applyDiscountPreset(pct)}
                            >
                              -{pct}%
                            </button>
                          ))}
                        </div>
                      )}
                    </FormField>

                    <FormField id="combo-status" label="Trạng thái hiển thị" required>
                      <select
                        id="combo-status"
                        className="admin-select"
                        value={formState.saleStatus}
                        onChange={(e) =>
                          setFormState((prev) => ({
                            ...prev,
                            saleStatus: e.target.value as ProductSaleStatus,
                          }))
                        }
                        disabled={isSaving}
                      >
                        <option value="Available">Đang mở bán (hiển thị trang chủ)</option>
                        <option value="PendingPrice">Chờ chốt giá (tạm khóa mua)</option>
                        <option value="OutOfStock">Tạm hết hàng</option>
                        <option value="Discontinued">Ẩn khỏi trang chủ (Ngừng bán)</option>
                      </select>
                    </FormField>
                  </div>

                  <label className={styles.sampleToggle}>
                    <input
                      type="checkbox"
                      checked={formState.isSamplePrice}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, isSamplePrice: e.target.checked }))
                      }
                      disabled={isSaving}
                      style={{ marginTop: 2 }}
                    />
                    <span>
                      <strong>Đánh dấu là Giá tạm (chưa chốt chính thức)</strong> — Bỏ tick khi chủ
                      cửa hàng đã chốt giá bán thật cho gói này.
                    </span>
                  </label>

                  <FormField
                    id="combo-needs"
                    label="Phù hợp với nhu cầu nào?"
                    hint="Giúp liên kết gợi ý đúng nhóm nhu cầu khách chọn."
                  >
                    <div className={styles.checkboxGroup}>
                      {usageNeedOptions.map((opt) => {
                        const checked = formState.usageNeeds.some(
                          (n) => n.toLowerCase() === opt.id.toLowerCase(),
                        );
                        return (
                          <label
                            key={opt.id}
                            className={`${styles.checkboxLabel} ${
                              checked ? styles.checkboxLabelActive : ''
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleUsageNeed(opt.id)}
                              disabled={isSaving}
                            />
                            <span>{opt.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </FormField>
                </div>
              </Panel>
            </div>

            {/* SECTION 3: IMAGES & IDENTIFIERS (ALL VISIBLE) */}
            <div id="combo-sec-3">
              <Panel
                title={`3. Hình ảnh & Mã quản lý ${!isCreateMode ? `(${images.length} ảnh)` : ''}`}
                subtitle="Tải ảnh từ máy, dán đường dẫn hoặc chọn ảnh mẫu có sẵn. Mã SKU & Đường dẫn URL tự gợi ý theo tên."
              >
                <div className={styles.stack}>
                  {mediaFeedback && (
                    <Alert
                      tone={mediaFeedback.tone}
                      title={mediaFeedback.title}
                      description={mediaFeedback.detail}
                    />
                  )}

                  {!isCreateMode && images.length > 0 && (
                    <div className={styles.mediaGrid}>
                      {images.map((img) => {
                        const isBroken = Boolean(brokenImageIds[img.id]);
                        return (
                          <div key={img.id} className={styles.mediaCard}>
                            <div className={styles.mediaThumbWrap}>
                              {!isBroken ? (
                                <img
                                  src={img.imageUrl}
                                  alt={img.altText}
                                  className={styles.mediaThumb}
                                  onError={() =>
                                    setBrokenImageIds((prev) => ({ ...prev, [img.id]: true }))
                                  }
                                />
                              ) : (
                                <span>Không tải được ảnh</span>
                              )}
                            </div>
                            <span className={`mono ${styles.mediaUrl}`} title={img.imageUrl}>
                              #{img.sortOrder} · {img.imageUrl}
                            </span>
                            <div className={styles.mediaAltRow}>
                              <input
                                type="text"
                                className="admin-input"
                                placeholder="Mô tả ảnh (tùy chọn)"
                                value={altDrafts[img.id] ?? img.altText}
                                onChange={(e) =>
                                  setAltDrafts((prev) => ({ ...prev, [img.id]: e.target.value }))
                                }
                                disabled={isMediaBusy || isUsingPreview}
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={isMediaBusy || isUsingPreview}
                                onClick={() => void handleSaveImageMeta(img.id)}
                              >
                                Lưu
                              </Button>
                            </div>
                            <div className={styles.mediaCardActions}>
                              {img.isPrimary ? (
                                <Badge tone="success">Ảnh chính</Badge>
                              ) : (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  disabled={isMediaBusy || isUsingPreview}
                                  onClick={() => void handleSetPrimaryImage(img.id)}
                                >
                                  Đặt ảnh chính
                                </Button>
                              )}
                              <div style={{ display: 'flex', gap: 4 }}>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label="Giảm thứ tự ảnh"
                                  disabled={isMediaBusy || isUsingPreview || img.sortOrder <= 1}
                                  onClick={() =>
                                    void handleSaveImageMeta(img.id, Math.max(1, img.sortOrder - 1))
                                  }
                                >
                                  <ArrowUpIcon size={13} />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label="Tăng thứ tự ảnh"
                                  disabled={isMediaBusy || isUsingPreview}
                                  onClick={() => void handleSaveImageMeta(img.id, img.sortOrder + 1)}
                                >
                                  <ArrowDownIcon size={13} />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={isMediaBusy || isUsingPreview}
                                  onClick={() => void handleDeleteImage(img.id)}
                                >
                                  Xóa
                                </Button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className={styles.uploadBox}>
                    <div className={styles.uploadControls}>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                        onChange={handleFileChange}
                        disabled={isSaving || isMediaBusy || isUsingPreview}
                      />
                      {pendingFile && (
                        <Button type="button" variant="ghost" size="sm" onClick={resetUploadInputs}>
                          Bỏ chọn tệp
                        </Button>
                      )}
                    </div>

                    <input
                      type="text"
                      className="admin-input"
                      placeholder="Mô tả ảnh (tùy chọn)"
                      value={uploadAltText}
                      onChange={(e) => setUploadAltText(e.target.value)}
                      disabled={isSaving || isMediaBusy || isUsingPreview}
                    />

                    <div className={styles.uploadControls}>
                      <label className={styles.uploadPrimaryCheck}>
                        <input
                          type="checkbox"
                          checked={isCreateMode ? true : uploadAsPrimary}
                          onChange={(e) => setUploadAsPrimary(e.target.checked)}
                          disabled={isCreateMode || isSaving || isMediaBusy || isUsingPreview}
                        />
                        <span>Đặt làm ảnh đại diện chính</span>
                      </label>

                      {!isCreateMode ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          leftIcon={<UploadIcon size={14} />}
                          disabled={!pendingFile || isMediaBusy || isUsingPreview}
                          isLoading={isMediaBusy}
                          onClick={() => void handleUploadImageNow()}
                        >
                          Tải ảnh lên ngay
                        </Button>
                      ) : (
                        <span style={{ fontSize: 'var(--admin-text-xs)', color: 'var(--admin-ink-muted)' }}>
                          {pendingFile
                            ? `Ảnh “${pendingFile.name}” sẽ tự tải lên khi bấm Tạo Gói Combo.`
                            : 'Chọn tệp hoặc chọn ảnh mẫu bên dưới.'}
                        </span>
                      )}
                    </div>

                    <div className={styles.urlAddRow}>
                      <input
                        type="text"
                        className="admin-input mono"
                        placeholder="Hoặc dán URL ảnh (/images/products/..., https://...)"
                        value={pendingImageUrl}
                        onChange={(e) => setPendingImageUrl(e.target.value)}
                        disabled={isSaving || isMediaBusy}
                      />
                      {!isCreateMode && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={!pendingImageUrl.trim() || isMediaBusy || isUsingPreview}
                          onClick={() => void handleAttachUrlNow()}
                        >
                          Gắn URL
                        </Button>
                      )}
                    </div>

                    <div className={styles.presetImageRow}>
                      <span style={{ fontSize: '0.72rem', color: 'var(--admin-ink-muted)' }}>
                        Ảnh mẫu có sẵn:
                      </span>
                      {PRESET_COMBO_IMAGES.map((preset) => (
                        <button
                          key={preset.url}
                          type="button"
                          title={`Dùng ảnh ${preset.label}`}
                          className={`${styles.presetThumbBtn} ${
                            pendingImageUrl === preset.url ? styles.presetThumbBtnActive : ''
                          }`}
                          disabled={isSaving || isMediaBusy}
                          onClick={() => {
                            if (isCreateMode) {
                              void handleAttachUrlNow(preset.url);
                            } else {
                              setPendingImageUrl(preset.url);
                            }
                          }}
                        >
                          <img src={preset.url} alt={preset.label} />
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Identifiers always visible — no hidden advanced accordion */}
                  <div className={styles.formGrid4}>
                    <FormField
                      id="combo-sku"
                      label="Mã SKU"
                      required
                      hint={isCreateMode ? 'Tự gợi ý' : 'Cố định'}
                    >
                      <input
                        id="combo-sku"
                        type="text"
                        className="admin-input mono"
                        placeholder="COMBO-DU-LICH"
                        value={formState.sku}
                        onChange={(e) => {
                          setSkuManuallyEdited(true);
                          setFormState((prev) => ({ ...prev, sku: e.target.value }));
                        }}
                        disabled={isSaving || !isCreateMode}
                      />
                    </FormField>

                    <FormField id="combo-slug" label="Đường dẫn (Slug URL)" required>
                      <input
                        id="combo-slug"
                        type="text"
                        className="admin-input mono"
                        placeholder="combo-du-lich-gon-nhe"
                        value={formState.slug}
                        onChange={(e) => {
                          setSlugManuallyEdited(true);
                          setFormState((prev) => ({ ...prev, slug: e.target.value }));
                        }}
                        disabled={isSaving}
                      />
                    </FormField>

                    <FormField id="combo-order" label="Thứ tự (#)">
                      <input
                        id="combo-order"
                        type="number"
                        min="1"
                        max="999"
                        className="admin-input mono"
                        value={formState.displayOrder}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, displayOrder: e.target.value }))
                        }
                        disabled={isSaving}
                      />
                    </FormField>

                    <FormField id="combo-low-stock" label="Báo sắp hết (< bộ)">
                      <input
                        id="combo-low-stock"
                        type="number"
                        min="0"
                        max="1000"
                        className="admin-input mono"
                        value={formState.lowStockThreshold}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, lowStockThreshold: e.target.value }))
                        }
                        disabled={isSaving}
                      />
                    </FormField>
                  </div>
                </div>
              </Panel>
            </div>

            {/* SECTION 4: DETAIL CONTENT (ALWAYS VISIBLE, NO COLLAPSE) */}
            <div id="combo-sec-4">
              <Panel
                title="4. Mô tả chi tiết, Cách dùng & Bảo hành"
                subtitle="Đã điền sẵn mẫu chuẩn Tâm An — bạn có thể xem và chỉnh trực tiếp ngay tại đây."
              >
                <div className={styles.stack}>
                  <FormField
                    id="combo-description"
                    label="Mô tả chi tiết — Tab 1: Phù hợp để đựng"
                  >
                    <textarea
                      id="combo-description"
                      className="admin-textarea"
                      rows={3}
                      value={formState.description}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, description: e.target.value }))
                      }
                      disabled={isSaving || isLoadingDetail}
                    />
                  </FormField>

                  <div className={styles.formGrid2}>
                    <FormField id="combo-usage-guide" label="Hướng dẫn sử dụng — Tab 2">
                      <textarea
                        id="combo-usage-guide"
                        className="admin-textarea"
                        rows={3}
                        value={formState.usageGuide}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, usageGuide: e.target.value }))
                        }
                        disabled={isSaving || isLoadingDetail}
                      />
                    </FormField>

                    <FormField id="combo-warranty" label="Thông tin bảo hành — Tab 3">
                      <textarea
                        id="combo-warranty"
                        className="admin-textarea"
                        rows={3}
                        value={formState.warrantyInfo}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, warrantyInfo: e.target.value }))
                        }
                        disabled={isSaving || isLoadingDetail}
                      />
                    </FormField>
                  </div>

                  <div className={styles.stack}>
                    <div className={styles.repeaterHeaderRow}>
                      <span style={{ fontSize: 'var(--admin-text-sm)', fontWeight: 700 }}>
                        Thẻ chi tiết bổ sung ({detailTabs.length})
                      </span>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        leftIcon={<PlusIcon size={14} />}
                        disabled={isSaving}
                        onClick={() =>
                          setDetailTabs((prev) => [
                            ...prev,
                            { id: `tab-${prev.length + 1}`, title: '', content: '' },
                          ])
                        }
                      >
                        Thêm tab
                      </Button>
                    </div>

                    {detailTabs.map((tab, idx) => (
                      <div key={idx} className={styles.repeaterItem}>
                        <div className={styles.repeaterHeaderRow}>
                          <input
                            type="text"
                            className="admin-input"
                            placeholder="Tiêu đề tab (VD: Lưu ý vận chuyển, Chất liệu)"
                            value={tab.title}
                            onChange={(e) =>
                              setDetailTabs((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, title: e.target.value } : row,
                                ),
                              )
                            }
                            disabled={isSaving}
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label="Xóa tab bổ sung"
                            onClick={() =>
                              setDetailTabs((prev) => prev.filter((_, i) => i !== idx))
                            }
                            disabled={isSaving}
                          >
                            <TrashIcon size={14} />
                          </Button>
                        </div>
                        <textarea
                          className="admin-textarea"
                          rows={2}
                          placeholder="Nội dung hiển thị khi khách chọn tab này..."
                          value={tab.content}
                          onChange={(e) =>
                            setDetailTabs((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, content: e.target.value } : row,
                              ),
                            )
                          }
                          disabled={isSaving}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </Panel>
            </div>

            <div className={styles.stickySaveBar}>
              <span style={{ fontSize: 'var(--admin-text-sm)', color: 'var(--admin-ink-muted)' }}>
                {isCreateMode
                  ? 'Sẵn sàng thêm Gói Combo mới lên trang chủ.'
                  : `Đang chỉnh sửa ${formState.sku} · Thứ tự #${formState.displayOrder}`}
              </span>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  disabled={isSaving}
                  onClick={() => setViewMode('grid')}
                >
                  Quay lại danh sách
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  isLoading={isSaving}
                  disabled={isLoadingDetail || isMediaBusy}
                >
                  {isCreateMode ? 'Tạo Gói Combo mới' : 'Lưu thay đổi Combo'}
                </Button>
              </div>
            </div>
          </div>

          {/* STICKY LIVE STOREFRONT CARD PREVIEW */}
          <ComboStorefrontPreview
            name={formState.name}
            shortDescription={formState.shortDescription}
            dimensionsLabel={formState.dimensionsLabel}
            imageUrl={previewCardImageUrl}
            priceVnd={parsedPriceVnd}
            saleStatus={formState.saleStatus}
            components={editorMetrics.lines}
            separatePrice={editorMetrics.separatePrice}
            hasMissingComponentPrice={editorMetrics.hasMissingPrice}
            bomStock={editorMetrics.bomStock}
            limitingComponentName={editorMetrics.limitingName}
          />
        </form>
      </div>
    );
  }

  // =========================================================================
  // RENDER: OVERVIEW GRID VIEW (Default — Clear Visual Cards)
  // =========================================================================
  return (
    <div className={styles.stack}>
      <PageHeader
        eyebrow="Hàng hóa & Kho · Tâm An"
        title="Gói Combo theo nhu cầu"
        badge={
          <Badge tone={isUsingPreview ? 'warning' : 'success'} withDot>
            {isUsingPreview ? 'Dữ liệu xem trước' : `${stats.visible} gói hiển thị trang chủ`}
          </Badge>
        }
        subtitle="Xem nhanh toàn bộ gói Combo đang bán, mức tiết kiệm so với mua lẻ, số bộ ghép được từ kho và đổi thứ tự hiển thị ngay trên thẻ."
        actions={
          <>
            <Button
              variant="secondary"
              size="md"
              leftIcon={<RefreshIcon size={15} />}
              isLoading={isRefreshing}
              onClick={() => void loadData({ force: true })}
            >
              Tải lại
            </Button>
            <Button
              variant="secondary"
              size="md"
              leftIcon={<EditIcon size={14} />}
              onClick={() => setSectionModalOpen(true)}
            >
              Tiêu đề mục: “{resolvedSectionTitle}”
            </Button>
            <a href={`${STOREFRONT_URL}/#combo`} target="_blank" rel="noopener noreferrer">
              <Button variant="secondary" size="md" rightIcon={<ExternalLinkIcon size={14} />}>
                Xem trên web
              </Button>
            </a>
            <Button
              variant="primary"
              size="md"
              leftIcon={<PlusIcon size={16} />}
              onClick={openCreateCombo}
            >
              Tạo Gói Combo mới
            </Button>
          </>
        }
      />

      {pageFeedback && (
        <Alert
          tone={pageFeedback.tone}
          title={pageFeedback.title}
          description={pageFeedback.detail}
          action={
            isUsingPreview ? (
              <Link to="/dang-nhap">
                <Button variant="secondary" size="sm">
                  Đăng nhập quản trị
                </Button>
              </Link>
            ) : pageFeedback.storefrontSlug ? (
              <a href={`${STOREFRONT_URL}/#combo`} target="_blank" rel="noopener noreferrer">
                <Button variant="secondary" size="sm" rightIcon={<ExternalLinkIcon size={13} />}>
                  Xem trên trang chủ
                </Button>
              </a>
            ) : undefined
          }
        />
      )}

      {/* 3 Clear Clickable KPI Cards */}
      <section className={styles.summaryStrip} aria-label="Thống kê Gói Combo">
        <StatCard
          label="Gói hiển thị trên trang chủ"
          value={hasLoaded ? stats.visible : '—'}
          caption={`Tổng ${stats.total} gói · Sắp xếp thứ tự #1 → #${Math.max(1, stats.total)}`}
          tone="info"
          icon={<ComboIcon size={16} />}
          active={overviewFilter === 'all'}
          onClick={() => setOverviewFilter('all')}
        />
        <StatCard
          label="Đang mở bán (đủ túi & bơm)"
          value={hasLoaded ? `${stats.ready} / ${stats.visible}` : '—'}
          caption="Có giá bán và còn đủ nguyên liệu ghép bộ"
          tone="success"
          icon={<CheckCircleIcon size={16} />}
          active={overviewFilter === 'active'}
          onClick={() => setOverviewFilter(overviewFilter === 'active' ? 'all' : 'active')}
        />
        <StatCard
          label="Cần lưu ý (giá tạm / thiếu hàng)"
          value={hasLoaded ? stats.needsAttention : '—'}
          caption="Kiểm tra giá bán hoặc nhập thêm túi lẻ & bơm"
          tone={stats.needsAttention > 0 ? 'warning' : 'success'}
          icon={<AlertIcon size={16} />}
          active={overviewFilter === 'attention'}
          onClick={() => setOverviewFilter(overviewFilter === 'attention' ? 'all' : 'attention')}
        />
      </section>

      {/* Filter + Search + Warehouse Shortcut */}
      <section className={styles.filterBar} aria-label="Bộ lọc Gói Combo">
        <div className={styles.filterChips}>
          {(
            [
              { key: 'all', label: `Tất cả (${stats.total})` },
              { key: 'active', label: `Đang mở bán (${stats.ready})` },
              { key: 'attention', label: `Cần lưu ý (${stats.needsAttention})` },
              { key: 'hidden', label: `Đang ẩn (${stats.hidden})` },
            ] as Array<{ key: OverviewFilterKey; label: string }>
          ).map((f) => (
            <button
              key={f.key}
              type="button"
              className={`${styles.filterChip} ${
                overviewFilter === f.key ? styles.filterChipActive : ''
              }`}
              onClick={() => setOverviewFilter(f.key)}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className={styles.filterRight}>
          <div className={styles.searchWrap}>
            <SearchIcon size={15} className={styles.searchIcon} />
            <input
              type="search"
              aria-label="Tìm kiếm Gói Combo"
              className={`admin-input ${styles.searchInput}`}
              placeholder="Tìm tên gói combo..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <Link to="/kho-hang?tab=combos">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<WarehouseIcon size={14} />}
              rightIcon={<ChevronRightIcon size={13} />}
            >
              Kho ghép Combo
            </Button>
          </Link>
        </div>
      </section>

      {/* Visual Combo Card Grid */}
      {filteredCombos.length === 0 ? (
        <Panel title="Không có Gói Combo nào phù hợp">
          <p style={{ color: 'var(--admin-ink-muted)', fontSize: 'var(--admin-text-sm)' }}>
            Thử chọn lại bộ lọc “Tất cả” hoặc bấm “Tạo Gói Combo mới”.
          </p>
        </Panel>
      ) : (
        <section className={styles.comboGrid} aria-label="Danh sách Gói Combo">
          {filteredCombos.map(
            ({ combo, computed, availableSets, cardStatus, savingsVnd, savingsPct }) => {
              const fullIdx = combos.findIndex((c) => c.id === combo.id);
              const threshold = combo.lowStockThreshold ?? 5;
              const capacityClass =
                availableSets <= 0
                  ? `${styles.capacityBox} ${styles.capacityZero}`
                  : availableSets <= threshold
                    ? `${styles.capacityBox} ${styles.capacityLow}`
                    : `${styles.capacityBox} ${styles.capacityOk}`;

              return (
                <article key={combo.id} className={styles.comboCard}>
                  <div className={styles.comboCardTop}>
                    <div className={styles.comboCardHeader}>
                      <div className={styles.orderControls}>
                        <span className={styles.orderPill}>#{combo.displayOrder}</span>
                        <button
                          type="button"
                          className={styles.reorderBtn}
                          title="Đưa lên vị trí trước"
                          aria-label={`Đưa ${combo.name} lên trước`}
                          disabled={isReordering || fullIdx <= 0}
                          onClick={() => void handleMoveCombo(combo.id, -1)}
                        >
                          <ArrowUpIcon size={13} />
                        </button>
                        <button
                          type="button"
                          className={styles.reorderBtn}
                          title="Đưa xuống vị trí sau"
                          aria-label={`Đưa ${combo.name} xuống sau`}
                          disabled={isReordering || fullIdx >= combos.length - 1}
                          onClick={() => void handleMoveCombo(combo.id, 1)}
                        >
                          <ArrowDownIcon size={13} />
                        </button>
                      </div>
                      <Badge tone={cardStatus.tone} withDot>
                        {cardStatus.label}
                      </Badge>
                    </div>

                    <div className={styles.cardMedia}>
                      {combo.primaryImageUrl ? (
                        <img src={combo.primaryImageUrl} alt={combo.name} loading="lazy" />
                      ) : (
                        <span>Chưa có ảnh đại diện</span>
                      )}
                    </div>

                    <div>
                      <h2 className={styles.cardTitle}>{combo.name}</h2>
                      <p className={styles.cardDesc}>
                        {combo.shortDescription || combo.dimensionsLabel || combo.sku}
                      </p>
                    </div>

                    {computed.lines.length > 0 && (
                      <div className={styles.compTags}>
                        {computed.lines.map((line) => {
                          const shortLabel =
                            line.type === 'SingleBag' && line.dimensionsLabel
                              ? `Túi ${normalizeDimensionLabel(line.dimensionsLabel)}`
                              : line.name.replace(/\s*hút chân không/i, '');
                          const isOut = line.stockQuantity < line.quantity;
                          const sets = Math.floor(line.stockQuantity / line.quantity);
                          const isLow = !isOut && sets <= threshold;
                          const tagClass = isOut
                            ? `${styles.compTag} ${styles.compTagOut}`
                            : isLow
                              ? `${styles.compTag} ${styles.compTagWarn}`
                              : styles.compTag;
                          return (
                            <span key={line.sku} className={tagClass}>
                              <strong>{line.quantity}×</strong> {shortLabel}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className={styles.comboCardBottom}>
                    <div className={styles.priceRow}>
                      <div className={styles.priceMainWrap}>
                        <span className={styles.priceMain}>{formatCompactVnd(combo.priceVnd)}</span>
                        {combo.priceVnd !== null &&
                        !computed.hasMissingPrice &&
                        computed.separatePrice > combo.priceVnd ? (
                          <span className={styles.priceStrike}>
                            {formatCompactVnd(computed.separatePrice)}
                          </span>
                        ) : null}
                      </div>

                      {savingsVnd > 0 ? (
                        <Badge tone="success">Tiết kiệm {savingsPct}%</Badge>
                      ) : combo.isSamplePrice ? (
                        <Badge tone="warning">Giá tạm</Badge>
                      ) : null}
                    </div>

                    <div className={capacityClass}>
                      <div className={styles.capacityText}>
                        <span className={styles.capacityTitle}>Ghép được: {availableSets} bộ</span>
                        {computed.limitingName ? (
                          <span className={styles.capacitySub} title={computed.limitingName}>
                            {availableSets <= 0
                              ? `Hết ${computed.limitingName}`
                              : `Giới hạn bởi ${computed.limitingName}`}
                          </span>
                        ) : null}
                      </div>

                      {availableSets <= threshold ? (
                        <Link to="/kho-hang?tab=combos">
                          <Button variant="secondary" size="sm">
                            + Nhập kho
                          </Button>
                        </Link>
                      ) : null}
                    </div>

                    <div className={styles.cardActions}>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        className={styles.cardEditBtn}
                        leftIcon={<EditIcon size={14} />}
                        onClick={() => openEditCombo(combo)}
                      >
                        Chỉnh sửa gói
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        leftIcon={<CopyIcon size={14} />}
                        onClick={() => openDuplicateCombo(combo)}
                      >
                        Nhân bản
                      </Button>
                    </div>
                  </div>
                </article>
              );
            },
          )}
        </section>
      )}

      {/* Compact Modal: Homepage Combo Section Heading */}
      {sectionModalOpen && (
        <div
          className={styles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          aria-labelledby="combo-section-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSavingSectionMeta) setSectionModalOpen(false);
          }}
        >
          <div className={styles.modalCard}>
            <div className={styles.modalHeader}>
              <h2 id="combo-section-modal-title" className={styles.modalTitle}>
                Tiêu đề mục Combo trên trang chủ
              </h2>
              <button
                type="button"
                className={styles.reorderBtn}
                onClick={() => setSectionModalOpen(false)}
                aria-label="Đóng"
              >
                <CloseIcon size={15} />
              </button>
            </div>

            <div className={styles.modalBody}>
              <FormField
                id="combo-section-title"
                label="Tiêu đề hiển thị"
                hint="Giữ {count} để tự điền số lượng gói đang mở bán (VD: {count} combo theo nhu cầu)."
              >
                <input
                  id="combo-section-title"
                  type="text"
                  className="admin-input"
                  value={sectionTitleDraft}
                  onChange={(e) => setSectionTitleDraft(e.target.value)}
                  disabled={isSavingSectionMeta}
                />
              </FormField>

              <FormField id="combo-section-subtitle" label="Mô tả ngắn dưới tiêu đề">
                <textarea
                  id="combo-section-subtitle"
                  className="admin-textarea"
                  rows={2}
                  value={sectionSubtitleDraft}
                  onChange={(e) => setSectionSubtitleDraft(e.target.value)}
                  disabled={isSavingSectionMeta}
                />
              </FormField>
            </div>

            <div className={styles.modalFooter}>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isSavingSectionMeta}
                onClick={() => {
                  setSectionTitleDraft(cmsDoc.home.comboSection.titleTemplate);
                  setSectionSubtitleDraft(cmsDoc.home.comboSection.subtitle);
                  setSectionModalOpen(false);
                }}
              >
                Hủy
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                isLoading={isSavingSectionMeta}
                onClick={() => void handleSaveSectionMeta()}
              >
                Lưu tiêu đề
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
