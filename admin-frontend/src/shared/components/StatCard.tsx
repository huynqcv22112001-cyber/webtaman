import { memo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { BadgeTone } from '@/shared/utils';
import styles from './StatCard.module.css';

export interface StatCardProps {
  label: string;
  value: string | number;
  caption?: string;
  tone?: BadgeTone;
  icon?: ReactNode;
  to?: string;
  onClick?: () => void;
  active?: boolean;
}

export const StatCard = memo(function StatCard({
  label,
  value,
  caption,
  tone = 'neutral',
  icon,
  to,
  onClick,
  active = false,
}: StatCardProps) {
  const content = (
    <>
      <div className={styles.top}>
        <span className={styles.label}>{label}</span>
        {icon && <span className={styles.iconWrap}>{icon}</span>}
      </div>
      <div className={styles.value}>{value}</div>
      {caption && <p className={styles.caption}>{caption}</p>}
    </>
  );

  const classes = [
    styles.card,
    styles[`tone-${tone}`],
    to || onClick ? styles.clickable : '',
    active ? styles.active : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (to) {
    return (
      <Link to={to} className={classes}>
        {content}
      </Link>
    );
  }

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={`${classes} ${styles.buttonCard}`}>
        {content}
      </button>
    );
  }

  return <article className={classes}>{content}</article>;
});
