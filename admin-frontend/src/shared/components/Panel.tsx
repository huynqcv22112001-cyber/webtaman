import type { ReactNode } from 'react';
import styles from './Panel.module.css';

export interface PanelProps {
  title?: string;
  subtitle?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  noPadding?: boolean;
  className?: string;
  children: ReactNode;
}

export function Panel({
  title,
  subtitle,
  icon,
  actions,
  footer,
  noPadding = false,
  className,
  children,
}: PanelProps) {
  return (
    <section className={[styles.panel, className ?? ''].filter(Boolean).join(' ')}>
      {(title || subtitle || actions) && (
        <header className={styles.header}>
          <div className={styles.headerMeta}>
            {title && (
              <div className={styles.titleRow}>
                {icon && <span className={styles.titleIcon}>{icon}</span>}
                <h2 className={styles.title}>{title}</h2>
              </div>
            )}
            {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
          </div>
          {actions && <div className={styles.actions}>{actions}</div>}
        </header>
      )}
      <div className={noPadding ? styles.bodyFlush : styles.body}>{children}</div>
      {footer && <footer className={styles.footer}>{footer}</footer>}
    </section>
  );
}
