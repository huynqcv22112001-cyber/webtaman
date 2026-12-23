import { memo, Suspense, useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  prefetchCombos,
  prefetchDashboard,
  prefetchInventory,
  prefetchOrdersDefault,
  prefetchProducts,
  prefetchReportsDefault,
} from '@/shared/api';
import {
  BookOpenIcon,
  Button,
  CatalogIcon,
  CloseIcon,
  ComboIcon,
  DashboardIcon,
  ExternalLinkIcon,
  LayersIcon,
  LayoutIcon,
  LogOutIcon,
  MenuIcon,
  OrdersIcon,
  ReportsIcon,
  WarehouseIcon,
} from '@/shared/components';
import type { AdminProfileDto } from '@/shared/types';
import { STOREFRONT_URL } from '@/shared/utils/storefront';
import styles from './ConsoleLayout.module.css';

function resolveViewTitle(pathname: string): string {
  if (pathname === '/') return 'Tổng quan vận hành';
  if (pathname === '/don-hang') return 'Quản lý đơn hàng';
  if (pathname.startsWith('/don-hang/')) return 'Chi tiết đơn hàng';
  if (pathname.startsWith('/san-pham')) return 'Sản phẩm lẻ & Giá';
  if (pathname.startsWith('/combo')) return 'Gói Combo theo nhu cầu';
  if (pathname.startsWith('/kho-hang')) return 'Kho hàng';
  if (pathname.startsWith('/bao-cao')) return 'Báo cáo doanh thu & kênh TT';
  if (pathname.startsWith('/noi-dung')) return 'Quản trị nội dung trang chủ (CMS)';
  if (pathname.startsWith('/huong-dan')) return 'Quản trị hướng dẫn & trang thông tin';
  if (pathname.startsWith('/mua-si')) return 'Quản trị mua sỉ & mốc giỏ sỉ';
  if (pathname.startsWith('/danh-gia')) return 'Đánh giá sản phẩm';
  return 'Cổng quản trị vận hành';
}

interface SidebarProps {
  mobileNavOpen: boolean;
  onCloseMobileNav: () => void;
}

