import { useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Alert, Badge, Button, Card, Container } from '@/shared/components';
import type { CreateOrderResponse } from '@/shared/types';
import { useStorefrontContent } from '@/features/content/storefrontContent';
import { formatVnd } from '@/shared/utils';
import { ORDER_RESULT_STORAGE_PREFIX } from './CheckoutReviewPage';
import styles from './OrderSuccessPage.module.css';

interface SuccessLocationState {
  order?: CreateOrderResponse;
}

function loadSavedOrder(orderCode: string | undefined): CreateOrderResponse | null {
  if (!orderCode || typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = window.sessionStorage.getItem(`${ORDER_RESULT_STORAGE_PREFIX}${orderCode}`);
    if (!raw) return null;
    return JSON.parse(raw) as CreateOrderResponse;
  } catch {
    return null;
  }
}

export function OrderSuccessPage() {
  const { orderCode } = useParams<{ orderCode: string }>();
  const location = useLocation();
  const content = useStorefrontContent();
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [qrFailed, setQrFailed] = useState(false);

  const stateOrder = (location.state as SuccessLocationState | null)?.order ?? null;
  const order = useMemo(
    () => stateOrder ?? loadSavedOrder(orderCode),
    [stateOrder, orderCode],
  );

  const displayOrderCode = order?.publicOrderCode || orderCode?.trim() || 'CHUA-CO-MA';

  const handleCopy = async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) {
      setCopyStatus('failed');
      return;
    }
    try {
      await navigator.clipboard.writeText(displayOrderCode);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('failed');
    }
  };

  return (
    <Container size="narrow" className={styles.page}>
      <Card padding="lg" className={styles.heroCard}>
        <Badge tone="success">Đặt hàng thành công</Badge>
        <h1 className={styles.title}>Cảm ơn bạn đã đặt hàng tại Tâm An</h1>
        <p className={styles.subtitle}>
          Lưu lại mã đơn hàng bên dưới cùng số điện thoại đặt hàng để tự tra cứu tiến độ xử lý bất
          cứ lúc nào. Tải lại trang vẫn giữ nguyên mã đơn từ đường dẫn.
        </p>

        <div className={styles.codeBox}>
          <span className={styles.orderCode}>{displayOrderCode}</span>
          <Button type="button" variant="secondary" onClick={handleCopy}>
            Sao chép mã đơn
          </Button>
        </div>

        <p className={styles.copyFeedback} role="status" aria-live="polite">
          {copyStatus === 'copied'
            ? 'Đã sao chép mã đơn vào bộ nhớ tạm.'
            : copyStatus === 'failed'
              ? 'Không thể sao chép tự động, vui lòng bôi đen mã đơn để sao chép.'
              : ''}
        </p>
      </Card>

      {order ? (
        <div className={styles.instructionsGrid}>
          {order.paymentMethod === 'Cod' ? (
            <Card padding="lg" className={styles.panel}>
              <div className={styles.panelHeader}>
                <h2 className={styles.panelTitle}>Thanh toán khi nhận hàng (COD)</h2>
                <Badge tone="neutral">Chờ thu COD</Badge>
              </div>
              <p className={styles.panelText}>
                Vui lòng chuẩn bị số tiền <strong>{formatVnd(order.totalVnd)}</strong> để thanh toán
                trực tiếp cho đơn vị vận chuyển khi nhận và kiểm tra kiện hàng.
              </p>
              <dl className={styles.transferList}>
                <div className={styles.transferRow}>
                  <dt>Tạm tính hàng hóa</dt>
                  <dd>{formatVnd(order.subtotalVnd)}</dd>
                </div>
                <div className={styles.transferRow}>
                  <dt>Phí giao hàng</dt>
                  <dd>{formatVnd(order.shippingFeeVnd)}</dd>
                </div>
                <div className={styles.transferRow}>
                  <dt>Tổng thanh toán COD</dt>
                  <dd>
                    <strong>{formatVnd(order.totalVnd)}</strong>
                  </dd>
                </div>
              </dl>
            </Card>
          ) : (
            <Card padding="lg" className={styles.panel}>
              <div className={styles.panelHeader}>
                <h2 className={styles.panelTitle}>Chuyển khoản VietQR</h2>
                <Badge tone="warning">Chờ xác nhận chuyển khoản</Badge>
              </div>
              {order.vietQr?.qrImageUrl && !qrFailed ? (
                <div className={styles.qrPlaceholder} style={{ padding: 12, background: '#fff' }}>
                  <img
                    src={order.vietQr.qrImageUrl}
                    alt={`Mã VietQR cho đơn ${displayOrderCode}`}
                    style={{ maxWidth: '100%', maxHeight: 280, objectFit: 'contain' }}
                    onError={() => setQrFailed(true)}
                  />
                </div>
              ) : (
                <Alert tone="warning" title="Thông tin chuyển khoản thủ công">
                  Vui lòng chuyển khoản đúng số tiền và nội dung bên dưới để cửa hàng đối soát nhanh
                  nhất.
                </Alert>
              )}
              <dl className={styles.transferList}>
                {order.vietQr?.bankName ? (
                  <div className={styles.transferRow}>
                    <dt>Ngân hàng</dt>
                    <dd>{order.vietQr.bankName}</dd>
                  </div>
                ) : null}
                {order.vietQr?.accountNumber ? (
                  <div className={styles.transferRow}>
                    <dt>Số tài khoản</dt>
                    <dd>{order.vietQr.accountNumber}</dd>
                  </div>
                ) : null}
                {order.vietQr?.accountName ? (
                  <div className={styles.transferRow}>
                    <dt>Chủ tài khoản</dt>
                    <dd>{order.vietQr.accountName}</dd>
                  </div>
                ) : null}
                <div className={styles.transferRow}>
                  <dt>Số tiền</dt>
                  <dd>
                    <strong>{formatVnd(order.totalVnd)}</strong>
                  </dd>
                </div>
                <div className={styles.transferRow}>
                  <dt>Nội dung chuyển khoản</dt>
                  <dd>
                    <strong>{order.vietQr?.transferContent || displayOrderCode}</strong>
                  </dd>
                </div>
                {order.vietQr?.payOsCheckoutUrl ? (
                  <div className={styles.transferRow}>
                    <dt>Cổng thanh toán PayOS</dt>
                    <dd>
                      <a
                        href={order.vietQr.payOsCheckoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Mở trang thanh toán PayOS
                      </a>
                    </dd>
                  </div>
                ) : null}
              </dl>
            </Card>
          )}

          <Card padding="lg" className={styles.panel}>
            <div className={styles.panelHeader}>
              <h2 className={styles.panelTitle}>Sản phẩm trong đơn</h2>
              <Badge tone="brand">
                {order.purchaseLines.length + order.giftLines.length} dòng
              </Badge>
            </div>
            <dl className={styles.transferList}>
              {order.purchaseLines.map((item) => (
                <div key={item.sku} className={styles.transferRow}>
                  <dt>
                    {item.productName} × {item.quantity}
                  </dt>
                  <dd>{formatVnd(item.lineTotalVnd)}</dd>
                </div>
              ))}
              {order.giftLines.map((gift) => (
                <div key={`gift-${gift.sku}`} className={styles.transferRow}>
                  <dt>
                    {gift.productName} × {gift.quantity} (Quà tặng)
                  </dt>
                  <dd>0 ₫</dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>
      ) : (
        <Alert tone="info">
          Đơn hàng <strong>{displayOrderCode}</strong> đã được ghi nhận trên hệ thống. Nhấn “Tra cứu
          đơn hàng” bên dưới cùng số điện thoại đặt hàng để xem đầy đủ chi tiết bất kỳ lúc nào.
        </Alert>
      )}

      <Alert tone="info">
        Đơn chuyển khoản VietQR khởi tạo ở trạng thái “Chờ thanh toán” và chỉ chuyển “Đã thanh toán”
        sau khi PayOS xác nhận đã thanh toán đủ (số tiền thu hộ gửi hãng vận chuyển = 0 ₫).
      </Alert>

      <p>Dự kiến giao hàng · {content.deliveryEstimate || 'Cửa hàng sẽ xác nhận khi xử lý đơn.'}</p>
      <div className={styles.actions}>
        {content.zaloOaUrl && <a className={styles.secondaryLink} href={content.zaloOaUrl}>Liên hệ Zalo OA</a>}
        <Link
          to={`/tra-cuu-don?code=${encodeURIComponent(displayOrderCode)}`}
          className={styles.primaryLink}
        >
          Tra cứu đơn hàng
        </Link>
        <Link to="/" className={styles.secondaryLink}>
          Tiếp tục mua sắm
        </Link>
      </div>
    </Container>
  );
}
