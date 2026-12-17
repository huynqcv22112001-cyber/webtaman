import { memo, useCallback, useEffect, useState } from 'react';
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
  LogInIcon,
  LogOutIcon,
  MenuIcon,
  OrdersIcon,
  ReportsIcon,
  WarehouseIcon,
} from '@/shared/components';
import { useAdminAuth, type AdminApiHealth } from '@/features/auth/store/AdminAuthContext';
import styles from './ConsoleLayout.module.css';

const STOREFRONT_URL = import.meta.env.VITE_STOREFRONT_URL || 'http://localhost:5173';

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
  return 'Cổng quản trị vận hành';
}

function resolveApiIndicator(apiHealth: AdminApiHealth): {
  label: string;
  className: string;
} {
  switch (apiHealth) {
    case 'connected':
      return { label: 'API :5001 · Kết nối', className: styles.apiConnected };
    case 'unauthorized':
      return { label: 'API :5001 · Chưa đăng nhập', className: styles.apiWarning };
    case 'stub-501':
      return { label: 'API :5001 · 501 Stub', className: styles.apiWarning };
    case 'checking':
      return { label: 'Đang kiểm tra :5001...', className: styles.apiChecking };
    default:
      return { label: 'API :5001 · Ngoại tuyến', className: styles.apiOffline };
  }
}

interface SidebarProps {
  mobileNavOpen: boolean;
  isAuthenticated: boolean;
  onCloseMobileNav: () => void;
}

const ConsoleSidebar = memo(function ConsoleSidebar({
  mobileNavOpen,
  isAuthenticated,
  onCloseMobileNav,
}: SidebarProps) {
  const handlePrefetchDashboard = useCallback(() => {
    if (isAuthenticated) prefetchDashboard();
  }, [isAuthenticated]);

  const handlePrefetchOrders = useCallback(() => {
    if (isAuthenticated) prefetchOrdersDefault();
  }, [isAuthenticated]);

  const handlePrefetchProducts = useCallback(() => {
    if (isAuthenticated) prefetchProducts();
  }, [isAuthenticated]);

  const handlePrefetchCombos = useCallback(() => {
    if (isAuthenticated) prefetchCombos();
  }, [isAuthenticated]);

  const handlePrefetchInventory = useCallback(() => {
    if (isAuthenticated) prefetchInventory();
  }, [isAuthenticated]);

  const handlePrefetchReports = useCallback(() => {
    if (isAuthenticated) prefetchReportsDefault();
  }, [isAuthenticated]);

  return (
    <aside
      className={`${styles.sidebar} ${mobileNavOpen ? styles.sidebarOpen : ''}`}
      aria-label="Điều hướng cổng quản trị"
    >
      <div className={styles.sidebarHeader}>
        <Link
          to="/"
          className={styles.brandLink}
          onPointerEnter={handlePrefetchDashboard}
          onFocus={handlePrefetchDashboard}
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
            onPointerEnter={handlePrefetchDashboard}
            onFocus={handlePrefetchDashboard}
            className={({ isActive }) =>
              `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
            }
          >
            <DashboardIcon size={18} className={styles.navIcon} />
            <span>Tổng quan</span>
          </NavLink>
          <NavLink
            to="/don-hang"
            onPointerEnter={handlePrefetchOrders}
            onFocus={handlePrefetchOrders}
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
            onPointerEnter={handlePrefetchProducts}
            onFocus={handlePrefetchProducts}
            className={({ isActive }) =>
              `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
            }
          >
            <CatalogIcon size={18} className={styles.navIcon} />
            <span>Sản phẩm lẻ &amp; Giá</span>
          </NavLink>
          <NavLink
            to="/combo"
            onPointerEnter={handlePrefetchCombos}
            onFocus={handlePrefetchCombos}
            className={({ isActive }) =>
              `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
            }
          >
            <ComboIcon size={18} className={styles.navIcon} />
            <span>Gói Combo</span>
          </NavLink>
          <NavLink
            to="/kho-hang"
            onPointerEnter={handlePrefetchInventory}
            onFocus={handlePrefetchInventory}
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
            onPointerEnter={handlePrefetchReports}
            onFocus={handlePrefetchReports}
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

        <div className={styles.navGroup}>
          <span className={styles.navGroupLabel}>Xác thực</span>
          <NavLink
            to="/dang-nhap"
            className={({ isActive }) =>
              `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
            }
          >
            <LogInIcon size={18} className={styles.navIcon} />
            <span>Đăng nhập quản trị</span>
          </NavLink>
        </div>
      </nav>

      <div className={styles.sidebarFooter}>
        <div className={styles.envBox}>
          <div className={styles.envRow}>
            <span>Console UI</span>
            <span className={styles.envVal}>:5174</span>
          </div>
          <div className={styles.envRow}>
            <span>Admin API</span>
            <span className={styles.envVal}>:5001</span>
          </div>
        </div>

        <a
          href={STOREFRONT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={styles.storefrontRailLink}
        >
          <span>Cửa hàng bán lẻ (:5173)</span>
          <ExternalLinkIcon size={14} />
        </a>
      </div>
    </aside>
  );
});

export function ConsoleLayout() {
  const { pathname } = useLocation();
  const { isAuthenticated, profile, apiHealth, logout } = useAdminAuth();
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
  const apiStatus = resolveApiIndicator(apiHealth);

  const initials = profile?.displayName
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
        isAuthenticated={isAuthenticated}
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
              <span className={styles.viewPortChip}>OPS :5174</span>
            </div>
          </div>

          <div className={styles.topbarRight}>
            <div
              className={`${styles.apiPill} ${apiStatus.className}`}
              title="Trạng thái kết nối Store.Admin.Api"
            >
              <span className={styles.apiDot} aria-hidden="true" />
              <span>{apiStatus.label}</span>
            </div>

            <a
              href={STOREFRONT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.storefrontBtn}
              title="Mở cửa hàng khách lẻ Tâm An trong tab mới"
            >
              <span className={styles.storefrontBtnText}>Mở cửa hàng (:5173)</span>
              <ExternalLinkIcon size={15} />
            </a>

            <div className={styles.accountChip}>
              <span className={styles.accountAvatar} aria-hidden="true">
                {initials}
              </span>
              <div className={styles.accountText}>
                <span className={styles.accountName}>
                  {isAuthenticated && profile ? profile.displayName : 'Xem khung'}
                </span>
                <span className={styles.accountRole}>
                  {isAuthenticated && profile ? profile.role : 'Chưa đăng nhập'}
                </span>
              </div>

              {isAuthenticated ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void logout()}
                  leftIcon={<LogOutIcon size={14} />}
                >
                  Thoát
                </Button>
              ) : (
                <Link to="/dang-nhap">
                  <Button variant="primary" size="sm" leftIcon={<LogInIcon size={14} />}>
                    Đăng nhập
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </header>

        <main className={styles.content}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
