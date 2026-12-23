import { and, desc, eq, sql } from 'drizzle-orm';
import type { Hono } from 'hono';
import {
  buildProductReviewSummary,
  createDb,
  DomainError,
  isSqliteUniqueConstraintError,
  KvMediaStorage,
  NON_SOLD_ORDER_STATUSES,
  normalizeVietnamesePhone,
  orderItems,
  orders,
  parseReviewImagesJson,
  productReviews,
  products,
  readJsonBody,
  REVIEW_PUBLIC_UPLOAD_MAX_BYTES,
  sanitizeReviewImagesInput,
  validateAndSanitizeUpload,
  type CreateProductReviewRequest,
  type CreateProductReviewResponse,
  type MarkReviewHelpfulResponse,
  type ProductReviewDto,
  type ProductReviewListResponse,
  type ProductReviewRow,
  type PublicReviewUploadResponse,
  type StoreAppEnv,
} from '@taman/core';

function isUploadedFile(value: unknown): value is File {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as File).arrayBuffer === 'function' &&
    typeof (value as File).size === 'number'
  );
}

function parsePositiveIntQuery(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (!raw || !raw.trim()) {
    return fallback;
  }
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < min) {
    return fallback;
  }
  return Math.min(max, parsed);
}

function parseBoolQuery(raw: string | undefined): boolean {
  if (!raw) return false;
  const normalized = raw.trim().toLowerCase();
  return normalized === 'true' || normalized === '1';
}

function toPublicReviewDto(row: ProductReviewRow): ProductReviewDto {
  return {
    id: row.id,
    productId: row.productId,
    reviewerName: row.reviewerName,
    rating: row.rating,
    variantLabel: row.variantLabel ?? null,
    comment: row.comment,
    images: parseReviewImagesJson(row.imagesJson),
    isVerifiedPurchase: Boolean(row.isVerifiedPurchase),
    helpfulCount: row.helpfulCount,
    shopReply: row.shopReply ?? null,
    shopRepliedAtUtc: row.shopRepliedAtUtc ?? null,
    createdAtUtc: row.createdAtUtc,
  };
}

