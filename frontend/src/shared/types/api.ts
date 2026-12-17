/**
 * RFC 7807 Problem Details response returned by Store.Api on 4xx/5xx errors.
 */
export interface ProblemDetailsResponse {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  errorCode?: string;
  traceId?: string;
  errors?: Record<string, string[]>;
  [key: string]: unknown;
}

/**
 * Response from GET /api/health/live and GET /api/health/ready.
 */
export interface HealthCheckResponse {
  status: string;
  database?: string;
  utcNow: string;
}
