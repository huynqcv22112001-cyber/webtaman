import {
  memo,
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
} from '@/shared/api';
import {
  Alert,
  ArrowDownIcon,
  ArrowUpIcon,
  Badge,
  Button,
  CloseIcon,
  ExternalLinkIcon,
  FormField,
  PlusIcon,
  TrashIcon,
} from '@/shared/components';
import { STOREFRONT_URL } from '@/shared/utils/storefront';
import type {
  AdminProductDetailDto,
  AdminProductImageDto,
  AdminProductSummaryDto,
  ProductDetailTabDto,
  ProductSaleStatus,
  ProductSuitableItemDto,
  ProductType,
  UpsertAdminProductRequest,
  UpsertComboComponentRequest,
  UsageNeed,
} from '@/shared/types';
import { USAGE_NEED_META } from '@/shared/utils';
import styles from '../pages/ProductsPage.module.css';

const ALL_USAGE_NEEDS: UsageNeed[] = ['bedding', 'wardrobe', 'travel'];
const SUITABLE_ICON_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'face-towel', label: 'Khăn mặt' },
  { id: 'tshirt', label: 'Áo thun' },
  { id: 'shorts', label: 'Quần short' },
  { id: 'kids-wear', label: 'Đồ trẻ em' },
  { id: 'jeans', label: 'Quần jean' },
  { id: 'dress-shirt', label: 'Áo sơ mi' },
  { id: 'skirt', label: 'Váy' },
  { id: 'bath-towels', label: 'Khăn tắm' },
  { id: 'sweater', label: 'Áo len' },
  { id: 'light-jacket', label: 'Áo khoác mỏng' },
  { id: 'thin-pillow', label: 'Gối mỏng' },
  { id: 'thick-clothes', label: 'Quần áo dày' },
  { id: 'bedding-stack', label: 'Chăn ga' },
  { id: 'winter-duvet', label: 'Chăn mùa đông' },
  { id: 'puffer-jacket', label: 'Áo phao' },
  { id: 'king-duvet', label: 'Chăn bông khổ lớn' },
  { id: 'bedding-set', label: 'Bộ ga gối' },
];

