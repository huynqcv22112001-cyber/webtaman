import styles from './QuantitySelector.module.css';

export interface QuantitySelectorProps {
  value: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  ariaLabel?: string;
  onChange: (next: number) => void;
}

export function QuantitySelector({
  value,
  min = 1,
  max = 99,
  disabled = false,
  ariaLabel = 'Số lượng',
  onChange,
}: QuantitySelectorProps) {
  const safeMin = Math.min(min, max);
  const safeMax = Math.max(min, max);
  const current = Math.min(safeMax, Math.max(safeMin, Math.trunc(value)));

  const canDecrement = !disabled && current > safeMin;
  const canIncrement = !disabled && current < safeMax;

  const handleDecrement = () => {
    if (canDecrement) {
      onChange(current - 1);
    }
  };

  const handleIncrement = () => {
    if (canIncrement) {
      onChange(current + 1);
    }
  };

  return (
    <div
      className={disabled ? `${styles.selector} ${styles.disabled}` : styles.selector}
      role="group"
      aria-label={ariaLabel}
    >
      <button
        type="button"
        className={styles.stepButton}
        onClick={handleDecrement}
        disabled={!canDecrement}
        aria-label={`Giảm ${ariaLabel.toLowerCase()}`}
      >
        <span aria-hidden="true">−</span>
      </button>

      <output className={styles.value} aria-live="polite" aria-atomic="true">
        {current}
      </output>

      <button
        type="button"
        className={styles.stepButton}
        onClick={handleIncrement}
        disabled={!canIncrement}
        aria-label={`Tăng ${ariaLabel.toLowerCase()}`}
      >
        <span aria-hidden="true">+</span>
      </button>
    </div>
  );
}
