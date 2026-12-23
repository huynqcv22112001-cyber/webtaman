import {
  isMetaCapiEnabled,
  sendMetaEvent,
  type MetaCapiConfig,
  type StoreWorkerEnv,
} from '@taman/core';
import { parseStoreRuntimeConfig } from '../config.ts';

const LEASE_DURATION_MS = 2 * 60 * 1000;
const EXPIRY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const BATCH_LIMIT = 20;

interface PendingMetaOrderRow {
  id: string;
  public_order_code: string;
  meta_purchase_payload: string | null;
  meta_next_attempt_utc: string | null;
  created_at_utc: string;
}

export interface PurchaseDispatchSummary {
  scanned: number;
  claimed: number;
  sent: number;
  expired: number;
  failed: number;
}

export async function dispatchImmediateMetaPurchase(
  db: D1Database,
  orderId: string,
  publicOrderCode: string,
  payloadJson: string,
  metaConfig: MetaCapiConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  if (!isMetaCapiEnabled(metaConfig)) {
    return false;
  }

  try {
    const now = new Date();
    const nowIso = now.toISOString();
    const leaseUntilIso = new Date(now.getTime() + LEASE_DURATION_MS).toISOString();

    const leaseResult = await db
      .prepare(
        `UPDATE orders
         SET meta_next_attempt_utc = ?
         WHERE id = ? AND meta_next_attempt_utc IS NOT NULL AND meta_next_attempt_utc <= ?`,
      )
      .bind(leaseUntilIso, orderId, nowIso)
      .run();

    if ((leaseResult.meta?.changes ?? 0) === 0) {
      return false;
    }

    const ok = await sendMetaEvent(payloadJson, metaConfig, fetchImpl);
    if (!ok) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          message: 'meta_purchase_immediate_delivery_pending',
          orderId,
          publicOrderCode,
        }),
      );
      return false;
    }

    await db
      .prepare(
        'UPDATE orders SET meta_purchase_payload = NULL, meta_next_attempt_utc = NULL WHERE id = ?',
      )
      .bind(orderId)
      .run();

    console.log(
      JSON.stringify({
        level: 'info',
        message: 'meta_purchase_delivered',
        mode: 'immediate',
        orderId,
        publicOrderCode,
      }),
    );
    return true;
  } catch (error) {
    console.warn(
      JSON.stringify({
        level: 'warn',
        message: 'meta_purchase_immediate_delivery_error',
        orderId,
        publicOrderCode,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return false;
  }
}

export async function dispatchPendingMetaPurchases(
  env: StoreWorkerEnv,
  options?: { fetchImpl?: typeof fetch; now?: Date },
): Promise<PurchaseDispatchSummary> {
  const summary: PurchaseDispatchSummary = {
    scanned: 0,
    claimed: 0,
    sent: 0,
    expired: 0,
    failed: 0,
  };

  const config = parseStoreRuntimeConfig(env);
  if (!isMetaCapiEnabled(config.meta)) {
    return summary;
  }

  const fetchImpl = options?.fetchImpl ?? fetch;
  const now = options?.now ?? new Date();
  const nowIso = now.toISOString();
  const leaseUntilIso = new Date(now.getTime() + LEASE_DURATION_MS).toISOString();
  const expiryCutoffMs = now.getTime() - EXPIRY_WINDOW_MS;

  const queryResult = await env.DB.prepare(
    `SELECT id, public_order_code, meta_purchase_payload, meta_next_attempt_utc, created_at_utc
     FROM orders
     WHERE meta_next_attempt_utc IS NOT NULL AND meta_next_attempt_utc <= ?
     ORDER BY meta_next_attempt_utc ASC
     LIMIT ?`,
  )
    .bind(nowIso, BATCH_LIMIT)
    .all<PendingMetaOrderRow>();

  const pendingOrders = queryResult.results ?? [];
  summary.scanned = pendingOrders.length;

  for (const order of pendingOrders) {
    // Claim atomically before network I/O so concurrent workers never double-send.
    const leaseResult = await env.DB.prepare(
      `UPDATE orders
       SET meta_next_attempt_utc = ?
       WHERE id = ? AND meta_next_attempt_utc IS NOT NULL AND meta_next_attempt_utc <= ?`,
    )
      .bind(leaseUntilIso, order.id, nowIso)
      .run();

    if ((leaseResult.meta?.changes ?? 0) === 0) {
      continue;
    }
    summary.claimed += 1;

    const createdMs = Date.parse(order.created_at_utc);
    const isExpired = Number.isFinite(createdMs) && createdMs < expiryCutoffMs;

    if (!order.meta_purchase_payload || isExpired) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          message: 'meta_purchase_expired',
          orderId: order.id,
          publicOrderCode: order.public_order_code,
        }),
      );
      await env.DB.prepare(
        'UPDATE orders SET meta_purchase_payload = NULL, meta_next_attempt_utc = NULL WHERE id = ?',
      )
        .bind(order.id)
        .run();
      summary.expired += 1;
      continue;
    }

    const delivered = await sendMetaEvent(order.meta_purchase_payload, config.meta, fetchImpl);
    if (!delivered) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          message: 'meta_purchase_delivery_pending',
          orderId: order.id,
          publicOrderCode: order.public_order_code,
        }),
      );
      summary.failed += 1;
      continue;
    }

    await env.DB.prepare(
      'UPDATE orders SET meta_purchase_payload = NULL, meta_next_attempt_utc = NULL WHERE id = ?',
    )
      .bind(order.id)
      .run();

    console.log(
      JSON.stringify({
        level: 'info',
        message: 'meta_purchase_delivered',
        mode: 'scheduled',
        orderId: order.id,
        publicOrderCode: order.public_order_code,
      }),
    );
    summary.sent += 1;
  }

  return summary;
}
