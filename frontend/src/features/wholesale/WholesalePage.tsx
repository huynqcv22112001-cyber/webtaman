import { Fragment, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { formatVnd } from '@/shared/utils';
import { maxQuantity, type WholesaleCart } from './wholesaleCart';
import { WholesaleCheckout } from './WholesaleCheckout';
import styles from './Wholesale.module.css';

export function QuantityInput({
  name,
  value,
  change,
}: {
  name: string;
  value: number;
  change: (q: number) => void;
}) {
  const [invalid, setInvalid] = useState(false);
  function update(q: number) {
    setInvalid(false);
    change(q);
  }
  return (
    <div>
      <div className={styles.stepper}>
        <button disabled={!value} onClick={() => update(value - 1)} aria-label={'Giảm ' + name}>
          −
        </button>
        <input
          aria-label={'Số lượng ' + name}
          inputMode="numeric"
          type="text"
          value={value}
          aria-invalid={invalid}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const raw = e.target.value;
            if (!/^\d*$/.test(raw) || Number(raw) > maxQuantity) setInvalid(true);
            else update(Number(raw));
          }}
        />
        <button
          disabled={value >= maxQuantity}
          onClick={() => update(value + 1)}
          aria-label={'Tăng ' + name}
        >
          +
        </button>
      </div>
      {invalid && <small role="alert">Nhập số nguyên từ 0 đến {maxQuantity}.</small>}
    </div>
  );
}

