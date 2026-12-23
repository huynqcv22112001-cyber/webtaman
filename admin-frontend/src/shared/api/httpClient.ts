import type { ProblemDetailsResponse } from '@/shared/types';

const DEFAULT_TIMEOUT_MS = 15_000;

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

export const ADMIN_SESSION_EXPIRED = 'admin:session-expired';
let sessionRequests = new AbortController();

export function cancelAdminRequests() {
  sessionRequests.abort();
  sessionRequests = new AbortController();
}

export interface HttpRequestOptions {
  signal?: AbortSignal;
  headers?: Record<string, string>;
  timeoutMs?: number;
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
  if (status === 400) return 'Dữ liệu gửi lên chưa hợp lệ. Vui lòng kiểm tra lại các trường bắt buộc.';
  if (status === 401) return 'Phiên đăng nhập quản trị chưa được xác thực hoặc đã hết hạn.';
  if (status === 403) return 'Tài khoản quản trị hiện tại không có quyền thực hiện thao tác này.';
  if (status === 404) return 'Không tìm thấy bản ghi tương ứng trên hệ thống.';
  if (status === 408) return 'Kết nối tới máy chủ quản trị Tâm An quá thời gian chờ.';
  if (status === 409) return 'Trạng thái bản ghi đã thay đổi hoặc xảy ra xung đột nghiệp vụ.';
  if (status === 429) return 'Tần suất thao tác quá cao. Vui lòng đợi vài giây rồi thử lại.';
  if (status === 501) return 'Tính năng quản trị này chưa được kích hoạt trên máy chủ (501 Not Implemented).';
  if (status >= 500) return 'Máy chủ quản trị Tâm An đang gặp sự cố tạm thời. Vui lòng thử lại sau.';
  return `Yêu cầu không thành công (HTTP ${status}).`;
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

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

async function request<T>(
  method: HttpMethod,
  path: string,
  body?: unknown,
  options?: HttpRequestOptions,
): Promise<T> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const session = sessionRequests.signal;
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

  let requestBody: BodyInit | undefined;
  if (body instanceof FormData) {
    requestBody = body;
  } else if ((method === 'POST' || method === 'PUT' || method === 'PATCH') && body !== undefined) {
    if (!('Content-Type' in headers) && !('content-type' in headers)) {
      headers['Content-Type'] = 'application/json';
    }
    requestBody = JSON.stringify(body);
  }

  try {
    const response = await fetch(buildUrl(path), {
      method,
      headers,
      body: requestBody,
      credentials: 'include',
      cache: 'no-store',
      signal: AbortSignal.any([controller.signal, session]),
    });

    if (response.status === 401 && !session.aborted && !path.startsWith('/api/admin/auth/')) {
      window.dispatchEvent(new Event(ADMIN_SESSION_EXPIRED));
    }
    const parsed = await parseBodySafe(response);
    session.throwIfAborted();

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
        'Kết nối tới máy chủ quản trị Tâm An quá thời gian chờ. Vui lòng thử lại.',
        408,
        'REQUEST_TIMEOUT',
        undefined,
        { isTimeout: true },
      );
    }

    if (session.aborted || options?.signal?.aborted) {
      throw error;
    }

    throw new ApiError(
      'Không thể kết nối tới máy chủ quản trị Tâm An. Vui lòng kiểm tra kết nối mạng và thử lại.',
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

  delete<TResponse = void>(
    path: string,
    options?: HttpRequestOptions,
  ): Promise<TResponse> {
    return request<TResponse>('DELETE', path, undefined, options);
  },
};
