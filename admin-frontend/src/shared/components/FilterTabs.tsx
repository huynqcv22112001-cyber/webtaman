import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import styles from './FilterTabs.module.css';

export interface FilterTabItem<T extends string = string> {
  key: T;
  label: string;
  count?: number;
}

export interface FilterTabsProps<T extends string = string> {
  items: ReadonlyArray<FilterTabItem<T>>;
  activeKey: T | null;
  onChange: (key: T) => void;
  ariaLabel: string;
  className?: string;
}

interface IndicatorRect {
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
}

export function FilterTabs<T extends string = string>({
  items,
  activeKey,
  onChange,
  ariaLabel,
  className,
}: FilterTabsProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Map<T, HTMLButtonElement>>(new Map());
  const hasMeasuredOnceRef = useRef(false);

  const [indicator, setIndicator] = useState<IndicatorRect>({
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    visible: false,
  });
  const [animateIndicator, setAnimateIndicator] = useState(false);

  const measureActive = useCallback(
    (allowAnimation: boolean) => {
      if (activeKey === null) {
        setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
        return;
      }

      const activeBtn = buttonRefs.current.get(activeKey);
      if (!activeBtn) {
        setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
        return;
      }

      const next: IndicatorRect = {
        x: activeBtn.offsetLeft,
        y: activeBtn.offsetTop,
        width: activeBtn.offsetWidth,
        height: activeBtn.offsetHeight,
        visible: activeBtn.offsetWidth > 0 && activeBtn.offsetHeight > 0,
      };

      setAnimateIndicator(allowAnimation && hasMeasuredOnceRef.current);
      setIndicator((prev) =>
        prev.x === next.x &&
        prev.y === next.y &&
        prev.width === next.width &&
        prev.height === next.height &&
        prev.visible === next.visible
          ? prev
          : next,
      );

      if (next.visible) {
        hasMeasuredOnceRef.current = true;
      }
    },
    [activeKey],
  );

  // Measure immediately on activeKey or item counts/labels change
  useLayoutEffect(() => {
    measureActive(true);
  }, [measureActive, items]);

  // Keep indicator aligned on container resize, font load, or wrapping changes
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleResize = () => {
      measureActive(false);
    };

    const observer = new ResizeObserver(handleResize);
    observer.observe(container);
    for (const btn of buttonRefs.current.values()) {
      observer.observe(btn);
    }

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(handleResize);
    }

    return () => {
      observer.disconnect();
    };
  }, [measureActive, items]);

  return (
    <div
      ref={containerRef}
      className={`${styles.tabList} ${className ?? ''}`}
      role="tablist"
      aria-label={ariaLabel}
    >
      <span
        aria-hidden="true"
        className={`${styles.indicator} ${animateIndicator ? styles.indicatorAnimated : ''}`}
        style={{
          width: indicator.width,
          height: indicator.height,
          transform: `translate3d(${indicator.x}px, ${indicator.y}px, 0)`,
          opacity: indicator.visible ? 1 : 0,
        }}
      />

      {items.map((item) => {
        const active = item.key === activeKey;
        return (
          <button
            key={item.key}
            ref={(el) => {
              if (el) {
                buttonRefs.current.set(item.key, el);
              } else {
                buttonRefs.current.delete(item.key);
              }
            }}
            type="button"
            role="tab"
            aria-selected={active}
            className={`${styles.tab} ${active ? styles.tabActive : ''}`}
            onClick={() => onChange(item.key)}
          >
            <span className={styles.label}>{item.label}</span>
            {item.count !== undefined && <span className={styles.count}>{item.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
