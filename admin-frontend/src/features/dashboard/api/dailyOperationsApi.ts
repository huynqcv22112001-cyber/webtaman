import { httpClient, type HttpRequestOptions } from '@/shared/api/httpClient';
import type { AdminProductSummaryDto } from '@/shared/types';
import { buildQueryString } from '@/shared/utils';
import type {
  AdminDailyOperationsDto,
  QuickUpdateProductPricingStatusRequest,
} from '../types/dailyOperations';

export function getVietnamDateInputValue(offsetDays = 0): string {
  const now = new Date();
  const vietnamMs = now.getTime() + 7 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000;
  const vnDate = new Date(vietnamMs);
  const year = vnDate.getUTCFullYear();
  const month = String(vnDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(vnDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function dailyOperationsQueryKey(date?: string): string {
  return `dashboard:daily-operations${buildQueryString({ date })}`;
}

export const dailyOperationsApi = {
  getDailyOperations(
    date?: string,
    options?: HttpRequestOptions,
  ): Promise<AdminDailyOperationsDto> {
    const qs = buildQueryString({ date });
    return httpClient.get<AdminDailyOperationsDto>(
      `/api/admin/dashboard/daily-operations${qs}`,
      options,
    );
  },

  quickUpdateProductPricingStatus(
    productId: string,
    payload: QuickUpdateProductPricingStatusRequest,
    options?: HttpRequestOptions,
  ): Promise<AdminProductSummaryDto> {
    return httpClient.patch<AdminProductSummaryDto, QuickUpdateProductPricingStatusRequest>(
      `/api/admin/products/${encodeURIComponent(productId)}/pricing-status`,
      payload,
      options,
    );
  },
};
