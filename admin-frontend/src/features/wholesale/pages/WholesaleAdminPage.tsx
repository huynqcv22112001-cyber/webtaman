import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi, adminQueryKeys, ApiError, invalidateQueryKey } from '@/shared/api';
import {
  Alert,
  Badge,
  Button,
  DataTableShell,
  EditIcon,
  ExternalLinkIcon,
  FilterTabs,
  FormField,
  PageHeader,
  Panel,
  PlusIcon,
  RefreshIcon,
  StatCard,
  TrashIcon,
} from '@/shared/components';
import { useAdminAuth } from '@/features/auth/store/AdminAuthContext';
import type {
  AdminWholesaleOrderDto,
  AdminWholesaleOverviewDto,
  AdminWholesaleProductDto,
  AdminWholesaleTierDto,
  UpdateWholesaleSettingsRequest,
  UpsertWholesaleProductRequest,
  UpsertWholesaleTierRequest,
} from '@/shared/types';
import { formatDateShortVi, formatVnd } from '@/shared/utils';
import { ImageFieldWithUpload } from '@/features/cms/components/ImageFieldWithUpload';
import { PREVIEW_WHOLESALE_OVERVIEW } from '@/features/cms/data/defaultCmsData';
import styles from '@/features/cms/styles/CmsAdmin.module.css';

const STOREFRONT_URL = (import.meta.env.VITE_STOREFRONT_URL || 'http://localhost:5173').replace(
  /\/+$/,
  '',
);

type WholesaleTabKey = 'tiers' | 'products' | 'settings' | 'orders';

function createEmptyTierForm(nextIndex: number): UpsertWholesaleTierRequest {
  return {
    tierKey: `tier-${nextIndex}`,
    label: `Mốc ${nextIndex}`,
    rangeLabel: '',
    description: `Mốc ${nextIndex} · Chiết khấu theo số lượng`,
    minQuantity: nextIndex * 20,
    shippingFeeVnd: 0,
    isFreeShipping: true,
    noticeReached: `Đã đạt Mốc ${nextIndex}.`,
    sortOrder: nextIndex,
    isActive: true,
  };
}

function createEmptyProductForm(
  defaultGroupId: string,
  tiers: AdminWholesaleTierDto[],
  nextOrder: number,
): UpsertWholesaleProductRequest {
  const tierPrices: Record<string, number> = {};
  for (const t of tiers) {
    tierPrices[t.tierKey] = 0;
  }
  return {
    sku: '',
    groupId: defaultGroupId,
    name: '',
    unit: 'Tính theo túi',
    imageUrl: '/images/home/bag-model-60x80.webp',
    defaultPriceVnd: 0,
    tierPrices,
    sortOrder: nextOrder,
    isActive: true,
  };
}

