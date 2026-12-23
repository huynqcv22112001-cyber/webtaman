import type { Hono } from 'hono';
import { asc, eq, sql } from 'drizzle-orm';
import {
  DomainError,
  createDb,
  infoPages,
  isSqliteUniqueConstraintError,
  readJsonBody,
  type AdminAppEnv,
  type AdminInfoPageDto,
  type AdminInfoPageListResponse,
  type InfoPageSectionData,
  type NewInfoPageRow,
  type UpsertInfoPageRequest,
} from '@taman/core';
import { createDefaultInfoPages } from '@taman/core/seed';
import { requireAdmin } from '../middleware/auth.ts';
import {
  cmsValidationError,
  normalizeSlugLike,
  requireCmsText,
  trimMax,
} from './storefrontCms.ts';

interface ValidatedInfoPage {
  slug: string;
  navLabel: string;
  title: string;
  eyebrow: string;
  lead: string;
  approvalNotice: string | null;
  sections: InfoPageSectionData[];
  sortOrder: number;
  isPublished: boolean;
}

function parseInfoSections(json: string | null | undefined): InfoPageSectionData[] {
  if (!json || !json.trim()) {
    return [];
  }
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as InfoPageSectionData[]) : [];
  } catch {
    return [];
  }
}

function toAdminInfoPageDto(row: NewInfoPageRow): AdminInfoPageDto {
  return {
    id: row.id,
    slug: row.slug,
    navLabel: row.navLabel,
    title: row.title,
    eyebrow: row.eyebrow,
    lead: row.lead,
    approvalNotice: row.approvalNotice ?? null,
    sections: parseInfoSections(row.sectionsJson),
    sortOrder: row.sortOrder ?? 0,
    isPublished: row.isPublished ?? true,
    createdAtUtc: row.createdAtUtc,
    updatedAtUtc: row.updatedAtUtc,
  };
}

function infoPageNotFoundError(id: string): DomainError {
  return new DomainError({
    status: 404,
    errorCode: 'INFO_PAGE_NOT_FOUND',
    title: 'Không tìm thấy trang thông tin',
    detail: `Không tìm thấy trang thông tin '${id}'.`,
  });
}

function validateInfoPage(raw: unknown): ValidatedInfoPage {
  if (!raw || typeof raw !== 'object') {
    throw cmsValidationError('Dữ liệu trang thông tin không hợp lệ.');
  }

  const req = raw as Partial<UpsertInfoPageRequest>;
  const slug = normalizeSlugLike(requireCmsText(req.slug, 128, 'Slug đường dẫn'), 128);
  if (!slug) {
    throw cmsValidationError('Slug đường dẫn chỉ được chứa chữ thường, số và dấu gạch ngang.');
  }

  const navLabel = requireCmsText(req.navLabel, 120, 'Tên hiển thị menu');
  const title = requireCmsText(req.title, 200, 'Tiêu đề trang');
  const eyebrow = trimMax(req.eyebrow, 100);
  const lead = trimMax(req.lead, 1000);
  const approvalNotice =
    typeof req.approvalNotice === 'string' && req.approvalNotice.trim()
      ? trimMax(req.approvalNotice, 1000)
      : null;

  const rawSections = Array.isArray(req.sections) ? req.sections : [];
  const sections: InfoPageSectionData[] = rawSections
    .filter((s) => s && typeof s === 'object' && typeof s.heading === 'string' && s.heading.trim())
    .map((s, idx) => {
      const normalizedSectionId =
        typeof s.id === 'string' && s.id.trim() ? normalizeSlugLike(s.id, 64) : '';
      return {
        id: normalizedSectionId || `muc-${idx + 1}`,
        heading: trimMax(s.heading, 200),
        summary: trimMax(s.summary, 1000),
        outlinePoints: (Array.isArray(s.outlinePoints) ? s.outlinePoints : [])
          .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
          .map((p) => trimMax(p, 1000)),
        pendingMerchantCopy: Boolean(s.pendingMerchantCopy),
        badgeLabel:
          typeof s.badgeLabel === 'string' && s.badgeLabel.trim()
            ? trimMax(s.badgeLabel, 80)
            : null,
      };
    });

  const sortOrder =
    req.sortOrder === undefined || req.sortOrder === null ? 0 : req.sortOrder;
  if (typeof sortOrder !== 'number' || !Number.isInteger(sortOrder)) {
    throw cmsValidationError('Thứ tự hiển thị trang thông tin (sortOrder) phải là số nguyên.');
  }

  const isPublished = typeof req.isPublished === 'boolean' ? req.isPublished : true;

  return {
    slug,
    navLabel,
    title,
    eyebrow,
    lead,
    approvalNotice,
    sections,
    sortOrder,
    isPublished,
  };
}

