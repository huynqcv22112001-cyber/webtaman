import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { ApiError } from '@/shared/api';
import { Alert } from '@/shared/components';
import type {
  ProductReviewDto,
  ProductReviewSummaryDto,
} from '@/shared/types';
import {
  fetchProductReviews,
  markReviewHelpful,
  submitProductReview,
  uploadReviewImage,
} from '../api/catalogApi';
import {
  formatReviewDateTime,
  getReviewerInitials,
} from '../utils/formatSocialProof';
import { StarRating, StarRatingPicker } from './StarRating';
import styles from './ProductReviewsSection.module.css';

const HELPFUL_STORAGE_KEY = 'taman_helpful_reviews_v1';
const MAX_REVIEW_IMAGES = 5;
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const REVIEWS_PAGE_SIZE = 6;

type ActiveFilter =
  | { kind: 'all' }
  | { kind: 'rating'; stars: 1 | 2 | 3 | 4 | 5 }
  | { kind: 'hasComment' }
  | { kind: 'hasImages' };

function readVotedHelpfulIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(HELPFUL_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((v): v is string => typeof v === 'string'));
    }
  } catch {
    // Ignore storage read errors
  }
  return new Set();
}

function saveVotedHelpfulIds(ids: Set<string>): void {
  try {
    window.localStorage.setItem(HELPFUL_STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    // Ignore storage write errors
  }
}

export interface ProductReviewsSectionProps {
  productSlug: string;
  productName: string;
  initialOpenForm?: boolean;
  prefillOrderCode?: string;
  prefillPhone?: string;
  onSummaryLoaded?: (summary: ProductReviewSummaryDto) => void;
}

const EMPTY_SUMMARY: ProductReviewSummaryDto = {
  averageRating: 0,
  totalCount: 0,
  ratingCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
  withCommentCount: 0,
  withImagesCount: 0,
};

export function ProductReviewsSection({
  productSlug,
  productName,
  initialOpenForm = false,
  prefillOrderCode = '',
  prefillPhone = '',
  onSummaryLoaded,
}: ProductReviewsSectionProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [summary, setSummary] = useState<ProductReviewSummaryDto>(EMPTY_SUMMARY);
  const [reviews, setReviews] = useState<ProductReviewDto[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [filter, setFilter] = useState<ActiveFilter>({ kind: 'all' });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Write review form state
  const [isFormOpen, setIsFormOpen] = useState(initialOpenForm);
  const [ratingInput, setRatingInput] = useState(5);
  const [reviewerName, setReviewerName] = useState('');
  const [comment, setComment] = useState('');
  const [orderCode, setOrderCode] = useState(prefillOrderCode);
  const [phone, setPhone] = useState(prefillPhone);
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  // Helpful votes & Lightbox
  const [votedIds, setVotedIds] = useState<Set<string>>(() => readVotedHelpfulIds());
  const [votingIds, setVotingIds] = useState<Set<string>>(new Set());
  const [lightbox, setLightbox] = useState<{ images: string[]; index: number } | null>(null);

  // Reset when product slug changes
  useEffect(() => {
    setFilter({ kind: 'all' });
    setPage(1);
    setSubmitSuccess(null);
    setSubmitError(null);
    setIsFormOpen(initialOpenForm);
    setOrderCode(prefillOrderCode);
    setPhone(prefillPhone);
  }, [productSlug, initialOpenForm, prefillOrderCode, prefillPhone]);

  // Fetch reviews on slug / filter / page change
  useEffect(() => {
    if (!productSlug) return;
    const controller = new AbortController();
    setIsLoading(true);
    setLoadError(null);

    fetchProductReviews(
      productSlug,
      {
        rating: filter.kind === 'rating' ? filter.stars : null,
        hasComment: filter.kind === 'hasComment',
        hasImages: filter.kind === 'hasImages',
        page,
        pageSize: REVIEWS_PAGE_SIZE,
      },
      controller.signal,
    )
      .then((res) => {
        setSummary(res.summary);
        setReviews(res.items);
        setTotalPages(res.totalPages);
        onSummaryLoaded?.(res.summary);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setLoadError(
          err instanceof ApiError ? err.message : 'Không thể tải danh sách đánh giá sản phẩm.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [productSlug, filter, page, onSummaryLoaded]);

  // Lightbox keyboard support
  useEffect(() => {
    if (!lightbox) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLightbox(null);
      } else if (event.key === 'ArrowRight') {
        setLightbox((prev) =>
          prev ? { ...prev, index: (prev.index + 1) % prev.images.length } : null,
        );
      } else if (event.key === 'ArrowLeft') {
        setLightbox((prev) =>
          prev
            ? { ...prev, index: (prev.index - 1 + prev.images.length) % prev.images.length }
            : null,
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightbox]);

  const handleSelectFilter = useCallback((next: ActiveFilter) => {
    setFilter(next);
    setPage(1);
  }, []);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;

    setUploadError(null);
    const remainingSlots = MAX_REVIEW_IMAGES - uploadedImages.length;
    if (remainingSlots <= 0) {
      setUploadError(`Bạn chỉ có thể tải lên tối đa ${MAX_REVIEW_IMAGES} ảnh.`);
      return;
    }

    const toUpload = files.slice(0, remainingSlots);
    setIsUploading(true);
    try {
      const nextUrls: string[] = [];
      for (const file of toUpload) {
        if (file.size > MAX_UPLOAD_BYTES) {
          setUploadError(`Ảnh "${file.name}" vượt quá 2 MB. Vui lòng chọn ảnh nhẹ hơn.`);
          continue;
        }
        const uploaded = await uploadReviewImage(file);
        nextUrls.push(uploaded.imageUrl);
      }
      if (nextUrls.length > 0) {
        setUploadedImages((prev) => [...prev, ...nextUrls].slice(0, MAX_REVIEW_IMAGES));
      }
    } catch (err: unknown) {
      setUploadError(
        err instanceof ApiError ? err.message : 'Tải ảnh thất bại. Vui lòng thử lại.',
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);

    const trimmedName = reviewerName.trim();
    if (trimmedName.length < 2) {
      setSubmitError('Vui lòng nhập tên của bạn (tối thiểu 2 ký tự).');
      return;
    }

    const trimmedCode = orderCode.trim();
    const trimmedPhone = phone.trim();
    if ((trimmedCode && !trimmedPhone) || (!trimmedCode && trimmedPhone)) {
      setSubmitError(
        'Vui lòng nhập đủ cả Mã đơn hàng và Số điện thoại để xác thực Đã mua hàng, hoặc để trống cả hai.',
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await submitProductReview(productSlug, {
        reviewerName: trimmedName,
        rating: ratingInput,
        comment: comment.trim(),
        variantLabel: productName,
        images: uploadedImages,
        publicOrderCode: trimmedCode || null,
        recipientPhone: trimmedPhone || null,
      });
      setSubmitSuccess(res.message);
      setReviewerName('');
      setComment('');
      setRatingInput(5);
      setUploadedImages([]);
      setOrderCode('');
      setPhone('');
      setIsFormOpen(false);
    } catch (err: unknown) {
      setSubmitError(
        err instanceof ApiError ? err.message : 'Không thể gửi đánh giá lúc này. Vui lòng thử lại.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleHelpfulClick = async (reviewId: string) => {
    if (votedIds.has(reviewId) || votingIds.has(reviewId)) {
      return;
    }
    setVotingIds((prev) => new Set(prev).add(reviewId));
    try {
      const updated = await markReviewHelpful(reviewId);
      setReviews((prev) =>
        prev.map((item) =>
          item.id === reviewId ? { ...item, helpfulCount: updated.helpfulCount } : item,
        ),
      );
      setVotedIds((prev) => {
        const next = new Set(prev);
        next.add(reviewId);
        saveVotedHelpfulIds(next);
        return next;
      });
    } catch {
      // Ignore transient helpful errors
    } finally {
      setVotingIds((prev) => {
        const next = new Set(prev);
        next.delete(reviewId);
        return next;
      });
    }
  };

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const isChipActive = (candidate: ActiveFilter) => {
    if (filter.kind !== candidate.kind) return false;
    if (filter.kind === 'rating' && candidate.kind === 'rating') {
      return filter.stars === candidate.stars;
    }
    return true;
  };

  return (
    <section
      id="danh-gia-san-pham"
      ref={sectionRef}
      className={styles.section}
      aria-labelledby="product-reviews-heading"
    >
      <div className={styles.headerRow}>
        <h2 id="product-reviews-heading" className={styles.heading}>
          Đánh giá sản phẩm
        </h2>
        <button
          type="button"
          className={`${styles.writeTriggerBtn} ${isFormOpen ? styles.writeTriggerBtnActive : ''}`}
          aria-expanded={isFormOpen}
          onClick={() => {
            setIsFormOpen((prev) => !prev);
            setSubmitError(null);
          }}
        >
          {isFormOpen ? 'Đóng biểu mẫu' : '+ Viết đánh giá'}
        </button>
      </div>

      {/* Shopee-style summary & filter chips */}
      <div className={styles.summaryBox}>
        <div className={styles.scoreColumn}>
          <div className={styles.scoreLine}>
            <span className={styles.scoreNumber}>
              {summary.totalCount > 0 ? summary.averageRating.toFixed(1) : '0.0'}
            </span>
            <span className={styles.scoreOutOf}>trên 5</span>
          </div>
          <StarRating value={summary.averageRating} size={20} />
          <span className={styles.scoreSubtext}>
            {summary.totalCount > 0 ? `${summary.totalCount} đánh giá` : 'Chưa có đánh giá'}
          </span>
        </div>

        <div className={styles.filterChipWrap} role="group" aria-label="Lọc đánh giá sản phẩm">
          <button
            type="button"
            aria-pressed={isChipActive({ kind: 'all' })}
            className={`${styles.filterChip} ${isChipActive({ kind: 'all' }) ? styles.filterChipActive : ''}`}
            onClick={() => handleSelectFilter({ kind: 'all' })}
          >
            Tất Cả ({summary.totalCount})
          </button>

          {([5, 4, 3, 2, 1] as const).map((stars) => (
            <button
              key={stars}
              type="button"
              aria-pressed={isChipActive({ kind: 'rating', stars })}
              className={`${styles.filterChip} ${
                isChipActive({ kind: 'rating', stars }) ? styles.filterChipActive : ''
              }`}
              onClick={() => handleSelectFilter({ kind: 'rating', stars })}
            >
              {stars} Sao ({summary.ratingCounts[stars] ?? 0})
            </button>
          ))}

          <button
            type="button"
            aria-pressed={isChipActive({ kind: 'hasComment' })}
            className={`${styles.filterChip} ${
              isChipActive({ kind: 'hasComment' }) ? styles.filterChipActive : ''
            }`}
            onClick={() => handleSelectFilter({ kind: 'hasComment' })}
          >
            Có Bình Luận ({summary.withCommentCount})
          </button>

          <button
            type="button"
            aria-pressed={isChipActive({ kind: 'hasImages' })}
            className={`${styles.filterChip} ${
              isChipActive({ kind: 'hasImages' }) ? styles.filterChipActive : ''
            }`}
            onClick={() => handleSelectFilter({ kind: 'hasImages' })}
          >
            Có Hình Ảnh ({summary.withImagesCount})
          </button>
        </div>
      </div>

      {submitSuccess ? (
        <Alert tone="success" title="Đã gửi đánh giá thành công">
          {submitSuccess}
        </Alert>
      ) : null}

      {isFormOpen ? (
        <form className={styles.formCard} onSubmit={handleSubmit} noValidate>
          <div className={styles.formHeader}>
            <h3 className={styles.formTitle}>Chia sẻ trải nghiệm của bạn về {productName}</h3>
          </div>

          {submitError ? (
            <Alert tone="danger" title="Không thể gửi đánh giá">
              {submitError}
            </Alert>
          ) : null}

          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>
              Chất lượng sản phẩm<span className={styles.requiredMark}>*</span>
            </span>
            <StarRatingPicker
              value={ratingInput}
              onChange={setRatingInput}
              disabled={isSubmitting}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="review-author-name" className={styles.fieldLabel}>
              Tên hiển thị của bạn<span className={styles.requiredMark}>*</span>
            </label>
            <input
              id="review-author-name"
              type="text"
              className={styles.input}
              value={reviewerName}
              onChange={(e) => setReviewerName(e.target.value)}
              placeholder="Ví dụ: Nguyễn Minh Anh"
              maxLength={80}
              required
              disabled={isSubmitting}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="review-comment" className={styles.fieldLabel}>
              Nhận xét chi tiết
            </label>
            <textarea
              id="review-comment"
              className={styles.textarea}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Chia sẻ cảm nhận về độ dày túi, khóa kéo, độ kín hơi hoặc dịch vụ giao hàng..."
              maxLength={1000}
              disabled={isSubmitting}
            />
            <span className={styles.charCounter}>{comment.length}/1000</span>
          </div>

          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>
              Thêm hình ảnh thực tế (tối đa {MAX_REVIEW_IMAGES} ảnh, mỗi ảnh ≤ 2 MB)
            </span>
            <div className={styles.uploadRow}>
              <label className={styles.uploadTrigger}>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  multiple
                  className={styles.hiddenFileInput}
                  disabled={isUploading || isSubmitting || uploadedImages.length >= MAX_REVIEW_IMAGES}
                  onChange={handleFileChange}
                />
                {isUploading ? 'Đang tải ảnh...' : '📷 Chọn ảnh từ máy'}
              </label>
              <span className={styles.fieldHint}>
                Đã chọn {uploadedImages.length}/{MAX_REVIEW_IMAGES} ảnh
              </span>
            </div>

            {uploadError ? (
              <Alert tone="warning" title="Lưu ý tải ảnh">
                {uploadError}
              </Alert>
            ) : null}

            {uploadedImages.length > 0 ? (
              <div className={styles.uploadedThumbList}>
                {uploadedImages.map((url, idx) => (
                  <div key={`${url}-${idx}`} className={styles.uploadedThumbItem}>
                    <img src={url} alt={`Ảnh đánh giá ${idx + 1}`} className={styles.uploadedThumbImg} />
                    <button
                      type="button"
                      className={styles.removeThumbBtn}
                      aria-label={`Xóa ảnh ${idx + 1}`}
                      onClick={() =>
                        setUploadedImages((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className={styles.verifyBox}>
            <span className={styles.verifyHeading}>
              ✓ Xác thực Đã mua hàng (không bắt buộc)
            </span>
            <p className={styles.fieldHint}>
              Nhập mã đơn hàng & số điện thoại đặt hàng để đánh giá được gắn huy hiệu{' '}
              <strong>Đã mua hàng</strong>. Thông tin số điện thoại được bảo mật và không hiển thị công khai.
            </p>
            <div className={`${styles.formGrid} ${styles.formGridTwo}`}>
              <div className={styles.fieldGroup}>
                <label htmlFor="review-order-code" className={styles.fieldLabel}>
                  Mã đơn hàng
                </label>
                <input
                  id="review-order-code"
                  type="text"
                  className={styles.input}
                  value={orderCode}
                  onChange={(e) => setOrderCode(e.target.value)}
                  placeholder="Ví dụ: TA-20261218-ABCD"
                  disabled={isSubmitting}
                />
              </div>

              <div className={styles.fieldGroup}>
                <label htmlFor="review-order-phone" className={styles.fieldLabel}>
                  Số điện thoại đặt hàng
                </label>
                <input
                  id="review-order-phone"
                  type="tel"
                  inputMode="numeric"
                  className={styles.input}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0901234567"
                  disabled={isSubmitting}
                />
              </div>
            </div>
          </div>

          <div className={styles.formActions}>
            <button
              type="button"
              className={styles.cancelBtn}
              disabled={isSubmitting}
              onClick={() => setIsFormOpen(false)}
            >
              Hủy
            </button>
            <button
              type="submit"
              className={styles.submitBtn}
              disabled={isSubmitting || isUploading}
            >
              {isSubmitting ? 'Đang gửi...' : 'Gửi đánh giá'}
            </button>
          </div>
        </form>
      ) : null}

      {loadError ? (
        <Alert tone="warning" title="Không thể tải đánh giá">
          {loadError}
        </Alert>
      ) : null}

      {isLoading ? (
        <div className={styles.emptyState}>
          <p className={styles.emptyStateText}>Đang tải đánh giá sản phẩm...</p>
        </div>
      ) : reviews.length === 0 ? (
        <div className={styles.emptyState}>
          <p className={styles.emptyStateText}>
            {summary.totalCount === 0
              ? 'Sản phẩm này chưa có đánh giá nào. Hãy là người đầu tiên chia sẻ trải nghiệm của bạn!'
              : 'Chưa có đánh giá nào khớp với bộ lọc đang chọn.'}
          </p>
          {summary.totalCount > 0 ? (
            <button
              type="button"
              className={styles.filterChip}
              onClick={() => handleSelectFilter({ kind: 'all' })}
            >
              Xem tất cả đánh giá
            </button>
          ) : null}
        </div>
      ) : (
        <>
          <ul className={styles.reviewList}>
            {reviews.map((review) => {
              const hasVoted = votedIds.has(review.id);
              const isVoting = votingIds.has(review.id);

              return (
                <li key={review.id} className={styles.reviewItem}>
                  <div className={styles.avatar} aria-hidden="true">
                    {getReviewerInitials(review.reviewerName)}
                  </div>

                  <div className={styles.reviewContent}>
                    <div className={styles.authorRow}>
                      <span className={styles.authorName}>{review.reviewerName}</span>
                      {review.isVerifiedPurchase ? (
                        <span className={styles.verifiedBadge}>✓ Đã mua hàng</span>
                      ) : null}
                    </div>

                    <StarRating value={review.rating} size={15} />

                    <div className={styles.metaLine}>
                      <span>{formatReviewDateTime(review.createdAtUtc)}</span>
                      {review.variantLabel ? (
                        <>
                          <span className={styles.metaSep} aria-hidden="true">
                            |
                          </span>
                          <span>Phân loại: {review.variantLabel}</span>
                        </>
                      ) : null}
                    </div>

                    {review.comment ? (
                      <p className={styles.commentBody}>{review.comment}</p>
                    ) : null}

                    {review.images.length > 0 ? (
                      <div className={styles.photoGrid}>
                        {review.images.map((imgUrl, idx) => (
                          <button
                            key={`${review.id}-img-${idx}`}
                            type="button"
                            className={styles.photoBtn}
                            aria-label={`Phóng to ảnh đánh giá ${idx + 1} của ${review.reviewerName}`}
                            onClick={() => setLightbox({ images: review.images, index: idx })}
                          >
                            <img
                              src={imgUrl}
                              alt={`Ảnh thực tế từ ${review.reviewerName}`}
                              className={styles.photoImg}
                              loading="lazy"
                            />
                          </button>
                        ))}
                      </div>
                    ) : null}

                    {review.shopReply ? (
                      <div className={styles.shopReplyBox}>
                        <div className={styles.shopReplyHeader}>
                          <span className={styles.shopReplyTitle}>Phản hồi của Tâm An</span>
                          {review.shopRepliedAtUtc ? (
                            <span className={styles.shopReplyDate}>
                              {formatReviewDateTime(review.shopRepliedAtUtc)}
                            </span>
                          ) : null}
                        </div>
                        <p className={styles.shopReplyText}>{review.shopReply}</p>
                      </div>
                    ) : null}

                    <div className={styles.reviewFooter}>
                      <button
                        type="button"
                        className={`${styles.helpfulBtn} ${hasVoted ? styles.helpfulBtnVoted : ''}`}
                        disabled={hasVoted || isVoting}
                        aria-pressed={hasVoted}
                        onClick={() => handleHelpfulClick(review.id)}
                      >
                        <span aria-hidden="true">👍</span>
                        <span>
                          {hasVoted ? 'Đã thấy hữu ích' : 'Hữu ích?'}
                          {review.helpfulCount > 0 ? ` (${review.helpfulCount})` : ''}
                        </span>
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          {totalPages > 1 ? (
            <nav className={styles.pagination} aria-label="Phân trang đánh giá">
              <button
                type="button"
                className={styles.pageBtn}
                disabled={page <= 1}
                onClick={() => handlePageChange(page - 1)}
                aria-label="Trang trước"
              >
                ‹
              </button>

              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                <button
                  key={pageNum}
                  type="button"
                  className={`${styles.pageBtn} ${pageNum === page ? styles.pageBtnActive : ''}`}
                  aria-current={pageNum === page ? 'page' : undefined}
                  onClick={() => handlePageChange(pageNum)}
                >
                  {pageNum}
                </button>
              ))}

              <button
                type="button"
                className={styles.pageBtn}
                disabled={page >= totalPages}
                onClick={() => handlePageChange(page + 1)}
                aria-label="Trang sau"
              >
                ›
              </button>
            </nav>
          ) : null}
        </>
      )}

      {/* Lightbox modal for review photos */}
      {lightbox ? (
        <div
          className={styles.lightboxBackdrop}
          role="dialog"
          aria-modal="true"
          aria-label="Xem ảnh đánh giá phóng to"
          onClick={() => setLightbox(null)}
        >
          <button
            type="button"
            className={styles.lightboxCloseBtn}
            aria-label="Đóng ảnh phóng to"
            onClick={() => setLightbox(null)}
          >
            ×
          </button>

          <div
            className={styles.lightboxContent}
            onClick={(event) => event.stopPropagation()}
          >
            <img
              src={lightbox.images[lightbox.index]}
              alt={`Ảnh đánh giá ${lightbox.index + 1}/${lightbox.images.length}`}
              className={styles.lightboxImg}
            />

            {lightbox.images.length > 1 ? (
              <div className={styles.lightboxNavRow}>
                <button
                  type="button"
                  className={styles.lightboxNavBtn}
                  onClick={() =>
                    setLightbox((prev) =>
                      prev
                        ? {
                            ...prev,
                            index: (prev.index - 1 + prev.images.length) % prev.images.length,
                          }
                        : null,
                    )
                  }
                >
                  ‹ Ảnh trước
                </button>
                <span>
                  {lightbox.index + 1} / {lightbox.images.length}
                </span>
                <button
                  type="button"
                  className={styles.lightboxNavBtn}
                  onClick={() =>
                    setLightbox((prev) =>
                      prev
                        ? { ...prev, index: (prev.index + 1) % prev.images.length }
                        : null,
                    )
                  }
                >
                  Ảnh sau ›
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