const ConsoleSidebar = memo(function ConsoleSidebar({
  mobileNavOpen,
  onCloseMobileNav,
}: SidebarProps) {
  return (
    <aside
      className={`${styles.sidebar} ${mobileNavOpen ? styles.sidebarOpen : ''}`}
      aria-label="Điều hướng cổng quản trị"
    >
      <div className={styles.sidebarHeader}>
        <Link
          to="/"
          className={styles.brandLink}
          onPointerEnter={prefetchDashboard}
          onFocus={prefetchDashboard}
        >
          <img
            src="/images/logo-tam-an-white.png"
            alt="Tâm An Since 2018"
            className={styles.brandLogo}
            width={92}
            height={34}
          />
          <span className={styles.brandText}>
            <span className={styles.brandTag}>Console · Ops</span>
          </span>
        </Link>

        <button
          type="button"
          className={styles.mobileCloseBtn}
          onClick={onCloseMobileNav}
          aria-label="Đóng thanh điều hướng"
        >
          <CloseIcon size={18} />
        </button>
      </div>

      <nav className={styles.navScroll}>
        <div className={styles.navGroup}>
          <span className={styles.navGroupLabel}>Vận hành đơn</span>
          <NavLink
            to="/"
            end
            onPointerEnter={prefetchDashboard}
            onFocus={prefetchDashboard}
            className={({ isActive }) =>
              `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
            }
          >
            <DashboardIcon size={18} className={styles.navIcon} />
            <span>Tổng quan</span>
          </NavLink>
          <NavLink
            to="/don-hang"
            onPointerEnter={prefetchOrdersDefault}
            onFocus={prefetchOrdersDefault}
            className={({ isActive }) =>
              `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
            }
          >
            <OrdersIcon size={18} className={styles.navIcon} />
            <span>Đơn hàng</span>
          </NavLink>
        </div>

        <div className={styles.navGroup}>
          <span className={styles.navGroupLabel}>Hàng hóa &amp; Kho</span>
          <NavLink
            to="/san-pham"
            onPointerEnter={prefetchProducts}
            onFocus={prefetchProducts}
            className={({ isActive }) =>
              `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
            }
          >
            <CatalogIcon size={18} className={styles.navIcon} />
            <span>Sản phẩm lẻ &amp; Giá</span>
          </NavLink>
          <NavLink
            to="/combo"
            onPointerEnter={prefetchCombos}
            onFocus={prefetchCombos}
            className={({ isActive }) =>
              `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
            }
          >
            <ComboIcon size={18} className={styles.navIcon} />
            <span>Gói Combo</span>
          </NavLink>
          <NavLink
            to="/kho-hang"
            onPointerEnter={prefetchInventory}
            onFocus={prefetchInventory}
            className={({ isActive }) =>
              `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
            }
          >
            <WarehouseIcon size={18} className={styles.navIcon} />
            <span>Kho hàng</span>
          </NavLink>
        </div>

        <div className={styles.navGroup}>
          <span className={styles.navGroupLabel}>Thống kê</span>
          <NavLink
            to="/bao-cao"
            onPointerEnter={prefetchReportsDefault}
            onFocus={prefetchReportsDefault}
            className={({ isActive }) =>
              `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
            }
          >
            <ReportsIcon size={18} className={styles.navIcon} />
            <span>Báo cáo</span>
          </NavLink>
        </div>

        <div className={styles.navGroup}>
          <span className={styles.navGroupLabel}>Nội dung &amp; Mua sỉ</span>
          <NavLink
            to="/noi-dung"
            className={({ isActive }) =>
              `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
            }
          >
            <LayoutIcon size={18} className={styles.navIcon} />
            <span>Trang chủ &amp; CMS</span>
          </NavLink>
          <NavLink
            to="/danh-gia"
            className={({ isActive }) =>
              `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
            }
          >
            <svg
              width={18}
              height={18}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
              className={styles.navIcon}
              aria-hidden="true"
            >
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
            <span>Đánh giá sản phẩm</span>
          </NavLink>
          <NavLink
            to="/huong-dan"
            className={({ isActive }) =>
              `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
            }
          >
            <BookOpenIcon size={18} className={styles.navIcon} />
            <span>Hướng dẫn &amp; Chính sách</span>
          </NavLink>
          <NavLink
            to="/mua-si"
            className={({ isActive }) =>
              `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
            }
          >
            <LayersIcon size={18} className={styles.navIcon} />
            <span>Mua sỉ &amp; Mốc giỏ sỉ</span>
          </NavLink>
        </div>
      </nav>

      <div className={styles.sidebarFooter}>
        <div className={styles.envBox}>
          <div className={styles.envRow}>
            <span>Console UI</span>
            <span className={styles.envVal}>Ops</span>
          </div>
          <div className={styles.envRow}>
            <span>Admin API</span>
            <span className={styles.envVal}>/api/admin</span>
          </div>
        </div>

        <a
          href={STOREFRONT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={styles.storefrontRailLink}
        >
          <span>Cửa hàng bán lẻ</span>
          <ExternalLinkIcon size={14} />
        </a>
      </div>
    </aside>
  );
});

interface ConsoleLayoutProps {
  profile: AdminProfileDto;
  logout: () => Promise<void>;
}

export function ConsoleLayout({ profile, logout }: ConsoleLayoutProps) {
  const { pathname } = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const closeMobileNav = useCallback(() => {
    setMobileNavOpen(false);
  }, []);

  // Close mobile sidebar on navigation
  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMobileNavOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen]);

  const currentViewTitle = resolveViewTitle(pathname);

  const initials = profile.displayName
    ? profile.displayName
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0])
        .join('')
        .toUpperCase()
    : 'QT';

  return (
    <div className={styles.shell}>
      {mobileNavOpen && (
        <div
          className={styles.backdrop}
          aria-hidden="true"
          onClick={closeMobileNav}
        />
      )}

      <ConsoleSidebar
        mobileNavOpen={mobileNavOpen}
        onCloseMobileNav={closeMobileNav}
      />

      <div className={styles.mainWrap}>
        <header className={styles.topbar}>
          <div className={styles.topbarLeft}>
            <button
              type="button"
              className={styles.menuBtn}
              onClick={() => setMobileNavOpen(true)}
              aria-label="Mở menu điều hướng"
            >
              <MenuIcon size={20} />
            </button>

            <div className={styles.viewMeta}>
              <span className={styles.viewTitle}>{currentViewTitle}</span>
              <span className={styles.viewPortChip}>OPS</span>
            </div>
          </div>

          <div className={styles.topbarRight}>
            <div
              className={`${styles.apiPill} ${styles.apiConnected}`}
              title="Trạng thái kết nối máy chủ quản trị"
            >
              <span className={styles.apiDot} aria-hidden="true" />
              <span>Admin API · Kết nối</span>
            </div>

            <a
              href={STOREFRONT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.storefrontBtn}
              title="Mở cửa hàng khách lẻ Tâm An trong tab mới"
            >
              <span className={styles.storefrontBtnText}>Mở cửa hàng</span>
              <ExternalLinkIcon size={15} />
            </a>

            <div className={styles.accountChip}>
              <span className={styles.accountAvatar} aria-hidden="true">
                {initials}
              </span>
              <div className={styles.accountText}>
                <span className={styles.accountName}>
                  {profile.displayName}
                </span>
                <span className={styles.accountRole}>
                  {profile.role}
                </span>
              </div>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => void logout()}
                leftIcon={<LogOutIcon size={14} />}
              >
                Đăng xuất
              </Button>
            </div>
          </div>
        </header>

        <main className={styles.content}>
          <Suspense fallback={<p role="status">Đang tải trang…</p>}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
