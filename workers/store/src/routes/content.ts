import { and, asc, eq, sql } from 'drizzle-orm';
import type { Hono } from 'hono';
import {
  createDb,
  DomainError,
  infoPages,
  type PublicStorefrontContentResponse,
  type StoreAppEnv,
  type StorefrontContentDocument,
} from '@taman/core';
import { createDefaultInfoPages } from '@taman/core/seed';
import { loadLiveStorefrontContent, parseInfoSections } from '../helpers.ts';

function infoPageNotFound(slug: string): DomainError {
  return new DomainError({
    status: 404,
    errorCode: 'INFO_PAGE_NOT_FOUND',
    title: 'Không tìm thấy trang thông tin',
    detail: `Không tìm thấy trang thông tin với đường dẫn '${slug}'.`,
  });
}

export function registerContentRoutes(app: Hono<StoreAppEnv>): void {
  app.get('/api/storefront/content', async (c) => {
    const db = createDb(c.env.DB);
    const { content, updatedAtUtc } = await loadLiveStorefrontContent(db);

    const publishedReviews = (content.home?.reviewsSection?.reviews ?? []).filter(
      (review) => review.isPublished === true,
    );

    const sanitized: StorefrontContentDocument = {
      ...content,
      home: {
        ...content.home,
        reviewsSection: {
          ...content.home.reviewsSection,
          reviews: publishedReviews,
        },
      },
    };

    const response: PublicStorefrontContentResponse = {
      content: sanitized,
      updatedAtUtc,
    };
    return c.json(response, 200);
  });

  app.get('/api/info-pages', async (c) => {
    const db = createDb(c.env.DB);
    const rows = await db
      .select()
      .from(infoPages)
      .where(eq(infoPages.isPublished, true))
      .orderBy(asc(infoPages.sortOrder), asc(infoPages.title));

    const items =
      rows.length > 0
        ? rows.map((p) => ({
            id: p.id,
            slug: p.slug,
            navLabel: p.navLabel,
            title: p.title,
            eyebrow: p.eyebrow,
            sortOrder: p.sortOrder,
          }))
        : createDefaultInfoPages()
            .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.title.localeCompare(b.title))
            .map((p) => ({
              id: p.id,
              slug: p.slug,
              navLabel: p.navLabel,
              title: p.title,
              eyebrow: p.eyebrow,
              sortOrder: p.sortOrder ?? 0,
            }));

    return c.json({ items }, 200);
  });

  app.get('/api/info-pages/:slug', async (c) => {
    const rawSlug = c.req.param('slug') ?? '';
    const normalizedSlug = rawSlug.trim().toLowerCase();
    if (!normalizedSlug) {
      throw infoPageNotFound(rawSlug);
    }

    const db = createDb(c.env.DB);
    const matchedRows = await db
      .select()
      .from(infoPages)
      .where(
        and(eq(infoPages.isPublished, true), sql`LOWER(${infoPages.slug}) = ${normalizedSlug}`),
      )
      .limit(1);

    let page: {
      id: string;
      slug: string;
      navLabel: string;
      title: string;
      eyebrow: string;
      lead: string;
      approvalNotice: string | null;
      sectionsJson: string;
      sortOrder: number;
      updatedAtUtc: string;
    } | null = matchedRows[0] ?? null;

    if (!page) {
      const anyRow = await db.select({ id: infoPages.id }).from(infoPages).limit(1);
      if (anyRow.length === 0) {
        const fallback = createDefaultInfoPages().find(
          (p) => p.slug.trim().toLowerCase() === normalizedSlug,
        );
        if (fallback) {
          page = {
            id: fallback.id,
            slug: fallback.slug,
            navLabel: fallback.navLabel,
            title: fallback.title,
            eyebrow: fallback.eyebrow,
            lead: fallback.lead,
            approvalNotice: fallback.approvalNotice ?? null,
            sectionsJson: fallback.sectionsJson ?? '[]',
            sortOrder: fallback.sortOrder ?? 0,
            updatedAtUtc: fallback.updatedAtUtc,
          };
        }
      }
    }

    if (!page) {
      throw infoPageNotFound(rawSlug);
    }

    return c.json(
      {
        id: page.id,
        slug: page.slug,
        navLabel: page.navLabel,
        title: page.title,
        eyebrow: page.eyebrow,
        lead: page.lead,
        approvalNotice: page.approvalNotice ?? null,
        sections: parseInfoSections(page.sectionsJson),
        sortOrder: page.sortOrder,
        updatedAtUtc: page.updatedAtUtc,
      },
      200,
    );
  });
}