interface ProductFormState {
  sku: string;
  slug: string;
  name: string;
  type: ProductType;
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
  stockQuantityInput: string;
  lowStockThresholdInput: string;
  soldCountOffsetInput: string;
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

function generateAutoSku(name: string, type: ProductType): string {
  const base = slugifyVietnamese(name).toUpperCase().replace(/-+/g, '-');
  if (!base) return '';
  const prefix =
    type === 'Pump'
      ? 'PUMP-'
      : type === 'Accessory'
        ? 'ACC-'
        : type === 'Combo'
          ? 'COMBO-'
          : 'BAG-';
  const withPrefix = base.startsWith(prefix) ? base : `${prefix}${base}`;
  return withPrefix.slice(0, 32).replace(/-+$/, '');
}

function createEmptyForm(): ProductFormState {
  return {
    sku: '',
    slug: '',
    name: '',
    type: 'SingleBag',
    usageNeeds: ['wardrobe'],
    dimensionsLabel: '',
    shortDescription: '',
    description: '',
    usageGuide: 'Đặt đồ khô sạch cách miệng túi 4–5 cm, miết kín khóa kéo kép 2 lượt rồi hút khí.',
    warrantyInfo: 'Đổi mới trong 7 ngày nếu lỗi van hoặc rách đường hàn.',
    priceInput: '',
    isSamplePrice: false,
    saleStatus: 'Available',
    displayOrder: '110',
    stockQuantityInput: '20',
    lowStockThresholdInput: '10',
    soldCountOffsetInput: '0',
  };
}

function toFormState(product: AdminProductSummaryDto | AdminProductDetailDto): ProductFormState {
  const detail = 'description' in product ? product : undefined;
  return {
    sku: product.sku,
    slug: product.slug,
    name: product.name,
    type: product.type,
    usageNeeds: detail?.usageNeeds ?? product.usageNeeds ?? ['wardrobe'],
    dimensionsLabel: product.dimensionsLabel ?? '',
    shortDescription:
      detail?.shortDescription ?? product.shortDescription ?? '',
    description: detail?.description ?? '',
    usageGuide: detail?.usageGuide ?? '',
    warrantyInfo: detail?.warrantyInfo ?? '',
    priceInput: product.priceVnd !== null ? String(product.priceVnd) : '',
    isSamplePrice: product.isSamplePrice,
    saleStatus: product.saleStatus,
    displayOrder: String(product.displayOrder),
    stockQuantityInput: String(product.stockQuantity ?? 0),
    lowStockThresholdInput: String(product.lowStockThreshold ?? 10),
    soldCountOffsetInput: String(product.soldCountOffset ?? 0),
  };
}

function resolvePrimaryImageUrl(images: AdminProductImageDto[]): string | null {
  if (images.length === 0) return null;
  const primary = images.find((img) => img.isPrimary) ?? images[0];
  return primary?.imageUrl ?? null;
}

export interface ProductEditorDrawerProps {
  /** null = create new SKU; AdminProductSummaryDto = edit existing SKU */
  editingProduct: AdminProductSummaryDto | null;
  allProducts: AdminProductSummaryDto[];
  onClose: () => void;
  onSaved: (saved: AdminProductSummaryDto, isEdit: boolean) => void;
  onImagesChanged: (productId: string, primaryImageUrl: string | null) => void;
  onDeleted?: (productId: string) => void;
}

export const ProductEditorDrawer = memo(function ProductEditorDrawer({
  editingProduct,
  allProducts,
  onClose,
  onSaved,
  onImagesChanged,
  onDeleted,
}: ProductEditorDrawerProps) {
  const [activeProductId, setActiveProductId] = useState<string | null>(
    editingProduct?.id ?? null,
  );
  const [skuManuallyEdited, setSkuManuallyEdited] = useState<boolean>(Boolean(editingProduct));
  const [slugManuallyEdited, setSlugManuallyEdited] = useState<boolean>(Boolean(editingProduct));

  const [formState, setFormState] = useState<ProductFormState>(() => {
    if (!editingProduct) return createEmptyForm();
    const cachedDetail = getCachedQuery<AdminProductDetailDto>(
      adminQueryKeys.productDetail(editingProduct.id),
      60_000,
    );
    return toFormState(cachedDetail?.data ?? editingProduct);
  });

  const [images, setImages] = useState<AdminProductImageDto[]>(() => {
    if (!editingProduct) return [];
    const cachedDetail = getCachedQuery<AdminProductDetailDto>(
      adminQueryKeys.productDetail(editingProduct.id),
      60_000,
    );
    return cachedDetail?.data.images ?? [];
  });
  const [brokenImageIds, setBrokenImageIds] = useState<Record<string, boolean>>({});

  const [comboComponents, setComboComponents] = useState<UpsertComboComponentRequest[]>(() => {
    if (!editingProduct) return [];
    const cachedDetail = getCachedQuery<AdminProductDetailDto>(
      adminQueryKeys.productDetail(editingProduct.id),
      60_000,
    );
    return (
      cachedDetail?.data.comboComponents?.map((c) => ({
        componentSku: c.sku,
        quantity: c.quantity,
      })) ?? []
    );
  });
  const [selectedComponentSku, setSelectedComponentSku] = useState<string>('');
  const [selectedComponentQty, setSelectedComponentQty] = useState<string>('1');

  const [suitableItems, setSuitableItems] = useState<ProductSuitableItemDto[]>(() => {
    if (!editingProduct) return [];
    const cachedDetail = getCachedQuery<AdminProductDetailDto>(
      adminQueryKeys.productDetail(editingProduct.id),
      60_000,
    );
    return cachedDetail?.data.suitableItems ?? [];
  });

  const [detailTabs, setDetailTabs] = useState<ProductDetailTabDto[]>(() => {
    if (!editingProduct) return [];
    const cachedDetail = getCachedQuery<AdminProductDetailDto>(
      adminQueryKeys.productDetail(editingProduct.id),
      60_000,
    );
    return cachedDetail?.data.detailTabs ?? [];
  });

  // Image upload & URL state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [uploadAltText, setUploadAltText] = useState<string>('');
  const [uploadAsPrimary, setUploadAsPrimary] = useState<boolean>(true);
  const [externalImageUrl, setExternalImageUrl] = useState<string>('');
  const [altDrafts, setAltDrafts] = useState<Record<string, string>>({});
  const [isDeletingProduct, setIsDeletingProduct] = useState<boolean>(false);
  const [isMediaBusy, setIsMediaBusy] = useState<boolean>(false);
  const [mediaFeedback, setMediaFeedback] = useState<{
    tone: 'success' | 'warning' | 'danger';
    title: string;
    detail: string;
  } | null>(null);

  const [isLoadingDetail, setIsLoadingDetail] = useState<boolean>(() => {
    if (!editingProduct) return false;
    const cachedDetail = getCachedQuery<AdminProductDetailDto>(
      adminQueryKeys.productDetail(editingProduct.id),
      60_000,
    );
    return !cachedDetail?.isFresh;
  });

  const [socialMeta, setSocialMeta] = useState<{
    soldCountReal: number;
    ratingAverage: number;
    reviewCount: number;
  }>(() => ({
    soldCountReal: editingProduct?.soldCountReal ?? 0,
    ratingAverage: editingProduct?.ratingAverage ?? 0,
    reviewCount: editingProduct?.reviewCount ?? 0,
  }));

  const [isSaving, setIsSaving] = useState(false);
  const [drawerFeedback, setDrawerFeedback] = useState<{
    tone: 'success' | 'warning' | 'danger';
    title: string;
    detail: string;
  } | null>(null);

  useEffect(() => {
    if (!pendingFile) {
      setPendingPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(pendingFile);
    setPendingPreviewUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [pendingFile]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isSaving && !isMediaBusy) {
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMediaBusy, isSaving, onClose]);

  useEffect(() => {
    if (!editingProduct) {
      setIsLoadingDetail(false);
      return;
    }

    const detailKey = adminQueryKeys.productDetail(editingProduct.id);
    const cached = getCachedQuery<AdminProductDetailDto>(detailKey, 60_000);
    if (cached?.isFresh) {
      setFormState(toFormState(cached.data));
      setSocialMeta({
        soldCountReal: cached.data.soldCountReal ?? 0,
        ratingAverage: cached.data.ratingAverage ?? 0,
        reviewCount: cached.data.reviewCount ?? 0,
      });
      setImages(cached.data.images ?? []);
      setSuitableItems(cached.data.suitableItems ?? []);
      setDetailTabs(cached.data.detailTabs ?? []);
      setComboComponents(
        cached.data.comboComponents?.map((c) => ({
          componentSku: c.sku,
          quantity: c.quantity,
        })) ?? [],
      );
      setIsLoadingDetail(false);
      return;
    }

    const controller = new AbortController();
    setIsLoadingDetail(true);

    void fetchCachedQuery(
      detailKey,
      (signal) => adminApi.getProductById(editingProduct.id, { signal }),
      { staleMs: 60_000, signal: controller.signal },
    )
      .then((detail) => {
        if (!controller.signal.aborted) {
          setFormState(toFormState(detail));
          setSocialMeta({
            soldCountReal: detail.soldCountReal ?? 0,
            ratingAverage: detail.ratingAverage ?? 0,
            reviewCount: detail.reviewCount ?? 0,
          });
          setImages(detail.images ?? []);
          setSuitableItems(detail.suitableItems ?? []);
          setDetailTabs(detail.detailTabs ?? []);
          setComboComponents(
            detail.comboComponents?.map((c) => ({
              componentSku: c.sku,
              quantity: c.quantity,
            })) ?? [],
          );
        }
      })
      .catch((error: unknown) => {
        if (!isAbortError(error)) {
          // Keep summary fields populated if detail fetch fails
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingDetail(false);
        }
      });

    return () => controller.abort();
  }, [editingProduct]);

  const componentCandidates = useMemo(
    () =>
      allProducts
        .filter((p) => p.type !== 'Combo' && p.sku.toUpperCase() !== formState.sku.trim().toUpperCase())
        .sort((a, b) => a.displayOrder - b.displayOrder),
    [allProducts, formState.sku],
  );

  const productBySku = useMemo(() => {
    const map = new Map<string, AdminProductSummaryDto>();
    for (const product of allProducts) {
      map.set(product.sku.toUpperCase(), product);
    }
    return map;
  }, [allProducts]);

  function toggleUsageNeed(need: UsageNeed) {
    setFormState((prev) => {
      const exists = prev.usageNeeds.includes(need);
      return {
        ...prev,
        usageNeeds: exists
          ? prev.usageNeeds.filter((n) => n !== need)
          : [...prev.usageNeeds, need],
      };
    });
  }

  function handleNameChange(nextName: string) {
    setFormState((prev) => ({
      ...prev,
      name: nextName,
      slug: !activeProductId && !slugManuallyEdited ? slugifyVietnamese(nextName) : prev.slug,
      sku:
        !activeProductId && !skuManuallyEdited
          ? generateAutoSku(nextName, prev.type)
          : prev.sku,
    }));
  }

  function handleTypeChange(nextType: ProductType) {
    setFormState((prev) => ({
      ...prev,
      type: nextType,
      sku:
        !activeProductId && !skuManuallyEdited
          ? generateAutoSku(prev.name, nextType)
          : prev.sku,
    }));
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setMediaFeedback(null);
    const chosen = event.target.files?.[0] ?? null;
    setPendingFile(chosen);
  }

  function resetUploadInputs() {
    setPendingFile(null);
    setUploadAltText('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function handleUploadImageForExisting() {
    if (!activeProductId || !pendingFile) return;

    setMediaFeedback(null);
    setIsMediaBusy(true);
    try {
      const uploaded = await adminApi.uploadProductImage(activeProductId, pendingFile, {
        altText: uploadAltText.trim() || undefined,
        isPrimary: uploadAsPrimary,
      });

      const nextImages = uploadAsPrimary
        ? [...images.map((img) => ({ ...img, isPrimary: false })), uploaded]
        : [...images, uploaded];

      setImages(nextImages);
      invalidateQueryKey(adminQueryKeys.productDetail(activeProductId));
      onImagesChanged(activeProductId, resolvePrimaryImageUrl(nextImages));
      resetUploadInputs();

      setMediaFeedback({
        tone: 'success',
        title: 'Đã tải ảnh lên thành công',
        detail: uploadAsPrimary
          ? 'Ảnh mới đã được đặt làm ảnh đại diện chính.'
          : 'Ảnh bổ sung đã được thêm vào thư viện sản phẩm.',
      });
    } catch (error: unknown) {
      setMediaFeedback({
        tone: 'danger',
        title: 'Không thể tải ảnh lên',
        detail: error instanceof ApiError ? error.message : 'Không thể gửi tệp ảnh lên hệ thống.',
      });
    } finally {
      setIsMediaBusy(false);
    }
  }

  async function handleSetPrimaryImage(imageId: string) {
    if (!activeProductId) return;

    setMediaFeedback(null);
    setIsMediaBusy(true);
    try {
      const updatedImages = await adminApi.setPrimaryProductImage(activeProductId, imageId);
      setImages(updatedImages);
      invalidateQueryKey(adminQueryKeys.productDetail(activeProductId));
      onImagesChanged(activeProductId, resolvePrimaryImageUrl(updatedImages));

      setMediaFeedback({
        tone: 'success',
        title: 'Đã đổi ảnh đại diện chính',
        detail: 'Ảnh chính mới sẽ hiển thị ngay trên cửa hàng bán lẻ.',
      });
    } catch (error: unknown) {
      setMediaFeedback({
        tone: 'danger',
        title: 'Không thể đặt ảnh chính',
        detail: error instanceof ApiError ? error.message : 'Đã xảy ra lỗi khi cập nhật ảnh chính.',
      });
    } finally {
      setIsMediaBusy(false);
    }
  }

  async function handleDeleteImage(imageId: string) {
    if (!activeProductId) return;

    setMediaFeedback(null);
    setIsMediaBusy(true);
    try {
      await adminApi.deleteProductImage(activeProductId, imageId);
      const remaining = images.filter((img) => img.id !== imageId);
      if (remaining.length > 0 && !remaining.some((img) => img.isPrimary)) {
        remaining[0] = { ...remaining[0], isPrimary: true };
      }

      setImages(remaining);
      invalidateQueryKey(adminQueryKeys.productDetail(activeProductId));
      onImagesChanged(activeProductId, resolvePrimaryImageUrl(remaining));

      setMediaFeedback({
        tone: 'success',
        title: 'Đã xóa ảnh sản phẩm',
        detail: 'Ảnh đã được gỡ khỏi thư viện sản phẩm.',
      });
    } catch (error: unknown) {
      setMediaFeedback({
        tone: 'danger',
        title: 'Không thể xóa ảnh',
        detail: error instanceof ApiError ? error.message : 'Đã xảy ra lỗi khi xóa ảnh sản phẩm.',
      });
    } finally {
      setIsMediaBusy(false);
    }
  }

  async function handleAddImageByUrl() {
    if (!activeProductId || !externalImageUrl.trim()) return;
    setMediaFeedback(null);
    setIsMediaBusy(true);
    try {
      const added = await adminApi.addProductImageByUrl(activeProductId, {
        imageUrl: externalImageUrl.trim(),
        altText: uploadAltText.trim() || undefined,
        isPrimary: uploadAsPrimary,
      });
      const nextImages = uploadAsPrimary
        ? [...images.map((img) => ({ ...img, isPrimary: false })), added]
        : [...images, added];
      setImages(nextImages);
      setExternalImageUrl('');
      setUploadAltText('');
      invalidateQueryKey(adminQueryKeys.productDetail(activeProductId));
      onImagesChanged(activeProductId, resolvePrimaryImageUrl(nextImages));
      setMediaFeedback({
        tone: 'success',
        title: 'Đã gắn ảnh theo đường dẫn',
        detail: 'Ảnh đã được lưu vào thư viện sản phẩm.',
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

  async function handleSaveImageMeta(imageId: string, nextSortOrder?: number) {
    if (!activeProductId) return;
    const current = images.find((img) => img.id === imageId);
    if (!current) return;
    setMediaFeedback(null);
    setIsMediaBusy(true);
    try {
      const updated = await adminApi.updateProductImage(activeProductId, imageId, {
        altText: altDrafts[imageId] ?? current.altText,
        sortOrder: nextSortOrder ?? current.sortOrder,
      });
      setImages(updated);
      invalidateQueryKey(adminQueryKeys.productDetail(activeProductId));
      onImagesChanged(activeProductId, resolvePrimaryImageUrl(updated));
      setMediaFeedback({
        tone: 'success',
        title: 'Đã cập nhật thông tin ảnh',
        detail: 'Mô tả và thứ tự ảnh đã được lưu.',
      });
    } catch (error: unknown) {
      setMediaFeedback({
        tone: 'danger',
        title: 'Không thể cập nhật ảnh',
        detail: error instanceof ApiError ? error.message : 'Lỗi cập nhật ảnh.',
      });
    } finally {
      setIsMediaBusy(false);
    }
  }

  async function handleDeleteProduct() {
    if (!activeProductId) return;
    const confirmed = window.confirm(
      `Xác nhận xóa vĩnh viễn sản phẩm "${formState.name}" (${formState.sku})?\n(Chỉ xóa được nếu sản phẩm chưa phát sinh đơn hàng hoặc nằm trong Combo.)`,
    );
    if (!confirmed) return;

    setDrawerFeedback(null);
    setIsDeletingProduct(true);
    try {
      await adminApi.deleteProduct(activeProductId);
      invalidateQueryPrefix('products:');
      invalidateQueryPrefix('inventory:');
      invalidateQueryPrefix('dashboard:');
      onDeleted?.(activeProductId);
    } catch (error: unknown) {
      setDrawerFeedback({
        tone: 'danger',
        title: 'Không thể xóa sản phẩm',
        detail:
          error instanceof ApiError
            ? error.message
            : 'Sản phẩm đang được sử dụng. Hãy đổi trạng thái sang Ẩn (Ngừng kinh doanh).',
      });
    } finally {
      setIsDeletingProduct(false);
    }
  }

  function handleAddComboComponent() {
    const sku = selectedComponentSku.trim().toUpperCase();
    const qty = Math.max(1, Number.parseInt(selectedComponentQty, 10) || 1);
    if (!sku) return;

    setComboComponents((prev) => {
      const existingIdx = prev.findIndex((item) => item.componentSku.toUpperCase() === sku);
      if (existingIdx >= 0) {
        return prev.map((item, idx) =>
          idx === existingIdx ? { ...item, quantity: item.quantity + qty } : item,
        );
      }
      return [...prev, { componentSku: sku, quantity: qty }];
    });
    setSelectedComponentSku('');
    setSelectedComponentQty('1');
  }

  function handleUpdateComboComponentQty(componentSku: string, rawValue: string) {
    const qty = Math.max(1, Number.parseInt(rawValue, 10) || 1);
    setComboComponents((prev) =>
      prev.map((item) =>
        item.componentSku === componentSku ? { ...item, quantity: qty } : item,
      ),
    );
  }

  function handleRemoveComboComponent(componentSku: string) {
    setComboComponents((prev) => prev.filter((item) => item.componentSku !== componentSku));
  }

  async function handleSaveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDrawerFeedback(null);

    if (!formState.sku.trim() || !formState.slug.trim() || !formState.name.trim()) {
      setDrawerFeedback({
        tone: 'danger',
        title: 'Thiếu trường bắt buộc',
        detail: 'Vui lòng nhập đầy đủ Tên sản phẩm, Mã SKU và Đường dẫn URL.',
      });
      return;
    }

    const parsedPrice =
      formState.priceInput.trim() === '' ? null : Number(formState.priceInput.trim());

    if (parsedPrice !== null && (Number.isNaN(parsedPrice) || parsedPrice < 0)) {
      setDrawerFeedback({
        tone: 'danger',
        title: 'Giá bán không hợp lệ',
        detail: 'Giá bán phải là số không âm hoặc để trống khi chờ duyệt giá.',
      });
      return;
    }

    const isComboType = formState.type === 'Combo';
    const parsedStock = isComboType ? 0 : Number.parseInt(formState.stockQuantityInput, 10);
    const parsedThreshold = Number.parseInt(formState.lowStockThresholdInput, 10);
    const parsedSoldOffset =
      formState.soldCountOffsetInput.trim() === ''
        ? 0
        : Number.parseInt(formState.soldCountOffsetInput, 10);

    if (Number.isNaN(parsedSoldOffset) || parsedSoldOffset < 0 || parsedSoldOffset > 10_000_000) {
      setDrawerFeedback({
        tone: 'danger',
        title: 'Số lượng đã bán nền không hợp lệ',
        detail: 'Số lượng đã bán nền phải là số nguyên từ 0 đến 10.000.000.',
      });
      return;
    }

    if (!isComboType && (Number.isNaN(parsedStock) || parsedStock < 0)) {
      setDrawerFeedback({
        tone: 'danger',
        title: 'Số lượng tồn kho không hợp lệ',
        detail: 'Tồn kho phải là số nguyên lớn hơn hoặc bằng 0.',
      });
      return;
    }

    if (Number.isNaN(parsedThreshold) || parsedThreshold < 0) {
      setDrawerFeedback({
        tone: 'danger',
        title: 'Mức báo sắp hết không hợp lệ',
        detail: 'Mức báo sắp hết hàng phải là số nguyên lớn hơn hoặc bằng 0.',
      });
      return;
    }

    const payload: UpsertAdminProductRequest = {
      sku: formState.sku.trim().toUpperCase(),
      slug: formState.slug.trim(),
      name: formState.name.trim(),
      type: formState.type,
      usageNeeds: formState.usageNeeds,
      dimensionsLabel: formState.dimensionsLabel.trim() || null,
      shortDescription: formState.shortDescription.trim() || null,
      description: formState.description.trim() || null,
      usageGuide: formState.usageGuide.trim() || null,
      warrantyInfo: formState.warrantyInfo.trim() || null,
      priceVnd: parsedPrice !== null ? Math.round(parsedPrice) : null,
      isSamplePrice: formState.isSamplePrice,
      saleStatus: formState.saleStatus,
      displayOrder: Number.parseInt(formState.displayOrder, 10) || 100,
      comboComponents: formState.type === 'Combo' ? comboComponents : undefined,
      stockQuantity: isComboType ? undefined : parsedStock,
      lowStockThreshold: parsedThreshold,
      soldCountOffset: parsedSoldOffset,
      suitableItems: suitableItems.filter((item) => item.label.trim().length > 0),
      detailTabs: detailTabs
        .filter((tab) => tab.title.trim().length > 0)
        .map((tab, idx) => ({
          id: tab.id.trim() || `tab-${idx + 1}`,
          title: tab.title.trim(),
          content: tab.content,
        })),
    };

    const isEdit = Boolean(activeProductId);

    setIsSaving(true);
    try {
      let saved = activeProductId
        ? await adminApi.updateProduct(activeProductId, payload)
        : await adminApi.createProduct(payload);

      if (!isEdit) {
        setActiveProductId(saved.id);
      }

      let imageUploadWarning: string | null = null;
      if (pendingFile) {
        try {
          const uploaded = await adminApi.uploadProductImage(saved.id, pendingFile, {
            altText: uploadAltText.trim() || undefined,
            isPrimary: isEdit ? uploadAsPrimary : true,
          });
          const nextImages =
            !isEdit || uploadAsPrimary
              ? [...images.map((img) => ({ ...img, isPrimary: false })), uploaded]
              : [...images, uploaded];
          setImages(nextImages);
          saved = { ...saved, primaryImageUrl: resolvePrimaryImageUrl(nextImages) };
          resetUploadInputs();
        } catch (uploadError: unknown) {
          imageUploadWarning =
            uploadError instanceof ApiError
              ? uploadError.message
              : 'Đã lưu sản phẩm nhưng tải ảnh lên chưa thành công, bạn có thể thử tải lại.';
        }
      }

      if (!isEdit && externalImageUrl.trim()) {
        try {
          const added = await adminApi.addProductImageByUrl(saved.id, {
            imageUrl: externalImageUrl.trim(),
            altText: uploadAltText.trim() || undefined,
            isPrimary: !pendingFile,
          });
          const nextImages = [...images, added];
          setImages(nextImages);
          saved = { ...saved, primaryImageUrl: resolvePrimaryImageUrl(nextImages) };
          setExternalImageUrl('');
        } catch {
          // Ignore secondary url attach failure after product creation
        }
      }

      invalidateQueryKey(adminQueryKeys.productDetail(saved.id));
      invalidateQueryPrefix('inventory:');
      invalidateQueryPrefix('dashboard:');
      onSaved(saved, isEdit);

      if (imageUploadWarning) {
        setDrawerFeedback({
          tone: 'warning',
          title: isEdit ? 'Đã lưu sản phẩm (cần kiểm tra ảnh)' : 'Đã tạo sản phẩm mới (lỗi ảnh)',
          detail: imageUploadWarning,
        });
      } else {
        setDrawerFeedback({
          tone: 'success',
          title: isEdit ? 'Đã lưu thay đổi sản phẩm' : 'Đã tạo sản phẩm mới',
          detail: `${saved.name} (${saved.sku}) đã đồng bộ ngay lên cửa hàng bán lẻ.`,
        });
      }
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        setDrawerFeedback({
          tone: error.status === 501 ? 'warning' : 'danger',
          title: 'Không thể lưu sản phẩm',
          detail: `${error.message}${error.errorCode ? ` [${error.errorCode}]` : ''}`,
        });
      } else {
        setDrawerFeedback({
          tone: 'danger',
          title: 'Lỗi kết nối hệ thống',
          detail: 'Không thể gửi dữ liệu tới hệ thống quản trị.',
        });
      }
    } finally {
      setIsSaving(false);
    }
  }

  const storefrontProductUrl = formState.slug.trim()
    ? `${STOREFRONT_URL}/san-pham/${encodeURIComponent(formState.slug.trim())}`
    : STOREFRONT_URL;

  return (
    <div
      className={styles.drawerBackdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving && !isMediaBusy) onClose();
      }}
    >
      <div className={styles.drawer}>
        <header className={styles.drawerHeader}>
          <div>
            <h2 id="product-drawer-title" className={styles.drawerTitle}>
              {activeProductId
                ? `Chỉnh sửa: ${formState.name || formState.sku}`
                : 'Thêm sản phẩm lẻ mới'}
            </h2>
            <p className={styles.drawerSubtitle}>
              Hiển thị đầy đủ toàn bộ trường trên 1 màn hình 2 cột — điền một mạch, không cần chuyển
              tab hay mở nhiều bước.
            </p>
          </div>
          <button
            type="button"
            className={styles.drawerClose}
            onClick={onClose}
            aria-label="Đóng bảng chỉnh sửa"
          >
            <CloseIcon size={18} />
          </button>
        </header>

        <form
          id="admin-product-upsert-form"
          className={styles.drawerBody}
          onSubmit={handleSaveProduct}
        >
          {drawerFeedback && (
            <Alert
              tone={drawerFeedback.tone}
              title={drawerFeedback.title}
              description={drawerFeedback.detail}
              action={
                drawerFeedback.tone !== 'danger' ? (
                  <a
                    href={storefrontProductUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.storefrontPreviewLink}
                  >
                    <span>Xem trên cửa hàng</span>
                    <ExternalLinkIcon size={13} />
                  </a>
                ) : undefined
              }
            />
          )}

          {/* 2-COLUMN ALL-FIELDS-VISIBLE LAYOUT */}
          <div className={styles.editorTwoCol}>
            {/* LEFT COLUMN: Basic Info & Identifiers + Price & Stock + Usage & Suitable */}
            <div className={styles.editorCol}>
              {/* Section 1: Basic & Identifiers */}
              <section className={styles.sectionBox} aria-label="Thông tin sản phẩm và mã quản lý">
                <div className={styles.sectionBoxTitle}>1. Thông tin sản phẩm &amp; Mã quản lý</div>

                <FormField id="prod-name" label="Tên sản phẩm" required>
                  <input
                    id="prod-name"
                    type="text"
                    className="admin-input"
                    placeholder="VD: Túi hút chân không 100×120 cm"
                    value={formState.name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    disabled={isSaving}
                  />
                </FormField>

                <div className={styles.formGrid}>
                  <FormField id="prod-type" label="Phân loại" required>
                    <select
                      id="prod-type"
                      className="admin-select"
                      value={formState.type}
                      onChange={(e) => handleTypeChange(e.target.value as ProductType)}
                      disabled={isSaving}
                    >
                      <option value="SingleBag">Túi lẻ</option>
                      <option value="Pump">Bơm hút</option>
                      <option value="Accessory">Phụ kiện</option>
                      {formState.type === 'Combo' && <option value="Combo">Gói Combo</option>}
                    </select>
                  </FormField>

                  <FormField id="prod-dimensions" label="Kích thước / Quy cách">
                    <input
                      id="prod-dimensions"
                      type="text"
                      className="admin-input"
                      placeholder="VD: 100×120 cm"
                      value={formState.dimensionsLabel}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, dimensionsLabel: e.target.value }))
                      }
                      disabled={isSaving}
                    />
                  </FormField>
                </div>

                <div className={styles.formGrid3}>
                  <FormField
                    id="prod-sku"
                    label="Mã SKU"
                    required
                    hint={activeProductId ? 'Cố định sau khi tạo' : 'Tự gợi ý theo tên'}
                  >
                    <input
                      id="prod-sku"
                      type="text"
                      className="admin-input mono"
                      placeholder="BAG-100X120"
                      value={formState.sku}
                      onChange={(e) => {
                        setSkuManuallyEdited(true);
                        setFormState((prev) => ({ ...prev, sku: e.target.value }));
                      }}
                      disabled={isSaving || isLoadingDetail || Boolean(activeProductId)}
                    />
                  </FormField>

                  <FormField id="prod-slug" label="Đường dẫn (Slug)" required>
                    <input
                      id="prod-slug"
                      type="text"
                      className="admin-input mono"
                      placeholder="tui-hut-chan-khong-100x120"
                      value={formState.slug}
                      onChange={(e) => {
                        setSlugManuallyEdited(true);
                        setFormState((prev) => ({ ...prev, slug: e.target.value }));
                      }}
                      disabled={isSaving}
                    />
                  </FormField>

                  <FormField id="prod-order" label="Thứ tự (#)">
                    <input
                      id="prod-order"
                      type="number"
                      className="admin-input mono"
                      value={formState.displayOrder}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, displayOrder: e.target.value }))
                      }
                      disabled={isSaving}
                    />
                  </FormField>
                </div>
              </section>

              {/* Section 2: Pricing & Inventory */}
              <section className={styles.sectionBox} aria-label="Giá bán, trạng thái và kho hàng">
                <div className={styles.sectionBoxTitle}>2. Giá bán, Trạng thái &amp; Kho hàng</div>

                <div className={styles.formGrid}>
                  <FormField
                    id="prod-price"
                    label="Giá bán (VND)"
                    hint="Để trống nếu chưa chốt giá."
                  >
                    <input
                      id="prod-price"
                      type="number"
                      min="0"
                      step="100"
                      className="admin-input mono"
                      placeholder="VD: 55000"
                      value={formState.priceInput}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, priceInput: e.target.value }))
                      }
                      disabled={isSaving}
                    />
                  </FormField>

                  <FormField id="prod-sale-status" label="Hiển thị trên cửa hàng" required>
                    <select
                      id="prod-sale-status"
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
                      <option value="Available">Đang mở bán</option>
                      <option value="PendingPrice">Khóa mua (Chờ duyệt giá)</option>
                      <option value="OutOfStock">Khóa mua (Tạm hết hàng)</option>
                      <option value="Discontinued">Đang ẩn (Ngừng kinh doanh)</option>
                    </select>
                  </FormField>
                </div>

                <label className={styles.sampleToggle}>
                  <input
                    type="checkbox"
                    checked={formState.isSamplePrice}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        isSamplePrice: e.target.checked,
                      }))
                    }
                    disabled={isSaving}
                    style={{ marginTop: 2 }}
                  />
                  <span>
                    <strong>Đánh dấu là Giá tạm (chưa chốt chính thức)</strong> — Bỏ tick khi chủ
                    cửa hàng đã chốt giá bán thật.
                  </span>
                </label>

                <div className={styles.formGrid}>
                  {formState.type !== 'Combo' ? (
                    <FormField
                      id="prod-stock-qty"
                      label="Số lượng tồn trong kho"
                      hint="Tự đồng bộ lên trang bán hàng & các Gói Combo."
                    >
                      <input
                        id="prod-stock-qty"
                        type="number"
                        min="0"
                        max="1000000"
                        className="admin-input mono"
                        value={formState.stockQuantityInput}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, stockQuantityInput: e.target.value }))
                        }
                        disabled={isSaving}
                      />
                    </FormField>
                  ) : (
                    <FormField
                      id="prod-combo-stock-readonly"
                      label="Số bộ ghép được hiện tại"
                      hint="Tự động tính từ túi lẻ & bơm."
                    >
                      <input
                        id="prod-combo-stock-readonly"
                        type="text"
                        className="admin-input mono"
                        value={`${formState.stockQuantityInput} bộ (tự tính)`}
                        disabled
                      />
                    </FormField>
                  )}

                  <FormField
                    id="prod-low-stock"
                    label="Báo sắp hết khi dưới"
                    hint="Cảnh báo vàng ở mục Kho hàng."
                  >
                    <input
                      id="prod-low-stock"
                      type="number"
                      min="0"
                      max="1000000"
                      className="admin-input mono"
                      value={formState.lowStockThresholdInput}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          lowStockThresholdInput: e.target.value,
                        }))
                      }
                      disabled={isSaving}
                    />
                  </FormField>
                </div>

                <div className={styles.fieldRow}>
                  <FormField
                    id="prod-sold-offset"
                    label="Số đã bán nền (Shopee / bán cũ)"
                    hint={`Từ đơn web: ${socialMeta.soldCountReal} · Tổng hiển thị: ${
                      (Number.parseInt(formState.soldCountOffsetInput, 10) || 0) +
                      socialMeta.soldCountReal
                    } đã bán`}
                  >
                    <input
                      id="prod-sold-offset"
                      type="number"
                      min="0"
                      max="10000000"
                      className="admin-input mono"
                      value={formState.soldCountOffsetInput}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          soldCountOffsetInput: e.target.value,
                        }))
                      }
                      disabled={isSaving}
                    />
                  </FormField>

                  {activeProductId ? (
                    <FormField
                      id="prod-reviews-shortcut"
                      label="Đánh giá khách hàng"
                      hint={
                        socialMeta.reviewCount > 0
                          ? `Trung bình ${socialMeta.ratingAverage.toFixed(1)}★ (${socialMeta.reviewCount} đánh giá hiển thị)`
                          : 'Chưa có đánh giá hiển thị'
                      }
                    >
                      <Link
                        to={`/danh-gia?productId=${encodeURIComponent(activeProductId)}`}
                        className="admin-input"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          textDecoration: 'none',
                          color: 'var(--color-brand, #174E3B)',
                          fontWeight: 600,
                        }}
                      >
                        <span>Quản lý đánh giá sản phẩm</span>
                        <span aria-hidden="true">→</span>
                      </Link>
                    </FormField>
                  ) : null}
                </div>
              </section>

              {/* Section 3: Usage Needs & Suitable Items */}
              <section className={styles.sectionBox} aria-label="Nhu cầu gợi ý và mục phù hợp đựng">
                <div className={styles.sectionBoxTitle}>3. Nhu cầu gợi ý &amp; Mục “Phù hợp đựng”</div>

                <FormField
                  id="prod-needs"
                  label="Hiển thị khi khách chọn mục “Bạn cần cất gì?”"
                >
                  <div className={styles.checkboxGroup}>
                    {ALL_USAGE_NEEDS.map((need) => {
                      const checked = formState.usageNeeds.includes(need);
                      return (
                        <label
                          key={need}
                          className={`${styles.checkboxLabel} ${
                            checked ? styles.checkboxLabelActive : ''
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleUsageNeed(need)}
                            disabled={isSaving}
                          />
                          <span>{USAGE_NEED_META[need]}</span>
                        </label>
                      );
                    })}
                  </div>
                </FormField>

                <div className={styles.repeaterHeaderRow}>
                  <div>
                    <div className={styles.mediaTitle}>
                      Mục “Phù hợp đựng” ({suitableItems.length})
                    </div>
                    <div className={styles.mediaHint}>
                      Hiển thị trên thẻ Túi lẻ ở trang chủ &amp; trang chi tiết.
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<PlusIcon size={14} />}
                    disabled={isSaving || isLoadingDetail}
                    onClick={() =>
                      setSuitableItems((prev) => [...prev, { icon: 'tshirt', label: '' }])
                    }
                  >
                    Thêm mục
                  </Button>
                </div>

                {suitableItems.map((item, idx) => (
                  <div key={idx} className={styles.repeaterRow}>
                    <select
                      aria-label={`Biểu tượng mục ${idx + 1}`}
                      className="admin-select"
                      value={item.icon}
                      onChange={(e) =>
                        setSuitableItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, icon: e.target.value } : row)),
                        )
                      }
                      disabled={isSaving}
                    >
                      {SUITABLE_ICON_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      className="admin-input"
                      placeholder="VD: Chăn mùa đông, Áo phao..."
                      value={item.label}
                      onChange={(e) =>
                        setSuitableItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, label: e.target.value } : row)),
                        )
                      }
                      disabled={isSaving}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label="Xóa mục phù hợp đựng"
                      onClick={() => setSuitableItems((prev) => prev.filter((_, i) => i !== idx))}
                      disabled={isSaving}
                    >
                      <TrashIcon size={14} />
                    </Button>
                  </div>
                ))}

                {/* Combo Components (only shown if editing a Combo product) */}
                {formState.type === 'Combo' && (
                  <>
                    <div className={styles.mediaTitle} style={{ marginTop: 6 }}>
                      Thành phần bên trong Combo ({comboComponents.length})
                    </div>
                    {comboComponents.length > 0 && (
                      <div className={styles.comboComponentList}>
                        {comboComponents.map((comp) => {
                          const matched = productBySku.get(comp.componentSku.toUpperCase());
                          return (
                            <div key={comp.componentSku} className={styles.comboComponentRow}>
                              <div className={styles.comboComponentInfo}>
                                <span className={styles.comboComponentName}>
                                  {matched?.name ?? comp.componentSku}
                                </span>
                                <span className={`mono ${styles.comboComponentMeta}`}>
                                  {comp.componentSku}
                                </span>
                              </div>
                              <div className={styles.comboComponentControls}>
                                <input
                                  type="number"
                                  min="1"
                                  max="999"
                                  aria-label={`Số lượng ${comp.componentSku}`}
                                  className={`admin-input mono ${styles.comboQtyInput}`}
                                  value={comp.quantity}
                                  onChange={(e) =>
                                    handleUpdateComboComponentQty(comp.componentSku, e.target.value)
                                  }
                                  disabled={isSaving}
                                />
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleRemoveComboComponent(comp.componentSku)}
                                  disabled={isSaving}
                                >
                                  Xóa
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <div className={styles.comboAddRow}>
                      <select
                        aria-label="Chọn túi lẻ hoặc bơm thêm vào combo"
                        className="admin-select"
                        value={selectedComponentSku}
                        onChange={(e) => setSelectedComponentSku(e.target.value)}
                        disabled={isSaving}
                      >
                        <option value="">— Chọn túi lẻ / bơm —</option>
                        {componentCandidates.map((cand) => (
                          <option key={cand.sku} value={cand.sku}>
                            {cand.name} ({cand.sku})
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="1"
                        max="999"
                        aria-label="Số lượng thành phần thêm mới"
                        className="admin-input mono"
                        value={selectedComponentQty}
                        onChange={(e) => setSelectedComponentQty(e.target.value)}
                        disabled={isSaving}
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        leftIcon={<PlusIcon size={14} />}
                        onClick={handleAddComboComponent}
                        disabled={!selectedComponentSku || isSaving}
                      >
                        Thêm
                      </Button>
                    </div>
                  </>
                )}
              </section>
            </div>

            {/* RIGHT COLUMN: Product Images + Descriptions, Guide, Warranty & Custom Tabs */}
            <div className={styles.editorCol}>
              {/* Section 4: Images */}
              <section className={styles.sectionBox} aria-label="Hình ảnh sản phẩm">
                <div className={styles.sectionBoxTitle}>
                  4. Hình ảnh sản phẩm ({images.length})
                </div>
                <div className={styles.mediaHint}>
                  Ảnh chính sẽ hiển thị trên thẻ sản phẩm ở trang chủ. Có thể chọn tệp từ máy hoặc
                  dán đường dẫn ảnh.
                </div>

                {mediaFeedback && (
                  <Alert
                    tone={mediaFeedback.tone}
                    title={mediaFeedback.title}
                    description={mediaFeedback.detail}
                  />
                )}

                {images.length > 0 && (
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
                              <span>Chưa có file ảnh thật</span>
                            )}
                          </div>
                          <span className={`mono ${styles.mediaUrl}`} title={img.imageUrl}>
                            #{img.sortOrder} · {img.imageUrl}
                          </span>
                          <div className={styles.mediaAltRow}>
                            <input
                              type="text"
                              className="admin-input"
                              placeholder="Mô tả ảnh (alt text)"
                              value={altDrafts[img.id] ?? img.altText}
                              onChange={(e) =>
                                setAltDrafts((prev) => ({ ...prev, [img.id]: e.target.value }))
                              }
                              disabled={isMediaBusy}
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={isMediaBusy}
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
                                disabled={isMediaBusy}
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
                                disabled={isMediaBusy || img.sortOrder <= 1}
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
                                disabled={isMediaBusy}
                                onClick={() => void handleSaveImageMeta(img.id, img.sortOrder + 1)}
                              >
                                <ArrowDownIcon size={13} />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={isMediaBusy}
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

                <div className={styles.uploadRow}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                    className={styles.uploadFileInput}
                    onChange={handleFileChange}
                    disabled={isSaving || isMediaBusy}
                  />

                  {pendingPreviewUrl && (
                    <div className={styles.mediaCard}>
                      <div className={styles.mediaThumbWrap}>
                        <img
                          src={pendingPreviewUrl}
                          alt="Xem trước ảnh sắp tải lên"
                          className={styles.mediaThumb}
                        />
                      </div>
                      <span className={styles.mediaHint}>
                        {pendingFile?.name} (
                        {pendingFile ? `${Math.max(1, Math.round(pendingFile.size / 1024))} KB` : ''}
                        )
                      </span>
                    </div>
                  )}

                  <input
                    type="text"
                    className="admin-input"
                    placeholder="Mô tả ảnh (tùy chọn)"
                    value={uploadAltText}
                    onChange={(e) => setUploadAltText(e.target.value)}
                    disabled={isSaving || isMediaBusy}
                  />

                  <div className={styles.uploadControls}>
                    <label className={styles.uploadPrimaryCheck}>
                      <input
                        type="checkbox"
                        checked={activeProductId ? uploadAsPrimary : true}
                        onChange={(e) => setUploadAsPrimary(e.target.checked)}
                        disabled={!activeProductId || isSaving || isMediaBusy}
                      />
                      <span>Đặt làm ảnh đại diện chính</span>
                    </label>

                    {activeProductId ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={!pendingFile || isMediaBusy}
                        isLoading={isMediaBusy}
                        onClick={() => void handleUploadImageForExisting()}
                      >
                        Tải ảnh lên ngay
                      </Button>
                    ) : (
                      <span className={styles.mediaHint}>
                        Ảnh đã chọn sẽ tự tải lên khi bấm “Tạo sản phẩm”.
                      </span>
                    )}
                  </div>

                  <div className={styles.urlAddRow}>
                    <input
                      type="text"
                      className="admin-input mono"
                      placeholder="Hoặc dán đường dẫn ảnh (/images/products/..., https://...)"
                      value={externalImageUrl}
                      onChange={(e) => setExternalImageUrl(e.target.value)}
                      disabled={isSaving || isMediaBusy}
                    />
                    {activeProductId ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={!externalImageUrl.trim() || isMediaBusy}
                        onClick={() => void handleAddImageByUrl()}
                      >
                        Gắn URL
                      </Button>
                    ) : null}
                  </div>
                </div>
              </section>

              {/* Section 5: Descriptions, Usage Guide, Warranty & Custom Tabs */}
              <section className={styles.sectionBox} aria-label="Mô tả, cách dùng và bảo hành">
                <div className={styles.sectionBoxTitle}>5. Mô tả, Cách dùng &amp; Bảo hành</div>

                <FormField id="prod-short-desc" label="Mô tả ngắn (hiện trên thẻ trang chủ)">
                  <textarea
                    id="prod-short-desc"
                    className="admin-textarea"
                    rows={2}
                    placeholder="VD: Cỡ đại cho chăn bông dày khổ lớn..."
                    value={formState.shortDescription}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, shortDescription: e.target.value }))
                    }
                    disabled={isSaving || isLoadingDetail}
                  />
                </FormField>

                <FormField
                  id="prod-desc"
                  label="Chi tiết sản phẩm — Tab 1: Phù hợp để đựng"
                  hint="Hỗ trợ xuống dòng nhiều đoạn văn."
                >
                  <textarea
                    id="prod-desc"
                    className="admin-textarea"
                    rows={3}
                    value={formState.description}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, description: e.target.value }))
                    }
                    disabled={isSaving || isLoadingDetail}
                  />
                </FormField>

                <div className={styles.formGrid}>
                  <FormField id="prod-usage-guide" label="Hướng dẫn sử dụng — Tab 2">
                    <textarea
                      id="prod-usage-guide"
                      className="admin-textarea"
                      rows={3}
                      value={formState.usageGuide}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, usageGuide: e.target.value }))
                      }
                      disabled={isSaving || isLoadingDetail}
                    />
                  </FormField>

                  <FormField id="prod-warranty" label="Thông tin bảo hành — Tab 3">
                    <textarea
                      id="prod-warranty"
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

                {/* Extra Custom Tabs */}
                <div className={styles.repeaterHeaderRow}>
                  <div>
                    <div className={styles.mediaTitle}>
                      Thẻ chi tiết bổ sung ({detailTabs.length})
                    </div>
                    <div className={styles.mediaHint}>
                      Thêm tab riêng (VD: Chất liệu &amp; Thông số, Lưu ý bảo quản).
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<PlusIcon size={14} />}
                    disabled={isSaving || isLoadingDetail}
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
                        placeholder="Tiêu đề tab (VD: Chất liệu & Thông số)"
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
                        onClick={() => setDetailTabs((prev) => prev.filter((_, i) => i !== idx))}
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
              </section>
            </div>
          </div>
        </form>

        <footer className={styles.drawerFooter}>
          {activeProductId ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <a
                href={storefrontProductUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.storefrontPreviewLink}
              >
                <span>Xem trên cửa hàng</span>
                <ExternalLinkIcon size={13} />
              </a>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={<TrashIcon size={13} />}
                isLoading={isDeletingProduct}
                disabled={isSaving || isMediaBusy}
                onClick={() => void handleDeleteProduct()}
              >
                Xóa sản phẩm
              </Button>
            </div>
          ) : (
            <span style={{ fontSize: '0.78rem', color: 'var(--admin-ink-subtle)' }}>
              Mã SKU và Đường dẫn tự gợi ý theo tên — điền một mạch rồi bấm Tạo sản phẩm.
            </span>
          )}
          <div className={styles.drawerFooterActions}>
            <Button
              variant="secondary"
              size="md"
              onClick={onClose}
              disabled={isSaving || isMediaBusy}
            >
              Đóng
            </Button>
            <Button
              type="submit"
              form="admin-product-upsert-form"
              variant="primary"
              size="md"
              isLoading={isSaving}
              disabled={isLoadingDetail || isMediaBusy}
            >
              {activeProductId ? 'Lưu thay đổi' : 'Tạo sản phẩm'}
            </Button>
          </div>
        </footer>
      </div>
    </div>
  );
});
