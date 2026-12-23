import { drizzle } from 'drizzle-orm/d1';
import { DomainError } from '../http/problemDetails.ts';
import { schema } from './schema.ts';

/**
 * Cloudflare D1 hard limit: maximum 100 bound parameters per individual SQL query.
 */
export const D1_MAX_BOUND_PARAMETERS = 100;

/**
 * Creates a Drizzle ORM client bound to a Cloudflare D1Database with full schema typing.
 */
export function createDb(d1: D1Database) {
  return drizzle(d1, { schema });
}

export type StoreDb = ReturnType<typeof createDb>;

/**
 * Extracts all error messages across an Error and its `.cause` chain (Drizzle wraps D1/SQLite errors).
 */
export function getSqliteErrorMessage(err: unknown): string {
  const parts: string[] = [];
  const seen = new Set<unknown>();
  let current: unknown = err;

  while (current !== undefined && current !== null && !seen.has(current)) {
    seen.add(current);
    if (current instanceof Error) {
      if (current.message) {
        parts.push(current.message);
      }
      current = (current as Error & { cause?: unknown }).cause;
    } else if (typeof current === 'object' && 'message' in current) {
      const msg = (current as { message?: unknown }).message;
      if (typeof msg === 'string' && msg) {
        parts.push(msg);
      }
      current = 'cause' in current ? (current as { cause?: unknown }).cause : undefined;
    } else {
      parts.push(String(current));
      break;
    }
  }

  return parts.join(' | ');
}

/**
 * Checks whether an error originated from a SQLite/D1 constraint violation
 * (UNIQUE, CHECK, FOREIGN KEY, NOT NULL, PRIMARY KEY).
 */
export function isSqliteConstraintError(err: unknown, constraintHint?: string): boolean {
  const msg = getSqliteErrorMessage(err);
  if (!msg) {
    return false;
  }

  const lower = msg.toLowerCase();
  const isConstraint =
    lower.includes('sqlite_constraint') ||
    lower.includes('constraint failed') ||
    lower.includes('unique constraint') ||
    lower.includes('check constraint') ||
    lower.includes('foreign key constraint') ||
    lower.includes('not null constraint');

  if (!isConstraint) {
    return false;
  }

  if (!constraintHint) {
    return true;
  }

  return lower.includes(constraintHint.toLowerCase());
}

export function isSqliteUniqueConstraintError(err: unknown, columnOrIndexHint?: string): boolean {
  const msg = getSqliteErrorMessage(err).toLowerCase();
  if (
    !msg.includes('sqlite_constraint_unique') &&
    !msg.includes('sqlite_constraint_primarykey') &&
    !msg.includes('unique constraint failed')
  ) {
    return false;
  }
  return columnOrIndexHint ? msg.includes(columnOrIndexHint.toLowerCase()) : true;
}

export function isSqliteCheckConstraintError(err: unknown, constraintHint?: string): boolean {
  const msg = getSqliteErrorMessage(err).toLowerCase();
  if (!msg.includes('sqlite_constraint_check') && !msg.includes('check constraint failed')) {
    return false;
  }
  return constraintHint ? msg.includes(constraintHint.toLowerCase()) : true;
}

export function isSqliteForeignKeyConstraintError(err: unknown): boolean {
  const msg = getSqliteErrorMessage(err).toLowerCase();
  return (
    msg.includes('sqlite_constraint_foreignkey') || msg.includes('foreign key constraint failed')
  );
}

/**
 * Splits a list of statements (or any items) into chunks of at most `maxPerBatch`.
 */
export function chunkStatements<T>(statements: readonly T[], maxPerBatch = 50): T[][] {
  if (maxPerBatch < 1) {
    throw new RangeError('maxPerBatch must be at least 1.');
  }
  const chunks: T[][] = [];
  for (let i = 0; i < statements.length; i += maxPerBatch) {
    chunks.push(statements.slice(i, i + maxPerBatch));
  }
  return chunks;
}

/**
 * Alias for `chunkStatements` matching migration guide terminology.
 */
export const chunkBatch = chunkStatements;

/**
 * Splits rows for a bulk SQL statement so total bound parameters stay within D1's 100-param limit.
 */
export function chunkItemsForD1<T>(
  items: readonly T[],
  paramsPerItem: number,
  maxParams = D1_MAX_BOUND_PARAMETERS,
): T[][] {
  if (paramsPerItem < 1) {
    throw new RangeError('paramsPerItem must be at least 1.');
  }
  const maxItemsPerQuery = Math.max(1, Math.floor(maxParams / paramsPerItem));
  return chunkStatements(items, maxItemsPerQuery);
}

