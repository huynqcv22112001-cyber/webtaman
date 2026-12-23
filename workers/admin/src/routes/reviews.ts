import { desc, eq } from 'drizzle-orm';
import type { Hono } from 'hono';
import {
  createDb,
  DomainError,
  parseReviewImagesJson,
  PRODUCT_REVIEW_STATUSES,
  productReviews,
  products,
  readJsonBody,
  roundRatingAverage,
  sanitizeReviewImagesInput,
  type AdminAppEnv,
  type AdminProductReviewDto,
  type AdminProductReviewListResponse,
  type CreateAdminProductReviewRequest,
  type ProductReviewRow,
  type ProductReviewStatus,
  type ProductRow,
  type ReplyAdminProductReviewRequest,
  type UpdateAdminProductReviewRequest,
} from '@taman/core';
import { requireAdmin } from '../middleware/auth.ts';
import { deleteUploadBestEffort, normalizeOptionalText, normalizeRequiredText } from './products.ts';

const REVIEW_STATUS_SET = new Set<string>(PRODUCT_REVIEW_STATUSES);

function reviewNotFoundError(id: string): DomainError {
  return new DomainError({
    status: 404,
    errorCode: 'REVIEW_NOT_FOUND',
    title: 'Không tìm thấy đánh giá',
    detail: `Không tìm thấy đánh giá với mã '${id}'.`,
  });
}

function parseReviewStatus(raw: unknown, fieldLabel = 'Trạng thái đánh giá'): ProductReviewStatus {
  if (typeof raw !== 'string') {
    throw new DomainError({
      status: 400,
      errorCode: 'INVALID_REVIEW_STATUS',
      title: `${fieldLabel} không hợp lệ`,
      detail: 'Trạng thái phải thuộc Pending, Published hoặc Hidden.',
    });
  }
  const normalized = raw.trim().toLowerCase();
  const matched = PRODUCT_REVIEW_STATUSES.find((s) => s.toLowerCase() === normalized);
  if (!matched || !REVIEW_STATUS_SET.has(matched)) {
    throw new DomainError({
      status: 400,
      errorCode: 'INVALID_REVIEW_STATUS',
      title: `${fieldLabel} không hợp lệ`,
      detail: 'Trạng thái phải thuộc Pending, Published hoặc Hidden.',
    });
  }
  return matched;
}

function parseRating(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw > 5) {
    throw new DomainError({
      status: 400,
      errorCode: 'INVALID_RATING',
      title: 'Số sao không hợp lệ',
      detail: 'Số sao đánh giá phải là số nguyên từ 1 đến 5.',
    });
  }
  return raw;
}

function parseHelpfulCount(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0 || raw > 1_000_000) {
    throw new DomainError({
      status: 400,
      errorCode: 'VALIDATION_ERROR',
      title: 'Số lượt hữu ích không hợp lệ',
      detail: 'Số lượt hữu ích phải là số nguyên không âm.',
    });
  }
  return raw;
}

function parsePositiveInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (!raw || !raw.trim()) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return Math.min(max, parsed);
}

function toAdminReviewDto(
  row: ProductReviewRow,
  productById: ReadonlyMap<string, Pick<ProductRow, 'id' | 'sku' | 'slug' | 'name'>>,
): AdminProductReviewDto {
  const prod = productById.get(row.productId);
  return {
    id: row.id,
    productId: row.productId,
    productSku: prod?.sku ?? '',
    productSlug: prod?.slug ?? '',
    productName: prod?.name ?? '(Sản phẩm đã xóa)',
    orderId: row.orderId ?? null,
    orderCodeSnapshot: row.orderCodeSnapshot ?? null,
    reviewerName: row.reviewerName,
    reviewerPhone: row.reviewerPhone ?? null,
    rating: row.rating,
    variantLabel: row.variantLabel ?? null,
    comment: row.comment,
    images: parseReviewImagesJson(row.imagesJson),
    isVerifiedPurchase: Boolean(row.isVerifiedPurchase),
    helpfulCount: row.helpfulCount,
    status: row.status,
    shopReply: row.shopReply ?? null,
    shopRepliedAtUtc: row.shopRepliedAtUtc ?? null,
    createdAtUtc: row.createdAtUtc,
    updatedAtUtc: row.updatedAtUtc,
  };
}

