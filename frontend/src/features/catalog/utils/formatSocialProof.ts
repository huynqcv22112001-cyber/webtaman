export function formatSoldCount(count: number | null | undefined): string {
  const safe = typeof count === 'number' && Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  if (safe < 1000) {
    return String(safe);
  }
  const thousands = Math.floor((safe / 1000) * 10) / 10;
  if (Number.isInteger(thousands)) {
    return `${thousands}k`;
  }
  return `${thousands.toFixed(1).replace('.', ',')}k`;
}

export function formatReviewDateTime(isoUtc: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);

    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
  } catch {
    return isoUtc.slice(0, 16).replace('T', ' ');
  }
}

export function getReviewerInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'K';
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length === 1) {
    return words[0].slice(0, 1).toUpperCase();
  }
  const lastWord = words[words.length - 1];
  return lastWord.slice(0, 1).toUpperCase();
}
