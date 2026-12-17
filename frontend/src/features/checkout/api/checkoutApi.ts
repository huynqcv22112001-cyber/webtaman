import { httpClient } from '@/shared/api';
import type {
  CheckoutQuoteRequest,
  CheckoutQuoteResponse,
  CreateOrderRequest,
  CreateOrderResponse,
} from '@/shared/types';

export function requestCheckoutQuote(
  payload: CheckoutQuoteRequest,
  signal?: AbortSignal,
): Promise<CheckoutQuoteResponse> {
  return signal
    ? httpClient.post<CheckoutQuoteResponse, CheckoutQuoteRequest>(
        '/api/checkout/quote',
        payload,
        { signal },
      )
    : httpClient.post<CheckoutQuoteResponse, CheckoutQuoteRequest>(
        '/api/checkout/quote',
        payload,
      );
}

export function createOrder(
  payload: CreateOrderRequest,
  signal?: AbortSignal,
): Promise<CreateOrderResponse> {
  return signal
    ? httpClient.post<CreateOrderResponse, CreateOrderRequest>('/api/orders', payload, {
        signal,
      })
    : httpClient.post<CreateOrderResponse, CreateOrderRequest>('/api/orders', payload);
}
