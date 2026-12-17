const vndFormatter = new Intl.NumberFormat('vi-VN', {
  maximumFractionDigits: 0,
});

const dateTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/**
 * Formats an integer VND amount using Vietnamese thousand separators,
 * e.g. 265400 -> "265.400 ₫". Returns "Chưa có giá" when null/undefined.
 */
export function formatVnd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return 'Chưa có giá';
  }
  const rounded = Math.round(amount);
  return `${vndFormatter.format(rounded)} ₫`;
}

/**
 * Formats an ISO-8601 timestamp into readable Vietnamese local date & time,
 * e.g. "21:15, 07/12/2026". Falls back to the input string if unparseable.
 */
export function formatDateTimeVi(isoString: string): string {
  if (!isoString || !isoString.trim()) {
    return '';
  }

  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }

  const parts = dateTimeFormatter.formatToParts(date);
  const getPart = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';

  const hour = getPart('hour');
  const minute = getPart('minute');
  const day = getPart('day');
  const month = getPart('month');
  const year = getPart('year');

  if (hour && minute && day && month && year) {
    return `${hour}:${minute}, ${day}/${month}/${year}`;
  }

  return dateTimeFormatter.format(date);
}
