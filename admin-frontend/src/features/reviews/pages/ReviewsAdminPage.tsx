import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import { adminApi, ApiError, isAbortError } from '@/shared/api';
import {
  Alert,
  Badge,
  Button,
  CloseIcon,
  FilterTabs,
  FormField,
  PageHeader,
  Panel,
  PlusIcon,
  StatCard,
  TrashIcon,
} from '@/shared/components';
import type {
  AdminProductReviewDto,
  AdminProductReviewListResponse,
  AdminProductSummaryDto,
  ProductReviewStatus,
} from '@/shared/types';
import { formatDateTimeVi } from '@/shared/utils';
import styles from './ReviewsAdminPage.module.css';

type StatusFilterKey = 'all' | ProductReviewStatus;

const STATUS_META: Record<
  ProductReviewStatus,
  { label: string; tone: 'warning' | 'success' | 'neutral' }
> = {
  Pending: { label: 'Chờ duyệt', tone: 'warning' },
  Published: { label: 'Đang hiển thị', tone: 'success' },
  Hidden: { label: 'Đã ẩn', tone: 'neutral' },
};

function renderStars(rating: number): string {
  const safe = Math.min(5, Math.max(1, Math.round(rating)));
  return '★'.repeat(safe) + '☆'.repeat(5 - safe);
}

interface CreateFormState {
  productId: string;
  reviewerName: string;
  rating: number;
  variantLabel: string;
  comment: string;
  images: string[];
  isVerifiedPurchase: boolean;
  helpfulCount: string;
  status: ProductReviewStatus;
  shopReply: string;
  createdDate: string;
}

function defaultCreateForm(defaultProductId = ''): CreateFormState {
  const todayLocal = new Date().toISOString().slice(0, 10);
  return {
    productId: defaultProductId,
    reviewerName: '',
    rating: 5,
    variantLabel: '',
    comment: '',
    images: [],
    isVerifiedPurchase: true,
    helpfulCount: '0',
    status: 'Published',
    shopReply: '',
    createdDate: todayLocal,
  };
}

