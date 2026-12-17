import type { ReactNode } from 'react';
import { AlertIcon, CheckCircleIcon, InfoIcon } from './Icons';
import styles from './Alert.module.css';

export type AlertTone = 'info' | 'warning' | 'success' | 'danger';

export interface AlertProps {
  tone?: AlertTone;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  role?: 'status' | 'alert';
  className?: string;
}

export function Alert({
  tone = 'info',
  title,
  description,
  action,
  role,
  className,
}: AlertProps) {
  const computedRole = role ?? (tone === 'danger' || tone === 'warning' ? 'alert' : 'status');

  const Icon =
    tone === 'success'
      ? CheckCircleIcon
      : tone === 'info'
        ? InfoIcon
        : AlertIcon;

  return (
    <div
      role={computedRole}
      className={[styles.alert, styles[`tone-${tone}`], className ?? '']
        .filter(Boolean)
        .join(' ')}
    >
      <div className={styles.lead}>
        <span className={styles.icon}>
          <Icon size={18} />
        </span>
        <div className={styles.content}>
          <p className={styles.title}>{title}</p>
          {description && <div className={styles.description}>{description}</div>}
        </div>
      </div>
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
}