export function registerAdminReviewRoutes(app: Hono<AdminAppEnv>): void {
  // 1. GET /api/admin/reviews
  app.get('/api/admin/reviews', requireAdmin, async (c) => {
    const productIdFilter = (c.req.query('productId') ?? '').trim();
    const rawStatus = c.req.query('status');
    const statusFilter =
      rawStatus && rawStatus.trim() && rawStatus.trim().toLowerCase() !== 'all'
        ? parseReviewStatus(rawStatus)
        : null;

    const rawRating = c.req.query('rating');
    let ratingFilter: number | null = null;
    if (rawRating && rawRating.trim()) {
      const parsed = Number.parseInt(rawRating.trim(), 10);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
        throw new DomainError({
          status: 400,
          errorCode: 'INVALID_RATING',
          title: 'Bộ lọc số sao không hợp lệ',
          detail: 'Số sao phải từ 1 đến 5.',
        });
      }
      ratingFilter = parsed;
    }

    const searchRaw = c.req.query('search') ?? c.req.query('q') ?? '';
    const keyword = searchRaw.trim().toLowerCase();
    const page = parsePositiveInt(c.req.query('page'), 1, 1, 1000);
    const pageSize = parsePositiveInt(c.req.query('pageSize'), 20, 1, 100);

    const db = createDb(c.env.DB);
    const [allReviews, allProducts] = await Promise.all([
      db.select().from(productReviews).orderBy(desc(productReviews.createdAtUtc)),
      db
        .select({
          id: products.id,
          sku: products.sku,
          slug: products.slug,
          name: products.name,
        })
        .from(products),
    ]);

    const productById = new Map<string, Pick<ProductRow, 'id' | 'sku' | 'slug' | 'name'>>();
    for (const p of allProducts) {
      productById.set(p.id, p);
    }

    // Status counts & published average respect productIdFilter if selected
    const baseScope = productIdFilter
      ? allReviews.filter((r) => r.productId.toLowerCase() === productIdFilter.toLowerCase())
      : allReviews;

    const statusCounts = { all: baseScope.length, pending: 0, published: 0, hidden: 0 };
    let publishedRatingSum = 0;
    for (const r of baseScope) {
      if (r.status === 'Pending') statusCounts.pending += 1;
      else if (r.status === 'Published') {
        statusCounts.published += 1;
        publishedRatingSum += r.rating;
      } else if (r.status === 'Hidden') statusCounts.hidden += 1;
    }

    const filtered = baseScope.filter((r) => {
      if (statusFilter && r.status !== statusFilter) return false;
      if (ratingFilter !== null && r.rating !== ratingFilter) return false;
      if (keyword) {
        const prod = productById.get(r.productId);
        const haystack = [
          r.reviewerName,
          r.comment,
          r.variantLabel ?? '',
          r.orderCodeSnapshot ?? '',
          r.shopReply ?? '',
          prod?.name ?? '',
          prod?.sku ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }
      return true;
    });

    const totalCount = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * pageSize;
    const items = filtered
      .slice(offset, offset + pageSize)
      .map((r) => toAdminReviewDto(r, productById));

    const response: AdminProductReviewListResponse = {
      items,
      totalCount,
      page: safePage,
      pageSize,
      totalPages,
      statusCounts,
      averagePublishedRating: roundRatingAverage(publishedRatingSum, statusCounts.published),
    };

    return c.json(response, 200);
  });

  // 2. POST /api/admin/reviews (Admin creates / imports manual review)
  app.post('/api/admin/reviews', requireAdmin, async (c) => {
    const raw = await readJsonBody<Partial<CreateAdminProductReviewRequest>>(c);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new DomainError({
        status: 400,
        errorCode: 'VALIDATION_ERROR',
        title: 'Dữ liệu không hợp lệ',
        detail: 'Nội dung tạo đánh giá phải là JSON hợp lệ.',
      });
    }

    const productId = normalizeRequiredText(raw.productId, 64, 'Sản phẩm');
    const reviewerName = normalizeRequiredText(raw.reviewerName, 80, 'Tên người đánh giá');
    const reviewerPhone = normalizeOptionalText(raw.reviewerPhone, 32, 'Số điện thoại');
    const rating = parseRating(raw.rating);
    const comment = normalizeOptionalText(raw.comment, 1000, 'Nội dung đánh giá') ?? '';
    const images = sanitizeReviewImagesInput(raw.images);
    const status = raw.status !== undefined ? parseReviewStatus(raw.status) : 'Published';
    const isVerifiedPurchase =
      raw.isVerifiedPurchase !== undefined ? Boolean(raw.isVerifiedPurchase) : true;
    const helpfulCount =
      raw.helpfulCount !== undefined ? parseHelpfulCount(raw.helpfulCount) : 0;
    const shopReply = normalizeOptionalText(raw.shopReply, 1000, 'Phản hồi của shop');

    const db = createDb(c.env.DB);
    const [product] = await db
      .select({
        id: products.id,
        sku: products.sku,
        slug: products.slug,
        name: products.name,
      })
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (!product) {
      throw new DomainError({
        status: 404,
        errorCode: 'PRODUCT_NOT_FOUND',
        title: 'Không tìm thấy sản phẩm',
        detail: `Không tìm thấy sản phẩm với mã '${productId}'.`,
      });
    }

    const variantLabel =
      normalizeOptionalText(raw.variantLabel, 120, 'Phân loại hàng') ?? product.name;

    const nowUtc = new Date().toISOString();
    let createdAtUtc = nowUtc;
    if (typeof raw.createdAtUtc === 'string' && raw.createdAtUtc.trim()) {
      const parsedDate = Date.parse(raw.createdAtUtc.trim());
      if (Number.isNaN(parsedDate)) {
        throw new DomainError({
          status: 400,
          errorCode: 'VALIDATION_ERROR',
          title: 'Ngày đánh giá không hợp lệ',
          detail: 'Ngày đánh giá phải đúng định dạng ISO-8601.',
        });
      }
      createdAtUtc = new Date(parsedDate).toISOString();
    }

    const row: ProductReviewRow = {
      id: crypto.randomUUID(),
      productId: product.id,
      orderId: null,
      orderCodeSnapshot: null,
      reviewerName,
      reviewerPhone,
      rating,
      variantLabel,
      comment,
      imagesJson: JSON.stringify(images),
      isVerifiedPurchase,
      helpfulCount,
      status,
      shopReply,
      shopRepliedAtUtc: shopReply ? nowUtc : null,
      createdAtUtc,
      updatedAtUtc: nowUtc,
    };

    await db.insert(productReviews).values(row);

    const productById = new Map([[product.id, product]]);
    c.header('Location', `/api/admin/reviews/${row.id}`);
    return c.json(toAdminReviewDto(row, productById), 201);
  });

  // 3. PATCH /api/admin/reviews/:id
  app.patch('/api/admin/reviews/:id', requireAdmin, async (c) => {
    const id = (c.req.param('id') ?? '').trim();
    const raw = await readJsonBody<Partial<UpdateAdminProductReviewRequest>>(c);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new DomainError({
        status: 400,
        errorCode: 'VALIDATION_ERROR',
        title: 'Dữ liệu cập nhật không hợp lệ',
        detail: 'Nội dung cập nhật phải là JSON hợp lệ.',
      });
    }

    const db = createDb(c.env.DB);
    const [existing] = await db
      .select()
      .from(productReviews)
      .where(eq(productReviews.id, id))
      .limit(1);

    if (!existing) {
      throw reviewNotFoundError(id);
    }

    const nextStatus =
      raw.status !== undefined ? parseReviewStatus(raw.status) : existing.status;
    const nextReviewerName =
      raw.reviewerName !== undefined
        ? normalizeRequiredText(raw.reviewerName, 80, 'Tên người đánh giá')
        : existing.reviewerName;
    const nextRating = raw.rating !== undefined ? parseRating(raw.rating) : existing.rating;
    const nextVariantLabel =
      raw.variantLabel !== undefined
        ? normalizeOptionalText(raw.variantLabel, 120, 'Phân loại hàng')
        : existing.variantLabel;
    const nextComment =
      raw.comment !== undefined
        ? (normalizeOptionalText(raw.comment, 1000, 'Nội dung đánh giá') ?? '')
        : existing.comment;
    const nextImagesJson =
      raw.images !== undefined
        ? JSON.stringify(sanitizeReviewImagesInput(raw.images))
        : existing.imagesJson;
    const nextVerified =
      raw.isVerifiedPurchase !== undefined
        ? Boolean(raw.isVerifiedPurchase)
        : Boolean(existing.isVerifiedPurchase);
    const nextHelpfulCount =
      raw.helpfulCount !== undefined
        ? parseHelpfulCount(raw.helpfulCount)
        : existing.helpfulCount;

    const nowUtc = new Date().toISOString();
    let nextShopReply = existing.shopReply;
    let nextShopRepliedAtUtc = existing.shopRepliedAtUtc;
    if (raw.shopReply !== undefined) {
      nextShopReply = normalizeOptionalText(raw.shopReply, 1000, 'Phản hồi của shop');
      nextShopRepliedAtUtc = nextShopReply ? nowUtc : null;
    }

    await db
      .update(productReviews)
      .set({
        status: nextStatus,
        reviewerName: nextReviewerName,
        rating: nextRating,
        variantLabel: nextVariantLabel,
        comment: nextComment,
        imagesJson: nextImagesJson,
        isVerifiedPurchase: nextVerified,
        helpfulCount: nextHelpfulCount,
        shopReply: nextShopReply,
        shopRepliedAtUtc: nextShopRepliedAtUtc,
        updatedAtUtc: nowUtc,
      })
      .where(eq(productReviews.id, existing.id));

    const updatedRow: ProductReviewRow = {
      ...existing,
      status: nextStatus,
      reviewerName: nextReviewerName,
      rating: nextRating,
      variantLabel: nextVariantLabel,
      comment: nextComment,
      imagesJson: nextImagesJson,
      isVerifiedPurchase: nextVerified,
      helpfulCount: nextHelpfulCount,
      shopReply: nextShopReply,
      shopRepliedAtUtc: nextShopRepliedAtUtc,
      updatedAtUtc: nowUtc,
    };

    const [prod] = await db
      .select({ id: products.id, sku: products.sku, slug: products.slug, name: products.name })
      .from(products)
      .where(eq(products.id, existing.productId))
      .limit(1);

    const productById = new Map(prod ? [[prod.id, prod]] : []);
    return c.json(toAdminReviewDto(updatedRow, productById), 200);
  });

  // 4. PUT /api/admin/reviews/:id/reply
  app.put('/api/admin/reviews/:id/reply', requireAdmin, async (c) => {
    const id = (c.req.param('id') ?? '').trim();
    const raw = await readJsonBody<Partial<ReplyAdminProductReviewRequest>>(c);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new DomainError({
        status: 400,
        errorCode: 'VALIDATION_ERROR',
        title: 'Dữ liệu phản hồi không hợp lệ',
        detail: 'Nội dung phản hồi phải là JSON hợp lệ.',
      });
    }

    const db = createDb(c.env.DB);
    const [existing] = await db
      .select()
      .from(productReviews)
      .where(eq(productReviews.id, id))
      .limit(1);

    if (!existing) {
      throw reviewNotFoundError(id);
    }

    const shopReply = normalizeOptionalText(raw.shopReply, 1000, 'Phản hồi của shop');
    const nowUtc = new Date().toISOString();
    const shopRepliedAtUtc = shopReply ? nowUtc : null;

    await db
      .update(productReviews)
      .set({
        shopReply,
        shopRepliedAtUtc,
        updatedAtUtc: nowUtc,
      })
      .where(eq(productReviews.id, existing.id));

    const updatedRow: ProductReviewRow = {
      ...existing,
      shopReply,
      shopRepliedAtUtc,
      updatedAtUtc: nowUtc,
    };

    const [prod] = await db
      .select({ id: products.id, sku: products.sku, slug: products.slug, name: products.name })
      .from(products)
      .where(eq(products.id, existing.productId))
      .limit(1);

    const productById = new Map(prod ? [[prod.id, prod]] : []);
    return c.json(toAdminReviewDto(updatedRow, productById), 200);
  });

  // 5. DELETE /api/admin/reviews/:id
  app.delete('/api/admin/reviews/:id', requireAdmin, async (c) => {
    const id = (c.req.param('id') ?? '').trim();
    const db = createDb(c.env.DB);
    const [existing] = await db
      .select()
      .from(productReviews)
      .where(eq(productReviews.id, id))
      .limit(1);

    if (!existing) {
      throw reviewNotFoundError(id);
    }

    await db.delete(productReviews).where(eq(productReviews.id, existing.id));

    for (const imgUrl of parseReviewImagesJson(existing.imagesJson)) {
      await deleteUploadBestEffort(c, imgUrl);
    }

    return c.body(null, 204);
  });
}