export function ReviewsAdminPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialProductId = searchParams.get('productId') ?? '';

  const [products, setProducts] = useState<AdminProductSummaryDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilterKey>('all');
  const [productIdFilter, setProductIdFilter] = useState<string>(initialProductId);
  const [ratingFilter, setRatingFilter] = useState<string>('');
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  const [data, setData] = useState<AdminProductReviewListResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'danger' | 'warning';
    title: string;
    detail: string;
  } | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState<string>('');

  // Create modal state
  const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false);
  const [createForm, setCreateForm] = useState<CreateFormState>(() =>
    defaultCreateForm(initialProductId),
  );
  const [isUploadingPhoto, setIsUploadingPhoto] = useState<boolean>(false);
  const [isCreating, setIsCreating] = useState<boolean>(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Sync debounce search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Load product dropdown list
  useEffect(() => {
    const controller = new AbortController();
    adminApi
      .listProducts(undefined, { signal: controller.signal })
      .then((res) => {
        setProducts(res.items);
      })
      .catch(() => {
        // Non-fatal; review list still works
      });
    return () => controller.abort();
  }, []);

  const loadReviews = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const res = await adminApi.listReviews(
          {
            productId: productIdFilter || undefined,
            status: statusFilter,
            rating: ratingFilter ? Number.parseInt(ratingFilter, 10) : undefined,
            search: debouncedSearch || undefined,
            page,
            pageSize: 20,
          },
          { signal },
        );
        setData(res);
      } catch (err: unknown) {
        if (isAbortError(err)) return;
        setErrorMessage(
          err instanceof ApiError ? err.message : 'Không thể tải danh sách đánh giá.',
        );
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [productIdFilter, statusFilter, ratingFilter, debouncedSearch, page],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadReviews(controller.signal);
    return () => controller.abort();
  }, [loadReviews]);

  const statusCounts = data?.statusCounts ?? { all: 0, pending: 0, published: 0, hidden: 0 };

  const filterTabs = useMemo(
    () => [
      { key: 'all' as const, label: 'Tất cả', count: statusCounts.all },
      { key: 'Pending' as const, label: 'Chờ duyệt', count: statusCounts.pending },
      { key: 'Published' as const, label: 'Đang hiển thị', count: statusCounts.published },
      { key: 'Hidden' as const, label: 'Đã ẩn', count: statusCounts.hidden },
    ],
    [statusCounts],
  );

  const handleProductFilterChange = (nextProductId: string) => {
    setProductIdFilter(nextProductId);
    setPage(1);
    const nextParams = new URLSearchParams(searchParams);
    if (nextProductId) {
      nextParams.set('productId', nextProductId);
    } else {
      nextParams.delete('productId');
    }
    setSearchParams(nextParams, { replace: true });
  };

  const handleStatusUpdate = async (review: AdminProductReviewDto, nextStatus: ProductReviewStatus) => {
    setBusyId(review.id);
    setFeedback(null);
    try {
      await adminApi.updateReview(review.id, { status: nextStatus });
      setFeedback({
        tone: 'success',
        title: 'Đã cập nhật trạng thái đánh giá',
        detail: `Đánh giá của ${review.reviewerName} đã chuyển sang "${STATUS_META[nextStatus].label}".`,
      });
      await loadReviews();
    } catch (err: unknown) {
      setFeedback({
        tone: 'danger',
        title: 'Cập nhật thất bại',
        detail: err instanceof ApiError ? err.message : 'Không thể thay đổi trạng thái đánh giá.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveReply = async (review: AdminProductReviewDto) => {
    setBusyId(review.id);
    setFeedback(null);
    try {
      await adminApi.replyReview(review.id, { shopReply: replyDraft.trim() || null });
      setReplyOpenId(null);
      setReplyDraft('');
      setFeedback({
        tone: 'success',
        title: 'Đã lưu phản hồi của Tâm An',
        detail: `Phản hồi cho đánh giá của ${review.reviewerName} đã được cập nhật.`,
      });
      await loadReviews();
    } catch (err: unknown) {
      setFeedback({
        tone: 'danger',
        title: 'Không thể lưu phản hồi',
        detail: err instanceof ApiError ? err.message : 'Đã xảy ra lỗi khi lưu phản hồi.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (review: AdminProductReviewDto) => {
    const confirmed = window.confirm(
      `Xóa vĩnh viễn đánh giá của "${review.reviewerName}" trên sản phẩm "${review.productName}"?`,
    );
    if (!confirmed) return;

    setBusyId(review.id);
    setFeedback(null);
    try {
      await adminApi.deleteReview(review.id);
      setFeedback({
        tone: 'success',
        title: 'Đã xóa đánh giá',
        detail: `Đánh giá của ${review.reviewerName} đã được gỡ khỏi hệ thống.`,
      });
      await loadReviews();
    } catch (err: unknown) {
      setFeedback({
        tone: 'danger',
        title: 'Không thể xóa đánh giá',
        detail: err instanceof ApiError ? err.message : 'Lỗi khi xóa đánh giá.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleUploadCreatePhotos = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;

    const remaining = 5 - createForm.images.length;
    if (remaining <= 0) return;

    setIsUploadingPhoto(true);
    setCreateError(null);
    try {
      const nextUrls: string[] = [];
      for (const file of files.slice(0, remaining)) {
        const uploaded = await adminApi.uploadMedia(file, 'reviews');
        nextUrls.push(uploaded.imageUrl);
      }
      setCreateForm((prev) => ({
        ...prev,
        images: [...prev.images, ...nextUrls].slice(0, 5),
      }));
    } catch (err: unknown) {
      setCreateError(err instanceof ApiError ? err.message : 'Tải ảnh thất bại.');
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleCreateSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setCreateError(null);

    if (!createForm.productId) {
      setCreateError('Vui lòng chọn sản phẩm cần gắn đánh giá.');
      return;
    }
    if (!createForm.reviewerName.trim()) {
      setCreateError('Vui lòng nhập tên khách hàng.');
      return;
    }

    const helpfulCount = Math.max(0, Number.parseInt(createForm.helpfulCount, 10) || 0);
    const createdAtUtc = createForm.createdDate
      ? new Date(`${createForm.createdDate}T09:00:00.000Z`).toISOString()
      : null;

    setIsCreating(true);
    try {
      await adminApi.createReview({
        productId: createForm.productId,
        reviewerName: createForm.reviewerName.trim(),
        rating: createForm.rating,
        variantLabel: createForm.variantLabel.trim() || null,
        comment: createForm.comment.trim(),
        images: createForm.images,
        isVerifiedPurchase: createForm.isVerifiedPurchase,
        helpfulCount,
        status: createForm.status,
        shopReply: createForm.shopReply.trim() || null,
        createdAtUtc,
      });
      setIsCreateOpen(false);
      setCreateForm(defaultCreateForm(productIdFilter || products[0]?.id || ''));
      setFeedback({
        tone: 'success',
        title: 'Đã thêm đánh giá mới',
        detail: 'Đánh giá đã được lưu và đồng bộ lên trang chi tiết sản phẩm.',
      });
      await loadReviews();
    } catch (err: unknown) {
      setCreateError(
        err instanceof ApiError ? err.message : 'Không thể tạo đánh giá mới.',
      );
    } finally {
      setIsCreating(false);
    }
  };

  const openCreateModal = () => {
    setCreateError(null);
    setCreateForm(defaultCreateForm(productIdFilter || products[0]?.id || ''));
    setIsCreateOpen(true);
  };

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow="Nội dung & Độ uy tín"
        title="Đánh giá sản phẩm"
        subtitle="Duyệt đánh giá từ khách hàng, phản hồi với tư cách Tâm An hoặc nhập thêm phản hồi thật từ Shopee / Zalo."
        actions={
          <Button
            type="button"
            variant="primary"
            leftIcon={<PlusIcon size={16} />}
            onClick={openCreateModal}
          >
            Thêm đánh giá thủ công
          </Button>
        }
      />

      <div className={styles.statsGrid}>
        <StatCard
          label="Tổng đánh giá"
          value={statusCounts.all}
          caption="Trong phạm vi bộ lọc sản phẩm"
          tone="neutral"
        />
        <StatCard
          label="Chờ kiểm duyệt"
          value={statusCounts.pending}
          caption="Cần duyệt để hiển thị"
          tone={statusCounts.pending > 0 ? 'warning' : 'neutral'}
          onClick={() => {
            setStatusFilter('Pending');
            setPage(1);
          }}
        />
        <StatCard
          label="Đang hiển thị"
          value={statusCounts.published}
          caption="Hiển thị công khai ngoài cửa hàng"
          tone="success"
          onClick={() => {
            setStatusFilter('Published');
            setPage(1);
          }}
        />
        <StatCard
          label="Điểm trung bình"
          value={
            statusCounts.published > 0
              ? `${(data?.averagePublishedRating ?? 0).toFixed(1)} / 5 ★`
              : '—'
          }
          caption="Tính trên đánh giá đang hiển thị"
          tone="info"
        />
      </div>

      {feedback ? (
        <Alert tone={feedback.tone} title={feedback.title} description={feedback.detail} />
      ) : null}

      <Panel>
        <div className={styles.toolbar}>
          <FilterTabs
            items={filterTabs}
            activeKey={statusFilter}
            onChange={(key) => {
              setStatusFilter(key);
              setPage(1);
            }}
            ariaLabel="Lọc theo trạng thái đánh giá"
          />

          <div className={styles.filterRow}>
            <select
              className={styles.selectInput}
              aria-label="Lọc theo sản phẩm"
              value={productIdFilter}
              onChange={(e) => handleProductFilterChange(e.target.value)}
            >
              <option value="">Tất cả sản phẩm</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>

            <select
              className={styles.ratingSelect}
              aria-label="Lọc theo số sao"
              value={ratingFilter}
              onChange={(e) => {
                setRatingFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tất cả mức sao</option>
              <option value="5">5 Sao</option>
              <option value="4">4 Sao</option>
              <option value="3">3 Sao</option>
              <option value="2">2 Sao</option>
              <option value="1">1 Sao</option>
            </select>

            <input
              type="search"
              className={styles.searchInput}
              placeholder="Tìm tên khách, nội dung, mã đơn, SKU..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
        </div>
      </Panel>

      {errorMessage ? (
        <Alert tone="danger" title="Lỗi tải dữ liệu" description={errorMessage} />
      ) : null}

      {isLoading && !data ? (
        <Panel>
          <p>Đang tải danh sách đánh giá...</p>
        </Panel>
      ) : (data?.items.length ?? 0) === 0 ? (
        <Panel>
          <p>Chưa có đánh giá nào khớp với bộ lọc hiện tại.</p>
        </Panel>
      ) : (
        <div className={styles.reviewList}>
          {data!.items.map((review) => {
            const statusMeta = STATUS_META[review.status];
            const isBusy = busyId === review.id;
            const isReplying = replyOpenId === review.id;

            return (
              <article
                key={review.id}
                className={`${styles.reviewCard} ${
                  review.status === 'Pending' ? styles.reviewCardPending : ''
                }`}
              >
                <div className={styles.cardTop}>
                  <div className={styles.cardIdentity}>
                    <div className={styles.authorLine}>
                      <span className={styles.authorName}>{review.reviewerName}</span>
                      <span className={styles.starsText} aria-label={`${review.rating} sao`}>
                        {renderStars(review.rating)}
                      </span>
                      <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                      {review.isVerifiedPurchase ? (
                        <Badge tone="info">✓ Đã mua hàng</Badge>
                      ) : null}
                      {review.orderCodeSnapshot ? (
                        <Badge tone="neutral">Đơn: {review.orderCodeSnapshot}</Badge>
                      ) : null}
                    </div>

                    <div className={styles.metaSub}>
                      <span className={styles.productTag}>
                        {review.productName} ({review.productSku})
                      </span>
                      <span>{formatDateTimeVi(review.createdAtUtc)}</span>
                      {review.reviewerPhone ? <span>SĐT: {review.reviewerPhone}</span> : null}
                      <span>Hữu ích: {review.helpfulCount}</span>
                    </div>
                  </div>

                  <div className={styles.actionsRow}>
                    {review.status !== 'Published' ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={isBusy}
                        onClick={() => handleStatusUpdate(review, 'Published')}
                      >
                        Duyệt hiển thị
                      </Button>
                    ) : null}

                    {review.status !== 'Hidden' ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={isBusy}
                        onClick={() => handleStatusUpdate(review, 'Hidden')}
                      >
                        Ẩn
                      </Button>
                    ) : null}

                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={isBusy}
                      onClick={() => {
                        if (isReplying) {
                          setReplyOpenId(null);
                          setReplyDraft('');
                        } else {
                          setReplyOpenId(review.id);
                          setReplyDraft(review.shopReply ?? '');
                        }
                      }}
                    >
                      {review.shopReply ? 'Sửa phản hồi' : 'Phản hồi'}
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="danger"
                      leftIcon={<TrashIcon size={14} />}
                      disabled={isBusy}
                      onClick={() => handleDelete(review)}
                    >
                      Xóa
                    </Button>
                  </div>
                </div>

                {review.comment ? (
                  <p className={styles.commentText}>{review.comment}</p>
                ) : (
                  <p className={styles.metaSub}>(Khách chỉ chấm sao, không viết bình luận)</p>
                )}

                {review.images.length > 0 ? (
                  <div className={styles.photoStrip}>
                    {review.images.map((url, idx) => (
                      <a
                        key={`${review.id}-img-${idx}`}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <img
                          src={url}
                          alt={`Ảnh đánh giá ${idx + 1}`}
                          className={styles.photoThumb}
                          loading="lazy"
                        />
                      </a>
                    ))}
                  </div>
                ) : null}

                {review.shopReply && !isReplying ? (
                  <div className={styles.replyDisplay}>
                    <div className={styles.replyHeader}>
                      <span>Phản hồi của Tâm An</span>
                      {review.shopRepliedAtUtc ? (
                        <span>{formatDateTimeVi(review.shopRepliedAtUtc)}</span>
                      ) : null}
                    </div>
                    <span>{review.shopReply}</span>
                  </div>
                ) : null}

                {isReplying ? (
                  <div className={styles.replyEditor}>
                    <textarea
                      className={styles.replyTextarea}
                      value={replyDraft}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      placeholder="Nhập phản hồi của Tâm An (để trống và lưu nếu muốn gỡ phản hồi)..."
                      maxLength={1000}
                      disabled={isBusy}
                    />
                    <div className={styles.replyActions}>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={isBusy}
                        onClick={() => {
                          setReplyOpenId(null);
                          setReplyDraft('');
                        }}
                      >
                        Hủy
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={isBusy}
                        onClick={() => handleSaveReply(review)}
                      >
                        Lưu phản hồi
                      </Button>
                    </div>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      {data && data.totalPages > 1 ? (
        <div className={styles.pagination}>
          <span>
            Trang {data.page} / {data.totalPages} ({data.totalCount} đánh giá)
          </span>
          <div className={styles.pageButtons}>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              ‹ Trước
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={page >= data.totalPages}
              onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
            >
              Sau ›
            </Button>
          </div>
        </div>
      ) : null}

      {/* Modal: Add manual review */}
      {isCreateOpen ? (
        <div
          className={styles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          aria-label="Thêm đánh giá thủ công"
          onClick={() => !isCreating && setIsCreateOpen(false)}
        >
          <form
            className={styles.modalCard}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateSubmit}
          >
            <div className={styles.modalHeader}>
              <h2 className={styles.modalTitle}>Thêm đánh giá thủ công</h2>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label="Đóng"
                onClick={() => setIsCreateOpen(false)}
              >
                <CloseIcon size={18} />
              </Button>
            </div>

            <div className={styles.modalBody}>
              {createError ? (
                <Alert tone="danger" title="Không thể tạo đánh giá" description={createError} />
              ) : null}

              <FormField id="create-review-product" label="Sản phẩm" required>
                <select
                  id="create-review-product"
                  className="admin-input"
                  value={createForm.productId}
                  onChange={(e) =>
                    setCreateForm((prev) => ({ ...prev, productId: e.target.value }))
                  }
                  required
                >
                  <option value="">-- Chọn sản phẩm --</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku})
                    </option>
                  ))}
                </select>
              </FormField>

              <div className={styles.modalRowTwo}>
                <FormField id="create-review-name" label="Tên khách hàng" required>
                  <input
                    id="create-review-name"
                    type="text"
                    className="admin-input"
                    value={createForm.reviewerName}
                    onChange={(e) =>
                      setCreateForm((prev) => ({ ...prev, reviewerName: e.target.value }))
                    }
                    placeholder="Ví dụ: Nguyễn Thị Hoa"
                    maxLength={80}
                    required
                  />
                </FormField>

                <FormField id="create-review-variant" label="Phân loại hiển thị (tùy chọn)">
                  <input
                    id="create-review-variant"
                    type="text"
                    className="admin-input"
                    value={createForm.variantLabel}
                    onChange={(e) =>
                      setCreateForm((prev) => ({ ...prev, variantLabel: e.target.value }))
                    }
                    placeholder="Mặc định lấy theo tên sản phẩm"
                    maxLength={120}
                  />
                </FormField>
              </div>

              <FormField id="create-review-rating" label="Số sao" required>
                <div className={styles.starChoiceRow}>
                  {[5, 4, 3, 2, 1].map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`${styles.starChoiceBtn} ${
                        createForm.rating === s ? styles.starChoiceBtnActive : ''
                      }`}
                      onClick={() => setCreateForm((prev) => ({ ...prev, rating: s }))}
                    >
                      {s} ★
                    </button>
                  ))}
                </div>
              </FormField>

              <FormField id="create-review-comment" label="Nội dung đánh giá">
                <textarea
                  id="create-review-comment"
                  className={styles.replyTextarea}
                  value={createForm.comment}
                  onChange={(e) =>
                    setCreateForm((prev) => ({ ...prev, comment: e.target.value }))
                  }
                  placeholder="Nội dung nhận xét của khách hàng..."
                  maxLength={1000}
                />
              </FormField>

              <FormField
                id="create-review-photos"
                label={`Ảnh đánh giá (${createForm.images.length}/5)`}
              >
                <div className={styles.photoStrip}>
                  {createForm.images.map((url, idx) => (
                    <div key={`${url}-${idx}`} className={styles.thumbWrap}>
                      <img src={url} alt={`Ảnh ${idx + 1}`} />
                      <button
                        type="button"
                        className={styles.thumbRemoveBtn}
                        onClick={() =>
                          setCreateForm((prev) => ({
                            ...prev,
                            images: prev.images.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  {createForm.images.length < 5 ? (
                    <label className="admin-input" style={{ cursor: 'pointer', width: 'auto' }}>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        style={{ display: 'none' }}
                        disabled={isUploadingPhoto}
                        onChange={handleUploadCreatePhotos}
                      />
                      {isUploadingPhoto ? 'Đang tải...' : '+ Tải ảnh lên'}
                    </label>
                  ) : null}
                </div>
              </FormField>

              <div className={styles.modalRowTwo}>
                <FormField id="create-review-date" label="Ngày đánh giá">
                  <input
                    id="create-review-date"
                    type="date"
                    className="admin-input"
                    value={createForm.createdDate}
                    onChange={(e) =>
                      setCreateForm((prev) => ({ ...prev, createdDate: e.target.value }))
                    }
                  />
                </FormField>

                <FormField id="create-review-status" label="Trạng thái">
                  <select
                    id="create-review-status"
                    className="admin-input"
                    value={createForm.status}
                    onChange={(e) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        status: e.target.value as ProductReviewStatus,
                      }))
                    }
                  >
                    <option value="Published">Hiển thị ngay</option>
                    <option value="Pending">Chờ duyệt</option>
                    <option value="Hidden">Ẩn</option>
                  </select>
                </FormField>
              </div>

              <div className={styles.modalRowTwo}>
                <FormField id="create-review-helpful" label="Lượt hữu ích ban đầu">
                  <input
                    id="create-review-helpful"
                    type="number"
                    min="0"
                    max="100000"
                    className="admin-input mono"
                    value={createForm.helpfulCount}
                    onChange={(e) =>
                      setCreateForm((prev) => ({ ...prev, helpfulCount: e.target.value }))
                    }
                  />
                </FormField>

                <FormField id="create-review-verified" label="Huy hiệu xác thực">
                  <label className={styles.checkboxInline} style={{ paddingTop: 8 }}>
                    <input
                      id="create-review-verified"
                      type="checkbox"
                      checked={createForm.isVerifiedPurchase}
                      onChange={(e) =>
                        setCreateForm((prev) => ({
                          ...prev,
                          isVerifiedPurchase: e.target.checked,
                        }))
                      }
                    />
                    <span>Gắn nhãn “✓ Đã mua hàng”</span>
                  </label>
                </FormField>
              </div>

              <FormField id="create-review-reply" label="Phản hồi sẵn của Tâm An (tùy chọn)">
                <textarea
                  id="create-review-reply"
                  className={styles.replyTextarea}
                  value={createForm.shopReply}
                  onChange={(e) =>
                    setCreateForm((prev) => ({ ...prev, shopReply: e.target.value }))
                  }
                  placeholder="Lời cảm ơn hoặc phản hồi từ cửa hàng..."
                  maxLength={1000}
                />
              </FormField>
            </div>

            <div className={styles.modalFooter}>
              <Button
                type="button"
                variant="secondary"
                disabled={isCreating}
                onClick={() => setIsCreateOpen(false)}
              >
                Hủy
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={isCreating || isUploadingPhoto}
              >
                {isCreating ? 'Đang lưu...' : 'Lưu đánh giá'}
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
