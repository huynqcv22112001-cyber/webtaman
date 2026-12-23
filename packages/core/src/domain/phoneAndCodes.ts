import { DomainError } from '../http/index.ts';

/**
 * Unambiguous uppercase alphanumeric alphabet (32 chars = 2^5, zero modulo bias)
 * matching C# OrdersEndpoints.OrderCodeAlphabet (excludes 0, O, 1, I).
 */
export const ORDER_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const HEX_UPPER_ALPHABET = '0123456789ABCDEF';
const HEX_LOWER_ALPHABET = '0123456789abcdef';

export const VIETNAM_UTC_OFFSET_HOURS = 7;
export const VIETNAM_UTC_OFFSET_MS = VIETNAM_UTC_OFFSET_HOURS * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface VietnamDateWindow {
  /** "yyyy-MM-dd" for day windows or "yyyy-MM" for month windows. */
  dateLabel: string;
  /** Inclusive UTC start in ISO-8601 format. */
  fromUtc: string;
  /** Exclusive UTC end (start of next VN day/month) in ISO-8601 format. */
  toUtc: string;
  /** Inclusive UTC end (1ms prior to toUtc) in ISO-8601 format, matching C# dayEndUtc.AddTicks(-1). */
  toInclusiveUtc: string;
}

/**
 * Deterministic en-US grouping matching C# InvariantCulture `:N0` formatting (e.g. 295400 -> "295,400").
 */
export function formatVndNumber(amount: number): string {
  return Math.trunc(amount).toLocaleString('en-US');
}

/**
 * Ensures an integer value stays within JavaScript's exact safe integer range (equivalent to C# checked arithmetic).
 */
export function assertSafeInteger(value: number, label = 'Giá trị số nguyên'): number {
  if (!Number.isSafeInteger(value)) {
    throw new DomainError({
      status: 400,
      errorCode: 'INTEGER_OVERFLOW',
      title: 'Giá trị vượt quá giới hạn cho phép',
      detail: `${label} vượt quá phạm vi số nguyên an toàn.`,
    });
  }
  return value;
}

/**
 * Cryptographically secure random string generator backed exclusively by Web Crypto `crypto.getRandomValues`.
 * Uses rejection sampling to eliminate modulo bias for arbitrary alphabet lengths.
 */
function randomAlphabetString(alphabet: string, length: number): string {
  const alphabetSize = alphabet.length;
  const maxValidByte = Math.floor(256 / alphabetSize) * alphabetSize;
  const chars: string[] = [];
  const buf = new Uint8Array(Math.max(length * 2, 16));

  while (chars.length < length) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && chars.length < length; i++) {
      const byte = buf[i];
      if (byte < maxValidByte) {
        chars.push(alphabet[byte % alphabetSize]);
      }
    }
  }

  return chars.join('');
}

/**
 * Formats a UTC instant as `YYYYMMDD` in Vietnam timezone (UTC+7).
 */
