import { createIdempotencyKey, httpClient } from '@/shared/api';
import type { CreateOrderResponse } from '@/shared/types';

const pixelId = import.meta.env.VITE_META_PIXEL_ID?.trim();
const campaignKeys = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','fbclid'] as const;
const campaignKey = 'taman_ads_source_v1';
type Campaign = Partial<Record<typeof campaignKeys[number], string>>;
let campaign: { values: Campaign; captured: number } | null = null;

export function captureCampaign(search: string) {
  const params = new URLSearchParams(search);
  const values: Campaign = {};
  for (const key of campaignKeys) {
    const value = params.get(key)?.trim().slice(0, 500);
    if (value) values[key] = value;
  }
  if (!Object.keys(values).length) return;
  campaign = { values, captured: Date.now() };
  try { sessionStorage.setItem(campaignKey, JSON.stringify(campaign)); } catch { /* In-memory fallback */ }
}
export function getCampaign() {
  if (!campaign) {
    try { campaign = JSON.parse(sessionStorage.getItem(campaignKey) ?? 'null'); } catch { /* No saved campaign */ }
  }
  return campaign && Date.now() - campaign.captured < 7 * 86400000 ? campaign : null;
}
function cookie(name: string) {
  return document.cookie.split('; ').find(value => value.startsWith(name + '='))?.slice(name.length + 1);
}
export function matchingData() {
  const ad = getCampaign();
  return {
    fbp: cookie('_fbp'), fbc: ad?.values.fbclid ? `fb.1.${ad.captured}.${ad.values.fbclid}` : cookie('_fbc'),
    sourceUrl: location.origin + location.pathname,
  };
}
type Data = {content_ids?: string[]; content_name?: string; content_type?: string; num_items?: number; value?: number; currency?: string; order_id?: string};
type EventName = 'PageView' | 'ViewContent' | 'AddToCart' | 'InitiateCheckout';
interface Pixel {
  (...args: unknown[]): void;
  queue: unknown[][];
  callMethod?: (...args: unknown[]) => void;
  push: Pixel;
  loaded: boolean;
  version: string;
}
declare global { interface Window { fbq?: Pixel; _fbq?: Pixel } }
function pixel() {
  if (window.fbq) return window.fbq;
  const fbq = function(...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue.push(args);
  } as Pixel;
  fbq.queue = []; fbq.push = fbq; fbq.loaded = true; fbq.version = '2.0';
  window.fbq = window._fbq = fbq;
  const script = document.createElement('script');
  script.async = true; script.src = 'https://connect.facebook.net/en_US/fbevents.js';
  document.head.append(script);
  fbq('init', pixelId);
  return fbq;
}
export function track(name: EventName, data: Data = {}) {
  if (!pixelId) return;
  const id = createIdempotencyKey();
  pixel()('track', name, data, { eventID: id });
  void httpClient.post('/api/meta/events', { name, id, data, ...matchingData() }).catch(() => {});
}
export function trackProduct(name: 'ViewContent' | 'AddToCart', sku: string, title: string, price: number | null, quantity = 1) {
  if (price === null) return;
  track(name, { content_ids: [sku], content_name: title, content_type: 'product', value: price * quantity, currency: 'VND' });
}
const recorded = new Set<string>();
export function trackPurchase(order: CreateOrderResponse) {
  if (!pixelId || !order.purchaseEventId || recorded.has(order.publicOrderCode)) return;
  const key = 'taman_pixel_purchase_' + order.publicOrderCode;
  try { if (localStorage.getItem(key)) return; } catch { /* Storage unavailable */ }
  pixel()('track', 'Purchase', {
    order_id: order.publicOrderCode, content_ids: order.purchaseLines.map(l => l.sku),
    num_items: order.purchaseLines.reduce((n, l) => n + l.quantity, 0), value: order.totalVnd, currency: 'VND',
  }, { eventID: order.purchaseEventId });
  recorded.add(order.publicOrderCode);
  try { localStorage.setItem(key, '1'); } catch { /* In-memory fallback */ }
}
