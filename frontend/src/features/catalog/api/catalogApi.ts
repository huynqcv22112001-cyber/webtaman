import { httpClient } from '@/shared/api';
import type {
  ProductDetailDto,
  ProductListResponse,
  ProductType,
  UsageNeed,
} from '@/shared/types';

export interface FetchProductsParams {
  type?: ProductType;
  need?: UsageNeed;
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
