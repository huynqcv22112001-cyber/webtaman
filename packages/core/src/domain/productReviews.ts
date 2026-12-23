import type { OrderOperationalStatus } from '../contracts/enums.ts';
import type { ProductReviewSummaryDto } from '../contracts/storefrontDtos.ts';
import { DomainError } from '../http/problemDetails.ts';

export const NON_SOLD_ORDER_STATUSES: readonly OrderOperationalStatus[] = [
  'Cancelled',
  'Returned',
] as const;

export const MAX_REVIEW_IMAGES = 5;
export const REVIEW_PUBLIC_UPLOAD_MAX_BYTES = 2 * 1024 * 1024; // 2 MB for public review photos

export function computeTotalSoldCount(soldCountOffset: number, soldCountReal: number): number {
  const safeOffset = Number.isFinite(soldCountOffset) ? Math.max(0, Math.floor(soldCountOffset)) : 0;
  const safeReal = Number.isFinite(soldCountReal) ? Math.max(0, Math.floor(soldCountReal)) : 0;
  return safeOffset + safeReal;
}

export function roundRatingAverage(ratingSum: number, reviewCount: number): number {
  if (!Number.isFinite(reviewCount) || reviewCount <= 0) {
    return 0;
  }
  const avg = ratingSum / reviewCount;
  return Math.round(avg * 10) / 10;
}

export function parseReviewImagesJson(raw: string | null | undefined): string[] {
  if (!raw || !raw.trim()) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.trim())
      .slice(0, MAX_REVIEW_IMAGES);
  } catch {
    return [];
  }
}

export function isAllowedReviewImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 512) {
    return false;
  }
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/images/')) {
    return !trimmed.includes('..');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeReviewImagesInput(rawImages: unknown): string[] {
  if (rawImages === undefined || rawImages === null) {
    return [];
  }
  if (!Array.isArray(rawImages)) {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Danh sách ảnh đánh giá không hợp lệ',
      detail: 'Danh sách ảnh đính kèm phải là mảng đường dẫn hợp lệ.',
    });
  }
  if (rawImages.length > MAX_REVIEW_IMAGES) {
    throw new DomainError({
      status: 400,
      errorCode: 'TOO_MANY_REVIEW_IMAGES',
      title: 'Quá số lượng ảnh cho phép',
      detail: `Mỗi đánh giá chỉ được đính kèm tối đa ${MAX_REVIEW_IMAGES} hình ảnh.`,
    });
  }

  const result: string[] = [];
  for (const item of rawImages) {
    if (typeof item !== 'string') {
      throw new DomainError({
        status: 400,
        errorCode: 'VALIDATION_ERROR',
        title: 'Đường dẫn ảnh không hợp lệ',
        detail: 'Mỗi mục trong danh sách ảnh phải là chuỗi URL.',
      });
    }
    const trimmed = item.trim();
    if (!trimmed) {
      continue;
    }
    if (!isAllowedReviewImageUrl(trimmed)) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_REVIEW_IMAGE_URL',
        title: 'Đường dẫn ảnh không hợp lệ',
        detail: `Đường dẫn ảnh '${trimmed}' không hợp lệ.`,
      });
    }
    result.push(trimmed);
  }
  return result;
}

export function buildProductReviewSummary(
  rows: readonly { rating: number; comment: string; imagesJson: string }[],
): ProductReviewSummaryDto {
  const ratingCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let ratingSum = 0;
  let withCommentCount = 0;
  let withImagesCount = 0;

  for (const row of rows) {
    const clamped = Math.min(5, Math.max(1, Math.round(row.rating))) as 1 | 2 | 3 | 4 | 5;
    ratingCounts[clamped] += 1;
    ratingSum += clamped;
    if (row.comment && row.comment.trim().length > 0) {
      withCommentCount += 1;
    }
    if (parseReviewImagesJson(row.imagesJson).length > 0) {
      withImagesCount += 1;
    }
  }

  const totalCount = rows.length;
  return {
    averageRating: roundRatingAverage(ratingSum, totalCount),
    totalCount,
    ratingCounts,
    withCommentCount,
    withImagesCount,
  };
}
