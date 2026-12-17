import type { ReactNode } from 'react';
import styles from './Alert.module.css';

export interface AlertProps {
  tone?: 'info' | 'success' | 'warning' | 'danger';
  title?: string;
  children: ReactNode;
  className?: string;
}

function ToneIcon({ tone }: { tone: NonNullable<AlertProps['tone']> }) {
  if (tone === 'success') {
    return (
      <svg
        className={styles.icon}
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth="1.75" />
        <path
          d="M6.5 10.2 8.9 12.6 13.7 7.6"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (tone === 'warning') {
    return (
      <svg
        className={styles.icon}
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M9.13 3.5a1 1 0 0 1 1.74 0l7 12.25A1 1 0 0 1 17 17.25H3a1 1 0 0 1-.87-1.5l7-12.25Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path d="M10 8v4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        <circle cx="10" cy="14.25" r="0.9" fill="currentColor" />
      </svg>
    );
  }

  if (tone === 'danger') {
    return (
      <svg
        className={styles.icon}
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth="1.75" />
        <path
          d="M10 6.5v4.2"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <circle cx="10" cy="13.5" r="0.95" fill="currentColor" />
      </svg>
    );
  }

  return (
    <svg
      className={styles.icon}
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth="1.75" />
      <path d="M10 9.2v4.3" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="10" cy="6.6" r="0.95" fill="currentColor" />
    </svg>
  );
}

export function Alert({
  tone = 'info',
  title,
  children,
  className,
}: AlertProps) {
  const classes = [styles.alert, styles[tone], className]
    .filter(Boolean)
    .join(' ');
  const role = tone === 'danger' || tone === 'warning' ? 'alert' : 'status';

  return (
    <div className={classes} role={role}>
      <ToneIcon tone={tone} />
      <div className={styles.body}>
        {title ? <p className={styles.title}>{title}</p> : null}
        <div className={styles.content}>{children}</div>
      </div>
    </div>
  );
}