export function WholesalePage({ checkout = false }: { checkout?: boolean }) {
  const cart = useOutletContext<WholesaleCart>();
  const [filter, setFilter] = useState<string>('all');
  if (checkout) return <WholesaleCheckout cart={cart} />;

  const { settings, groups, tiers, activeTier, nextTier, maxMilestone, count, subtotal, shipping, total } =
    cart;
  const totalText = total === null ? 'Chưa đủ mốc' : formatVnd(total);
  const progressPct = maxMilestone > 0 ? Math.min((count / maxMilestone) * 100, 100) : 0;

  const progressNotice = nextTier
    ? `Thêm ${nextTier.minQuantity - count} sản phẩm để đạt ${nextTier.label}.`
    : activeTier
      ? activeTier.noticeReached || `Đã đạt ${activeTier.label}.`
      : 'Chưa cấu hình mốc giỏ sỉ.';

  const visibleGroups = groups.filter((g) => filter === 'all' || filter === g.id);

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroInner}>
          <div>
            {settings.heroEyebrow ? <p className={styles.eyebrow}>{settings.heroEyebrow}</p> : null}
            <h1>{settings.heroTitle}</h1>
            <p>{settings.heroSubtitle}</p>
          </div>
          <div className={styles.tiers}>
            {tiers.map((t) => (
              <div key={t.id || t.tierKey}>
                <strong>{t.rangeLabel}</strong>
                <small>{t.description}</small>
              </div>
            ))}
          </div>
        </div>
      </section>
      <div className={styles.columns}>
        <section className={styles.card} aria-labelledby="chon-hang">
          <div className={styles.intro}>
            <h2 id="chon-hang">{settings.catalogHeading}</h2>
            <p>{settings.catalogSubtitle}</p>
            <div className={styles.filters} aria-label="Lọc sản phẩm">
              {[{ id: 'all', label: 'Tất cả' }, ...groups].map((g) => (
                <button
                  key={g.id}
                  aria-pressed={filter === g.id}
                  onClick={() => setFilter(g.id)}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>
          <div className={styles.tableHead}>
            <span>Sản phẩm</span>
            <span>{settings.priceColumnLabel}</span>
            <span>Số lượng</span>
          </div>
          {visibleGroups.map((group) => {
            const groupLines = cart.lines.filter((l) => l.groupId === group.id);
            if (groupLines.length === 0) return null;
            return (
              <Fragment key={group.id}>
                <h3 className={styles.group}>{group.title}</h3>
                {groupLines.map((l) => (
                  <div key={l.sku} className={styles.row} data-selected={l.quantity > 0}>
                    <div className={styles.product}>
                      <img src={l.imageUrl} alt="" width="35" height="43" loading="lazy" />
                      <div>
                        <strong>{l.name}</strong>
                        <small>{l.unit}</small>
                      </div>
                    </div>
                    <strong className={styles.price}>{formatVnd(l.price)}</strong>
                    <QuantityInput
                      name={l.name}
                      value={l.quantity}
                      change={(q) => cart.setQuantity(l.sku, q)}
                    />
                  </div>
                ))}
              </Fragment>
            );
          })}
        </section>
        <aside id="gio-si" tabIndex={-1} className={styles.summary}>
          <div className={styles.summaryHead}>
            <div>
              {settings.cartEyebrow ? <p className={styles.eyebrow}>{settings.cartEyebrow}</p> : null}
              <h2>{settings.cartTitle}</h2>
            </div>
            <button disabled={!count} className={styles.textBtn} onClick={cart.clear}>
              Xóa số lượng
            </button>
          </div>
          <div className={styles.count}>
            <b>{count}</b> sản phẩm <strong>{activeTier ? activeTier.label : 'Chưa đạt mốc'}</strong>
          </div>
          <div className={styles.track}>
            <div className={styles.trackFill} style={{ width: `${progressPct}%` }} />
            {tiers.slice(0, -1).map((t) => (
              <span
                key={t.tierKey}
                className={styles.trackTick}
                style={{ left: `${Math.min(100, (t.minQuantity / maxMilestone) * 100)}%` }}
                aria-hidden="true"
              />
            ))}
          </div>
          <div className={styles.scale}>
            <span className={`${styles.scaleMark} ${styles.scaleMarkStart}`}>0</span>
            {tiers.map((t, idx) => {
              const isLast = idx === tiers.length - 1;
              if (isLast) {
                return (
                  <span key={t.tierKey} className={`${styles.scaleMark} ${styles.scaleMarkEnd}`}>
                    {t.minQuantity}+
                  </span>
                );
              }
              const pct = maxMilestone > 0 ? Math.min(92, Math.max(8, (t.minQuantity / maxMilestone) * 100)) : 50;
              return (
                <span key={t.tierKey} className={styles.scaleMark} style={{ left: `${pct}%` }}>
                  {t.minQuantity}
                </span>
              );
            })}
          </div>
          <p className={styles.notice} aria-live="polite">
            {progressNotice}
          </p>
          <div className={styles.amount}>
            <span>Tiền hàng</span>
            <b>{formatVnd(subtotal)}</b>
          </div>
          <div className={styles.amount}>
            <span>{settings.shippingFeeLabel}</span>
            <b>{shipping === null ? '—' : formatVnd(shipping)}</b>
          </div>
          <div className={styles.total}>
            <span>
              Tổng thanh toán
              {settings.totalSubLabel ? <small>{settings.totalSubLabel}</small> : null}
            </span>
            <strong>{totalText}</strong>
          </div>
          {activeTier ? (
            <Link to="/mua-si/dat-hang" className={styles.primary}>
              Xem bước đặt hàng →
            </Link>
          ) : (
            <button disabled className={styles.primary}>
              Xem bước đặt hàng →
            </button>
          )}
          <div className={styles.badges}>
            {settings.paymentBadges.map((badge) => (
              <span key={badge}>{badge}</span>
            ))}
          </div>
          {settings.footnote ? <p className={styles.footnote}>{settings.footnote}</p> : null}
        </aside>
      </div>
      <div className={styles.mobileBar}>
        <div>
          <small>Tổng thanh toán</small>
          <strong>{totalText}</strong>
        </div>
        <a href="#gio-si" className={styles.primary}>
          Xem giỏ sỉ
        </a>
      </div>
    </div>
  );
}
