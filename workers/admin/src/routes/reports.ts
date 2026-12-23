import type { Hono } from 'hono';
import {
  DomainError,
  type AdminAppEnv,
  type AdminReportsOverviewDto,
  type AdminTopSkuReportItemDto,
} from '@taman/core';
import { requireAdmin } from '../middleware/auth.ts';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

interface ReportsOrderSummaryRow {
  total_orders: number | null;
  completed_orders: number | null;
  cancelled_orders: number | null;
  gross_revenue_vnd: number | null;
  cod_orders_count: number | null;
  viet_qr_orders_count: number | null;
}

interface ReportsTopSkuRow {
  sku: string;
  product_name: string | null;
  quantity_sold: number | null;
  revenue_vnd: number | null;
}

function parseOptionalIsoDate(raw: string | undefined, paramName: string): Date | null {
  if (raw === undefined || raw.trim() === '') {
    return null;
  }
  const parsed = new Date(raw.trim());
  if (Number.isNaN(parsed.getTime())) {
    throw new DomainError({
      status: 400,
      errorCode: 'INVALID_DATE_RANGE',
      title: 'Khoảng thời gian báo cáo không hợp lệ',
      detail: `Tham số ${paramName} phải là chuỗi ngày giờ ISO-8601 hợp lệ.`,
    });
  }
  return parsed;
}

export function registerReportsRoutes(app: Hono<AdminAppEnv>): void {
  app.get('/api/admin/reports/overview', requireAdmin, async (c) => {
    const parsedTo = parseOptionalIsoDate(c.req.query('toUtc'), 'toUtc');
    const parsedFrom = parseOptionalIsoDate(c.req.query('fromUtc'), 'fromUtc');

    const effectiveToDate = parsedTo ?? new Date();
    const effectiveFromDate = parsedFrom ?? new Date(effectiveToDate.getTime() - THIRTY_DAYS_MS);

    if (effectiveFromDate.getTime() > effectiveToDate.getTime()) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_DATE_RANGE',
        title: 'Khoảng thời gian báo cáo không hợp lệ',
        detail: 'Ngày bắt đầu (fromUtc) phải nhỏ hơn hoặc bằng ngày kết thúc (toUtc).',
      });
    }

    const effectiveFromUtc = effectiveFromDate.toISOString();
    const effectiveToUtc = effectiveToDate.toISOString();

    const [orderSummary, topSkuResult] = await Promise.all([
      c.env.DB.prepare(
        `SELECT
          COUNT(*) AS total_orders,
          COALESCE(SUM(CASE WHEN operational_status = 'Completed' THEN 1 ELSE 0 END), 0) AS completed_orders,
          COALESCE(SUM(CASE WHEN operational_status = 'Cancelled' THEN 1 ELSE 0 END), 0) AS cancelled_orders,
          COALESCE(SUM(CASE WHEN operational_status <> 'Cancelled' THEN total_vnd ELSE 0 END), 0) AS gross_revenue_vnd,
          COALESCE(SUM(CASE WHEN payment_method = 'Cod' THEN 1 ELSE 0 END), 0) AS cod_orders_count,
          COALESCE(SUM(CASE WHEN payment_method = 'VietQr' THEN 1 ELSE 0 END), 0) AS viet_qr_orders_count
        FROM orders
        WHERE created_at_utc >= ? AND created_at_utc <= ?`,
      )
        .bind(effectiveFromUtc, effectiveToUtc)
        .first<ReportsOrderSummaryRow>(),
      c.env.DB.prepare(
        `SELECT
          oi.product_sku AS sku,
          MAX(oi.product_name_snapshot) AS product_name,
          COALESCE(SUM(oi.quantity), 0) AS quantity_sold,
          COALESCE(SUM(oi.line_total_vnd), 0) AS revenue_vnd
        FROM order_items oi
        INNER JOIN orders o ON o.id = oi.order_id
        WHERE oi.line_type = 'Purchase'
          AND o.operational_status <> 'Cancelled'
          AND o.created_at_utc >= ?
          AND o.created_at_utc <= ?
        GROUP BY oi.product_sku
        ORDER BY revenue_vnd DESC, quantity_sold DESC
        LIMIT 10`,
      )
        .bind(effectiveFromUtc, effectiveToUtc)
        .all<ReportsTopSkuRow>(),
    ]);

    const topSkus: AdminTopSkuReportItemDto[] = (topSkuResult.results ?? []).map((row) => ({
      sku: row.sku,
      productName: row.product_name ?? row.sku,
      quantitySold: Number(row.quantity_sold ?? 0),
      revenueVnd: Number(row.revenue_vnd ?? 0),
    }));

    const dto: AdminReportsOverviewDto = {
      fromUtc: effectiveFromUtc,
      toUtc: effectiveToUtc,
      totalOrders: Number(orderSummary?.total_orders ?? 0),
      completedOrders: Number(orderSummary?.completed_orders ?? 0),
      cancelledOrders: Number(orderSummary?.cancelled_orders ?? 0),
      grossRevenueVnd: Number(orderSummary?.gross_revenue_vnd ?? 0),
      codOrdersCount: Number(orderSummary?.cod_orders_count ?? 0),
      vietQrOrdersCount: Number(orderSummary?.viet_qr_orders_count ?? 0),
      topSkus,
    };

    return c.json(dto, 200);
  });
}
