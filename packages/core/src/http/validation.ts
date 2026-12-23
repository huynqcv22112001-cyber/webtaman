import type { Context } from 'hono';
import type { ZodType, ZodTypeDef } from 'zod';
import { DomainError } from './problemDetails.ts';

export function formatZodErrors(
  issues: Array<{ path: (string | number)[]; message: string }>,
): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : 'body';
    if (!map[key]) {
      map[key] = [];
    }
    map[key].push(issue.message);
  }
  return map;
}

export function parseWithSchema<TOut, TDef extends ZodTypeDef = ZodTypeDef, TIn = TOut>(
  schema: ZodType<TOut, TDef, TIn>,
  data: unknown,
  errorCode = 'VALIDATION_ERROR',
  title = 'Dữ liệu yêu cầu chưa hợp lệ',
): TOut {
  const result = schema.safeParse(data);
  if (result.success) {
    return result.data;
  }

  const errors = formatZodErrors(result.error.issues);
  const firstMessage =
    result.error.issues[0]?.message ?? 'Vui lòng kiểm tra lại các trường bắt buộc.';

  throw new DomainError({
    status: 400,
    errorCode,
    title,
    detail: firstMessage,
    extensions: { errors },
  });
}

export async function readJsonBody<T = unknown>(c: Context): Promise<T> {
  try {
    return (await c.req.json()) as T;
  } catch {
    throw new DomainError({
      status: 400,
      errorCode: 'INVALID_REQUEST',
      title: 'Dữ liệu yêu cầu không hợp lệ',
      detail: 'Nội dung yêu cầu phải là JSON hợp lệ.',
    });
  }
}

export async function parseJsonBody<TOut, TDef extends ZodTypeDef = ZodTypeDef, TIn = TOut>(
  c: Context,
  schema: ZodType<TOut, TDef, TIn>,
  errorCode = 'VALIDATION_ERROR',
  title = 'Dữ liệu yêu cầu chưa hợp lệ',
): Promise<TOut> {
  const raw = await readJsonBody(c);
  return parseWithSchema(schema, raw, errorCode, title);
}
