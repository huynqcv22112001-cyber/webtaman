import { RouterProvider } from 'react-router-dom';
import { CartProvider } from '@/features/cart';
import { CheckoutDraftProvider } from '@/features/checkout';
import { router } from './router';

export function App() {
  return (
    <CartProvider>
      <CheckoutDraftProvider>
        <RouterProvider router={router} />
      </CheckoutDraftProvider>
    </CartProvider>
  );
}
