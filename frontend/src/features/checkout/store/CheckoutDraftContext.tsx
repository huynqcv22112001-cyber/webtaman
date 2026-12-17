import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { createIdempotencyKey } from '@/shared/api';
import type { PaymentMethod, ShippingAddressInput } from '@/shared/types';

export interface CheckoutRecipientDraft {
  recipientName: string;
  recipientPhone: string;
  shippingAddress: ShippingAddressInput;
  note: string;
}

export interface CheckoutDraftState {
  recipient: CheckoutRecipientDraft;
  paymentMethod: PaymentMethod | null;
  idempotencyKey: string;
  confirmedTotalVnd: number | null;
}

export interface CheckoutDraftContextValue {
  draft: CheckoutDraftState;
  updateRecipient: (patch: Partial<CheckoutRecipientDraft>) => void;
  updateShippingAddress: (patch: Partial<ShippingAddressInput>) => void;
  setPaymentMethod: (method: PaymentMethod | null) => void;
  setConfirmedTotalVnd: (totalVnd: number | null) => void;
  regenerateIdempotencyKey: () => string;
  resetDraft: () => void;
}

const CHECKOUT_DRAFT_STORAGE_KEY = 'taman_checkout_draft_v1';

const EMPTY_SHIPPING_ADDRESS: ShippingAddressInput = {
  provinceCode: '',
  provinceName: '',
  districtCode: '',
  districtName: '',
  wardCode: '',
  wardName: '',
  streetAddress: '',
};

const EMPTY_RECIPIENT: CheckoutRecipientDraft = {
  recipientName: '',
  recipientPhone: '',
  shippingAddress: { ...EMPTY_SHIPPING_ADDRESS },
  note: '',
};

function createInitialDraft(): CheckoutDraftState {
  return {
    recipient: {
      ...EMPTY_RECIPIENT,
      shippingAddress: { ...EMPTY_SHIPPING_ADDRESS },
    },
    paymentMethod: null,
    idempotencyKey: createIdempotencyKey(),
    confirmedTotalVnd: null,
  };
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function isPaymentMethod(value: unknown): value is PaymentMethod {
  return value === 'Cod' || value === 'VietQr';
}

function readDraftFromSession(): CheckoutDraftState {
  if (typeof window === 'undefined') {
    return createInitialDraft();
  }

  try {
    const raw = window.sessionStorage.getItem(CHECKOUT_DRAFT_STORAGE_KEY);
    if (!raw) {
      return createInitialDraft();
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return createInitialDraft();
    }

    const record = parsed as Record<string, unknown>;
    const rawRecipient =
      record.recipient && typeof record.recipient === 'object'
        ? (record.recipient as Record<string, unknown>)
        : {};
    const rawAddress =
      rawRecipient.shippingAddress && typeof rawRecipient.shippingAddress === 'object'
        ? (rawRecipient.shippingAddress as Record<string, unknown>)
        : {};

    const idempotencyKey =
      typeof record.idempotencyKey === 'string' && record.idempotencyKey.trim().length > 0
        ? record.idempotencyKey
        : createIdempotencyKey();

    const confirmedTotalVnd =
      typeof record.confirmedTotalVnd === 'number' && Number.isFinite(record.confirmedTotalVnd)
        ? record.confirmedTotalVnd
        : null;

    return {
      recipient: {
        recipientName: readString(rawRecipient.recipientName),
        recipientPhone: readString(rawRecipient.recipientPhone),
        shippingAddress: {
          provinceCode: readString(rawAddress.provinceCode),
          provinceName: readString(rawAddress.provinceName),
          districtCode: readString(rawAddress.districtCode),
          districtName: readString(rawAddress.districtName),
          wardCode: readString(rawAddress.wardCode),
          wardName: readString(rawAddress.wardName),
          streetAddress: readString(rawAddress.streetAddress),
        },
        note: readString(rawRecipient.note),
      },
      paymentMethod: isPaymentMethod(record.paymentMethod) ? record.paymentMethod : null,
      idempotencyKey,
      confirmedTotalVnd,
    };
  } catch {
    return createInitialDraft();
  }
}

function writeDraftToSession(draft: CheckoutDraftState): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.sessionStorage.setItem(CHECKOUT_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Ignore sessionStorage unavailability errors.
  }
}

const CheckoutDraftContext = createContext<CheckoutDraftContextValue | null>(null);

export function CheckoutDraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<CheckoutDraftState>(() => readDraftFromSession());

  useEffect(() => {
    writeDraftToSession(draft);
  }, [draft]);

  const updateRecipient = useCallback((patch: Partial<CheckoutRecipientDraft>) => {
    setDraft((prev) => ({
      ...prev,
      recipient: {
        ...prev.recipient,
        ...patch,
        shippingAddress: patch.shippingAddress
          ? { ...prev.recipient.shippingAddress, ...patch.shippingAddress }
          : prev.recipient.shippingAddress,
      },
      confirmedTotalVnd: null,
    }));
  }, []);

  const updateShippingAddress = useCallback((patch: Partial<ShippingAddressInput>) => {
    setDraft((prev) => ({
      ...prev,
      recipient: {
        ...prev.recipient,
        shippingAddress: {
          ...prev.recipient.shippingAddress,
          ...patch,
        },
      },
      confirmedTotalVnd: null,
    }));
  }, []);

  const setPaymentMethod = useCallback((method: PaymentMethod | null) => {
    setDraft((prev) => ({
      ...prev,
      paymentMethod: method,
    }));
  }, []);

  const setConfirmedTotalVnd = useCallback((totalVnd: number | null) => {
    setDraft((prev) => ({
      ...prev,
      confirmedTotalVnd: totalVnd,
    }));
  }, []);

  const regenerateIdempotencyKey = useCallback(() => {
    const nextKey = createIdempotencyKey();
    setDraft((prev) => ({
      ...prev,
      idempotencyKey: nextKey,
    }));
    return nextKey;
  }, []);

  const resetDraft = useCallback(() => {
    const fresh = createInitialDraft();
    setDraft(fresh);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(CHECKOUT_DRAFT_STORAGE_KEY);
      } catch {
        // Ignore storage errors.
      }
    }
  }, []);

  const value = useMemo<CheckoutDraftContextValue>(
    () => ({
      draft,
      updateRecipient,
      updateShippingAddress,
      setPaymentMethod,
      setConfirmedTotalVnd,
      regenerateIdempotencyKey,
      resetDraft,
    }),
    [
      draft,
      updateRecipient,
      updateShippingAddress,
      setPaymentMethod,
      setConfirmedTotalVnd,
      regenerateIdempotencyKey,
      resetDraft,
    ],
  );

  return <CheckoutDraftContext.Provider value={value}>{children}</CheckoutDraftContext.Provider>;
}

export function useCheckoutDraft(): CheckoutDraftContextValue {
  const context = useContext(CheckoutDraftContext);
  if (!context) {
    throw new Error('useCheckoutDraft must be used within a CheckoutDraftProvider');
  }
  return context;
}
