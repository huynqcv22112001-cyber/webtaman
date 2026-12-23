import type { Context } from 'hono';

export interface ProblemDetailsBody {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  errorCode: string;
  traceId: string;
  errors?: Record<string, string[]>;
  [key: string]: unknown;
}

export interface DomainErrorInput {
  errorCode: string;
  title: string;
  detail: string;
  status?: number;
  type?: string;
  extensions?: Record<string, unknown>;
}

export class DomainError extends Error {
  readonly errorCode: string;
  readonly title: string;
  readonly status: number;
  readonly type: string;
  readonly extensions?: Record<string, unknown>;

  constructor(input: DomainErrorInput) {
    super(input.detail);
    this.name = 'DomainError';
    this.errorCode = input.errorCode;
    this.title = input.title;
    this.status = input.status ?? 400;
    this.type =
      input.type ??
      `https://taman.vn/errors/${input.errorCode.toLowerCase().replaceAll('_', '-')}`;
    this.extensions = input.extensions;
    Object.setPrototypeOf(this, DomainError.prototype);
  }
}

export function createProblemDetailsResponse(
  problem: ProblemDetailsBody,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(problem), {
    status: problem.status,
    headers: {
      'Content-Type': 'application/problem+json; charset=utf-8',
      ...extraHeaders,
    },
  });
}

export function buildProblemFromError(
  err: unknown,
  path: string,
  traceId: string,
  isDevelopment = false,
): ProblemDetailsBody {
  if (err instanceof DomainError) {
    const body: ProblemDetailsBody = {
      type: err.type,
      title: err.title,
      status: err.status,
      detail: err.message,
      instance: path,
      errorCode: err.errorCode,
      traceId,
    };
    if (err.extensions) {
      for (const [key, value] of Object.entries(err.extensions)) {
        if (value !== undefined) {
          body[key] = value;
        }
      }
    }
    return body;
  }

  if (err instanceof SyntaxError) {
    return {
      type: 'https://taman.vn/errors/invalid-request',
      title: 'Dữ liệu yêu cầu không hợp lệ',
      status: 400,
      detail: isDevelopment ? err.message : 'Nội dung yêu cầu không đúng định dạng JSON.',
      instance: path,
      errorCode: 'INVALID_REQUEST',
      traceId,
    };
  }

  return {
    type: 'https://taman.vn/errors/internal-server-error',
    title: 'Đã xảy ra lỗi hệ thống',
    status: 500,
    detail:
      isDevelopment && err instanceof Error
        ? err.message
        : 'Hệ thống đang gặp sự cố tạm thời. Vui lòng thử lại sau.',
    instance: path,
    errorCode: 'INTERNAL_SERVER_ERROR',
    traceId,
  };
}

export function handleApiError(err: unknown, c: Context): Response {
  const path = c.req.path;
  const traceId = c.req.header('cf-ray') ?? crypto.randomUUID();
  const envRecord = (c.env ?? {}) as Record<string, unknown>;
  const isDevelopment = String(envRecord.ENVIRONMENT ?? '').toLowerCase() === 'development';
  const problem = buildProblemFromError(err, path, traceId, isDevelopment);

  if (problem.status >= 500) {
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'unhandled_api_error',
        method: c.req.method,
        path,
        status: problem.status,
        errorCode: problem.errorCode,
        traceId,
        error: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
      }),
    );
  } else {
    console.warn(
      JSON.stringify({
        level: 'warn',
        message: 'domain_api_error',
        method: c.req.method,
        path,
        status: problem.status,
        errorCode: problem.errorCode,
        traceId,
      }),
    );
  }

  return createProblemDetailsResponse(problem);
}