export function WholesaleAdminPage() {
  const { status: authStatus } = useAdminAuth();
  const isPreviewAuth = authStatus === 'preview';

  const [activeTab, setActiveTab] = useState<WholesaleTabKey>('tiers');
  const [overview, setOverview] = useState<AdminWholesaleOverviewDto>(PREVIEW_WHOLESALE_OVERVIEW);
  const [orders, setOrders] = useState<AdminWholesaleOrderDto[]>([]);
  const [ordersLoaded, setOrdersLoaded] = useState(false);

  const [isLoading, setIsLoading] = useState<boolean>(!isPreviewAuth);
  const [isUsingPreview, setIsUsingPreview] = useState<boolean>(isPreviewAuth);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'warning' | 'danger' | 'info';
    title: string;
    detail: string;
  } | null>(null);

  // Simulator quantity for live milestone preview
  const [simQty, setSimQty] = useState<number>(15);

  // Tier editor state
  const [editingTierId, setEditingTierId] = useState<string | '__new__' | null>(null);
  const [tierForm, setTierForm] = useState<UpsertWholesaleTierRequest>(() => createEmptyTierForm(3));
  const [isSavingTier, setIsSavingTier] = useState(false);

  // Product editor state
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [editingProductId, setEditingProductId] = useState<string | '__new__' | null>(null);
  const [productForm, setProductForm] = useState<UpsertWholesaleProductRequest>(() =>
    createEmptyProductForm('zip', PREVIEW_WHOLESALE_OVERVIEW.tiers, 1),
  );
  const [isSavingProduct, setIsSavingProduct] = useState(false);

  // Settings editor state
  const [settingsDraft, setSettingsDraft] = useState<UpdateWholesaleSettingsRequest>(() => {
    const { updatedAtUtc: _, ...rest } = PREVIEW_WHOLESALE_OVERVIEW.settings;
    return rest;
  });
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    if (isPreviewAuth) {
      setOverview(PREVIEW_WHOLESALE_OVERVIEW);
      const { updatedAtUtc: _, ...rest } = PREVIEW_WHOLESALE_OVERVIEW.settings;
      setSettingsDraft(rest);
      setIsUsingPreview(true);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setFeedback(null);
    try {
      const data = await adminApi.getWholesaleOverview();
      setOverview(data);
      const { updatedAtUtc: _, ...rest } = data.settings;
      setSettingsDraft(rest);
      setIsUsingPreview(false);
    } catch (error: unknown) {
      setOverview(PREVIEW_WHOLESALE_OVERVIEW);
      setIsUsingPreview(true);
      setFeedback({
        tone: 'info',
        title: 'Đang hiển thị cấu hình sỉ mẫu',
        detail:
          error instanceof ApiError
            ? `API phản hồi HTTP ${error.status || 'OFFLINE'}. Đăng nhập quản trị để chỉnh sửa mốc giỏ sỉ.`
            : 'Chưa kết nối Store.Admin.Api.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [isPreviewAuth]);

  const loadOrders = useCallback(async () => {
    if (isPreviewAuth || isUsingPreview) {
      setOrders([]);
      setOrdersLoaded(true);
      return;
    }
    try {
      const res = await adminApi.listWholesaleOrders();
      setOrders(res.items);
      setOrdersLoaded(true);
    } catch {
      setOrders([]);
      setOrdersLoaded(true);
    }
  }, [isPreviewAuth, isUsingPreview]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (activeTab === 'orders' && !ordersLoaded) {
      void loadOrders();
    }
  }, [activeTab, ordersLoaded, loadOrders]);

  const orderedActiveTiers = useMemo(
    () =>
      [...overview.tiers]
        .filter((t) => t.isActive && t.minQuantity > 0)
        .sort((a, b) => a.minQuantity - b.minQuantity || a.sortOrder - b.sortOrder),
    [overview.tiers],
  );

  // Live simulator calculation (mirrors WholesalePricingRules.cs)
  const simResult = useMemo(() => {
    let active: AdminWholesaleTierDto | null = null;
    let next: AdminWholesaleTierDto | null = null;
    for (const t of orderedActiveTiers) {
      if (simQty >= t.minQuantity) active = t;
      else if (!next) next = t;
    }
    const maxMilestone =
      orderedActiveTiers.length > 0
        ? orderedActiveTiers[orderedActiveTiers.length - 1].minQuantity
        : 30;
    const progressPct = maxMilestone > 0 ? Math.min(100, (simQty / maxMilestone) * 100) : 0;
    const shipping = active ? (active.isFreeShipping ? 0 : active.shippingFeeVnd) : null;
    const notice = next
      ? `Thêm ${next.minQuantity - simQty} sản phẩm để đạt ${next.label}.`
      : active
        ? active.noticeReached || `Đã đạt ${active.label}.`
        : 'Chưa có mốc hoạt động.';
    return { active, next, maxMilestone, progressPct, shipping, notice };
  }, [orderedActiveTiers, simQty]);

  // ---------------------------------------------------------------------------
  // Tier Actions
  // ---------------------------------------------------------------------------

  function openNewTier() {
    setFeedback(null);
    setEditingTierId('__new__');
    setTierForm(createEmptyTierForm(overview.tiers.length + 1));
  }

  function openEditTier(tier: AdminWholesaleTierDto) {
    setFeedback(null);
    setEditingTierId(tier.id);
    setTierForm({
      tierKey: tier.tierKey,
      label: tier.label,
      rangeLabel: tier.rangeLabel,
      description: tier.description,
      minQuantity: tier.minQuantity,
      shippingFeeVnd: tier.shippingFeeVnd,
      isFreeShipping: tier.isFreeShipping,
      noticeReached: tier.noticeReached,
      sortOrder: tier.sortOrder,
      isActive: tier.isActive,
    });
  }

  async function handleSaveTier() {
    if (isUsingPreview) {
      setFeedback({
        tone: 'warning',
        title: 'Cần đăng nhập quản trị',
        detail: 'Đăng nhập để lưu thay đổi mốc giỏ sỉ vào cơ sở dữ liệu.',
      });
      return;
    }
    setIsSavingTier(true);
    setFeedback(null);
    try {
      const payload: UpsertWholesaleTierRequest = {
        ...tierForm,
        tierKey: tierForm.tierKey.trim().toLowerCase(),
        rangeLabel: tierForm.rangeLabel?.trim() || null,
        noticeReached: tierForm.noticeReached?.trim() || null,
        shippingFeeVnd: tierForm.isFreeShipping ? 0 : Math.max(0, tierForm.shippingFeeVnd),
      };

      const saved =
        editingTierId === '__new__'
          ? await adminApi.createWholesaleTier(payload)
          : await adminApi.updateWholesaleTier(editingTierId!, payload);

      setOverview((prev) => {
        const exists = prev.tiers.some((t) => t.id === saved.id);
        const nextTiers = exists
          ? prev.tiers.map((t) => (t.id === saved.id ? saved : t))
          : [...prev.tiers, saved];
        return {
          ...prev,
          tiers: nextTiers.sort((a, b) => a.minQuantity - b.minQuantity || a.sortOrder - b.sortOrder),
        };
      });
      setEditingTierId(null);
      invalidateQueryKey(adminQueryKeys.wholesaleOverview());
      setFeedback({
        tone: 'success',
        title: editingTierId === '__new__' ? 'Đã thêm mốc giỏ sỉ mới' : 'Đã cập nhật mốc giỏ sỉ',
        detail: `Mốc "${saved.label}" (từ ${saved.minQuantity} sản phẩm) đã áp dụng trực tiếp trên /mua-si và bộ kiểm tra đơn sỉ.`,
      });
    } catch (error: unknown) {
      setFeedback({
        tone: 'danger',
        title: 'Không thể lưu mốc giỏ sỉ',
        detail: error instanceof ApiError ? error.message : 'Lỗi kết nối Store.Admin.Api.',
      });
    } finally {
      setIsSavingTier(false);
    }
  }

  async function handleDeleteTier(tier: AdminWholesaleTierDto) {
    if (isUsingPreview) return;
    const confirmed = window.confirm(
      `Xác nhận xóa mốc "${tier.label}" (ngưỡng ${tier.minQuantity} sản phẩm)?`,
    );
    if (!confirmed) return;

    setFeedback(null);
    try {
      await adminApi.deleteWholesaleTier(tier.id);
      setOverview((prev) => ({
        ...prev,
        tiers: prev.tiers.filter((t) => t.id !== tier.id),
      }));
      if (editingTierId === tier.id) setEditingTierId(null);
      invalidateQueryKey(adminQueryKeys.wholesaleOverview());
      setFeedback({
        tone: 'success',
        title: 'Đã xóa mốc giỏ sỉ',
        detail: `Mốc "${tier.label}" đã được gỡ bỏ.`,
      });
    } catch (error: unknown) {
      setFeedback({
        tone: 'danger',
        title: 'Không thể xóa mốc giỏ sỉ',
        detail: error instanceof ApiError ? error.message : 'Lỗi khi xóa mốc.',
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Wholesale Product Actions
  // ---------------------------------------------------------------------------

  function openNewProduct() {
    setFeedback(null);
    const defaultGroup = overview.settings.groups[0]?.id ?? 'zip';
    const nextOrder = overview.products.reduce((max, p) => Math.max(max, p.sortOrder), 0) + 1;
    setEditingProductId('__new__');
    setProductForm(createEmptyProductForm(defaultGroup, overview.tiers, nextOrder));
  }

  function openEditProduct(prod: AdminWholesaleProductDto) {
    setFeedback(null);
    setEditingProductId(prod.id);
    const tierPrices: Record<string, number> = { ...prod.tierPrices };
    for (const t of overview.tiers) {
      if (tierPrices[t.tierKey] === undefined) {
        tierPrices[t.tierKey] = prod.defaultPriceVnd;
      }
    }
    setProductForm({
      sku: prod.sku,
      groupId: prod.groupId,
      name: prod.name,
      unit: prod.unit,
      imageUrl: prod.imageUrl,
      defaultPriceVnd: prod.defaultPriceVnd,
      tierPrices,
      sortOrder: prod.sortOrder,
      isActive: prod.isActive,
    });
  }

  async function handleSaveProduct() {
    if (isUsingPreview) {
      setFeedback({
        tone: 'warning',
        title: 'Cần đăng nhập quản trị',
        detail: 'Đăng nhập để thêm/sửa sản phẩm trong bảng giá sỉ.',
      });
      return;
    }
    setIsSavingProduct(true);
    setFeedback(null);
    try {
      const payload: UpsertWholesaleProductRequest = {
        ...productForm,
        sku: productForm.sku.trim().toUpperCase(),
      };
      const saved =
        editingProductId === '__new__'
          ? await adminApi.createWholesaleProduct(payload)
          : await adminApi.updateWholesaleProduct(editingProductId!, payload);

      setOverview((prev) => {
        const exists = prev.products.some((p) => p.id === saved.id);
        const nextProducts = exists
          ? prev.products.map((p) => (p.id === saved.id ? saved : p))
          : [...prev.products, saved];
        return {
          ...prev,
          products: nextProducts.sort((a, b) => a.sortOrder - b.sortOrder),
        };
      });
      setEditingProductId(null);
      invalidateQueryKey(adminQueryKeys.wholesaleOverview());
      setFeedback({
        tone: 'success',
        title: editingProductId === '__new__' ? 'Đã thêm sản phẩm sỉ' : 'Đã cập nhật sản phẩm sỉ',
        detail: `SKU ${saved.sku} (${saved.name}) đã cập nhật bảng giá theo mốc trên /mua-si.`,
      });
    } catch (error: unknown) {
      setFeedback({
        tone: 'danger',
        title: 'Không thể lưu sản phẩm sỉ',
        detail: error instanceof ApiError ? error.message : 'Lỗi kết nối Store.Admin.Api.',
      });
    } finally {
      setIsSavingProduct(false);
    }
  }

  async function handleDeleteProduct(prod: AdminWholesaleProductDto) {
    if (isUsingPreview) return;
    const confirmed = window.confirm(`Xác nhận xóa "${prod.name}" (${prod.sku}) khỏi bảng giá sỉ?`);
    if (!confirmed) return;

    setFeedback(null);
    try {
      await adminApi.deleteWholesaleProduct(prod.id);
      setOverview((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== prod.id),
      }));
      if (editingProductId === prod.id) setEditingProductId(null);
      invalidateQueryKey(adminQueryKeys.wholesaleOverview());
      setFeedback({
        tone: 'success',
        title: 'Đã xóa sản phẩm sỉ',
        detail: `Đã gỡ ${prod.sku} khỏi trang /mua-si.`,
      });
    } catch (error: unknown) {
      setFeedback({
        tone: 'danger',
        title: 'Không thể xóa sản phẩm sỉ',
        detail: error instanceof ApiError ? error.message : 'Lỗi khi xóa.',
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Wholesale Settings Actions
  // ---------------------------------------------------------------------------

  async function handleSaveSettings() {
    if (isUsingPreview) {
      setFeedback({
        tone: 'warning',
        title: 'Cần đăng nhập quản trị',
        detail: 'Đăng nhập để lưu nội dung trang mua sỉ.',
      });
      return;
    }
    setIsSavingSettings(true);
    setFeedback(null);
    try {
      const saved = await adminApi.updateWholesaleSettings(settingsDraft);
      setOverview((prev) => ({ ...prev, settings: saved }));
      const { updatedAtUtc: _, ...rest } = saved;
      setSettingsDraft(rest);
      invalidateQueryKey(adminQueryKeys.wholesaleOverview());
      setFeedback({
        tone: 'success',
        title: 'Đã lưu cấu hình trang Mua sỉ',
        detail: 'Tiêu đề, nhóm sản phẩm, nhãn phí giao và ghi chú đã đồng bộ ngay lên /mua-si.',
      });
    } catch (error: unknown) {
      setFeedback({
        tone: 'danger',
        title: 'Không thể lưu cấu hình sỉ',
        detail: error instanceof ApiError ? error.message : 'Lỗi kết nối Store.Admin.Api.',
      });
    } finally {
      setIsSavingSettings(false);
    }
  }

  const filteredProducts = useMemo(
    () =>
      overview.products.filter((p) => groupFilter === 'all' || p.groupId === groupFilter),
    [overview.products, groupFilter],
  );

  const tabs = [
    { key: 'tiers' as const, label: 'Mốc trong giỏ sỉ', count: overview.tiers.length },
    { key: 'products' as const, label: 'Sản phẩm & Giá theo mốc', count: overview.products.length },
    { key: 'settings' as const, label: 'Nhóm hàng & Nội dung /mua-si' },
    { key: 'orders' as const, label: 'Đơn sỉ đã gửi', count: overview.ordersCount },
  ];

  const productColumns = useMemo(
    () => [
      { key: 'prod', label: 'Sản phẩm sỉ' },
      { key: 'group', label: 'Nhóm' },
      { key: 'default', label: 'Giá cơ bản', align: 'right' as const },
      ...orderedActiveTiers.map((t) => ({
        key: `tier-${t.tierKey}`,
        label: `${t.label} (≥${t.minQuantity})`,
        align: 'right' as const,
      })),
      { key: 'status', label: 'Hiển thị' },
      { key: 'actions', label: 'Thao tác', align: 'right' as const },
    ],
    [orderedActiveTiers],
  );

  return (
    <div className={styles.stack}>
      <PageHeader
        eyebrow="Kênh bán sỉ · /mua-si & /mua-si/dat-hang"
        title="Quản trị Mua sỉ & Mốc trong giỏ sỉ"
        badge={
          <Badge tone={isUsingPreview ? 'warning' : 'success'} withDot>
            {orderedActiveTiers.length} mốc đang bật · {overview.products.length} mặt hàng
          </Badge>
        }
        subtitle="Thêm, sửa, xóa mốc số lượng trong giỏ sỉ (ngưỡng sản phẩm, phí giao, miễn phí giao, thông báo tiến độ), quản lý giá từng sản phẩm theo từng mốc và nhóm danh mục sỉ."
        actions={
          <>
            <Button
              variant="secondary"
              size="md"
              leftIcon={<RefreshIcon size={15} />}
              isLoading={isLoading}
              onClick={() => void loadOverview()}
            >
              Tải lại
            </Button>
            <a href={`${STOREFRONT_URL}/mua-si`} target="_blank" rel="noopener noreferrer">
              <Button variant="secondary" size="md" rightIcon={<ExternalLinkIcon size={14} />}>
                Xem trang /mua-si
              </Button>
            </a>
          </>
        }
      />

      {feedback && (
        <Alert
          tone={feedback.tone}
          title={feedback.title}
          description={feedback.detail}
          action={
            isUsingPreview ? (
              <Link to="/dang-nhap">
                <Button variant="secondary" size="sm">
                  Đăng nhập
                </Button>
              </Link>
            ) : undefined
          }
        />
      )}

      <div className={styles.formGrid3}>
        <StatCard
          label="Mốc khởi điểm (tối thiểu)"
          value={orderedActiveTiers[0] ? `${orderedActiveTiers[0].minQuantity} SP` : '—'}
          caption={
            orderedActiveTiers[0]
              ? `${orderedActiveTiers[0].label} · Phí giao ${
                  orderedActiveTiers[0].isFreeShipping
                    ? '0 ₫'
                    : formatVnd(orderedActiveTiers[0].shippingFeeVnd)
                }`
              : 'Chưa cấu hình'
          }
          tone="info"
        />
        <StatCard
          label="Mốc cao nhất"
          value={
            orderedActiveTiers.length > 0
              ? `${orderedActiveTiers[orderedActiveTiers.length - 1].minQuantity}+ SP`
              : '—'
          }
          caption={
            orderedActiveTiers.length > 0
              ? `${orderedActiveTiers[orderedActiveTiers.length - 1].label} · ${
                  orderedActiveTiers[orderedActiveTiers.length - 1].isFreeShipping
                    ? 'Miễn phí giao'
                    : formatVnd(orderedActiveTiers[orderedActiveTiers.length - 1].shippingFeeVnd)
                }`
              : 'Chưa cấu hình'
          }
          tone="success"
        />
        <StatCard
          label="Đơn sỉ đã ghi nhận"
          value={overview.ordersCount}
          caption="Tự động kiểm giá & mốc từ DB khi khách đặt"
          tone="neutral"
        />
      </div>

      <FilterTabs
        items={tabs}
        activeKey={activeTab}
        onChange={setActiveTab}
        ariaLabel="Quản lý kênh mua sỉ"
      />

      {/* TAB 1: CART MILESTONES (MỐC TRONG GIỎ SỈ) */}
      {activeTab === 'tiers' && (
        <div className={styles.stack}>
          {/* Live Interactive Simulator */}
          <div className={styles.simulatorBox}>
            <div className={styles.simHeader}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                  Mô phỏng thanh tiến độ mốc giỏ sỉ (Xem trước trực tiếp)
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--admin-ink-muted)' }}>
                  Kéo thanh số lượng để kiểm tra các mốc, nhãn hiển thị và phí giao giống hệt trên trang /mua-si.
                </div>
              </div>
              <Badge tone={simResult.active ? 'success' : 'warning'}>
                {simResult.active ? simResult.active.label : 'Chưa đạt mốc'}
              </Badge>
            </div>

            <div className={styles.simControl}>
              <input
                type="range"
                min={0}
                max={Math.max(60, simResult.maxMilestone + 20)}
                value={simQty}
                onChange={(e) => setSimQty(Number(e.target.value))}
                className={styles.simRange}
                aria-label="Mô phỏng số lượng sản phẩm trong giỏ sỉ"
              />
              <input
                type="number"
                min={0}
                max={9999}
                className="admin-input mono"
                style={{ width: 96 }}
                value={simQty}
                onChange={(e) => setSimQty(Math.max(0, Number(e.target.value) || 0))}
              />
              <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>sản phẩm</span>
            </div>

            <div className={styles.simTrack}>
              <div className={styles.simTrackFill} style={{ width: `${simResult.progressPct}%` }} />
              {orderedActiveTiers.slice(0, -1).map((t) => (
                <span
                  key={t.tierKey}
                  className={styles.simTrackTick}
                  style={{ left: `${Math.min(100, (t.minQuantity / simResult.maxMilestone) * 100)}%` }}
                />
              ))}
            </div>

            <div className={styles.simScale}>
              <span className={styles.simScaleMark} style={{ left: 0, transform: 'none' }}>
                0
              </span>
              {orderedActiveTiers.map((t, idx) => {
                const isLast = idx === orderedActiveTiers.length - 1;
                if (isLast) {
                  return (
                    <span
                      key={t.tierKey}
                      className={styles.simScaleMark}
                      style={{ right: 0, left: 'auto', transform: 'none' }}
                    >
                      {t.minQuantity}+ ({t.label})
                    </span>
                  );
                }
                const pct = Math.min(90, Math.max(10, (t.minQuantity / simResult.maxMilestone) * 100));
                return (
                  <span key={t.tierKey} className={styles.simScaleMark} style={{ left: `${pct}%` }}>
                    {t.minQuantity} ({t.label})
                  </span>
                );
              })}
            </div>

            <div className={styles.simMetaGrid}>
              <div className={styles.simMetric}>
                <span className={styles.simMetricLabel}>Thông báo giỏ sỉ</span>
                <span className={styles.simMetricValue}>{simResult.notice}</span>
              </div>
              <div className={styles.simMetric}>
                <span className={styles.simMetricLabel}>Phí giao áp dụng</span>
                <span className={styles.simMetricValue}>
                  {simResult.shipping === null ? 'Chưa đủ mốc đặt hàng' : formatVnd(simResult.shipping)}
                </span>
              </div>
              <div className={styles.simMetric}>
                <span className={styles.simMetricLabel}>Nút đặt hàng</span>
                <span className={styles.simMetricValue}>
                  {simResult.active ? 'Cho phép tiếp tục đặt sỉ' : 'Đang khóa (chưa đủ mốc)'}
                </span>
              </div>
            </div>
          </div>

          {/* Tier List & Editor */}
          <Panel
            title="Danh sách các mốc giỏ sỉ"
            subtitle="Bạn có thể đổi ngưỡng (VD: 10 → 15, 30 → 50), đổi phí giao hàng, hoặc thêm Mốc 3, Mốc 4 không giới hạn."
            actions={
              <Button
                variant="primary"
                size="sm"
                leftIcon={<PlusIcon size={14} />}
                onClick={openNewTier}
              >
                Thêm mốc mới
              </Button>
            }
          >
            <div className={styles.cardList}>
              {overview.tiers.map((tier) => (
                <div key={tier.id} className={styles.subCard}>
                  <div className={styles.subCardHeader}>
                    <div className={styles.subCardTitle}>
                      <Badge tone={tier.isActive ? 'success' : 'neutral'}>
                        {tier.isActive ? 'Đang bật' : 'Đã tắt'}
                      </Badge>
                      <span>{tier.label}</span>
                      <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--admin-ink-muted)' }}>
                        [{tier.tierKey}] · Từ {tier.minQuantity} sản phẩm
                      </span>
                    </div>
                    <div className={styles.subCardActions}>
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<EditIcon size={13} />}
                        onClick={() => openEditTier(tier)}
                      >
                        Sửa mốc
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isUsingPreview}
                        onClick={() => void handleDeleteTier(tier)}
                      >
                        <TrashIcon size={14} />
                      </Button>
                    </div>
                  </div>
                  <div className={styles.formGrid3}>
                    <div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--admin-ink-muted)' }}>Khoảng hiển thị</div>
                      <strong>{tier.rangeLabel || `Từ ${tier.minQuantity} sản phẩm`}</strong>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--admin-ink-muted)' }}>Phí giao hàng</div>
                      <strong>
                        {tier.isFreeShipping ? 'Miễn phí (0 ₫)' : formatVnd(tier.shippingFeeVnd)}
                      </strong>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--admin-ink-muted)' }}>Mô tả trên thẻ Hero</div>
                      <span>{tier.description}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          {editingTierId !== null && (
            <Panel
              title={
                editingTierId === '__new__'
                  ? 'Thêm mốc giỏ sỉ mới'
                  : `Chỉnh sửa mốc: ${tierForm.label}`
              }
              actions={
                <div className={styles.inlineRow}>
                  <Button variant="ghost" size="sm" onClick={() => setEditingTierId(null)}>
                    Hủy
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    isLoading={isSavingTier}
                    onClick={() => void handleSaveTier()}
                  >
                    {editingTierId === '__new__' ? 'Tạo mốc' : 'Lưu mốc'}
                  </Button>
                </div>
              }
            >
              <div className={styles.stack}>
                <div className={styles.formGrid3}>
                  <FormField
                    id="tier-key"
                    label="Mã mốc (tierKey)"
                    required
                    hint="VD: tier-1, tier-2, tier-3 (dùng để map đơn giá từng sản phẩm)."
                  >
                    <input
                      id="tier-key"
                      className="admin-input mono"
                      value={tierForm.tierKey}
                      onChange={(e) => setTierForm((prev) => ({ ...prev, tierKey: e.target.value }))}
                    />
                  </FormField>
                  <FormField id="tier-label" label="Tên hiển thị của mốc" required>
                    <input
                      id="tier-label"
                      className="admin-input"
                      placeholder="VD: Mốc 1, Mốc Đại Lý..."
                      value={tierForm.label}
                      onChange={(e) => setTierForm((prev) => ({ ...prev, label: e.target.value }))}
                    />
                  </FormField>
                  <FormField id="tier-min" label="Ngưỡng số lượng tối thiểu" required>
                    <input
                      id="tier-min"
                      type="number"
                      min={1}
                      max={100000}
                      className="admin-input mono"
                      value={tierForm.minQuantity}
                      onChange={(e) =>
                        setTierForm((prev) => ({
                          ...prev,
                          minQuantity: Math.max(1, Number(e.target.value) || 1),
                        }))
                      }
                    />
                  </FormField>
                </div>

                <div className={styles.formGrid3}>
                  <FormField
                    id="tier-range"
                    label="Nhãn khoảng số lượng (để trống để tự sinh)"
                    hint="VD: 10–29 sản phẩm hoặc Từ 30 sản phẩm"
                  >
                    <input
                      id="tier-range"
                      className="admin-input"
                      placeholder="Tự động tính nếu để trống"
                      value={tierForm.rangeLabel ?? ''}
                      onChange={(e) =>
                        setTierForm((prev) => ({ ...prev, rangeLabel: e.target.value }))
                      }
                    />
                  </FormField>
                  <FormField id="tier-ship" label="Phí giao hàng (VND)">
                    <input
                      id="tier-ship"
                      type="number"
                      min={0}
                      step={1000}
                      className="admin-input mono"
                      disabled={tierForm.isFreeShipping}
                      value={tierForm.isFreeShipping ? 0 : tierForm.shippingFeeVnd}
                      onChange={(e) =>
                        setTierForm((prev) => ({
                          ...prev,
                          shippingFeeVnd: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                    />
                  </FormField>
                  <FormField id="tier-sort" label="Thứ tự sắp xếp">
                    <input
                      id="tier-sort"
                      type="number"
                      className="admin-input mono"
                      value={tierForm.sortOrder}
                      onChange={(e) =>
                        setTierForm((prev) => ({ ...prev, sortOrder: Number(e.target.value) || 0 }))
                      }
                    />
                  </FormField>
                </div>

                <div className={styles.formGrid2}>
                  <FormField id="tier-desc" label="Mô tả dưới nhãn mốc trên Hero">
                    <input
                      id="tier-desc"
                      className="admin-input"
                      placeholder="VD: Mốc 1 · Phí giao cố định dự kiến"
                      value={tierForm.description}
                      onChange={(e) =>
                        setTierForm((prev) => ({ ...prev, description: e.target.value }))
                      }
                    />
                  </FormField>
                  <FormField id="tier-notice" label="Thông báo khi đạt mốc cao nhất này">
                    <input
                      id="tier-notice"
                      className="admin-input"
                      placeholder="VD: Đã đạt Mốc 2 · Miễn phí giao."
                      value={tierForm.noticeReached ?? ''}
                      onChange={(e) =>
                        setTierForm((prev) => ({ ...prev, noticeReached: e.target.value }))
                      }
                    />
                  </FormField>
                </div>

                <div className={styles.inlineRow}>
                  <label className={styles.checkToggle}>
                    <input
                      type="checkbox"
                      checked={tierForm.isFreeShipping}
                      onChange={(e) =>
                        setTierForm((prev) => ({
                          ...prev,
                          isFreeShipping: e.target.checked,
                          shippingFeeVnd: e.target.checked ? 0 : prev.shippingFeeVnd,
                        }))
                      }
                    />
                    <span>Miễn phí giao hàng (0 ₫)</span>
                  </label>
                  <label className={styles.checkToggle}>
                    <input
                      type="checkbox"
                      checked={tierForm.isActive}
                      onChange={(e) =>
                        setTierForm((prev) => ({ ...prev, isActive: e.target.checked }))
                      }
                    />
                    <span>Bật mốc này trong giỏ sỉ</span>
                  </label>
                </div>
              </div>
            </Panel>
          )}
        </div>
      )}

      {/* TAB 2: WHOLESALE PRODUCTS & PER-TIER PRICING */}
      {activeTab === 'products' && (
        <div className={styles.stack}>
          <div className={styles.subCardHeader}>
            <FilterTabs
              items={[
                { key: 'all', label: 'Tất cả nhóm', count: overview.products.length },
                ...overview.settings.groups.map((g) => ({
                  key: g.id,
                  label: g.label,
                  count: overview.products.filter((p) => p.groupId === g.id).length,
                })),
              ]}
              activeKey={groupFilter}
              onChange={setGroupFilter}
              ariaLabel="Lọc sản phẩm sỉ theo nhóm"
            />
            <Button
              variant="primary"
              size="md"
              leftIcon={<PlusIcon size={15} />}
              onClick={openNewProduct}
            >
              Thêm sản phẩm sỉ
            </Button>
          </div>

          {editingProductId !== null && (
            <Panel
              title={
                editingProductId === '__new__'
                  ? 'Thêm sản phẩm sỉ mới'
                  : `Chỉnh sửa sản phẩm sỉ: ${productForm.sku}`
              }
              actions={
                <div className={styles.inlineRow}>
                  <Button variant="ghost" size="sm" onClick={() => setEditingProductId(null)}>
                    Hủy
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    isLoading={isSavingProduct}
                    onClick={() => void handleSaveProduct()}
                  >
                    {editingProductId === '__new__' ? 'Thêm vào bảng sỉ' : 'Lưu sản phẩm sỉ'}
                  </Button>
                </div>
              }
            >
              <div className={styles.stack}>
                <div className={styles.formGrid3}>
                  <FormField id="wp-sku" label="Mã SKU sỉ" required>
                    <input
                      id="wp-sku"
                      className="admin-input mono"
                      placeholder="VD: BAG-60X40"
                      value={productForm.sku}
                      onChange={(e) => setProductForm((prev) => ({ ...prev, sku: e.target.value }))}
                    />
                  </FormField>
                  <FormField id="wp-group" label="Nhóm sản phẩm sỉ" required>
                    <select
                      id="wp-group"
                      className="admin-select"
                      value={productForm.groupId}
                      onChange={(e) =>
                        setProductForm((prev) => ({ ...prev, groupId: e.target.value }))
                      }
                    >
                      {overview.settings.groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.label} ({g.id})
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <FormField id="wp-unit" label="Đơn vị tính" required>
                    <input
                      id="wp-unit"
                      className="admin-input"
                      placeholder="VD: Tính theo túi, Gói 10 túi"
                      value={productForm.unit}
                      onChange={(e) => setProductForm((prev) => ({ ...prev, unit: e.target.value }))}
                    />
                  </FormField>
                </div>

                <div className={styles.formGrid3}>
                  <FormField id="wp-name" label="Tên sản phẩm sỉ" required>
                    <input
                      id="wp-name"
                      className="admin-input"
                      value={productForm.name}
                      onChange={(e) => setProductForm((prev) => ({ ...prev, name: e.target.value }))}
                    />
                  </FormField>
                  <FormField id="wp-default-price" label="Giá cơ bản / dự phòng (VND)">
                    <input
                      id="wp-default-price"
                      type="number"
                      min={0}
                      step={500}
                      className="admin-input mono"
                      value={productForm.defaultPriceVnd}
                      onChange={(e) =>
                        setProductForm((prev) => ({
                          ...prev,
                          defaultPriceVnd: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                    />
                  </FormField>
                  <FormField id="wp-sort" label="Thứ tự hiển thị">
                    <input
                      id="wp-sort"
                      type="number"
                      className="admin-input mono"
                      value={productForm.sortOrder}
                      onChange={(e) =>
                        setProductForm((prev) => ({
                          ...prev,
                          sortOrder: Number(e.target.value) || 0,
                        }))
                      }
                    />
                  </FormField>
                </div>

                <FormField id="wp-img" label="Hình ảnh sản phẩm sỉ">
                  <ImageFieldWithUpload
                    id="wp-img"
                    folder="wholesale"
                    value={productForm.imageUrl}
                    isPreviewMode={isUsingPreview}
                    onChange={(url) => setProductForm((prev) => ({ ...prev, imageUrl: url }))}
                  />
                </FormField>

                <div className={styles.subCard}>
                  <div className={styles.subCardTitle}>
                    Đơn giá theo từng mốc giỏ sỉ (VND)
                  </div>
                  <div className={styles.formGrid3}>
                    {overview.tiers.map((tier) => (
                      <FormField
                        key={tier.tierKey}
                        id={`wp-price-${tier.tierKey}`}
                        label={`${tier.label} (≥ ${tier.minQuantity} SP)`}
                      >
                        <input
                          id={`wp-price-${tier.tierKey}`}
                          type="number"
                          min={0}
                          step={500}
                          className="admin-input mono"
                          value={productForm.tierPrices[tier.tierKey] ?? 0}
                          onChange={(e) =>
                            setProductForm((prev) => ({
                              ...prev,
                              tierPrices: {
                                ...prev.tierPrices,
                                [tier.tierKey]: Math.max(0, Number(e.target.value) || 0),
                              },
                            }))
                          }
                        />
                      </FormField>
                    ))}
                  </div>
                </div>

                <label className={styles.checkToggle}>
                  <input
                    type="checkbox"
                    checked={productForm.isActive}
                    onChange={(e) =>
                      setProductForm((prev) => ({ ...prev, isActive: e.target.checked }))
                    }
                  />
                  <span>Hiển thị mặt hàng này trên trang /mua-si</span>
                </label>
              </div>
            </Panel>
          )}

          <DataTableShell
            columns={productColumns}
            isLoading={isLoading}
            isEmpty={filteredProducts.length === 0}
            emptyTitle="Chưa có sản phẩm sỉ trong nhóm này"
            emptyDescription="Nhấn “Thêm sản phẩm sỉ” để bổ sung mặt hàng mới."
            minWidth={860}
          >
            {filteredProducts.map((prod) => {
              const groupLabel =
                overview.settings.groups.find((g) => g.id === prod.groupId)?.label ?? prod.groupId;
              return (
                <tr key={prod.id}>
                  <td>
                    <div className={styles.thumbCell}>
                      {prod.imageUrl ? (
                        <img src={prod.imageUrl} alt="" className={styles.thumbMini} />
                      ) : null}
                      <div>
                        <div style={{ fontWeight: 700 }}>{prod.name}</div>
                        <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--admin-ink-muted)' }}>
                          {prod.sku} · {prod.unit}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <Badge tone="neutral">{groupLabel}</Badge>
                  </td>
                  <td style={{ textAlign: 'right' }} className="mono">
                    {formatVnd(prod.defaultPriceVnd)}
                  </td>
                  {orderedActiveTiers.map((t) => (
                    <td key={t.tierKey} style={{ textAlign: 'right', fontWeight: 700 }} className="mono">
                      {prod.tierPrices[t.tierKey] !== undefined
                        ? formatVnd(prod.tierPrices[t.tierKey])
                        : '—'}
                    </td>
                  ))}
                  <td>
                    <Badge tone={prod.isActive ? 'success' : 'neutral'}>
                      {prod.isActive ? 'Đang mở' : 'Ẩn'}
                    </Badge>
                  </td>
                  <td>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<EditIcon size={13} />}
                        onClick={() => openEditProduct(prod)}
                      >
                        Sửa
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isUsingPreview}
                        onClick={() => void handleDeleteProduct(prod)}
                      >
                        <TrashIcon size={14} />
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </DataTableShell>
        </div>
      )}

      {/* TAB 3: GROUPS & PAGE COPY */}
      {activeTab === 'settings' && (
        <div className={styles.stack}>
          <Panel
            title="Nhóm sản phẩm sỉ (Bộ lọc trên /mua-si)"
            actions={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={<PlusIcon size={14} />}
                onClick={() =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    groups: [
                      ...prev.groups,
                      {
                        id: `nhom-${prev.groups.length + 1}`,
                        label: 'Nhóm mới',
                        title: 'Tiêu đề nhóm mới',
                        sortOrder: prev.groups.length + 1,
                      },
                    ],
                  }))
                }
              >
                Thêm nhóm hàng
              </Button>
            }
          >
            <div className={styles.cardList}>
              {settingsDraft.groups.map((grp, idx) => (
                <div key={idx} className={styles.subCard}>
                  <div className={styles.formGrid3}>
                    <FormField id={`grp-id-${idx}`} label="Mã nhóm">
                      <input
                        id={`grp-id-${idx}`}
                        className="admin-input mono"
                        value={grp.id}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            groups: prev.groups.map((g, i) =>
                              i === idx ? { ...g, id: e.target.value } : g,
                            ),
                          }))
                        }
                      />
                    </FormField>
                    <FormField id={`grp-lbl-${idx}`} label="Nhãn nút lọc">
                      <input
                        id={`grp-lbl-${idx}`}
                        className="admin-input"
                        value={grp.label}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            groups: prev.groups.map((g, i) =>
                              i === idx ? { ...g, label: e.target.value } : g,
                            ),
                          }))
                        }
                      />
                    </FormField>
                    <FormField id={`grp-title-${idx}`} label="Tiêu đề nhóm trong bảng">
                      <div className={styles.bulletRow}>
                        <input
                          id={`grp-title-${idx}`}
                          className="admin-input"
                          value={grp.title}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              groups: prev.groups.map((g, i) =>
                                i === idx ? { ...g, title: e.target.value } : g,
                              ),
                            }))
                          }
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              groups: prev.groups.filter((_, i) => i !== idx),
                            }))
                          }
                        >
                          <TrashIcon size={14} />
                        </Button>
                      </div>
                    </FormField>
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel
            title="Nội dung hiển thị trên /mua-si & /mua-si/dat-hang"
            actions={
              <Button
                variant="primary"
                size="sm"
                isLoading={isSavingSettings}
                onClick={() => void handleSaveSettings()}
              >
                Lưu cấu hình sỉ
              </Button>
            }
          >
            <div className={styles.stack}>
              <div className={styles.formGrid3}>
                <FormField id="ws-eye" label="Hero Eyebrow">
                  <input
                    id="ws-eye"
                    className="admin-input"
                    value={settingsDraft.heroEyebrow}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, heroEyebrow: e.target.value }))
                    }
                  />
                </FormField>
                <FormField id="ws-title" label="Hero Tiêu đề chính">
                  <input
                    id="ws-title"
                    className="admin-input"
                    value={settingsDraft.heroTitle}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, heroTitle: e.target.value }))
                    }
                  />
                </FormField>
                <FormField id="ws-sub" label="Hero Mô tả phụ">
                  <input
                    id="ws-sub"
                    className="admin-input"
                    value={settingsDraft.heroSubtitle}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, heroSubtitle: e.target.value }))
                    }
                  />
                </FormField>
              </div>

              <div className={styles.formGrid3}>
                <FormField id="ws-cat-h" label="Tiêu đề bảng sản phẩm">
                  <input
                    id="ws-cat-h"
                    className="admin-input"
                    value={settingsDraft.catalogHeading}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, catalogHeading: e.target.value }))
                    }
                  />
                </FormField>
                <FormField id="ws-cat-s" label="Mô tả cộng dồn số lượng xét mốc">
                  <input
                    id="ws-cat-s"
                    className="admin-input"
                    value={settingsDraft.catalogSubtitle}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, catalogSubtitle: e.target.value }))
                    }
                  />
                </FormField>
                <FormField id="ws-col-p" label="Tên cột đơn giá">
                  <input
                    id="ws-col-p"
                    className="admin-input"
                    value={settingsDraft.priceColumnLabel}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, priceColumnLabel: e.target.value }))
                    }
                  />
                </FormField>
              </div>

              <div className={styles.formGrid3}>
                <FormField id="ws-cart-title" label="Tiêu đề hộp Giỏ sỉ">
                  <input
                    id="ws-cart-title"
                    className="admin-input"
                    value={settingsDraft.cartTitle}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, cartTitle: e.target.value }))
                    }
                  />
                </FormField>
                <FormField id="ws-ship-lbl" label="Nhãn phí giao hàng">
                  <input
                    id="ws-ship-lbl"
                    className="admin-input"
                    value={settingsDraft.shippingFeeLabel}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, shippingFeeLabel: e.target.value }))
                    }
                  />
                </FormField>
                <FormField id="ws-tot-sub" label="Chú thích dưới Tổng thanh toán">
                  <input
                    id="ws-tot-sub"
                    className="admin-input"
                    value={settingsDraft.totalSubLabel}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, totalSubLabel: e.target.value }))
                    }
                  />
                </FormField>
              </div>

              <div className={styles.formGrid2}>
                <FormField id="ws-foot" label="Ghi chú chân hộp Giỏ sỉ">
                  <input
                    id="ws-foot"
                    className="admin-input"
                    value={settingsDraft.footnote}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, footnote: e.target.value }))
                    }
                  />
                </FormField>
                <FormField
                  id="ws-badges"
                  label="Huy hiệu thanh toán (ngăn cách dấu phẩy)"
                >
                  <input
                    id="ws-badges"
                    className="admin-input"
                    value={settingsDraft.paymentBadges.join(', ')}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        paymentBadges: e.target.value
                          .split(',')
                          .map((x) => x.trim())
                          .filter(Boolean),
                      }))
                    }
                  />
                </FormField>
                <FormField id="ws-co-eye" label="Trang đặt sỉ — Eyebrow">
                  <input
                    id="ws-co-eye"
                    className="admin-input"
                    value={settingsDraft.checkoutEyebrow}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, checkoutEyebrow: e.target.value }))
                    }
                  />
                </FormField>
                <FormField id="ws-co-notice" label="Trang đặt sỉ — Lưu ý đầu form">
                  <input
                    id="ws-co-notice"
                    className="admin-input"
                    value={settingsDraft.checkoutNotice}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, checkoutNotice: e.target.value }))
                    }
                  />
                </FormField>
              </div>
            </div>
          </Panel>
        </div>
      )}

      {/* TAB 4: WHOLESALE ORDERS */}
      {activeTab === 'orders' && (
        <Panel
          title="Đơn sỉ đã gửi từ trang /mua-si/dat-hang"
          actions={
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<RefreshIcon size={14} />}
              onClick={() => void loadOrders()}
            >
              Tải lại đơn sỉ
            </Button>
          }
        >
          {orders.length === 0 ? (
            <Alert
              tone="info"
              title="Chưa có đơn sỉ nào"
              description="Khi khách đặt đơn từ trang /mua-si/dat-hang, đơn hàng sẽ hiển thị chi tiết tại đây."
            />
          ) : (
            <div className={styles.cardList}>
              {orders.map((order) => {
                const snap = order.snapshot as {
                  shop?: string;
                  phone?: string;
                  address?: string;
                  tierLabel?: string;
                  tier?: number;
                };
                const expanded = expandedOrderId === order.id;
                return (
                  <div key={order.id} className={styles.subCard}>
                    <div className={styles.subCardHeader}>
                      <div className={styles.subCardTitle}>
                        <span className="mono">{order.code}</span>
                        <Badge tone="info">{snap.tierLabel || `Mốc ${snap.tier ?? '?'}`}</Badge>
                        <Badge tone="neutral">{order.method}</Badge>
                      </div>
                      <div className={styles.inlineRow}>
                        <strong className="mono">{formatVnd(order.total)}</strong>
                        <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--admin-ink-muted)' }}>
                          {formatDateShortVi(order.createdAtUtc)}
                        </span>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setExpandedOrderId(expanded ? null : order.id)}
                        >
                          {expanded ? 'Thu gọn' : 'Chi tiết'}
                        </Button>
                      </div>
                    </div>
                    <div style={{ fontSize: '0.84rem', color: 'var(--admin-ink-secondary)' }}>
                      <strong>{snap.shop || 'Không rõ tên tiệm'}</strong>
                      {snap.phone ? ` · ${snap.phone}` : ''}
                      {snap.address ? ` · ${snap.address}` : ''}
                    </div>
                    {expanded && (
                      <pre className={`mono ${styles.orderSnapshotPre}`}>
                        {JSON.stringify(order.snapshot, null, 2)}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
