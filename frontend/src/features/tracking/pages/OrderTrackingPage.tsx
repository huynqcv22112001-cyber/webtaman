import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError } from '@/shared/api';
import {
  Alert,
  Badge,
  Button,
  Card,
  Container,
  FormField,
  SectionHeading,
} from '@/shared/components';
import type {
  OrderLookupResponse,
  OrderOperationalStatus,
  PaymentStatus,
  ShipmentDeliveryStatus,
} from '@/shared/types';
import {
  formatDateTimeVi,
  formatVnd,
  isValidVietnamesePhone,
  normalizeVietnamesePhone,
} from '@/shared/utils';
import { lookupOrder } from '../api/trackingApi';
import styles from './OrderTrackingPage.module.css';

interface LookupErrors {
  orderCode?: string;
  phone?: string;
}

const OPERATIONAL_MILESTONES: readonly {
  status: OrderOperationalStatus;
  label: string;
}[] = [
  { status: 'New', label: 'Mới' },
  { status: 'Confirmed', label: 'Đã xác nhận' },
  { status: 'Packing', label: 'Đang đóng gói' },
  { status: 'HandedToCarrier', label: 'Đã giao cho vận chuyển' },
  { status: 'Completed', label: 'Hoàn tất' },
];

const PAYMENT_STATUS_LABELS: Record<
  PaymentStatus,
  { label: string; tone: 'neutral' | 'warning' | 'success' }
> = {
  PendingCod: { label: 'Chờ thu COD', tone: 'neutral' },
  PendingTransferConfirmation: { label: 'Chờ thanh toán VietQR', tone: 'warning' },
  CodCollectedPendingReconciliation: { label: 'Hãng đã thu COD · Chờ đối soát', tone: 'warning' },
  Paid: { label: 'Đã thanh toán', tone: 'success' },
};

const DELIVERY_STATUS_LABELS: Record<ShipmentDeliveryStatus, string> = {
  WaybillPending: 'Đang tạo vận đơn',
  WaybillCreated: 'Đã tạo vận đơn',
  PickedUp: 'Hãng đã lấy hàng',
  InTransit: 'Đang trung chuyển',
  OutForDelivery: 'Đang giao tới khách',
  Delivered: 'Giao thành công',
  DeliveryFailed: 'Giao hàng thất bại',
  Returning: 'Đang hoàn hàng về kho',
  Returned: 'Đã hoàn hàng về kho',
  Cancelled: 'Vận đơn đã hủy',
};

