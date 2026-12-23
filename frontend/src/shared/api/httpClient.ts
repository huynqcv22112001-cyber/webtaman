import type { ProblemDetailsResponse } from '@/shared/types';

const DEFAULT_TIMEOUT_MS = 15_000;

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

export interface HttpRequestOptions {
  signal?: AbortSignal;
  headers?: Record<string, string>;
  timeoutMs?: number;
  cache?: RequestCache;
}

export class ApiError extends Error {
  readonly status: number;
  readonly errorCode?: string;
  readonly problem?: ProblemDetailsResponse;
  readonly isNetworkError: boolean;
  readonly isTimeout: boolean;

  constructor(
    message: string,
    status: number,
    errorCode?: string,
    problem?: ProblemDetailsResponse,
    flags?: { isNetworkError?: boolean; isTimeout?: boolean },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errorCode = errorCode;
    this.problem = problem;
    this.isNetworkError = Boolean(flags?.isNetworkError);
    this.isTimeout = Boolean(flags?.isTimeout);
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

function buildUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
}

function defaultStatusMessage(status: number): string {
  if (status === 400) return 'Thông tin gửi lên chưa hợp lệ. Vui lòng kiểm tra lại.';
  if (status === 401) return 'Phiên làm việc đã hết hạn hoặc yêu cầu cần xác thực.';
  if (status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
  if (status === 404) return 'Không tìm thấy dữ liệu được yêu cầu.';
  if (status === 408) return 'Kết nối tới máy chủ quá thời gian chờ. Vui lòng thử lại.';
  if (status === 409) return 'Dữ liệu đơn hàng hoặc giá vừa thay đổi. Vui lòng kiểm tra lại trước khi xác nhận.';
  if (status === 429) return 'Bạn đang thao tác quá nhanh. Vui lòng đợi một lát rồi thử lại.';
  if (status >= 500) return 'Hệ thống đang gặp sự cố tạm thời. Vui lòng thử lại sau.';
  return `Yêu cầu không thành công (mã ${status}).`;
}

function isProblemDetailsLike(value: unknown): value is ProblemDetailsResponse {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.title === 'string' ||
    typeof record.detail === 'string' ||
    typeof record.errorCode === 'string' ||
    typeof record.status === 'number' ||
    typeof record.type === 'string'
  );
}

async function parseBodySafe(response: Response): Promise<unknown> {
  if (response.status === 204 || response.status === 205) {
    return undefined;
  }

  const text = await response.text();
  if (!text.trim()) {
    return undefined;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH';

async function request<T>(
  method: HttpMethod,
  path: string,
  body?: unknown,
  options?: HttpRequestOptions,
): Promise<T> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort(options?.signal?.reason);
  };

  if (options?.signal) {
    if (options.signal.aborted) {
      throw options.signal.reason instanceof Error
        ? options.signal.reason
        : new DOMException('Yêu cầu đã bị hủy.', 'AbortError');
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timeoutHandle =
    timeoutMs > 0
      ? globalThis.setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : undefined;

  const headers: Record<string, string> = {
    Accept: 'application/json, application/problem+json',
    ...options?.headers,
  };

  let serializedBody: BodyInit | undefined;
  if ((method === 'POST' || method === 'PUT' || method === 'PATCH') && body !== undefined) {
    if (body instanceof FormData) {
      serializedBody = body;
    } else {
      if (!('Content-Type' in headers) && !('content-type' in headers)) {
        headers['Content-Type'] = 'application/json';
      }
      serializedBody = JSON.stringify(body);
    }
  }

  try {
    const response = await fetch(buildUrl(path), {
      method,
      headers,
      body: serializedBody,
      credentials: 'include',
      cache: options?.cache,
      signal: controller.signal,
    });

    const parsed = await parseBodySafe(response);

    if (!response.ok) {
      const problem = isProblemDetailsLike(parsed) ? parsed : undefined;
      const errorCode =
        typeof problem?.errorCode === 'string' && problem.errorCode.trim()
          ? problem.errorCode
          : `HTTP_${response.status}`;
      const message =
        problem?.detail?.trim() ||
        problem?.title?.trim() ||
        defaultStatusMessage(response.status);

      throw new ApiError(message, response.status, errorCode, problem);
    }

    return parsed as T;
  } catch (error: unknown) {
    if (error instanceof ApiError) {
      throw error;
    }

    if (timedOut) {
      throw new ApiError(
        'Kết nối tới máy chủ quá thời gian chờ. Vui lòng kiểm tra mạng và thử lại.',
        408,
        'REQUEST_TIMEOUT',
        undefined,
        { isTimeout: true },
      );
    }

    if (options?.signal?.aborted) {
      throw error;
    }

    throw new ApiError(
      'Không thể kết nối tới máy chủ Tâm An. Vui lòng kiểm tra kết nối mạng và thử lại.',
      0,
      'NETWORK_ERROR',
      undefined,
      { isNetworkError: true },
    );
  } finally {
    if (timeoutHandle !== undefined) {
      globalThis.clearTimeout(timeoutHandle);
    }
    options?.signal?.removeEventListener('abort', onExternalAbort);
  }
}

export const httpClient = {
  get<T>(path: string, options?: HttpRequestOptions): Promise<T> {
    return request<T>('GET', path, undefined, options);
  },

  post<TResponse, TBody = unknown>(
    path: string,
    body?: TBody,
    options?: HttpRequestOptions,
  ): Promise<TResponse> {
    return request<TResponse>('POST', path, body, options);
  },

  put<TResponse, TBody = unknown>(
    path: string,
    body?: TBody,
    options?: HttpRequestOptions,
  ): Promise<TResponse> {
    return request<TResponse>('PUT', path, body, options);
  },

  patch<TResponse, TBody = unknown>(
    path: string,
    body?: TBody,
    options?: HttpRequestOptions,
  ): Promise<TResponse> {
    return request<TResponse>('PATCH', path, body, options);
  },
};

/**
 * Generates a unique idempotency key (UUID v4) for safe order submission retries.
 */
export function createIdempotencyKey(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }

  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    cryptoApi.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'));
    return [
      hex.slice(0, 4).join(''),
      hex.slice(4, 6).join(''),
      hex.slice(6, 8).join(''),
      hex.slice(8, 10).join(''),
      hex.slice(10, 16).join(''),
    ].join('-');
  }

  const timestamp = Date.now().toString(16);
  const randomPart = Math.random().toString(16).slice(2, 14).padEnd(12, '0');
  return `taman-${timestamp}-${randomPart}`;
}
