import { memo, type ReactNode } from 'react';
import styles from './DataTableShell.module.css';

export interface DataTableColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
}

export interface DataTableShellProps {
  columns: DataTableColumn[];
  toolbar?: ReactNode;
  footer?: ReactNode;
  /** True only on cold initial load before any rows exist (shows skeleton). */
  isLoading?: boolean;
  /** True during background revalidation or filter change (keeps existing rows visible). */
  isRefreshing?: boolean;
  isEmpty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  skeletonRowCount?: number;
  minWidth?: number;
  /** Optional filter/tab key to trigger a subtle enter transition when switching views. */
  transitionKey?: string;
  children: ReactNode;
}

export const DataTableShell = memo(function DataTableShell({
  columns,
  toolbar,
  footer,
  isLoading = false,
  isRefreshing = false,
  isEmpty = false,
  emptyTitle = 'Không có bản ghi phù hợp',
  emptyDescription = 'Thử điều chỉnh bộ lọc tìm kiếm hoặc làm mới dữ liệu từ hệ thống.',
  emptyAction,
  skeletonRowCount = 5,
  minWidth = 760,
  transitionKey,
  children,
}: DataTableShellProps) {
  return (
    <div className={styles.shell} aria-busy={isLoading || isRefreshing || undefined}>
      {toolbar && <div className={styles.toolbar}>{toolbar}</div>}

      <div className={styles.bodyWrap}>
        {isRefreshing && !isLoading && (
          <div className={styles.refreshTrack} aria-hidden="true">
            <div className={styles.refreshBar} />
          </div>
        )}

        {isLoading ? (
          <div className={styles.scrollArea}>
            <table className={styles.table} style={{ minWidth }}>
              <thead>
                <tr>
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      className={col.align === 'right' ? styles.alignRight : undefined}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: skeletonRowCount }).map((_, rowIdx) => (
                  <tr key={rowIdx}>
                    {columns.map((col) => (
                      <td key={col.key}>
                        <div className={styles.skeletonRow} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : isEmpty ? (
          <div
            key={transitionKey ? `empty-${transitionKey}` : undefined}
            className={`${styles.stateBox} ${transitionKey ? styles.contentEnter : ''} ${isRefreshing ? styles.dimmed : ''}`}
          >
            <p className={styles.stateTitle}>{emptyTitle}</p>
            <p className={styles.stateDesc}>{emptyDescription}</p>
            {emptyAction}
          </div>
        ) : (
          <div className={`${styles.scrollArea} ${isRefreshing ? styles.dimmed : ''}`}>
            <table className={styles.table} style={{ minWidth }}>
              <thead>
                <tr>
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      className={col.align === 'right' ? styles.alignRight : undefined}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody
                key={transitionKey ? `rows-${transitionKey}` : undefined}
                className={transitionKey ? styles.contentEnter : undefined}
              >
                {children}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {footer && <div className={styles.footer}>{footer}</div>}
    </div>
  );
});
