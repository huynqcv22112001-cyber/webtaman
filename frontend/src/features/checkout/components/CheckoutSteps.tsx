import { Link } from 'react-router-dom';
import styles from './CheckoutSteps.module.css';

export type CheckoutStepKey = 'cart' | 'shipping' | 'review';

interface CheckoutStepsProps {
  currentStep: CheckoutStepKey;
}

const STEPS: ReadonlyArray<{ key: CheckoutStepKey; number: number; label: string; to: string }> = [
  { key: 'cart', number: 1, label: 'Giỏ hàng', to: '/gio-hang' },
  { key: 'shipping', number: 2, label: 'Thông tin nhận hàng', to: '/dat-hang/nhan-hang' },
  { key: 'review', number: 3, label: 'Xem lại & thanh toán', to: '/dat-hang/xem-lai' },
];

export function CheckoutSteps({ currentStep }: CheckoutStepsProps) {
  const activeIndex = STEPS.findIndex((step) => step.key === currentStep);

  return (
    <nav className={styles.nav} aria-label="Các bước đặt hàng">
      <ol className={styles.list}>
        {STEPS.map((step, index) => {
          const isCurrent = index === activeIndex;
          const isCompleted = index < activeIndex;

          return (
            <li
              key={step.key}
              className={`${styles.item} ${isCompleted ? styles.completed : ''}`}
            >
              {isCurrent ? (
                <span className={styles.current} aria-current="step">
                  <span className={styles.badge}>{step.number}</span>
                  <span>{step.label}</span>
                </span>
              ) : isCompleted ? (
                <Link to={step.to} className={styles.link}>
                  <span className={styles.badge}>{step.number}</span>
                  <span>{step.label}</span>
                </Link>
              ) : (
                <span className={styles.upcoming}>
                  <span className={styles.badge}>{step.number}</span>
                  <span>{step.label}</span>
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
