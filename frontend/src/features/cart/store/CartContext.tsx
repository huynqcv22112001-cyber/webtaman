import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

/**
 * Browser-side draft cart item.
 * Prices, stock validation, gift eligibility (e.g. free hand pump for 6+ single bags),
 * and shipping fees are ALWAYS computed by the backend API (`POST /api/checkout/quote`).
 */
export interface DraftCartItem {
  sku: string;
  quantity: number;
}

export interface CartContextValue {
  items: readonly DraftCartItem[];
  totalQuantity: number;
  addItem: (sku: string, quantity?: number, maxStock?: number) => void;
  updateQuantity: (sku: string, quantity: number, maxStock?: number) => void;
  removeItem: (sku: string) => void;
  clearCart: () => void;
}

const CART_STORAGE_KEY = 'taman_draft_cart_v1';
const MAX_ITEM_QUANTITY = 99;

const CartContext = createContext<CartContextValue | null>(null);

function sanitizeQuantity(value: number, maxLimit = MAX_ITEM_QUANTITY): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const effectiveMax = Number.isFinite(maxLimit)
    ? Math.max(0, Math.min(MAX_ITEM_QUANTITY, Math.floor(maxLimit)))
    : MAX_ITEM_QUANTITY;
  return Math.min(effectiveMax, Math.max(0, Math.floor(value)));
}

function normalizeDraftItems(raw: unknown): DraftCartItem[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const merged = new Map<string, number>();

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const record = entry as Record<string, unknown>;
    const sku = typeof record.sku === 'string' ? record.sku.trim() : '';
    const quantity = typeof record.quantity === 'number' ? sanitizeQuantity(record.quantity) : 0;

    if (!sku || quantity <= 0) {
      continue;
    }

    const nextQty = sanitizeQuantity((merged.get(sku) ?? 0) + quantity);
    if (nextQty > 0) {
      merged.set(sku, nextQty);
    }
  }

  return Array.from(merged.entries()).map(([sku, quantity]) => ({ sku, quantity }));
}

function readCartFromStorage(): DraftCartItem[] {
  if (typeof window === 'undefined') {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    return normalizeDraftItems(parsed);
  } catch {
    return [];
  }
}

function writeCartToStorage(items: readonly DraftCartItem[]): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(CART_STORAGE_KEY);
    } else {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    }
  } catch {
    // Ignore storage quota or private-mode access errors.
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<DraftCartItem[]>(() => readCartFromStorage());

  useEffect(() => {
    writeCartToStorage(items);
  }, [items]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const handleStorage = (event: StorageEvent) => {
      if (event.key === CART_STORAGE_KEY) {
        setItems(readCartFromStorage());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const addItem = useCallback((rawSku: string, rawQuantity = 1, maxStock?: number) => {
    const sku = rawSku.trim();
    const limit = maxStock !== undefined ? maxStock : MAX_ITEM_QUANTITY;
    const delta = sanitizeQuantity(rawQuantity, limit);
    if (!sku || delta <= 0) {
      return;
    }

    setItems((prev) => {
      const existingIndex = prev.findIndex((item) => item.sku === sku);
      if (existingIndex === -1) {
        return [...prev, { sku, quantity: delta }];
      }
      return prev.map((item, idx) =>
        idx === existingIndex
          ? { ...item, quantity: sanitizeQuantity(item.quantity + delta, limit) }
          : item,
      );
    });
  }, []);

  const updateQuantity = useCallback((rawSku: string, rawQuantity: number, maxStock?: number) => {
    const sku = rawSku.trim();
    if (!sku) {
      return;
    }
    const limit = maxStock !== undefined ? maxStock : MAX_ITEM_QUANTITY;
    const nextQty = sanitizeQuantity(rawQuantity, limit);
    setItems((prev) => {
      if (nextQty <= 0) {
        return prev.filter((item) => item.sku !== sku);
      }
      return prev.map((item) => (item.sku === sku ? { ...item, quantity: nextQty } : item));
    });
  }, []);

  const removeItem = useCallback((rawSku: string) => {
    const sku = rawSku.trim();
    if (!sku) {
      return;
    }
    setItems((prev) => prev.filter((item) => item.sku !== sku));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const totalQuantity = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items],
  );

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      totalQuantity,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
    }),
    [items, totalQuantity, addItem, updateQuantity, removeItem, clearCart],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}
