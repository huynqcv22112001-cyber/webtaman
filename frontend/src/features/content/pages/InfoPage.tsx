import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useParams } from 'react-router-dom';
import { Alert, Badge, Card, Container, EmptyState, SectionHeading } from '@/shared/components';
import { INFO_PAGES, INFO_PAGE_LINKS, isInfoPageSlug } from '../data/infoPages';
import {
  fetchPublicInfoPageBySlug,
  fetchPublicInfoPages,
  type PublicInfoPageDetailDto,
  type PublicInfoPageSummaryDto,
} from '../storefrontContent';
import styles from './InfoPage.module.css';

interface InfoNavigationState {
  returnTo?: string;
  returnLabel?: string;
}

function readReturnState(state: unknown): InfoNavigationState {
  if (!state || typeof state !== 'object') {
    return {};
  }
  const candidate = state as Record<string, unknown>;
  return {
    returnTo: typeof candidate.returnTo === 'string' ? candidate.returnTo : undefined,
    returnLabel: typeof candidate.returnLabel === 'string' ? candidate.returnLabel : undefined,
  };
}

function fallbackPageFromStatic(slug: string | undefined): PublicInfoPageDetailDto | null {
  if (!isInfoPageSlug(slug)) return null;
  const page = INFO_PAGES[slug];
  return {
    id: slug,
    slug: page.slug,
    navLabel: page.navLabel,
    title: page.title,
    eyebrow: page.eyebrow,
    lead: page.lead,
    approvalNotice: page.approvalNotice,
    sections: page.sections.map((s) => ({
      id: s.id,
      heading: s.heading,
      summary: s.summary,
      outlinePoints: [...s.outlinePoints],
      pendingMerchantCopy: s.pendingMerchantCopy,
    })),
    sortOrder: 0,
    updatedAtUtc: '',
  };
}

