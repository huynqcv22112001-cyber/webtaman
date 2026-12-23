import { WholesalePage } from '@/features/wholesale/WholesalePage';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { HomePage, ProductDetailPage, ProductShowcasePage } from '@/features/catalog';
import { ProductQrPage } from '@/features/catalog/pages/ProductQrPage';
import { CartPage } from '@/features/cart';
import { CheckoutReviewPage, OrderSuccessPage, ShippingPage } from '@/features/checkout';
import { OrderTrackingPage } from '@/features/tracking';
import { InfoPage } from '@/features/content';
import { MainLayout } from './layouts/MainLayout';
import { NotFoundPage } from './pages/NotFoundPage';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <MainLayout />,
    children: [
      {
        index: true,
        element: <HomePage />,
      },
      { path: 'cam-on/:orderCode', element: <OrderSuccessPage /> },
      { path: 'mua-si', element: <WholesalePage /> },
      { path: 'mua-si/dat-hang', element: <WholesalePage checkout /> },
      { path: 'thong-tin/mua-si', element: <Navigate replace to="/mua-si" /> },
      { path: 'qr/:productId', element: <ProductQrPage /> },
      {
        path: 'san-pham',
        element: <ProductShowcasePage />,
      },
      {
        path: 'san-pham/:slug',
        element: <ProductDetailPage />,
      },
      {
        path: 'gio-hang',
        element: <CartPage />,
      },
      {
        path: 'dat-hang/nhan-hang',
        element: <ShippingPage />,
      },
      {
        path: 'dat-hang/xem-lai',
        element: <CheckoutReviewPage />,
      },
      {
        path: 'dat-hang/thanh-cong/:orderCode',
        element: <OrderSuccessPage />,
      },
      {
        path: 'tra-cuu-don',
        element: <OrderTrackingPage />,
      },
      {
        path: 'thong-tin/:slug',
        element: <InfoPage />,
      },
      {
        path: '*',
        element: <NotFoundPage />,
      },
    ],
  },
]);
