import { httpClient } from '@/shared/api';
import type { OrderLookupRequest, OrderLookupResponse } from '@/shared/types';

export function lookupOrder(
  payload: OrderLookupRequest,
  signal?: AbortSignal,
): Promise<OrderLookupResponse> {
  return signal
    ? httpClient.post<OrderLookupResponse, OrderLookupRequest>('/api/orders/lookup', payload, {
        signal,
      })
    : httpClient.post<OrderLookupResponse, OrderLookupRequest>('/api/orders/lookup', payload);
}
