import type { ReactNode } from 'react';
import type { BadgeTone } from '@/shared/utils';
import styles from './Badge.module.css';

export interface BadgeProps {
  tone?: BadgeTone;
  withDot?: boolean;
  mono?: boolean;
  className?: string;
  children: ReactNode;
}

export function Badge({
  tone = 'neutral',
  withDot = false,
  mono = false,
  className,
  children,
}: BadgeProps) {
  const classes = [
    styles.badge,
    styles[`tone-${tone}`],
    mono ? styles.mono : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={classes}>
      {withDot && <span className={styles.dot} aria-hidden="true" />}
      {children}
    </span>
  );
}