export function registerReviewRoutes(app: Hono<StoreAppEnv>): void {
  // 1. Public review image upload (max 2 MB, folder = 'reviews')
  app.post('/api/reviews/upload', async (c) => {
    let formData: FormData;
    try {
      formData = await c.req.formData();
    } catch {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_REQUEST',
        title: 'Dữ liệu tải ảnh không hợp lệ',
        detail: 'Yêu cầu tải ảnh đánh giá phải ở định dạng multipart/form-data.',
      });
    }

    const fileEntry = formData.get('file');
    const file = isUploadedFile(fileEntry) ? fileEntry : null;

    if (!file || file.size <= 0) {
      throw new DomainError({
        status: 400,
        errorCode: 'FILE_REQUIRED',
        title: 'Thiếu tệp hình ảnh',
        detail: 'Vui lòng chọn ảnh để đính kèm đánh giá.',
      });
    }

    if (file.size > REVIEW_PUBLIC_UPLOAD_MAX_BYTES) {
      throw new DomainError({
        status: 400,
        errorCode: 'FILE_TOO_LARGE',
        title: 'Ảnh vượt quá dung lượng cho phép',
        detail: 'Mỗi ảnh đánh giá có dung lượng tối đa 2 MB.',
      });
    }

    const descriptor = validateAndSanitizeUpload(file, 'reviews');
    const storage = new KvMediaStorage(c.env.MEDIA_KV);
    const buffer = await file.arrayBuffer();
    await storage.put(descriptor.storageKey, buffer, descriptor.contentType);

    const response: PublicReviewUploadResponse = {
      imageUrl: descriptor.imageUrl,
      fileName: descriptor.fileName,
      folder: descriptor.folder,
    };

    c.header('Location', descriptor.imageUrl);
    return c.json(response, 201);
  });

  // 2. List published reviews & summary for a product by slug
  app.get('/api/products/:slug/reviews', async (c) => {
    const rawSlug = c.req.param('slug') ?? '';
    const normalizedSlug = rawSlug.trim().toLowerCase();

    if (!normalizedSlug) {
      throw new DomainError({
        status: 404,
        errorCode: 'PRODUCT_NOT_FOUND',
        title: 'Không tìm thấy sản phẩm',
        detail: 'Đường dẫn sản phẩm không hợp lệ.',
      });
    }

    const db = createDb(c.env.DB);
    const foundProducts = await db
      .select()
      .from(products)
      .where(sql`LOWER(${products.slug}) = ${normalizedSlug}`)
      .limit(1);

    const product = foundProducts[0];
    if (!product || product.saleStatus === 'Discontinued') {
      throw new DomainError({
        status: 404,
        errorCode: 'PRODUCT_NOT_FOUND',
        title: 'Không tìm thấy sản phẩm',
        detail: `Không tìm thấy sản phẩm với đường dẫn '${rawSlug}'.`,
      });
    }

    const allPublished = await db
      .select()
      .from(productReviews)
      .where(
        and(eq(productReviews.productId, product.id), eq(productReviews.status, 'Published')),
      )
      .orderBy(desc(productReviews.createdAtUtc));

    const summary = buildProductReviewSummary(allPublished);

    const rawRating = c.req.query('rating');
    let ratingFilter: number | null = null;
    if (rawRating !== undefined && rawRating.trim() !== '') {
      const parsed = Number.parseInt(rawRating.trim(), 10);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
        throw new DomainError({
          status: 400,
          errorCode: 'INVALID_RATING_FILTER',
          title: 'Bộ lọc số sao không hợp lệ',
          detail: 'Số sao lọc phải là số nguyên từ 1 đến 5.',
        });
      }
      ratingFilter = parsed;
    }

    const hasCommentFilter = parseBoolQuery(c.req.query('hasComment'));
    const hasImagesFilter = parseBoolQuery(c.req.query('hasImages'));
    const page = parsePositiveIntQuery(c.req.query('page'), 1, 1, 1000);
    const pageSize = parsePositiveIntQuery(c.req.query('pageSize'), 6, 1, 20);

    let filtered = allPublished;
    if (ratingFilter !== null) {
      filtered = filtered.filter((r) => r.rating === ratingFilter);
    }
    if (hasCommentFilter) {
      filtered = filtered.filter((r) => r.comment.trim().length > 0);
    }
    if (hasImagesFilter) {
      filtered = filtered.filter((r) => parseReviewImagesJson(r.imagesJson).length > 0);
    }

    const totalCount = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * pageSize;
    const pagedItems = filtered.slice(offset, offset + pageSize).map(toPublicReviewDto);

    const response: ProductReviewListResponse = {
      summary,
      items: pagedItems,
      page: safePage,
      pageSize,
      totalCount,
      totalPages,
    };

    return c.json(response, 200);
  });

  // 3. Submit a new customer review (defaults to Pending moderation)
  app.post('/api/products/:slug/reviews', async (c) => {
    const rawSlug = c.req.param('slug') ?? '';
    const normalizedSlug = rawSlug.trim().toLowerCase();

    if (!normalizedSlug) {
      throw new DomainError({
        status: 404,
        errorCode: 'PRODUCT_NOT_FOUND',
        title: 'Không tìm thấy sản phẩm',
        detail: 'Đường dẫn sản phẩm không hợp lệ.',
      });
    }

    const rawBody = await readJsonBody(c);
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_REQUEST',
        title: 'Dữ liệu đánh giá không hợp lệ',
        detail: 'Nội dung gửi đánh giá phải là đối tượng JSON hợp lệ.',
      });
    }

    const body = rawBody as Partial<CreateProductReviewRequest>;

    const reviewerName = typeof body.reviewerName === 'string' ? body.reviewerName.trim() : '';
    if (reviewerName.length < 2 || reviewerName.length > 80) {
      throw new DomainError({
        status: 400,
        errorCode: 'VALIDATION_ERROR',
        title: 'Tên người đánh giá không hợp lệ',
        detail: 'Vui lòng nhập tên hiển thị từ 2 đến 80 ký tự.',
      });
    }

    const rating = body.rating;
    if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_RATING',
        title: 'Số sao đánh giá không hợp lệ',
        detail: 'Vui lòng chọn số sao từ 1 đến 5.',
      });
    }

    const comment = typeof body.comment === 'string' ? body.comment.trim() : '';
    if (comment.length > 1000) {
      throw new DomainError({
        status: 400,
        errorCode: 'VALIDATION_ERROR',
        title: 'Nội dung nhận xét quá dài',
        detail: 'Nhận xét tối đa 1.000 ký tự.',
      });
    }

    const rawVariantLabel = typeof body.variantLabel === 'string' ? body.variantLabel.trim() : '';
    if (rawVariantLabel.length > 120) {
      throw new DomainError({
        status: 400,
        errorCode: 'VALIDATION_ERROR',
        title: 'Phân loại sản phẩm quá dài',
        detail: 'Phân loại sản phẩm tối đa 120 ký tự.',
      });
    }

    const images = sanitizeReviewImagesInput(body.images);

    const db = createDb(c.env.DB);
    const foundProducts = await db
      .select()
      .from(products)
      .where(sql`LOWER(${products.slug}) = ${normalizedSlug}`)
      .limit(1);

    const product = foundProducts[0];
    if (!product || product.saleStatus === 'Discontinued') {
      throw new DomainError({
        status: 404,
        errorCode: 'PRODUCT_NOT_FOUND',
        title: 'Không tìm thấy sản phẩm',
        detail: `Không tìm thấy sản phẩm với đường dẫn '${rawSlug}'.`,
      });
    }

    // Optional verified purchase lookup via publicOrderCode + recipientPhone
    const rawOrderCode =
      typeof body.publicOrderCode === 'string' ? body.publicOrderCode.trim().toUpperCase() : '';
    const rawPhone = typeof body.recipientPhone === 'string' ? body.recipientPhone.trim() : '';

    let verifiedOrderId: string | null = null;
    let verifiedOrderCode: string | null = null;
    let normalizedPhone: string | null = null;
    let isVerifiedPurchase = false;
    let resolvedVariantLabel = rawVariantLabel || product.name;

    if (rawOrderCode || rawPhone) {
      if (!rawOrderCode || !rawPhone) {
        throw new DomainError({
          status: 400,
          errorCode: 'ORDER_VERIFICATION_INCOMPLETE',
          title: 'Thiếu thông tin xác thực đơn hàng',
          detail:
            'Để nhận huy hiệu Đã mua hàng, vui lòng nhập đầy đủ cả Mã đơn hàng và Số điện thoại (hoặc để trống cả hai để gửi đánh giá thường).',
        });
      }

      normalizedPhone = normalizeVietnamesePhone(rawPhone);

      const matchingOrders = await db
        .select()
        .from(orders)
        .where(
          and(
            sql`UPPER(${orders.publicOrderCode}) = ${rawOrderCode}`,
            eq(orders.recipientPhone, normalizedPhone),
          ),
        )
        .limit(1);

      const matchedOrder = matchingOrders[0];
      if (!matchedOrder) {
        throw new DomainError({
          status: 400,
          errorCode: 'ORDER_VERIFICATION_FAILED',
          title: 'Không tìm thấy đơn hàng khớp',
          detail:
            'Không tìm thấy đơn hàng khớp với mã đơn và số điện thoại đã nhập. Bạn có thể kiểm tra lại hoặc để trống để gửi đánh giá thường.',
        });
      }

      if (NON_SOLD_ORDER_STATUSES.includes(matchedOrder.operationalStatus)) {
        throw new DomainError({
          status: 400,
          errorCode: 'ORDER_NOT_ELIGIBLE_FOR_REVIEW',
          title: 'Đơn hàng không đủ điều kiện đánh giá',
          detail: 'Đơn hàng đã hủy hoặc hoàn trả không thể dùng để xác thực đã mua hàng.',
        });
      }

      const items = await db
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, matchedOrder.id));

      const matchedItem = items.find(
        (item) => item.productSku.trim().toUpperCase() === product.sku.trim().toUpperCase(),
      );

      if (!matchedItem) {
        throw new DomainError({
          status: 400,
          errorCode: 'ORDER_PRODUCT_MISMATCH',
          title: 'Đơn hàng không có sản phẩm này',
          detail: `Đơn hàng ${matchedOrder.publicOrderCode} không chứa sản phẩm '${product.name}'.`,
        });
      }

      const existingOrderReview = await db
        .select({ id: productReviews.id })
        .from(productReviews)
        .where(
          and(
            eq(productReviews.orderId, matchedOrder.id),
            eq(productReviews.productId, product.id),
          ),
        )
        .limit(1);

      if (existingOrderReview[0]) {
        throw new DomainError({
          status: 409,
          errorCode: 'REVIEW_ALREADY_SUBMITTED',
          title: 'Đơn hàng đã đánh giá sản phẩm này',
          detail: `Đơn hàng ${matchedOrder.publicOrderCode} đã gửi đánh giá cho sản phẩm này trước đó.`,
        });
      }

      verifiedOrderId = matchedOrder.id;
      verifiedOrderCode = matchedOrder.publicOrderCode;
      isVerifiedPurchase = true;
      if (!rawVariantLabel && matchedItem.productNameSnapshot) {
        resolvedVariantLabel = matchedItem.productNameSnapshot;
      }
    }

    const nowUtc = new Date().toISOString();
    const id = crypto.randomUUID();

    const insertedRow: ProductReviewRow = {
      id,
      productId: product.id,
      orderId: verifiedOrderId,
      orderCodeSnapshot: verifiedOrderCode,
      reviewerName,
      reviewerPhone: normalizedPhone,
      rating,
      variantLabel: resolvedVariantLabel || null,
      comment,
      imagesJson: JSON.stringify(images),
      isVerifiedPurchase,
      helpfulCount: 0,
      status: 'Pending',
      shopReply: null,
      shopRepliedAtUtc: null,
      createdAtUtc: nowUtc,
      updatedAtUtc: nowUtc,
    };

    try {
      await db.insert(productReviews).values(insertedRow);
    } catch (err) {
      if (
        verifiedOrderId !== null &&
        (isSqliteUniqueConstraintError(err, 'ux_product_reviews_order_product') ||
          (isSqliteUniqueConstraintError(err, 'order_id') &&
            isSqliteUniqueConstraintError(err, 'product_id')))
      ) {
        throw new DomainError({
          status: 409,
          errorCode: 'REVIEW_ALREADY_SUBMITTED',
          title: 'Đơn hàng đã đánh giá sản phẩm này',
          detail: `Đơn hàng ${verifiedOrderCode ?? rawOrderCode} đã gửi đánh giá cho sản phẩm này trước đó.`,
        });
      }
      throw err;
    }

    const response: CreateProductReviewResponse = {
      review: toPublicReviewDto(insertedRow),
      isPendingModeration: true,
      message: isVerifiedPurchase
        ? 'Cảm ơn bạn đã đánh giá! Đánh giá đã được xác thực Đã mua hàng và sẽ hiển thị sau khi Tâm An duyệt.'
        : 'Cảm ơn bạn đã gửi đánh giá! Đánh giá của bạn đã được ghi nhận và sẽ hiển thị sau khi Tâm An duyệt.',
    };

    return c.json(response, 201);
  });

  // 4. Mark a published review as helpful
  app.post('/api/reviews/:id/helpful', async (c) => {
    const reviewId = (c.req.param('id') ?? '').trim();
    if (!reviewId) {
      throw new DomainError({
        status: 404,
        errorCode: 'REVIEW_NOT_FOUND',
        title: 'Không tìm thấy đánh giá',
        detail: 'Mã đánh giá không hợp lệ.',
      });
    }

    const updateResult = await c.env.DB.prepare(
      `UPDATE product_reviews
       SET helpful_count = helpful_count + 1
       WHERE id = ? AND status = 'Published'`,
    )
      .bind(reviewId)
      .run();

    const changes = Number(updateResult.meta?.changes ?? 0);
    if (changes === 0) {
      throw new DomainError({
        status: 404,
        errorCode: 'REVIEW_NOT_FOUND',
        title: 'Không tìm thấy đánh giá',
        detail: 'Đánh giá không tồn tại hoặc chưa được hiển thị.',
      });
    }

    const updated = await c.env.DB.prepare(
      'SELECT id, helpful_count FROM product_reviews WHERE id = ?',
    )
      .bind(reviewId)
      .first<{ id: string; helpful_count: number }>();

    const response: MarkReviewHelpfulResponse = {
      id: reviewId,
      helpfulCount: Number(updated?.helpful_count ?? 1),
    };

    return c.json(response, 200);
  });
}
