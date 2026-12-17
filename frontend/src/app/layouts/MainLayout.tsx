import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router-dom';
import { useStorefrontContentDocument, type NavLinkContent } from '@/features/content/storefrontContent';
import { captureCampaign, track } from '@/features/marketing/meta';
import { useWholesaleCart } from '@/features/wholesale/wholesaleCart';
import { Container } from '@/shared/components';
import { useCart } from '@/features/cart';
import styles from './MainLayout.module.css';

const EXTRA_MOBILE_NAV_ITEMS: readonly NavLinkContent[] = [
  { label: 'Combo theo nhu cầu', to: '/#combo', isHashAnchor: true },
  { label: 'Túi lẻ', to: '/#tui-le', isHashAnchor: true },
  { label: 'Phụ kiện hút chân không', to: '/#phu-kien', isHashAnchor: true },
  { label: 'Sản phẩm nổi bật', to: '/san-pham' },
  { label: 'Tra cứu đơn hàng', to: '/tra-cuu-don' },
];

export function MainLayout() {
  const contentDoc = useStorefrontContentDocument();
  const { siteMeta } = contentDoc;
  const desktopNavItems = siteMeta.headerNavLinks;
  const mobileNavItems = useMemo(() => {
    const existingTo = new Set(desktopNavItems.map((i) => i.to));
    return [
      ...desktopNavItems,
      ...EXTRA_MOBILE_NAV_ITEMS.filter((extra) => !existingTo.has(extra.to)),
    ];
  }, [desktopNavItems]);
  const desktopSectionHashes = useMemo(
    () => new Set(desktopNavItems.filter((item) => item.isHashAnchor).map((item) => item.to.slice(1))),
    [desktopNavItems],
  );
  const mobileSectionHashes = useMemo(
    () => new Set(mobileNavItems.filter((item) => item.isHashAnchor).map((item) => item.to.slice(1))),
    [mobileNavItems],
  );
  const footerLinks = siteMeta.footerLinks;

  const { totalQuantity } = useCart();
  const location = useLocation();
  const wholesale = useWholesaleCart();
  const isWholesale = /^\/mua-si(?:\/|$)/.test(location.pathname);
  const cartLabel = isWholesale ? 'Giỏ sỉ' : 'Giỏ hàng';
  const cartCount = isWholesale ? wholesale.count : totalQuantity;
  const hasCartItems = cartCount > 0;
  const prevCartRef = useRef({ isWholesale, cartCount });
  const [cartBumping, setCartBumping] = useState(false);

  useEffect(() => {
    const prev = prevCartRef.current;
    prevCartRef.current = { isWholesale, cartCount };
    if (prev.isWholesale === isWholesale && cartCount > prev.cartCount) {
      setCartBumping(true);
      const timer = window.setTimeout(() => setCartBumping(false), 450);
      return () => window.clearTimeout(timer);
    }
  }, [cartCount, isWholesale]);

  const isHomeDesktopActive =
    location.pathname === '/' && !desktopSectionHashes.has(location.hash);
  const isHomeMobileActive =
    location.pathname === '/' && !mobileSectionHashes.has(location.hash);
  const lastVisit = useRef('');
  useEffect(() => {
    if (lastVisit.current === location.key) return;
    lastVisit.current = location.key;
    if (isWholesale) { document.title = 'Giỏ sỉ cho tiệm giặt là · Tâm An'; return; }
    captureCampaign(location.search);
    track('PageView');
  }, [location.key, location.search, isWholesale]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Close mobile navigation whenever the user navigates to a new route or section hash.
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname, location.hash]);

  // Smoothly scroll to in-page section anchors such as /#combo or /#huong-dan-su-dung.
  useEffect(() => {
    if (!location.hash) {
      return;
    }
    const targetId = location.hash.slice(1);
    const scrollToTarget = () => {
      const target = document.getElementById(targetId);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return true;
      }
      return false;
    };

    if (!scrollToTarget()) {
      const frame = window.requestAnimationFrame(() => {
        scrollToTarget();
      });
      return () => window.cancelAnimationFrame(frame);
    }
  }, [location.pathname, location.hash]);

  // Allow dismissing the mobile menu with the Escape key.
  useEffect(() => {
    if (!mobileMenuOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const handleHashNavClick = (to: string) => {
    if (location.pathname !== '/') {
      return;
    }
    const hashIdx = to.indexOf('#');
    if (hashIdx === -1) {
      return;
    }
    const targetId = to.slice(hashIdx + 1);
    const target = document.getElementById(targetId);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleHomeNavClick = () => {
    if (location.pathname === '/') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleScrollTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className={styles.shell}>
      <a href="#main-content" className={styles.skipLink}>
        Bỏ qua đến nội dung chính
      </a>

      <header className={styles.header}>
        <Container>
          <div className={styles.headerInner}>
            <Link
              to="/"
              onClick={handleHomeNavClick}
              className={styles.brandLink}
              aria-label={`${siteMeta.brandName} — Về trang chủ`}
            >
              <img
                src={siteMeta.headerLogoUrl || '/images/logo-tam-an.png'}
                alt={siteMeta.brandName}
                className={styles.brandLogo}
                width={126}
                height={47}
              />
            </Link>

            <div className={styles.headerRight}>
              <nav className={styles.desktopNav} aria-label="Điều hướng chính">
                {desktopNavItems.map((item) => {
                  if (item.isHome) {
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={handleHomeNavClick}
                        aria-current={isHomeDesktopActive ? 'page' : undefined}
                        className={
                          isHomeDesktopActive
                            ? `${styles.navLink} ${styles.navLinkActive}`
                            : styles.navLink
                        }
                      >
                        {item.label}
                      </Link>
                    );
                  }

                  if (item.isHashAnchor) {
                    const isSectionActive =
                      location.pathname === '/' && location.hash === item.to.slice(1);
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={() => handleHashNavClick(item.to)}
                        aria-current={isSectionActive ? 'location' : undefined}
                        className={
                          isSectionActive
                            ? `${styles.navLink} ${styles.navLinkActive}`
                            : styles.navLink
                        }
                      >
                        {item.label}
                      </Link>
                    );
                  }

                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      className={({ isActive }) =>
                        isActive ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink
                      }
                    >
                      {item.label}
                    </NavLink>
                  );
                })}
              </nav>

              <div className={styles.headerActions}>
                <NavLink
                  to={isWholesale ? '/mua-si#gio-si' : '/gio-hang'}
                  aria-label={`${cartLabel} (${cartCount} sản phẩm)`}
                  className={({ isActive }) => {
                    const isCartActive = isWholesale ? location.hash === '#gio-si' : isActive;
                    const classes = [styles.cartLink];
                    if (hasCartItems) {
                      classes.push(styles.cartLinkHasItems);
                    }
                    if (isCartActive) {
                      classes.push(styles.cartLinkActive);
                    }
                    if (cartBumping) {
                      classes.push(styles.cartLinkBump);
                    }
                    return classes.join(' ');
                  }}
                >
                  <svg
                    className={styles.cartIcon}
                    width="17"
                    height="17"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M3 4H5.2L7.3 14.5C7.44 15.2 8.05 15.7 8.76 15.7H17.6C18.28 15.7 18.88 15.24 19.05 14.58L20.8 7.8H6.1"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <circle cx="9.2" cy="19.5" r="1.4" fill="currentColor" />
                    <circle cx="17.2" cy="19.5" r="1.4" fill="currentColor" />
                  </svg>
                  <span className={styles.cartLabel}>{cartLabel}</span>
                  <span
                    className={
                      hasCartItems
                        ? `${styles.cartBadge} ${styles.cartBadgeHighlight}`
                        : styles.cartBadge
                    }
                    aria-hidden="true"
                  >
                    {cartCount}
                  </span>
                </NavLink>

                <button
                  type="button"
                  className={styles.menuToggle}
                  aria-expanded={mobileMenuOpen}
                  aria-controls="mobile-primary-nav"
                  aria-label={
                    mobileMenuOpen ? 'Đóng danh mục điều hướng' : 'Mở danh mục điều hướng'
                  }
                  onClick={() => setMobileMenuOpen((prev) => !prev)}
                >
                  {mobileMenuOpen ? (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="M6 6L18 18M18 6L6 18"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </svg>
                  ) : (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="M4 7H20M4 12H20M4 17H20"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </svg>
                  )}
                </button>
              </div>
            </div>
          </div>
        </Container>

        {mobileMenuOpen ? (
          <div id="mobile-primary-nav" className={styles.mobileNavPanel}>
            <Container>
              <nav aria-label="Điều hướng di động">
                <ul className={styles.mobileNavList}>
                  {mobileNavItems.map((item) => (
                    <li key={item.to}>
                      {item.isHome ? (
                        <Link
                          to={item.to}
                          aria-current={isHomeMobileActive ? 'page' : undefined}
                          className={
                            isHomeMobileActive
                              ? `${styles.mobileNavLink} ${styles.mobileNavLinkActive}`
                              : styles.mobileNavLink
                          }
                          onClick={() => {
                            handleHomeNavClick();
                            setMobileMenuOpen(false);
                          }}
                        >
                          <span>{item.label}</span>
                        </Link>
                      ) : item.isHashAnchor ? (
                        <Link
                          to={item.to}
                          className={
                            location.pathname === '/' && location.hash === item.to.slice(1)
                              ? `${styles.mobileNavLink} ${styles.mobileNavLinkActive}`
                              : styles.mobileNavLink
                          }
                          onClick={() => {
                            handleHashNavClick(item.to);
                            setMobileMenuOpen(false);
                          }}
                        >
                          <span>{item.label}</span>
                        </Link>
                      ) : (
                        <NavLink
                          to={item.to}
                          className={({ isActive }) =>
                            isActive
                              ? `${styles.mobileNavLink} ${styles.mobileNavLinkActive}`
                              : styles.mobileNavLink
                          }
                          onClick={() => setMobileMenuOpen(false)}
                        >
                          <span>{item.label}</span>
                        </NavLink>
                      )}
                    </li>
                  ))}
                </ul>
              </nav>
            </Container>
          </div>
        ) : null}
      </header>

      <main id="main-content" className={styles.main} tabIndex={-1}>
        <Outlet context={wholesale} />
      </main>

      <footer className={styles.footer}>
        <Container>
          <div className={styles.footerTopRow}>
            <div className={styles.footerBrandGroup}>
              <Link to="/" className={styles.footerBrandLink} aria-label={`${siteMeta.brandName} — Về trang chủ`}>
                <img
                  src={siteMeta.headerLogoUrl || '/images/logo-tam-an.png'}
                  alt={siteMeta.brandName}
                  className={styles.footerLogo}
                  width={118}
                  height={44}
                />
              </Link>
              <p className={styles.footerDescription}>
                {siteMeta.footerDescription}
              </p>
            </div>

            <button type="button" className={styles.backToTopBtn} onClick={handleScrollTop}>
              Về đầu trang ↑
            </button>
          </div>

          <div className={styles.footerBottomRow}>
            <p className={styles.footerMeta}>{siteMeta.footerCopyright}</p>

            <nav className={styles.footerLinksNav} aria-label="Liên kết chân trang">
              {footerLinks.map((item) => (
                <Link key={item.to} to={item.to} className={styles.footerLink}>
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        </Container>
      </footer>

      {totalQuantity > 0 && (location.pathname === '/' || location.pathname.startsWith('/san-pham')) &&
        <div className={styles.retailBar}><Link to="/gio-hang">Giỏ hàng · {totalQuantity} sản phẩm</Link><Link to="/dat-hang/nhan-hang">Đặt hàng ngay →</Link></div>}
      <ScrollRestoration />
    </div>
  );
}