export function registerInfoPageRoutes(app: Hono<AdminAppEnv>): void {
  // 15. GET /api/admin/info-pages
  app.get('/api/admin/info-pages', requireAdmin, async (c) => {
    const db = createDb(c.env.DB);
    const rows = await db
      .select()
      .from(infoPages)
      .orderBy(asc(infoPages.sortOrder), asc(infoPages.title));

    const sourceRows: NewInfoPageRow[] =
      rows.length > 0
        ? rows
        : [...createDefaultInfoPages()].sort(
            (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0),
          );

    const items = sourceRows.map(toAdminInfoPageDto);
    const response: AdminInfoPageListResponse = {
      items,
      totalCount: items.length,
    };

    return c.json(response, 200);
  });

  // 16. POST /api/admin/info-pages
  app.post('/api/admin/info-pages', requireAdmin, async (c) => {
    const raw = await readJsonBody(c);
    const validated = validateInfoPage(raw);
    const db = createDb(c.env.DB);

    const [existing] = await db
      .select({ id: infoPages.id })
      .from(infoPages)
      .where(sql`lower(${infoPages.slug}) = ${validated.slug}`)
      .limit(1);

    if (existing) {
      throw new DomainError({
        status: 409,
        errorCode: 'INFO_PAGE_SLUG_CONFLICT',
        title: 'Trùng đường dẫn trang thông tin',
        detail: `Đường dẫn '/thong-tin/${validated.slug}' đã tồn tại.`,
      });
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const sectionsJson = JSON.stringify(validated.sections);

    try {
      await db.insert(infoPages).values({
        id,
        slug: validated.slug,
        navLabel: validated.navLabel,
        title: validated.title,
        eyebrow: validated.eyebrow,
        lead: validated.lead,
        approvalNotice: validated.approvalNotice,
        sectionsJson,
        sortOrder: validated.sortOrder,
        isPublished: validated.isPublished,
        createdAtUtc: now,
        updatedAtUtc: now,
      });
    } catch (err) {
      if (isSqliteUniqueConstraintError(err, 'slug')) {
        throw new DomainError({
          status: 409,
          errorCode: 'INFO_PAGE_SLUG_CONFLICT',
          title: 'Trùng đường dẫn trang thông tin',
          detail: `Đường dẫn '/thong-tin/${validated.slug}' đã tồn tại.`,
        });
      }
      throw err;
    }

    const dto: AdminInfoPageDto = {
      id,
      slug: validated.slug,
      navLabel: validated.navLabel,
      title: validated.title,
      eyebrow: validated.eyebrow,
      lead: validated.lead,
      approvalNotice: validated.approvalNotice,
      sections: validated.sections,
      sortOrder: validated.sortOrder,
      isPublished: validated.isPublished,
      createdAtUtc: now,
      updatedAtUtc: now,
    };

    c.header('Location', `/api/admin/info-pages/${id}`);
    return c.json(dto, 201);
  });

  // 17. PUT /api/admin/info-pages/:id
  app.put('/api/admin/info-pages/:id', requireAdmin, async (c) => {
    const id = c.req.param('id').trim().toLowerCase();
    const db = createDb(c.env.DB);

    const [entity] = await db.select().from(infoPages).where(eq(infoPages.id, id)).limit(1);
    if (!entity) {
      throw infoPageNotFoundError(id);
    }

    const raw = await readJsonBody(c);
    const validated = validateInfoPage(raw);

    const [slugConflict] = await db
      .select({ id: infoPages.id })
      .from(infoPages)
      .where(sql`${infoPages.id} <> ${entity.id} AND lower(${infoPages.slug}) = ${validated.slug}`)
      .limit(1);

    if (slugConflict) {
      throw new DomainError({
        status: 409,
        errorCode: 'INFO_PAGE_SLUG_CONFLICT',
        title: 'Trùng đường dẫn trang thông tin',
        detail: `Đường dẫn '/thong-tin/${validated.slug}' đã được dùng bởi trang khác.`,
      });
    }

    const now = new Date().toISOString();
    const sectionsJson = JSON.stringify(validated.sections);

    try {
      await db
        .update(infoPages)
        .set({
          slug: validated.slug,
          navLabel: validated.navLabel,
          title: validated.title,
          eyebrow: validated.eyebrow,
          lead: validated.lead,
          approvalNotice: validated.approvalNotice,
          sectionsJson,
          sortOrder: validated.sortOrder,
          isPublished: validated.isPublished,
          updatedAtUtc: now,
        })
        .where(eq(infoPages.id, entity.id));
    } catch (err) {
      if (isSqliteUniqueConstraintError(err, 'slug')) {
        throw new DomainError({
          status: 409,
          errorCode: 'INFO_PAGE_SLUG_CONFLICT',
          title: 'Trùng đường dẫn trang thông tin',
          detail: `Đường dẫn '/thong-tin/${validated.slug}' đã được dùng bởi trang khác.`,
        });
      }
      throw err;
    }

    const dto: AdminInfoPageDto = {
      id: entity.id,
      slug: validated.slug,
      navLabel: validated.navLabel,
      title: validated.title,
      eyebrow: validated.eyebrow,
      lead: validated.lead,
      approvalNotice: validated.approvalNotice,
      sections: validated.sections,
      sortOrder: validated.sortOrder,
      isPublished: validated.isPublished,
      createdAtUtc: entity.createdAtUtc,
      updatedAtUtc: now,
    };

    return c.json(dto, 200);
  });

  // 18. DELETE /api/admin/info-pages/:id
  app.delete('/api/admin/info-pages/:id', requireAdmin, async (c) => {
    const id = c.req.param('id').trim().toLowerCase();
    const db = createDb(c.env.DB);

    const [entity] = await db
      .select({ id: infoPages.id })
      .from(infoPages)
      .where(eq(infoPages.id, id))
      .limit(1);

    if (!entity) {
      throw infoPageNotFoundError(id);
    }

    await db.delete(infoPages).where(eq(infoPages.id, entity.id));
    return c.body(null, 204);
  });
}
