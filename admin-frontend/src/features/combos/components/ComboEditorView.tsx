import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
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
  ArrowLeftIcon,
  Badge,
  Button,
  ExternalLinkIcon,
  FormField,
  Panel,
  PlusIcon,
  TrashIcon,
  WarehouseIcon,
} from '@/shared/components';
import { STOREFRONT_URL } from '@/shared/utils/storefront';
import type {
  AdminProductDetailDto,
  AdminProductImageDto,
  AdminProductSummaryDto,
  ProductDetailTabDto,
  ProductSaleStatus,
  StorefrontContentDocument,
  UpsertAdminProductRequest,
  UpsertComboComponentRequest,
} from '@/shared/types';
import { USAGE_NEED_META } from '@/shared/utils';
import {
  ComboStorefrontPreview,
  formatCompactVnd,
  normalizeDimensionLabel,
} from './ComboStorefrontPreview';
import { ComboMediaSection } from './ComboMediaSection';
import {
  buildAutoDimensionsLabel,
  buildSuggestedShortDescription,
  computeComboMetrics,
  createEmptyComboForm,
  resolvePrimaryImageUrl,
  skuFromComboName,
  slugifyVietnamese,
  toComboFormState,
  type ComboEditorTarget,
  type ComboFeedbackMessage,
  type ComboFormState,
} from '../utils/comboHelpers';
import styles from '../pages/CombosAdminPage.module.css';

export interface ComboEditorViewProps {
  target: ComboEditorTarget;
  allProducts: AdminProductSummaryDto[];
  cmsDoc: StorefrontContentDocument;
  nextComboOrder: number;
  onBackToGrid: () => void;
  onSaved: (saved: AdminProductSummaryDto, feedback: ComboFeedbackMessage) => void;
  onDeleted: (deletedId: string, feedback: ComboFeedbackMessage) => void;
  onSyncPrimaryImage: (productId: string, nextImages: AdminProductImageDto[]) => void;
}