/**
 * Executes an array of D1PreparedStatements inside a SINGLE atomic SQLite transaction via `d1.batch()`.
 * If any statement fails (e.g. CHECK or UNIQUE constraint), D1 rolls back the entire batch.
 */
export async function executeAtomicBatch(
  d1: D1Database,
  statements: readonly D1PreparedStatement[],
): Promise<D1Result[]> {
  if (statements.length === 0) {
    return [];
  }
  return d1.batch([...statements]);
}

/**
 * Builds an atomic stock deduction statement that relies on the table-level
 * `CHECK (stock_quantity >= 0)` constraint (`ck_products_stock_quantity_non_negative`).
 *
 * IMPORTANT: Using `SET stock_quantity = stock_quantity - ? WHERE id = ?` (instead of filtering
 * `AND stock_quantity >= ?`) causes SQLite to raise a CHECK constraint error whenever stock would
 * go negative, which forces `d1.batch([...])` to ABORT and ROLL BACK the entire transaction
 * (including any order/item/movement inserts in the same batch).
 */
export function buildAtomicStockDeductionStatement(
  d1: D1Database,
  productId: string,
  quantity: number,
  updatedAtUtc: string,
): D1PreparedStatement {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new RangeError('Stock deduction quantity must be a positive integer.');
  }
  return d1
    .prepare(
      'UPDATE products SET stock_quantity = stock_quantity - ?, updated_at_utc = ? WHERE id = ?',
    )
    .bind(quantity, updatedAtUtc, productId);
}

/**
 * Verifies that every specified statement index in a D1 batch modified at least one row.
 */
export function assertBatchChanges(
  results: readonly D1Result[],
  requiredModifiedIndices: readonly number[],
  createError: (statementIndex: number) => Error,
): void {
  for (const idx of requiredModifiedIndices) {
    const changes = results[idx]?.meta?.changes ?? 0;
    if (changes < 1) {
      throw createError(idx);
    }
  }
}

/**
 * Runs an atomic stock-affecting D1 batch transaction and maps `CHECK (stock_quantity >= 0)`
 * violations (or zero-row stock updates) to a standardized `409 INSUFFICIENT_STOCK` DomainError.
 */
