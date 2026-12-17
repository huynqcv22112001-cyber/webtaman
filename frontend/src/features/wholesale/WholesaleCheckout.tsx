import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { createIdempotencyKey, httpClient } from '@/shared/api';
import { formatVnd, isValidVietnamesePhone } from '@/shared/utils';
import { QuantityInput } from './WholesalePage';
import type { WholesaleCart } from './wholesaleCart';
import styles from './Wholesale.module.css';

interface Receipt { code: string; total: number; method: string }
export function WholesaleCheckout({ cart }: { cart: WholesaleCart }) {
  const [shop, setShop] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [method, setMethod] = useState('COD');
  const [review, setReview] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [key, setKey] = useState(createIdempotencyKey);
  const selected = cart.lines.filter(l => l.quantity > 0);
  function showReview(e: FormEvent) {
    e.preventDefault();
    if (!shop.trim() || !address.trim() || !isValidVietnamesePhone(phone)) {
      setError('Kiểm tra tên tiệm, địa chỉ và số điện thoại Việt Nam gồm 10 chữ số.');
      return;
    }
    setError(''); setReview(true); setKey(createIdempotencyKey);
  }
  async function confirm() {
    if (sending || cart.total === null) return;
    setSending(true); setError('');
    try {
      const saved = await httpClient.post<Receipt>('/api/wholesale/sample-orders', {
        key, shop, phone, address, note, method, total: cart.total,
        items: selected.map(l => ({ sku: l.sku, quantity: l.quantity, price: l.price })),
      });
      setReceipt(saved); cart.clear();
    } catch (e) { setError(e instanceof Error ? e.message : 'Chưa thể tạo đơn mẫu. Vui lòng thử lại.'); }
    finally { setSending(false); }
  }
  return <section className={styles.checkout}>
    <Link to="/mua-si">← Chọn sản phẩm sỉ</Link>
    <div className={styles.checkoutCard}>
      <p className={styles.eyebrow}>{cart.settings.checkoutEyebrow || 'ĐẶT SỈ · BẢN THỬ'}</p>
      <h1>{receipt ? 'Đã ghi nhận đơn sỉ mẫu' : review ? 'Rà lại đơn sỉ' : 'Thông tin nhận hàng'}</h1>
      {receipt ? <><p>Mã đơn <strong>{receipt.code}</strong></p><div className={styles.total}>Tổng thanh toán mẫu <strong>{formatVnd(receipt.total)}</strong></div>
        <p>{receipt.method === 'COD' ? 'Chờ thu COD' : 'Chờ chuyển khoản'} · Đơn mô phỏng. Vui lòng không chuyển tiền.</p>
        <Link className={styles.primary} to="/mua-si">Tạo giỏ sỉ mới</Link></> :
      <>
        <p>{cart.settings.checkoutNotice || 'Vui lòng dùng thông tin tiệm mẫu để thử luồng đặt sỉ.'}</p>
        {review ? <><p><b>{shop}</b> · {phone}<br/>{address}{note && <><br/>{note}</>}</p><p>Thanh toán bằng {method}</p>
          <button disabled={sending} className={styles.textBtn} onClick={() => setReview(false)}>Sửa thông tin</button></> :
          <form id="shop-details" onSubmit={showReview} className={styles.form}>
            <label>Tên tiệm<input required maxLength={150} value={shop} onChange={e=>setShop(e.target.value)} /></label>
            <label>Số điện thoại<input required type="tel" maxLength={20} value={phone} onChange={e=>setPhone(e.target.value)} /></label>
            <label>Địa chỉ nhận hàng<input required maxLength={400} value={address} onChange={e=>setAddress(e.target.value)} /></label>
            <label>Ghi chú (nếu có)<textarea maxLength={1000} value={note} onChange={e=>setNote(e.target.value)} /></label>
            <fieldset><legend>Phương thức thanh toán</legend>{['COD','VietQR'].map(m=><label key={m}><input type="radio" name="payment" checked={method===m} onChange={()=>setMethod(m)}/> {m}</label>)}</fieldset>
          </form>}
        <h2>Giỏ sỉ · {cart.count} sản phẩm</h2>
        {selected.map(l=><div className={styles.reviewLine} key={l.sku}><div><strong>{l.name}</strong><small>{l.unit} · {formatVnd(l.price)} × {l.quantity}</small></div>
          {!sending && <QuantityInput name={l.name} value={l.quantity} change={q=>{cart.setQuantity(l.sku,q);setKey(createIdempotencyKey());}}/>}
          <b>{formatVnd(l.price*l.quantity)}</b></div>)}
        <div className={styles.amount}>Tiền hàng<b>{formatVnd(cart.subtotal)}</b></div>
        <div className={styles.amount}>{cart.settings.shippingFeeLabel || 'Phí giao mẫu'}<b>{cart.shipping === null ? '—' : formatVnd(cart.shipping)}</b></div>
        <div className={styles.total}>Tổng thanh toán<strong>{cart.total === null ? 'Chưa đủ mốc' : formatVnd(cart.total)}</strong></div>
        {error && <p role="alert">{error}</p>}
        {review ? <button disabled={sending || cart.total === null} className={styles.primary} onClick={confirm}>{sending ? 'Đang ghi nhận…' : 'Xác nhận đơn sỉ mẫu'}</button> :
        <button disabled={cart.total === null} form="shop-details" className={styles.primary}>Rà lại đơn sỉ →</button>}
      </>}
    </div>
  </section>;
}
