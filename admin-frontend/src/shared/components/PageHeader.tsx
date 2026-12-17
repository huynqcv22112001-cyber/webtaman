import type { ReactNode } from 'react';
import styles from './PageHeader.module.css';

export interface PageHeaderProps {
  eyebrow?: ReactNode;
  title: string;
  badge?: ReactNode;
  subtitle?: string;
  actions?: ReactNode;
}

export function PageHeader({
  eyebrow,
  title,
  badge,
  subtitle,
  actions,
}: PageHeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.meta}>
        {eyebrow && <div className={styles.eyebrow}>{eyebrow}</div>}
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{title}</h1>
          {badge}
        </div>
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  );
}