export async function executeAtomicStockBatch(
  d1: D1Database,
  statements: readonly D1PreparedStatement[],
  options?: {
    stockUpdateIndices?: readonly number[];
    insufficientStockDetail?: string;
  },
): Promise<D1Result[]> {
  const detail =
    options?.insufficientStockDetail ??
    'Một hoặc nhiều sản phẩm trong đơn không đủ tồn kho để hoàn tất.';

  try {
    const results = await executeAtomicBatch(d1, statements);
    if (options?.stockUpdateIndices && options.stockUpdateIndices.length > 0) {
      assertBatchChanges(results, options.stockUpdateIndices, () =>
        new DomainError({
          errorCode: 'INSUFFICIENT_STOCK',
          title: 'Không đủ tồn kho',
          detail,
          status: 409,
        }),
      );
    }
    return results;
  } catch (err) {
    if (
      isSqliteCheckConstraintError(err, 'stock_quantity') ||
      isSqliteCheckConstraintError(err, 'ck_products_stock_quantity_non_negative')
    ) {
      throw new DomainError({
        errorCode: 'INSUFFICIENT_STOCK',
        title: 'Không đủ tồn kho',
        detail,
        status: 409,
      });
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Minimal SqlExecutor abstraction for runtime-neutral SQL execution (D1 + better-sqlite3)
// ---------------------------------------------------------------------------

export interface SqlStatement {
  sql: string;
  params?: readonly unknown[];
}

export interface SqlRunResult {
  changes: number;
}

export interface SqlExecutor {
  all<TRow extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: readonly unknown[],
  ): Promise<TRow[]>;
  first<TRow extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: readonly unknown[],
  ): Promise<TRow | null>;
  run(sql: string, params?: readonly unknown[]): Promise<SqlRunResult>;
  batch(statements: readonly SqlStatement[]): Promise<SqlRunResult[]>;
}

/**
 * Structural subset of `better-sqlite3` Database so `@taman/core` never imports native Node
 * addons at runtime (keeping Workers bundles 100% clean).
 */
export interface BetterSqlite3StatementLike {
  all(...params: unknown[]): unknown[];
  get(...params: unknown[]): unknown;
  run(...params: unknown[]): { changes: number | bigint };
}

export interface BetterSqlite3Like {
  prepare(sql: string): BetterSqlite3StatementLike;
  transaction<TArgs extends unknown[], TResult>(
    fn: (...args: TArgs) => TResult,
  ): (...args: TArgs) => TResult;
}

export type SupportedSqlDatabase = D1Database | BetterSqlite3Like | SqlExecutor;

export function createD1SqlExecutor(d1: D1Database): SqlExecutor {
  return {
    async all<TRow extends Record<string, unknown> = Record<string, unknown>>(
      sqlQuery: string,
      params: readonly unknown[] = [],
    ): Promise<TRow[]> {
      const stmt = d1.prepare(sqlQuery);
      const bound = params.length > 0 ? stmt.bind(...params) : stmt;
      const result = await bound.all<TRow>();
      return result.results ?? [];
    },
    async first<TRow extends Record<string, unknown> = Record<string, unknown>>(
      sqlQuery: string,
      params: readonly unknown[] = [],
    ): Promise<TRow | null> {
      const stmt = d1.prepare(sqlQuery);
      const bound = params.length > 0 ? stmt.bind(...params) : stmt;
      const row = await bound.first<TRow>();
      return row ?? null;
    },
    async run(sqlQuery: string, params: readonly unknown[] = []): Promise<SqlRunResult> {
      const stmt = d1.prepare(sqlQuery);
      const bound = params.length > 0 ? stmt.bind(...params) : stmt;
      const result = await bound.run();
      return { changes: result.meta?.changes ?? 0 };
    },
    async batch(statements: readonly SqlStatement[]): Promise<SqlRunResult[]> {
      if (statements.length === 0) {
        return [];
      }
      const prepared = statements.map(({ sql: sqlQuery, params = [] }) => {
        const stmt = d1.prepare(sqlQuery);
        return params.length > 0 ? stmt.bind(...params) : stmt;
      });
      const results = await d1.batch(prepared);
      return results.map((res) => ({ changes: res.meta?.changes ?? 0 }));
    },
  };
}

export function createBetterSqlite3Executor(sqlite: BetterSqlite3Like): SqlExecutor {
  return {
    async all<TRow extends Record<string, unknown> = Record<string, unknown>>(
      sqlQuery: string,
      params: readonly unknown[] = [],
    ): Promise<TRow[]> {
      const stmt = sqlite.prepare(sqlQuery);
      return stmt.all(...params) as TRow[];
    },
    async first<TRow extends Record<string, unknown> = Record<string, unknown>>(
      sqlQuery: string,
      params: readonly unknown[] = [],
    ): Promise<TRow | null> {
      const stmt = sqlite.prepare(sqlQuery);
      const row = stmt.get(...params) as TRow | undefined;
      return row ?? null;
    },
    async run(sqlQuery: string, params: readonly unknown[] = []): Promise<SqlRunResult> {
      const stmt = sqlite.prepare(sqlQuery);
      const info = stmt.run(...params);
      return { changes: Number(info.changes) };
    },
    async batch(statements: readonly SqlStatement[]): Promise<SqlRunResult[]> {
      if (statements.length === 0) {
        return [];
      }
      const runBatch = sqlite.transaction((stmts: readonly SqlStatement[]) =>
        stmts.map(({ sql: sqlQuery, params = [] }) => {
          const info = sqlite.prepare(sqlQuery).run(...params);
          return { changes: Number(info.changes) };
        }),
      );
      return runBatch(statements);
    },
  };
}

function isSqlExecutor(value: SupportedSqlDatabase): value is SqlExecutor {
  return (
    typeof value === 'object' &&
    value !== null &&
    'all' in value &&
    'first' in value &&
    'run' in value &&
    'batch' in value &&
    typeof value.all === 'function' &&
    typeof value.first === 'function' &&
    typeof value.run === 'function' &&
    typeof value.batch === 'function'
  );
}

function isBetterSqlite3(value: SupportedSqlDatabase): value is BetterSqlite3Like {
  return (
    typeof value === 'object' &&
    value !== null &&
    'transaction' in value &&
    typeof value.transaction === 'function' &&
    'prepare' in value &&
    typeof value.prepare === 'function'
  );
}

export function toSqlExecutor(db: SupportedSqlDatabase): SqlExecutor {
  if (isSqlExecutor(db)) {
    return db;
  }
  if (isBetterSqlite3(db)) {
    return createBetterSqlite3Executor(db);
  }
  return createD1SqlExecutor(db);
}
