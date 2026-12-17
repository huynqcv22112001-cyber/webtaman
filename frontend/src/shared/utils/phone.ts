/**
 * Normalizes a Vietnamese phone number string by stripping whitespace/punctuation
 * and converting a leading +84 / 84 country prefix to 0 while keeping leading zero intact.
 */
export function normalizeVietnamesePhone(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }

  const hasPlus84 = trimmed.startsWith('+84');
  const digits = trimmed.replace(/\D/g, '');

  if (hasPlus84 && digits.startsWith('84') && digits.length >= 11) {
    return `0${digits.slice(2)}`;
  }

  if (digits.startsWith('84') && digits.length === 11) {
    return `0${digits.slice(2)}`;
  }

  return digits;
}

/**
 * Validates that a phone number normalizes to a 10-digit Vietnamese phone starting with 0.
 */
export function isValidVietnamesePhone(raw: string): boolean {
  const normalized = normalizeVietnamesePhone(raw);
  return /^0\d{9}$/.test(normalized);
}