export function formatVietnamDateYyyyMmDd(now: Date = new Date()): string {
  const vn = new Date(now.getTime() + VIETNAM_UTC_OFFSET_MS);
  const year = vn.getUTCFullYear();
  const month = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const day = String(vn.getUTCDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

/**
 * Generates a retail order public code (`TA-YYYYMMDD-XXXX`) in Vietnam time (UTC+7)
 * using `crypto.getRandomValues`.
 */
export function generatePublicOrderCode(now: Date = new Date()): string {
  const datePrefix = formatVietnamDateYyyyMmDd(now);
  const suffix = randomAlphabetString(ORDER_CODE_ALPHABET, 4);
  return `TA-${datePrefix}-${suffix}`;
}

/**
 * Generates an inventory receipt reference code (`PN-YYYYMMDD-XXXX`) in Vietnam time (UTC+7)
 * using `crypto.getRandomValues`.
 */
export function generateInventoryReceiptCode(now: Date = new Date()): string {
  const datePrefix = formatVietnamDateYyyyMmDd(now);
  const suffix = randomAlphabetString(HEX_UPPER_ALPHABET, 4);
  return `PN-${datePrefix}-${suffix}`;
}

/**
 * Generates a wholesale sample order code (`SI-MAU-{32-hex}` or `SI-MAU-{id}` when an id is provided)
 * matching C# `WholesaleEndpoints` (`$"SI-MAU-{Guid.NewGuid():N}"`).
 */
export function generateWholesaleSampleOrderCode(id?: string | null): string {
  const cleaned = (id ?? '').replace(/[^a-zA-Z0-9]/g, '').trim();
  if (cleaned.length > 0) {
    return `SI-MAU-${cleaned}`;
  }
  return `SI-MAU-${randomAlphabetString(HEX_LOWER_ALPHABET, 32)}`;
}

/**
 * Attempts to normalize a Vietnamese phone number to a 10-digit string starting with `0`.
 * Accepts spaces, dots, hyphens, `+84...`, or `84...` (11 digits).
 * Returns `null` if invalid.
 */
export function tryNormalizeVietnamesePhone(rawPhone: string | null | undefined): string | null {
  let digits = (rawPhone ?? '').replace(/\D/g, '');
  if (digits.startsWith('84') && digits.length === 11) {
    digits = `0${digits.slice(2)}`;
  }

  if (digits.length !== 10 || !digits.startsWith('0')) {
    return null;
  }

  return digits;
}

/**
 * Normalizes and validates a Vietnamese 10-digit phone number.
 * Throws `DomainError` 400 `INVALID_PHONE_NUMBER` matching C# `OrdersEndpoints.NormalizeAndValidateVietnamesePhone`.
 */
export function normalizeVietnamesePhone(rawPhone: string | null | undefined): string {
  const normalized = tryNormalizeVietnamesePhone(rawPhone);
  if (normalized === null) {
    throw new DomainError({
      status: 400,
      errorCode: 'INVALID_PHONE_NUMBER',
      title: 'Số điện thoại không hợp lệ',
      detail: 'Vui lòng nhập số điện thoại Việt Nam gồm 10 chữ số (ví dụ: 0901234567).',
    });
  }
  return normalized;
}

/**
 * Computes the UTC start/end window for a Vietnam (UTC+7) calendar day.
 * When `dateStr` is provided, requires strict `yyyy-MM-dd` format and valid calendar date,
 * throwing `DomainError` 400 `INVALID_DATE_PARAMETER` otherwise.
 */
export function getVietnamDayWindowUtc(
  dateStr?: string | null,
  now: Date = new Date(),
): VietnamDateWindow {
  let year: number;
  let month: number;
  let day: number;

  const trimmed = dateStr?.trim() ?? '';
  if (!trimmed) {
    const vn = new Date(now.getTime() + VIETNAM_UTC_OFFSET_MS);
    year = vn.getUTCFullYear();
    month = vn.getUTCMonth() + 1;
    day = vn.getUTCDate();
  } else {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (!match) {
      throw invalidDateParameterError();
    }
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);

    const probe = new Date(Date.UTC(year, month - 1, day));
    if (
      probe.getUTCFullYear() !== year ||
      probe.getUTCMonth() + 1 !== month ||
      probe.getUTCDate() !== day
    ) {
      throw invalidDateParameterError();
    }
  }

  const startMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0) - VIETNAM_UTC_OFFSET_MS;
  const endMs = startMs + DAY_MS;

  const dateLabel = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return {
    dateLabel,
    fromUtc: new Date(startMs).toISOString(),
    toUtc: new Date(endMs).toISOString(),
    toInclusiveUtc: new Date(endMs - 1).toISOString(),
  };
}

/**
 * Computes the UTC start/end window for the current Vietnam (UTC+7) calendar month.
 */
export function getVietnamMonthWindowUtc(now: Date = new Date()): VietnamDateWindow {
  const vn = new Date(now.getTime() + VIETNAM_UTC_OFFSET_MS);
  const year = vn.getUTCFullYear();
  const month = vn.getUTCMonth() + 1;

  const startMs = Date.UTC(year, month - 1, 1, 0, 0, 0, 0) - VIETNAM_UTC_OFFSET_MS;
  const endMs = Date.UTC(year, month, 1, 0, 0, 0, 0) - VIETNAM_UTC_OFFSET_MS;

  const dateLabel = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
  return {
    dateLabel,
    fromUtc: new Date(startMs).toISOString(),
    toUtc: new Date(endMs).toISOString(),
    toInclusiveUtc: new Date(endMs - 1).toISOString(),
  };
}

/**
 * Normalizes Vietnamese text for accent-insensitive, case-insensitive search on SQLite/D1.
 * Decomposes Unicode NFD diacritics, folds `đ`/`Đ` to `d`, lowercases, and collapses whitespace.
 */
export function normalizeVietnameseSearch(text: string | null | undefined): string {
  if (!text) {
    return '';
  }
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function invalidDateParameterError(): DomainError {
  return new DomainError({
    status: 400,
    errorCode: 'INVALID_DATE_PARAMETER',
    title: 'Ngày tra cứu không hợp lệ',
    detail: 'Tham số date phải theo định dạng yyyy-MM-dd (ví dụ: 2026-12-09).',
  });
}
