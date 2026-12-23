import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  DomainError,
  buildProblemFromError,
  handleApiError,
  parseWithSchema,
} from '../../src/http/index.ts';

describe('problemDetails & validation', () => {
  it('formats DomainError as RFC 7807 ProblemDetails with extensions', () => {
    const err = new DomainError({
      status: 409,
      errorCode: 'ORDER_TOTAL_CHANGED',
      title: 'Tổng tiền đơn hàng đã thay đổi',
      detail: 'Vui lòng kiểm tra lại tổng tiền mới.',
      extensions: { expectedTotalVnd: 189000 },
    });

    const problem = buildProblemFromError(err, '/api/orders', 'trace-123');
    expect(problem).toMatchObject({
      status: 409,
      errorCode: 'ORDER_TOTAL_CHANGED',
      type: 'https://taman.vn/errors/order-total-changed',
      instance: '/api/orders',
      traceId: 'trace-123',
      expectedTotalVnd: 189000,
    });
  });

  it('returns application/problem+json from Hono error handler', async () => {
    const app = new Hono();
    app.onError(handleApiError);
    app.post('/test', () => {
      parseWithSchema(z.object({ sku: z.string().min(1) }), { sku: '' });
      return new Response('ok');
    });

    const res = await app.request('/test', { method: 'POST' });
    expect(res.status).toBe(400);
    expect(res.headers.get('content-type')).toContain('application/problem+json');
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.errorCode).toBe('VALIDATION_ERROR');
    expect(body.errors).toBeDefined();
  });
});