export function OrderTrackingPage() {
  const [searchParams] = useSearchParams();
  const [orderCode, setOrderCode] = useState(() => searchParams.get('code') ?? '');
  const [phone, setPhone] = useState('');
  const [errors, setErrors] = useState<LookupErrors>({});
  const [isSearching, setIsSearching] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [result, setResult] = useState<OrderLookupResponse | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const nextErrors: LookupErrors = {};
    const trimmedCode = orderCode.trim();
    const normalizedPhone = normalizeVietnamesePhone(phone);

    if (!trimmedCode) {
      nextErrors.orderCode = 'Vui lòng nhập mã đơn hàng.';
    }
    if (!normalizedPhone) {
      nextErrors.phone = 'Vui lòng nhập số điện thoại đã dùng khi đặt hàng.';
    } else if (!isValidVietnamesePhone(normalizedPhone)) {
      nextErrors.phone = 'Số điện thoại cần đủ 10 chữ số hợp lệ.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setPhone(normalizedPhone);
    setLookupError(null);
    setIsSearching(true);

    try {
      const data = await lookupOrder({
        publicOrderCode: trimmedCode,
        recipientPhone: normalizedPhone,
      });
      setResult(data);
    } catch (error: unknown) {
      setResult(null);
      if (error instanceof ApiError) {
        setLookupError(error.message);
      } else {
        setLookupError('Không thể tra cứu đơn hàng lúc này. Vui lòng thử lại sau.');
      }
    } finally {
      setIsSearching(false);
    }
  };

  const historyByStatus = new Map(
    (result?.statusHistory ?? []).map((entry) => [entry.status, entry]),
  );

  const paymentMeta = result ? PAYMENT_STATUS_LABELS[result.paymentStatus] : null;

  return (
    <Container size="narrow" className={styles.page}>
      <SectionHeading
        eyebrow="Tự phục vụ"
        title="Tra cứu đơn hàng"
        description="Nhập đúng mã đơn hàng và số điện thoại đặt hàng để xem tiến độ xử lý, trạng thái thanh toán và mã vận đơn."
      />

      <Card padding="lg">
        <form className={styles.form} onSubmit={(e) => void handleSubmit(e)} noValidate>
          <div className={styles.fields}>
            <FormField
              id="tracking-order-code"
              label="Mã đơn hàng"
              required
              error={errors.orderCode}
            >
              <input
                id="tracking-order-code"
                type="text"
                className={styles.input}
                aria-invalid={Boolean(errors.orderCode)}
                aria-describedby={errors.orderCode ? 'tracking-order-code-error' : undefined}
                value={orderCode}
                onChange={(event) => {
                  setOrderCode(event.target.value);
                  if (errors.orderCode) {
                    setErrors((prev) => ({ ...prev, orderCode: undefined }));
                  }
                }}
                placeholder="Ví dụ: TA-20261208-ABCD"
                disabled={isSearching}
              />
            </FormField>

            <FormField
              id="tracking-phone"
              label="Số điện thoại đặt hàng"
              required
              error={errors.phone}
            >
              <input
                id="tracking-phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                className={styles.input}
                aria-invalid={Boolean(errors.phone)}
                aria-describedby={errors.phone ? 'tracking-phone-error' : undefined}
                value={phone}
                onChange={(event) => {
                  setPhone(event.target.value);
                  if (errors.phone) {
                    setErrors((prev) => ({ ...prev, phone: undefined }));
                  }
                }}
                placeholder="0901234567"
                disabled={isSearching}
              />
            </FormField>
          </div>

          <div className={styles.submitRow}>
            <p className={styles.privacyNote}>
              Để bảo mật thông tin đơn hàng, hệ thống yêu cầu khớp cả hai trường và dùng chung một
              thông báo khi không tìm thấy.
            </p>
            <Button type="submit" variant="primary" size="lg" isLoading={isSearching}>
              Tra cứu đơn hàng
            </Button>
          </div>
        </form>
      </Card>

      {lookupError ? (
        <Alert tone="warning" title="Không tìm thấy đơn hàng">
          {lookupError}
        </Alert>
      ) : null}

      {result ? (
        <section className={styles.resultSkeletonGrid} aria-label="Kết quả tra cứu đơn hàng">
          {result.operationalStatus === 'Cancelled' ? (
            <Alert tone="danger" title="Đơn hàng đã bị hủy">
              Đơn hàng {result.publicOrderCode} đã chuyển sang trạng thái Đã hủy.
            </Alert>
          ) : null}

          {result.operationalStatus === 'Returned' ? (
            <Alert tone="warning" title="Đơn hàng đang/đã hoàn về kho">
              Kiện hàng {result.publicOrderCode} giao chưa thành công và đã được hãng vận chuyển hoàn về kho Tâm An.
            </Alert>
          ) : null}

          <Card padding="lg">
            <div className={styles.sectionHeader}>
              <div>
                <h2 className={styles.sectionTitle}>Đơn hàng {result.publicOrderCode}</h2>
                <p className={styles.placeholderText}>
                  Người nhận: <strong>{result.recipientName}</strong> · {result.shippingAddressSummary}
                </p>
              </div>
              {paymentMeta ? <Badge tone={paymentMeta.tone}>{paymentMeta.label}</Badge> : null}
            </div>

            <ol className={styles.timeline}>
              {OPERATIONAL_MILESTONES.map((step) => {
                const record = historyByStatus.get(step.status);
                return (
                  <li
                    key={step.status}
                    className={`${styles.timelineStep} ${record ? styles.timelineStepReached : ''}`}
                  >
                    <span className={styles.stepName}>{step.label}</span>
                    <span className={styles.stepTime}>
                      {record ? formatDateTimeVi(record.recordedAtUtc) : 'Chưa ghi nhận'}
                    </span>
                  </li>
                );
              })}
            </ol>
          </Card>

          <div className={styles.detailColumns}>
            <Card padding="lg">
              <div className={styles.sectionHeader}>
                <h2 className={styles.sectionTitle}>Vận chuyển & Mã vận đơn</h2>
                <Badge tone={result.shipments.length > 0 ? 'brand' : 'neutral'}>
                  {result.shipments.length > 0 ? 'Đã có mã vận đơn' : 'Chờ bàn giao'}
                </Badge>
              </div>
              {result.shipments.length > 0 ? (
                <div>
                  {result.shipments.map((sh) => {
                    const carrierLabel =
                      sh.carrierStatusLabel ||
                      (sh.deliveryStatus ? DELIVERY_STATUS_LABELS[sh.deliveryStatus] : 'Đã tạo vận đơn');
                    return (
                      <div key={sh.trackingNumber} style={{ paddingBottom: 10 }}>
                        <div className={styles.itemRow}>
                          <span>{sh.carrierName}</span>
                          <strong>{sh.trackingNumber}</strong>
                        </div>
                        <div className={styles.itemRow}>
                          <span>Trạng thái hãng</span>
                          <strong>{carrierLabel}</strong>
                        </div>
                        <div className={styles.itemRow}>
                          <span>Số tiền thu hộ COD</span>
                          <strong>{formatVnd(sh.codAmountVnd ?? (result.paymentMethod === 'VietQr' ? 0 : result.totalVnd))}</strong>
                        </div>
                        {sh.carrierUpdatedAtUtc ? (
                          <div className={styles.itemRow}>
                            <span>Cập nhật gần nhất</span>
                            <span>{formatDateTimeVi(sh.carrierUpdatedAtUtc)}</span>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className={styles.placeholderText}>
                  Đơn vị vận chuyển và mã vận đơn sẽ hiển thị sau khi kho đóng gói và tạo vận đơn qua Nhanh.vn.
                </p>
              )}
            </Card>

            <Card padding="lg">
              <div className={styles.sectionHeader}>
                <h2 className={styles.sectionTitle}>Chi tiết sản phẩm & Tổng tiền</h2>
                <Badge tone="brand">{result.paymentMethod === 'Cod' ? 'COD' : 'VietQR'}</Badge>
              </div>
              <div>
                {result.items.map((item, idx) => (
                  <div key={`${item.sku}-${idx}`} className={styles.itemRow}>
                    <span>
                      {item.productName} × {item.quantity}{' '}
                      {item.lineType === 'Gift' ? '(Quà tặng)' : ''}
                      {result.operationalStatus === 'Completed' &&
                      item.lineType === 'Purchase' &&
                      item.productSlug ? (
                        <>
                          {' '}
                          <Link
                            to={`/san-pham/${item.productSlug}?writeReview=1&orderCode=${encodeURIComponent(result.publicOrderCode)}&phone=${encodeURIComponent(normalizeVietnamesePhone(phone))}`}
                            style={{
                              fontSize: '0.8125rem',
                              fontWeight: 700,
                              color: '#174E3B',
                              textDecoration: 'underline',
                              marginLeft: 6,
                            }}
                          >
                            ★ Đánh giá ngay
                          </Link>
                        </>
                      ) : null}
                    </span>
                    <strong>{formatVnd(item.lineTotalVnd)}</strong>
                  </div>
                ))}
                <div className={styles.itemRow}>
                  <span>Phí giao hàng</span>
                  <span>{formatVnd(result.shippingFeeVnd)}</span>
                </div>
                <div className={styles.itemRow}>
                  <strong>Tổng cộng</strong>
                  <strong>{formatVnd(result.totalVnd)}</strong>
                </div>
              </div>
            </Card>
          </div>
        </section>
      ) : null}
    </Container>
  );
}
