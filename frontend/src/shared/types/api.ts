export type { HealthCheckResponse } from '@taman/core/contracts';

/**
 * RFC 7807 Problem Details response returned by Storefront API on 4xx/5xx errors.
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
