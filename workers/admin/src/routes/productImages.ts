import type { Hono } from 'hono';
import { asc, eq } from 'drizzle-orm';
import {
  DomainError,
  KvMediaStorage,
  createDb,
  productImages,
  products,
  readJsonBody,
  validateAndSanitizeProductUpload,
  type AddProductImageByUrlRequest,
  type AdminAppEnv,
  type AdminProductImageDto,
  type ProductImageRow,
  type UpdateProductImageRequest,
} from '@taman/core';
import { requireAdmin } from '../middleware/auth.ts';
import {
  deleteUploadBestEffort,
  normalizeOptionalText,
  normalizeRequiredText,
  productNotFoundError,
} from './products.ts';

function productImageNotFoundError(imageId: string): DomainError {
  return new DomainError({
    status: 404,
    errorCode: 'PRODUCT_IMAGE_NOT_FOUND',
    title: 'Không tìm thấy ảnh sản phẩm',
    detail: `Không tìm thấy ảnh '${imageId}' của sản phẩm này.`,
  });
}

function toProductImageDto(row: ProductImageRow): AdminProductImageDto {
  return {
    id: row.id,
    imageUrl: row.imageUrl,
    altText: row.altText,
    sortOrder: row.sortOrder,
    isPrimary: row.isPrimary,
  };
}

function isUploadedFile(value: unknown): value is File {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as File).arrayBuffer === 'function' &&
    typeof (value as File).size === 'number'
  );
}