export function InfoPage() {
  const { slug } = useParams<{ slug: string }>();
  const location = useLocation();
  const returnState = readReturnState(location.state);

  const [navItems, setNavItems] = useState<Array<{ slug: string; label: string; to: string }>>(
    () => INFO_PAGE_LINKS.map((l) => ({ slug: l.slug, label: l.label, to: l.to })),
  );
  const [page, setPage] = useState<PublicInfoPageDetailDto | null>(() =>
    fallbackPageFromStatic(slug),
  );
  const [isLoading, setIsLoading] = useState<boolean>(() => !fallbackPageFromStatic(slug));
  const [notFound, setNotFound] = useState<boolean>(false);

  useEffect(() => {
    let activeController: AbortController | null = new AbortController();

    const loadAll = (silent = false) => {
      if (document.visibilityState === 'hidden') return;
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;

      if (!silent && !fallbackPageFromStatic(slug)) {
        setIsLoading(true);
      }

      void fetchPublicInfoPages(controller.signal)
        .then((items: PublicInfoPageSummaryDto[]) => {
          if (controller.signal.aborted || items.length === 0) return;
          const mapped = [
            { slug: 'mua-si', label: 'Mua sỉ & Đại lý', to: '/mua-si' },
            ...items
              .filter((p) => p.slug !== 'mua-si')
              .map((p) => ({
                slug: p.slug,
                label: p.navLabel,
                to: `/thong-tin/${p.slug}`,
              })),
          ];
          setNavItems(mapped);
        })
        .catch(() => {
          // Keep default sidebar links if API is offline
        });

      if (!slug) {
        setPage(null);
        setNotFound(true);
        setIsLoading(false);
        return;
      }

      void fetchPublicInfoPageBySlug(slug, controller.signal)
        .then((detail) => {
          if (controller.signal.aborted) return;
          setPage(detail);
          setNotFound(false);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          const fallback = fallbackPageFromStatic(slug);
          if (fallback) {
            setPage(fallback);
            setNotFound(false);
          } else {
            setPage(null);
            setNotFound(true);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsLoading(false);
          }
        });
    };

    loadAll(false);
    const handleSync = () => loadAll(true);
    window.addEventListener('focus', handleSync);
    document.addEventListener('visibilitychange', handleSync);
    return () => {
      activeController?.abort();
      window.removeEventListener('focus', handleSync);
      document.removeEventListener('visibilitychange', handleSync);
    };
  }, [slug]);

  if (isLoading && !page) {
    return (
      <Container size="narrow" className={styles.page}>
        <Alert tone="info">Đang tải nội dung trang thông tin...</Alert>
      </Container>
    );
  }

  if (notFound || !page) {
    return (
      <Container size="narrow" className={styles.page}>
        <EmptyState
          title="Không tìm thấy trang thông tin"
          description="Đường dẫn bạn truy cập không thuộc danh mục trang thông tin hiện có của Tâm An."
          action={
            <div className={styles.bottomActions}>
              <Link to="/" className={styles.primaryLink}>
                Về trang chủ
              </Link>
              <Link to="/thong-tin/gioi-thieu" className={styles.secondaryLink}>
                Xem giới thiệu Tâm An
              </Link>
            </div>
          }
        />
      </Container>
    );
  }

  const backTo = returnState.returnTo ?? '/';
  const backLabel = returnState.returnLabel ?? 'Quay lại trang chủ';

  return (
    <Container className={styles.page}>
      <div className={styles.backBar}>
        <Link to={backTo} className={styles.backLink}>
          <span aria-hidden="true">←</span>
          <span>{backLabel}</span>
        </Link>
      </div>

      <div className={styles.layout}>
        <aside className={styles.sidebar} aria-label="Danh mục trang thông tin">
          <Card padding="md">
            <h2 className={styles.sidebarTitle}>Thông tin Tâm An</h2>
            <ul className={styles.sidebarList}>
              {navItems.map((item) => (
                <li key={item.slug}>
                  <NavLink
                    to={item.to}
                    state={location.state}
                    className={({ isActive }) =>
                      isActive
                        ? `${styles.sidebarLink} ${styles.sidebarLinkActive}`
                        : styles.sidebarLink
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </Card>
        </aside>

        <article className={styles.article}>
          <SectionHeading
            as="h1"
            eyebrow={page.eyebrow}
            title={page.title}
            description={page.lead}
          />

          {page.approvalNotice ? (
            <Alert tone="info" title="Lưu ý nội dung">
              {page.approvalNotice}
            </Alert>
          ) : null}

          <div className={styles.sectionList}>
            {page.sections.map((section) => (
              <Card key={section.id} padding="lg">
                <section aria-labelledby={`section-${section.id}`}>
                  <div className={styles.sectionHeader}>
                    <h2 id={`section-${section.id}`} className={styles.sectionTitle}>
                      {section.heading}
                    </h2>
                    {section.badgeLabel ? (
                      <Badge tone={section.pendingMerchantCopy ? 'warning' : 'neutral'}>
                        {section.badgeLabel}
                      </Badge>
                    ) : section.pendingMerchantCopy ? (
                      <Badge tone="warning">Chờ duyệt nội dung</Badge>
                    ) : (
                      <Badge tone="neutral">Hướng dẫn hệ thống</Badge>
                    )}
                  </div>
                  {section.summary ? (
                    <p className={styles.sectionSummary}>{section.summary}</p>
                  ) : null}
                  {section.outlinePoints.length > 0 ? (
                    <ul className={styles.bulletList}>
                      {section.outlinePoints.map((point, index) => (
                        <li key={index}>{point}</li>
                      ))}
                    </ul>
                  ) : null}
                </section>
              </Card>
            ))}
          </div>

          <div className={styles.bottomActions}>
            {returnState.returnTo ? (
              <Link to={returnState.returnTo} className={styles.primaryLink}>
                {returnState.returnLabel ?? 'Quay lại thanh toán'}
              </Link>
            ) : (
              <Link to="/" className={styles.primaryLink}>
                Tiếp tục xem sản phẩm
              </Link>
            )}
            <Link to="/tra-cuu-don" className={styles.secondaryLink}>
              Tra cứu đơn hàng
            </Link>
          </div>
        </article>
      </div>
    </Container>
  );
}
