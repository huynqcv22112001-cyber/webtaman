import { httpClient } from '@/shared/api';
import type {
  CreateProductReviewRequest,
  CreateProductReviewResponse,
  MarkReviewHelpfulResponse,
  ProductDetailDto,
  ProductListResponse,
  ProductReviewListResponse,
  ProductType,
  PublicReviewUploadResponse,
  UsageNeed,
} from '@/shared/types';

export interface FetchProductsParams {
  type?: ProductType;
  need?: UsageNeed;
}

export interface FetchProductReviewsParams {
  rating?: number | null;
  hasComment?: boolean;
  hasImages?: boolean;
  page?: number;
  pageSize?: number;
}

export function fetchProducts(
  params?: FetchProductsParams,
  signal?: AbortSignal,
): Promise<ProductListResponse> {
  const search = new URLSearchParams();

  if (params?.type !== undefined) {
    search.set('type', String(params.type));
  }
  if (params?.need !== undefined) {
    search.set('need', String(params.need));
  }

  const queryString = search.toString();
  const path = queryString ? `/api/products?${queryString}` : '/api/products';

  return signal
    ? httpClient.get<ProductListResponse>(path, { signal, cache: 'no-store' })
    : httpClient.get<ProductListResponse>(path, { cache: 'no-store' });
}

export function fetchProductBySlug(
  slug: string,
  signal?: AbortSignal,
): Promise<ProductDetailDto> {
  const path = `/api/products/${encodeURIComponent(slug)}`;

  return signal
    ? httpClient.get<ProductDetailDto>(path, { signal, cache: 'no-store' })
    : httpClient.get<ProductDetailDto>(path, { cache: 'no-store' });
}

export function fetchProductReviews(
  slug: string,
  params?: FetchProductReviewsParams,
  signal?: AbortSignal,
): Promise<ProductReviewListResponse> {
  const search = new URLSearchParams();
  if (params?.rating && params.rating >= 1 && params.rating <= 5) {
    search.set('rating', String(params.rating));
  }
  if (params?.hasComment) {
    search.set('hasComment', 'true');
  }
  if (params?.hasImages) {
    search.set('hasImages', 'true');
  }
  if (params?.page && params.page > 1) {
    search.set('page', String(params.page));
  }
  if (params?.pageSize) {
    search.set('pageSize', String(params.pageSize));
  }

  const qs = search.toString();
  const path = `/api/products/${encodeURIComponent(slug)}/reviews${qs ? `?${qs}` : ''}`;

  return signal
    ? httpClient.get<ProductReviewListResponse>(path, { signal, cache: 'no-store' })
    : httpClient.get<ProductReviewListResponse>(path, { cache: 'no-store' });
}

export function submitProductReview(
  slug: string,
  payload: CreateProductReviewRequest,
): Promise<CreateProductReviewResponse> {
  return httpClient.post<CreateProductReviewResponse, CreateProductReviewRequest>(
    `/api/products/${encodeURIComponent(slug)}/reviews`,
    payload,
  );
}

export function uploadReviewImage(file: File): Promise<PublicReviewUploadResponse> {
  const formData = new FormData();
  formData.append('file', file);
  return httpClient.post<PublicReviewUploadResponse, FormData>('/api/reviews/upload', formData, {
    timeoutMs: 30_000,
  });
}

export function markReviewHelpful(reviewId: string): Promise<MarkReviewHelpfulResponse> {
  return httpClient.post<MarkReviewHelpfulResponse>(
    `/api/reviews/${encodeURIComponent(reviewId)}/helpful`,
  );
}