export function ComboEditorView({
  target,
  allProducts,
  cmsDoc,
  nextComboOrder,
  onBackToGrid,
  onSaved,
  onDeleted,
  onSyncPrimaryImage,
}: ComboEditorViewProps) {
  const [selectedId, setSelectedId] = useState<string | '__new__'>(() =>
    target.kind === 'edit' ? target.combo.id : '__new__',
  );
  const [skuManuallyEdited, setSkuManuallyEdited] = useState<boolean>(target.kind === 'edit');
  const [slugManuallyEdited, setSlugManuallyEdited] = useState<boolean>(target.kind === 'edit');
  const [dimensionsManuallyEdited, setDimensionsManuallyEdited] = useState<boolean>(false);

  const [formState, setFormState] = useState<ComboFormState>(() =>
    createEmptyComboForm(nextComboOrder),
  );
  const [comboComponents, setComboComponents] = useState<UpsertComboComponentRequest[]>([]);
  const [images, setImages] = useState<AdminProductImageDto[]>([]);
  const [detailTabs, setDetailTabs] = useState<ProductDetailTabDto[]>([]);
  const [isLoadingDetail, setIsLoadingDetail] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [pendingImageUrl, setPendingImageUrl] = useState<string>('');
  const [uploadAltText, setUploadAltText] = useState<string>('');
  const [uploadAsPrimary, setUploadAsPrimary] = useState<boolean>(true);
  const [isMediaBusy, setIsMediaBusy] = useState<boolean>(false);

  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [editorFeedback, setEditorFeedback] = useState<ComboFeedbackMessage | null>(null);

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
      resetUploadInputs();
    },
    [resetUploadInputs],
  );

  useEffect(() => {
    detailAbortRef.current?.abort();

    if (target.kind === 'create') {
      setIsLoadingDetail(false);
      setSelectedId('__new__');
      setFormState(createEmptyComboForm(nextComboOrder));
      setComboComponents([]);
      setImages([]);
      setDetailTabs([]);
      setSkuManuallyEdited(false);
      setSlugManuallyEdited(false);
      setDimensionsManuallyEdited(false);
      setEditorFeedback(null);
      resetUploadInputs();
      return;
    }

    if (target.kind === 'duplicate') {
      const { sourceCombo } = target;
      setIsLoadingDetail(false);
      const base = toComboFormState(sourceCombo);
      const copyName = `${sourceCombo.name} (Mới)`;
      setSelectedId('__new__');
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
        sourceCombo.comboComponents?.map((c) => ({
          componentSku: c.sku,
          quantity: c.quantity,
        })) ?? [],
      );
      setImages([]);
      setDetailTabs([]);
      resetUploadInputs();
      setPendingImageUrl(sourceCombo.primaryImageUrl ?? '');
      setEditorFeedback({
        tone: 'info',
        title: `Đã nhân bản từ “${sourceCombo.name}”`,
        detail: 'Chỉnh lại tên, thành phần hoặc giá bán rồi bấm “Tạo Gói Combo mới”.',
      });
      return;
    }

    // Edit existing combo
    const { combo } = target;
    setSelectedId(combo.id);
    setEditorFeedback(null);

    const detailKey = adminQueryKeys.productDetail(combo.id);
    const cached = getCachedQuery<AdminProductDetailDto>(detailKey, 60_000);
    if (cached) {
      populateFromDetail(cached.data);
      if (cached.isFresh) {
        setIsLoadingDetail(false);
        return;
      }
    } else {
      populateFromDetail(combo);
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

    return () => {
      controller.abort();
    };
  }, [nextComboOrder, populateFromDetail, resetUploadInputs, target]);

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

  function jumpToSection(elementId: string) {
    document.getElementById(elementId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function handleSaveCombo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEditorFeedback(null);

    if (!formState.name.trim() || !formState.sku.trim() || !formState.slug.trim()) {
      setEditorFeedback({
        tone: 'danger',
        title: 'Thiếu thông tin bắt buộc',
        detail: 'Vui lòng nhập đầy đủ Tên Gói Combo, Mã SKU và Đường dẫn URL.',
      });
      return;
    }

    const activeComponents = comboComponents.filter((c) => c.quantity > 0);
    if (activeComponents.length === 0) {
      setEditorFeedback({
        tone: 'danger',
        title: 'Chưa chọn túi lẻ hoặc bơm trong gói',
        detail: 'Hãy chọn ít nhất 1 sản phẩm ở mục 1 bên trên.',
      });
      return;
    }

    if (formState.saleStatus === 'Available' && (parsedPriceVnd === null || parsedPriceVnd <= 0)) {
      setEditorFeedback({
        tone: 'danger',
        title: 'Thiếu giá bán để mở bán Gói Combo',
        detail: 'Hãy nhập Giá bán lớn hơn 0 VND hoặc đổi trạng thái sang Chờ chốt giá.',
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

      invalidateQueryKey(adminQueryKeys.productDetail(saved.id));
      invalidateQueryPrefix('inventory:');
      invalidateQueryPrefix('dashboard:');

      setSelectedId(saved.id);
      setSkuManuallyEdited(true);
      setSlugManuallyEdited(true);

      onSaved(saved, {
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
      setEditorFeedback({
        tone: 'danger',
        title: wasCreate ? 'Không thể tạo Gói Combo mới' : 'Không thể lưu thay đổi',
        detail: error instanceof ApiError ? error.message : 'Lỗi kết nối hệ thống.',
      });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeleteCombo() {
    if (isCreateMode) return;
    const confirmed = window.confirm(
      `Xác nhận xóa vĩnh viễn Gói Combo "${formState.name}" (${formState.sku})?\n(Nếu gói đã có đơn hàng, hãy đổi trạng thái sang Ẩn khỏi trang chủ.)`,
    );
    if (!confirmed) return;

    setIsDeleting(true);
    setEditorFeedback(null);
    try {
      await adminApi.deleteProduct(selectedId);
      invalidateQueryPrefix('products:');
      invalidateQueryPrefix('inventory:');
      invalidateQueryPrefix('dashboard:');
      onDeleted(selectedId, {
        tone: 'success',
        title: 'Đã xóa Gói Combo khỏi danh mục',
        detail: `Gói ${formState.name} đã được gỡ bỏ khỏi trang chủ.`,
      });
    } catch (error: unknown) {
      setEditorFeedback({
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

  return (
    <div className={styles.stack}>
      <div className={styles.editorTopBar}>
        <div className={styles.editorTopLeft}>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<ArrowLeftIcon size={15} />}
            onClick={onBackToGrid}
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
          {!isCreateMode ? (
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

      {editorFeedback && (
        <Alert
          tone={editorFeedback.tone}
          title={editorFeedback.title}
          description={editorFeedback.detail}
        />
      )}

      {/* Quick-jump navigation pills */}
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

          {/* SECTION 3: IMAGES & IDENTIFIERS */}
          <div id="combo-sec-3">
            <Panel
              title={`3. Hình ảnh & Mã quản lý ${!isCreateMode ? `(${images.length} ảnh)` : ''}`}
              subtitle="Tải ảnh từ máy, dán đường dẫn hoặc chọn ảnh mẫu có sẵn. Mã SKU & Đường dẫn URL tự gợi ý theo tên."
            >
              <div className={styles.stack}>
                <ComboMediaSection
                  selectedId={selectedId}
                  isCreateMode={isCreateMode}
                  comboName={formState.name}
                  images={images}
                  onImagesChange={setImages}
                  onSyncPrimaryImage={onSyncPrimaryImage}
                  fileInputRef={fileInputRef}
                  pendingFile={pendingFile}
                  onPendingFileChange={setPendingFile}
                  pendingImageUrl={pendingImageUrl}
                  onPendingImageUrlChange={setPendingImageUrl}
                  uploadAltText={uploadAltText}
                  onUploadAltTextChange={setUploadAltText}
                  uploadAsPrimary={uploadAsPrimary}
                  onUploadAsPrimaryChange={setUploadAsPrimary}
                  onResetUploadInputs={resetUploadInputs}
                  isSaving={isSaving}
                  isMediaBusy={isMediaBusy}
                  onMediaBusyChange={setIsMediaBusy}
                />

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

          {/* SECTION 4: DETAIL CONTENT */}
          <div id="combo-sec-4">
            <Panel
              title="4. Mô tả chi tiết, Cách dùng & Bảo hành"
              subtitle="Đã điền sẵn mẫu chuẩn Tâm An — bạn có thể xem và chỉnh trực tiếp ngay tại đây."
            >
              <div className={styles.stack}>
                <FormField id="combo-description" label="Mô tả chi tiết — Tab 1: Phù hợp để đựng">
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
                onClick={onBackToGrid}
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
