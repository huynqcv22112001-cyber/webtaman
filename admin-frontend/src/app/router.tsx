import { createBrowserRouter } from 'react-router-dom';
import { LoginPage } from '@/features/auth/pages/LoginPage';
import { InfoPagesAdminPage } from '@/features/cms/pages/InfoPagesAdminPage';
import { StorefrontCmsPage } from '@/features/cms/pages/StorefrontCmsPage';
import { CombosAdminPage } from '@/features/combos/pages/CombosAdminPage';
import { DashboardPage } from '@/features/dashboard/pages/DashboardPage';
import { InventoryPage } from '@/features/inventory/pages/InventoryPage';
import { OrderDetailPage } from '@/features/orders/pages/OrderDetailPage';
import { OrdersPage } from '@/features/orders/pages/OrdersPage';
import { ProductsPage } from '@/features/products/pages/ProductsPage';
import { ReportsPage } from '@/features/reports/pages/ReportsPage';
import { WholesaleAdminPage } from '@/features/wholesale/pages/WholesaleAdminPage';
import { ConsoleLayout } from './layouts/ConsoleLayout';
import { ConsoleNotFoundPage } from './pages/ConsoleNotFoundPage';

export const adminRouter = createBrowserRouter([
  {
    path: '/dang-nhap',
    element: <LoginPage />,
  },
  {
    path: '/',
    element: <ConsoleLayout />,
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
        path: '*',
        element: <ConsoleNotFoundPage />,
      },
    ],
  },
]);
