import { RouterProvider } from 'react-router-dom';
import { AdminAuthProvider } from '@/features/auth/store/AdminAuthContext';
import { adminRouter } from './router';

export function App() {
  return (
    <AdminAuthProvider>
      <RouterProvider router={adminRouter} />
    </AdminAuthProvider>
  );
}