function parseOptionalFormBoolean(raw: unknown): boolean | null {
  if (raw === null || raw === undefined || typeof raw !== 'string') {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  if (!normalized) {
    return null;
  }
  if (normalized === 'true' || normalized === '1') {
    return true;
  }
  if (normalized === 'false' || normalized === '0') {
    return false;
  }
  throw new DomainError({
    status: 400,
    errorCode: 'VALIDATION_ERROR',
    title: 'Dữ liệu không hợp lệ',
    detail: "Trường 'isPrimary' phải là true hoặc false.",
  });
}

export function registerProductImageRoutes(app: Hono<AdminAppEnv>): void {
  // 8. POST /api/admin/products/:id/images (multipart/form-data)
  app.post('/api/admin/products/:id/images', requireAdmin, async (c) => {
    const id = c.req.param('id').trim().toLowerCase();
    const db = createDb(c.env.DB);

    const [product] = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (!product) {
      throw productNotFoundError(id);
    }

    let formData: FormData;
    try {
      formData = await c.req.formData();
    } catch {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_REQUEST',
        title: 'Dữ liệu tải lên không hợp lệ',
        detail: 'Yêu cầu tải ảnh phải ở định dạng multipart/form-data.',
      });
    }

    const fileEntry = formData.get('file');
    const file = isUploadedFile(fileEntry) ? fileEntry : null;
    const descriptor = validateAndSanitizeProductUpload(file, product.sku);

    const altTextEntry = formData.get('altText');
    const rawAltText = typeof altTextEntry === 'string' ? altTextEntry : null;
    const resolvedAltText =
      normalizeOptionalText(rawAltText, 256, 'Mô tả ảnh') ??
      (product.name.length <= 256 ? product.name : product.name.slice(0, 256));

    const parsedIsPrimary = parseOptionalFormBoolean(formData.get('isPrimary'));

    const existingImages = await db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, product.id))
      .orderBy(asc(productImages.sortOrder));

    const hasExistingPrimary = existingImages.some((i) => i.isPrimary);
    const shouldBePrimary = parsedIsPrimary ?? !hasExistingPrimary;
    const nextSortOrder =
      existingImages.length > 0 ? Math.max(...existingImages.map((i) => i.sortOrder)) + 1 : 1;

    const imageId = crypto.randomUUID();
    const utcNow = new Date().toISOString();

    const storage = new KvMediaStorage(c.env.MEDIA_KV);
    const fileBuffer = await file!.arrayBuffer();
    await storage.put(descriptor.storageKey, fileBuffer, descriptor.contentType);

    const statements: D1PreparedStatement[] = [];
    if (shouldBePrimary && existingImages.length > 0) {
      statements.push(
        c.env.DB.prepare('UPDATE product_images SET is_primary = 0 WHERE product_id = ?').bind(
          product.id,
        ),
      );
    }

    statements.push(
      c.env.DB.prepare(
        `INSERT INTO product_images (id, product_id, image_url, alt_text, sort_order, is_primary)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).bind(
        imageId,
        product.id,
        descriptor.imageUrl,
        resolvedAltText,
        nextSortOrder,
        shouldBePrimary ? 1 : 0,
      ),
      c.env.DB.prepare('UPDATE products SET updated_at_utc = ? WHERE id = ?').bind(
        utcNow,
        product.id,
      ),
    );

    try {
      await c.env.DB.batch(statements);
    } catch (err) {
      try {
        await storage.delete(descriptor.storageKey);
      } catch {
        // Ignore rollback KV cleanup errors.
      }
      throw err;
    }

    const dto: AdminProductImageDto = {
      id: imageId,
      imageUrl: descriptor.imageUrl,
      altText: resolvedAltText,
      sortOrder: nextSortOrder,
      isPrimary: shouldBePrimary,
    };

    c.header('Location', `/api/admin/products/${product.id}/images/${imageId}`);
    return c.json(dto, 201);
  });

  // 9. POST /api/admin/products/:id/images/url
  app.post('/api/admin/products/:id/images/url', requireAdmin, async (c) => {
    const id = c.req.param('id').trim().toLowerCase();
    const db = createDb(c.env.DB);

    const [product] = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (!product) {
      throw productNotFoundError(id);
    }

    const raw = await readJsonBody<Partial<AddProductImageByUrlRequest>>(c);
    const imageUrl = normalizeRequiredText(raw?.imageUrl, 512, 'Đường dẫn ảnh');
    const lowerUrl = imageUrl.toLowerCase();

    if (
      !imageUrl.startsWith('/') &&
      !lowerUrl.startsWith('https://') &&
      !lowerUrl.startsWith('http://')
    ) {
      throw new DomainError({
        status: 400,
        errorCode: 'INVALID_IMAGE_URL',
        title: 'Đường dẫn ảnh không hợp lệ',
        detail: "Đường dẫn ảnh phải bắt đầu bằng '/', 'https://' hoặc 'http://'.",
      });
    }

    const resolvedAltText =
      normalizeOptionalText(raw?.altText, 256, 'Mô tả ảnh') ??
      (product.name.length <= 256 ? product.name : product.name.slice(0, 256));

    const existingImages = await db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, product.id))
      .orderBy(asc(productImages.sortOrder));

    const hasExistingPrimary = existingImages.some((i) => i.isPrimary);
    const shouldBePrimary = Boolean(raw?.isPrimary) || !hasExistingPrimary;
    const nextSortOrder =
      existingImages.length > 0 ? Math.max(...existingImages.map((i) => i.sortOrder)) + 1 : 1;

    const imageId = crypto.randomUUID();
    const utcNow = new Date().toISOString();

    const statements: D1PreparedStatement[] = [];
    if (shouldBePrimary && existingImages.length > 0) {
      statements.push(
        c.env.DB.prepare('UPDATE product_images SET is_primary = 0 WHERE product_id = ?').bind(
          product.id,
        ),
      );
    }

    statements.push(
      c.env.DB.prepare(
        `INSERT INTO product_images (id, product_id, image_url, alt_text, sort_order, is_primary)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).bind(
        imageId,
        product.id,
        imageUrl,
        resolvedAltText,
        nextSortOrder,
        shouldBePrimary ? 1 : 0,
      ),
      c.env.DB.prepare('UPDATE products SET updated_at_utc = ? WHERE id = ?').bind(
        utcNow,
        product.id,
      ),
    );

    await c.env.DB.batch(statements);

    const dto: AdminProductImageDto = {
      id: imageId,
      imageUrl,
      altText: resolvedAltText,
      sortOrder: nextSortOrder,
      isPrimary: shouldBePrimary,
    };

    c.header('Location', `/api/admin/products/${product.id}/images/${imageId}`);
    return c.json(dto, 201);
  });

  // 10. PATCH /api/admin/products/:id/images/:imageId
  app.patch('/api/admin/products/:id/images/:imageId', requireAdmin, async (c) => {
    const id = c.req.param('id').trim().toLowerCase();
    const imageId = c.req.param('imageId').trim().toLowerCase();
    const db = createDb(c.env.DB);

    const [product] = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (!product) {
      throw productNotFoundError(id);
    }

    const existingImages = await db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, product.id));

    const target = existingImages.find((i) => i.id.toLowerCase() === imageId);
    if (!target) {
      throw productImageNotFoundError(imageId);
    }

    const raw = await readJsonBody<Partial<UpdateProductImageRequest>>(c);

    let nextAltText = target.altText;
    if (raw?.altText !== undefined && raw?.altText !== null) {
      nextAltText = normalizeOptionalText(raw.altText, 256, 'Mô tả ảnh') ?? '';
    }

    let nextSortOrder = target.sortOrder;
    if (raw?.sortOrder !== undefined && raw?.sortOrder !== null) {
      if (typeof raw.sortOrder !== 'number' || !Number.isInteger(raw.sortOrder)) {
        throw new DomainError({
          status: 400,
          errorCode: 'VALIDATION_ERROR',
          title: 'Thứ tự ảnh không hợp lệ',
          detail: 'Thứ tự ảnh (sortOrder) phải là số nguyên.',
        });
      }
      nextSortOrder = Math.max(0, raw.sortOrder);
    }

    const utcNow = new Date().toISOString();
    await c.env.DB.batch([
      c.env.DB.prepare(
        'UPDATE product_images SET alt_text = ?, sort_order = ? WHERE id = ? AND product_id = ?',
      ).bind(nextAltText, nextSortOrder, target.id, product.id),
      c.env.DB.prepare('UPDATE products SET updated_at_utc = ? WHERE id = ?').bind(
        utcNow,
        product.id,
      ),
    ]);

    const updatedImages = existingImages
      .map((img) =>
        img.id === target.id
          ? { ...img, altText: nextAltText, sortOrder: nextSortOrder }
          : img,
      )
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(toProductImageDto);

    return c.json(updatedImages, 200);
  });

  // 11. PATCH /api/admin/products/:id/images/:imageId/primary
  app.patch('/api/admin/products/:id/images/:imageId/primary', requireAdmin, async (c) => {
    const id = c.req.param('id').trim().toLowerCase();
    const imageId = c.req.param('imageId').trim().toLowerCase();
    const db = createDb(c.env.DB);

    const [product] = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (!product) {
      throw productNotFoundError(id);
    }

    const existingImages = await db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, product.id));

    const target = existingImages.find((i) => i.id.toLowerCase() === imageId);
    if (!target) {
      throw productImageNotFoundError(imageId);
    }

    const utcNow = new Date().toISOString();
    await c.env.DB.batch([
      c.env.DB.prepare(
        'UPDATE product_images SET is_primary = CASE WHEN id = ? THEN 1 ELSE 0 END WHERE product_id = ?',
      ).bind(target.id, product.id),
      c.env.DB.prepare('UPDATE products SET updated_at_utc = ? WHERE id = ?').bind(
        utcNow,
        product.id,
      ),
    ]);

    const updatedImages = existingImages
      .map((img) => ({
        ...img,
        isPrimary: img.id === target.id,
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(toProductImageDto);

    return c.json(updatedImages, 200);
  });

  // 12. DELETE /api/admin/products/:id/images/:imageId
  app.delete('/api/admin/products/:id/images/:imageId', requireAdmin, async (c) => {
    const id = c.req.param('id').trim().toLowerCase();
    const imageId = c.req.param('imageId').trim().toLowerCase();
    const db = createDb(c.env.DB);

    const [product] = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (!product) {
      throw productNotFoundError(id);
    }

    const existingImages = await db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, product.id));

    const target = existingImages.find((i) => i.id.toLowerCase() === imageId);
    if (!target) {
      throw productImageNotFoundError(imageId);
    }

    const remaining = existingImages
      .filter((i) => i.id !== target.id)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const replacement = target.isPrimary ? (remaining[0] ?? null) : null;
    const utcNow = new Date().toISOString();

    const statements: D1PreparedStatement[] = [
      c.env.DB.prepare('DELETE FROM product_images WHERE id = ? AND product_id = ?').bind(
        target.id,
        product.id,
      ),
    ];

    if (replacement) {
      statements.push(
        c.env.DB.prepare('UPDATE product_images SET is_primary = 1 WHERE id = ?').bind(
          replacement.id,
        ),
      );
    }

    statements.push(
      c.env.DB.prepare('UPDATE products SET updated_at_utc = ? WHERE id = ?').bind(
        utcNow,
        product.id,
      ),
    );

    await c.env.DB.batch(statements);

    await deleteUploadBestEffort(c, target.imageUrl);

    return c.body(null, 204);
  });
}
