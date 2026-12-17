import type { ReactNode } from 'react';
import styles from './Card.module.css';

export interface CardProps {
  children: ReactNode;
  padding?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function Card({ children, padding = 'md', className }: CardProps) {
  const classes = [styles.card, styles[padding], className]
    .filter(Boolean)
    .join(' ');

  return <div className={classes}>{children}</div>;
}
