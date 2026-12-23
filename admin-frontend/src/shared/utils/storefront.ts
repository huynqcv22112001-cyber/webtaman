const defaultStorefront = import.meta.env.PROD ? 'https://baobitaman.asia' : 'http://localhost:5173';

export const STOREFRONT_URL = (import.meta.env.VITE_STOREFRONT_URL?.trim() || defaultStorefront)
  .replace(/\/+$/, '');

export function productQrUrl(productId: string): string {
  return `${STOREFRONT_URL}/qr/${encodeURIComponent(productId)}`;
}
