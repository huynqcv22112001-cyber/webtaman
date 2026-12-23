import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  adminApi,
  adminQueryKeys,
  ApiError,
  fetchCachedQuery,
  getCachedQuery,
  invalidateQueryPrefix,
  isAbortError,
  setCachedQuery,
} from '@/shared/api';
import {
  Alert,
  AlertIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  Badge,
  Button,
  CheckCircleIcon,
  ChevronRightIcon,
  ComboIcon,
  CopyIcon,
  EditIcon,
  ExternalLinkIcon,
  PageHeader,
  Panel,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  StatCard,
  WarehouseIcon,
} from '@/shared/components';
import { ProductQrButton } from '@/features/products/components/ProductQrButton';
import { STOREFRONT_URL } from '@/shared/utils/storefront';
import { PREVIEW_STOREFRONT_CONTENT } from '@/features/cms/data/defaultCmsData';
import type {
  AdminProductImageDto,
  AdminProductListResponse,
  AdminProductSummaryDto,
  StorefrontContentDocument,
} from '@/shared/types';
import { formatCompactVnd, normalizeDimensionLabel } from '../components/ComboStorefrontPreview';
import { ComboEditorView } from '../components/ComboEditorView';
import { ComboSectionHeadingModal } from '../components/ComboSectionHeadingModal';
import {
  computeComboMetrics,
  resolveComboCardStatus,
  resolvePrimaryImageUrl,
  type ComboEditorTarget,
  type ComboFeedbackMessage,
  type OverviewFilterKey,
} from '../utils/comboHelpers';
import styles from './CombosAdminPage.module.css';

export function CombosAdminPage() {
  const productsKey = adminQueryKeys.productsList();
  const initialCache = getCachedQuery<AdminProductListResponse>(productsKey);

  const [allProducts, setAllProducts] = useState<AdminProductSummaryDto[]>(() => {
    if (initialCache) return initialCache.data.items;
    return [];
  });
  const [hasLoaded, setHasLoaded] = useState<boolean>(Boolean(initialCache));
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const [editorTarget, setEditorTarget] = useState<ComboEditorTarget | null>(null);
  const [overviewFilter, setOverviewFilter] = useState<OverviewFilterKey>('all');
  const [searchInput, setSearchInput] = useState<string>('');
  const deferredSearch = useDeferredValue(searchInput);
  const [isReordering, setIsReordering] = useState<boolean>(false);

  const [cmsDoc, setCmsDoc] = useState<StorefrontContentDocument>(PREVIEW_STOREFRONT_CONTENT);
  const [sectionModalOpen, setSectionModalOpen] = useState<boolean>(false);
  const [pageFeedback, setPageFeedback] = useState<ComboFeedbackMessage | null>(null);

  const listAbortRef = useRef<AbortController | null>(null);

  const combos = useMemo(
    () =>
      allProducts
        .filter((p) => p.type === 'Combo')
        .sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name, 'vi')),
    [allProducts],
  );

  const productBySku = useMemo(() => {
    const map = new Map<string, AdminProductSummaryDto>();
    for (const p of allProducts) {
      map.set(p.sku.toUpperCase(), p);
    }
    return map;
  }, [allProducts]);

  const nextComboOrder = useMemo(() => {
    if (combos.length === 0) return 1;
    return Math.max(...combos.map((c) => c.displayOrder)) + 1;
  }, [combos]);

  const loadData = useCallback(
    async (options?: { force?: boolean }) => {
      const force = options?.force ?? false;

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

        if (cmsRes) {
          setCmsDoc(cmsRes.content);
        }
      } catch (error: unknown) {
        if (isAbortError(error) || controller.signal.aborted) return;

        setHasLoaded(true);
        setPageFeedback({
          tone: 'warning',
          title: 'Không thể cập nhật danh sách combo',
          detail: error instanceof ApiError ? error.message : 'Vui lòng thử tải lại danh mục.',
        });
      } finally {
        if (listAbortRef.current === controller) {
          setIsRefreshing(false);
        }
      }
    },
    [productsKey],
  );

  useEffect(() => {
    void loadData();
    return () => {
      listAbortRef.current?.abort();
    };
  }, [loadData]);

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
          !computed.hasMissingPrice &&
          combo.priceVnd !== null &&
          computed.separatePrice > combo.priceVnd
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
    return (cmsDoc.home.comboSection.titleTemplate || '{count} combo theo nhu cầu').replace(
      /\{count\}/g,
      String(count),
    );
  }, [cmsDoc.home.comboSection.titleTemplate, stats.visible]);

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
        const hay = [
          combo.name,
          combo.sku,
          combo.dimensionsLabel ?? '',
          combo.shortDescription ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [combosWithMetrics, deferredSearch, overviewFilter]);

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

  const handleComboSaved = useCallback(
    (saved: AdminProductSummaryDto, feedback: ComboFeedbackMessage) => {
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
      setEditorTarget(null);
      setPageFeedback(feedback);
    },
    [productsKey],
  );

  const handleComboDeleted = useCallback(
    (deletedId: string, feedback: ComboFeedbackMessage) => {
      setAllProducts((prev) => {
        const next = prev.filter((item) => item.id !== deletedId);
        setCachedQuery<AdminProductListResponse>(productsKey, {
          items: next,
          totalCount: next.length,
        });
        return next;
      });
      setEditorTarget(null);
      setPageFeedback(feedback);
    },
    [productsKey],
  );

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

  if (editorTarget !== null) {
    return (
      <ComboEditorView
        target={editorTarget}
        allProducts={allProducts}
        cmsDoc={cmsDoc}
        nextComboOrder={nextComboOrder}
        onBackToGrid={() => setEditorTarget(null)}
        onSaved={handleComboSaved}
        onDeleted={handleComboDeleted}
        onSyncPrimaryImage={syncPrimaryImageInList}
      />
    );
  }

  return (
    <div className={styles.stack}>
      <PageHeader
        eyebrow="Hàng hóa & Kho · Tâm An"
        title="Gói Combo theo nhu cầu"
        badge={
          <Badge tone="success" withDot>
            {`${stats.visible} gói hiển thị trang chủ`}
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
              onClick={() => {
                setPageFeedback(null);
                void loadData({ force: true });
              }}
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
              onClick={() => {
                setPageFeedback(null);
                setEditorTarget({ kind: 'create' });
              }}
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
            pageFeedback.storefrontSlug ? (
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
                      <ProductQrButton product={combo} />
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        className={styles.cardEditBtn}
                        leftIcon={<EditIcon size={14} />}
                        onClick={() => {
                          setPageFeedback(null);
                          setEditorTarget({ kind: 'edit', combo });
                        }}
                      >
                        Chỉnh sửa gói
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        leftIcon={<CopyIcon size={14} />}
                        onClick={() => {
                          setPageFeedback(null);
                          setEditorTarget({ kind: 'duplicate', sourceCombo: combo });
                        }}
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

      <ComboSectionHeadingModal
        open={sectionModalOpen}
        cmsDoc={cmsDoc}
        visibleCombosCount={stats.visible}
        onClose={() => setSectionModalOpen(false)}
        onSaved={(updatedDoc, feedback) => {
          setCmsDoc(updatedDoc);
          setPageFeedback(feedback);
        }}
        onError={(feedback) => setPageFeedback(feedback)}
      />
    </div>
  );
}
