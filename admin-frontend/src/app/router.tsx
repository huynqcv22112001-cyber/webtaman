import { lazy } from 'react';
import { createBrowserRouter, Navigate, useLocation } from 'react-router-dom';
import { LoginPage } from '@/features/auth/pages/LoginPage';
import { useAdminAuth } from '@/features/auth/store/AdminAuthContext';
import { ConsoleLayout } from './layouts/ConsoleLayout';
import { ConsoleNotFoundPage } from './pages/ConsoleNotFoundPage';

// Only load each operations page when its authenticated outlet renders.
const DashboardPage = lazy(async () => ({
  default: (await import('@/features/dashboard/pages/DashboardPage')).DashboardPage,
}));
const OrdersPage = lazy(async () => ({
  default: (await import('@/features/orders/pages/OrdersPage')).OrdersPage,
}));
const OrderDetailPage = lazy(async () => ({
  default: (await import('@/features/orders/pages/OrderDetailPage')).OrderDetailPage,
}));
const ProductsPage = lazy(async () => ({
  default: (await import('@/features/products/pages/ProductsPage')).ProductsPage,
}));
const CombosAdminPage = lazy(async () => ({
  default: (await import('@/features/combos/pages/CombosAdminPage')).CombosAdminPage,
}));
const InventoryPage = lazy(async () => ({
  default: (await import('@/features/inventory/pages/InventoryPage')).InventoryPage,
}));
const ReportsPage = lazy(async () => ({
  default: (await import('@/features/reports/pages/ReportsPage')).ReportsPage,
}));
const StorefrontCmsPage = lazy(async () => ({
  default: (await import('@/features/cms/pages/StorefrontCmsPage')).StorefrontCmsPage,
}));
const InfoPagesAdminPage = lazy(async () => ({
  default: (await import('@/features/cms/pages/InfoPagesAdminPage')).InfoPagesAdminPage,
}));
const WholesaleAdminPage = lazy(async () => ({
  default: (await import('@/features/wholesale/pages/WholesaleAdminPage')).WholesaleAdminPage,
}));
const ReviewsAdminPage = lazy(async () => ({
  default: (await import('@/features/reviews/pages/ReviewsAdminPage')).ReviewsAdminPage,
}));

function AdminEntry({ signIn = false }: { signIn?: boolean }) {
  const session = useAdminAuth();
  const { pathname, search, hash, state } = useLocation();

  if (session.status === 'loading') {
    return <main className="session-loading" role="status">Đang kiểm tra phiên đăng nhập…</main>;
  }

  if (session.status === 'anonymous') {
    if (signIn) return <LoginPage notice={session.notice} />;
    return <Navigate to="/dang-nhap" replace state={{ from: pathname + search + hash }} />;
  }

  if (signIn) {
    const from = state?.from;
    const isInternal = typeof from === 'string' && /^\/(?![\/\\])/.test(from)
      && !/^\/dang-nhap\/?([?#]|$)/i.test(from);
    return <Navigate to={isInternal ? from : '/'} replace />;
  }
  return <ConsoleLayout profile={session.profile} logout={session.logout} />;
}

export const adminRouter = createBrowserRouter([
  {
    path: '/dang-nhap',
    element: <AdminEntry signIn />,
  },
  {
    path: '/',
    element: <AdminEntry />,
    children: [
      {
        index: true,
        element: <DashboardPage />,
      },
      {
        path: 'don-hang',
        element: <OrdersPage />,
      },
      {
        path: 'don-hang/:id',
        element: <OrderDetailPage />,
      },
      {
        path: 'san-pham',
        element: <ProductsPage />,
      },
      {
        path: 'combo',
        element: <CombosAdminPage />,
      },
      {
        path: 'kho-hang',
        element: <InventoryPage />,
      },
      {
        path: 'bao-cao',
        element: <ReportsPage />,
      },
      {
        path: 'noi-dung',
        element: <StorefrontCmsPage />,
      },
      {
        path: 'huong-dan',
        element: <InfoPagesAdminPage />,
      },
      {
        path: 'mua-si',
        element: <WholesaleAdminPage />,
      },
      {
        path: 'danh-gia',
        element: <ReviewsAdminPage />,
      },
      {
        path: '*',
        element: <ConsoleNotFoundPage />,
      },
    ],
  },
]);
