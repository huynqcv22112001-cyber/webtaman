import { useId, useState } from 'react';
import styles from './StarRating.module.css';

const STAR_PATH =
  'M12 2.25l2.92 5.92 6.53.95-4.72 4.6 1.11 6.5L12 17.15l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.25z';

const RATING_LABELS: Record<number, string> = {
  1: 'Rất tệ',
  2: 'Không hài lòng',
  3: 'Bình thường',
  4: 'Hài lòng',
  5: 'Tuyệt vời',
};

export interface StarRatingProps {
  value: number;
  size?: number;
  className?: string;
}

export function StarRating({ value, size = 16, className }: StarRatingProps) {
  const uid = useId();
  const safeVal = Number.isFinite(value) ? Math.min(5, Math.max(0, value)) : 0;

  return (
    <span
      className={`${styles.row}${className ? ` ${className}` : ''}`}
      aria-label={`${safeVal.toFixed(1)} trên 5 sao`}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const fillRatio = Math.min(1, Math.max(0, safeVal - (star - 1)));
        const gradId = `${uid}-star-${star}`;
        const pct = `${Math.round(fillRatio * 100)}%`;

        return (
          <svg
            key={star}
            width={size}
            height={size}
            viewBox="0 0 24 24"
            className={styles.starSvg}
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset={pct} stopColor="#F59E0B" />
                <stop offset={pct} stopColor="#DCE4DF" />
              </linearGradient>
            </defs>
            <path d={STAR_PATH} fill={`url(#${gradId})`} />
          </svg>
        );
      })}
    </span>
  );
}

export interface StarRatingPickerProps {
  value: number;
  onChange: (nextRating: number) => void;
  disabled?: boolean;
}

export function StarRatingPicker({ value, onChange, disabled }: StarRatingPickerProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const displayValue = hovered ?? value;

  return (
    <div
      className={styles.pickerRow}
      role="radiogroup"
      aria-label="Chọn số sao đánh giá"
      onMouseLeave={() => setHovered(null)}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const isFilled = star <= displayValue;
        const isSelected = star === value;
        return (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={isSelected}
            aria-label={`${star} sao - ${RATING_LABELS[star]}`}
            className={styles.pickerBtn}
            disabled={disabled}
            onMouseEnter={() => setHovered(star)}
            onClick={() => onChange(star)}
          >
            <svg width={28} height={28} viewBox="0 0 24 24" className={styles.starSvg} aria-hidden="true">
              <path d={STAR_PATH} fill={isFilled ? '#F59E0B' : '#DCE4DF'} />
            </svg>
          </button>
        );
      })}
      <span className={styles.pickerLabel}>{RATING_LABELS[displayValue] ?? ''}</span>
    </div>
  );
}
