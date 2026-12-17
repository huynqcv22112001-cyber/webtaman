import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '@/shared/api';
import { Alert, Badge, Button, Card, Container, SectionHeading } from '@/shared/components';
import type { CheckoutQuoteResponse, PaymentMethod } from '@/shared/types';
import { formatVnd } from '@/shared/utils';
import { useCart } from '@/features/cart';
import { getCampaign, matchingData, trackPurchase } from '@/features/marketing/meta';
import { createOrder, requestCheckoutQuote } from '../api/checkoutApi';
import { CheckoutSteps } from '../components/CheckoutSteps';
import { useCheckoutDraft } from '../store/CheckoutDraftContext';
import styles from './CheckoutReviewPage.module.css';

const CHECKOUT_RETURN_STATE = {
  returnTo: '/dat-hang/xem-lai',
  returnLabel: 'Quay lại xem lại và thanh toán',
};

export const ORDER_RESULT_STORAGE_PREFIX = 'taman_order_result_v1_';

export function CheckoutReviewPage() {
  const navigate = useNavigate();
  const { items, clearCart } = useCart();
  const {
    draft,
    setPaymentMethod,
    setConfirmedTotalVnd,
    regenerateIdempotencyKey,
    resetDraft,
  } = useCheckoutDraft();
  const { recipient } = draft;
  const { shippingAddress } = recipient;

  const [quote, setQuote] = useState<CheckoutQuoteResponse | null>(null);
  const [isLoadingQuote, setIsLoadingQuote] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [totalChangedNotice, setTotalChangedNotice] = useState<string | null>(null);

  const formattedAddress = [
    shippingAddress.streetAddress,
    shippingAddress.wardName,
    shippingAddress.districtName,
    shippingAddress.provinceName,
  ]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(', ');

  const hasRecipientInfo = Boolean(
    recipient.recipientName.trim() &&
      recipient.recipientPhone.trim() &&
      shippingAddress.provinceName.trim() &&
      shippingAddress.districtName.trim() &&
      shippingAddress.wardName.trim() &&
      shippingAddress.streetAddress.trim(),
  );

  const loadQuote = useCallback(
    async (signal?: AbortSignal) => {
      if (items.length === 0) {
        setQuote(null);
        setQuoteError(null);
        return;
      }

      setIsLoadingQuote(true);
      setQuoteError(null);
      try {
        const res = await requestCheckoutQuote(
          {
            items: items.map((i) => ({ sku: i.sku, quantity: i.quantity })),
            shippingAddress: {
              provinceCode: shippingAddress.provinceCode || shippingAddress.provinceName,
              provinceName: shippingAddress.provinceName,
              districtCode: shippingAddress.districtCode || shippingAddress.districtName,
              districtName: shippingAddress.districtName,
              wardCode: shippingAddress.wardCode || shippingAddress.wardName,
              wardName: shippingAddress.wardName,
              streetAddress: shippingAddress.streetAddress,
            },
          },
          signal,
        );
        setQuote(res);
        setConfirmedTotalVnd(res.totalVnd);

        // Select first enabled payment method if none selected yet
        const enabledMethods = res.availablePaymentMethods.filter((m) => m.isEnabled);
        if (
          enabledMethods.length > 0 &&
          (!draft.paymentMethod || !enabledMethods.some((m) => m.method === draft.paymentMethod))
        ) {
          setPaymentMethod(enabledMethods[0].method);
        }
      } catch (error: unknown) {
        if (signal?.aborted) return;
        setQuote(null);
        setQuoteError(
          error instanceof ApiError
            ? error.message
            : 'Không thể tải báo giá đơn hàng từ máy chủ Tâm An.',
        );
      } finally {
        if (!signal?.aborted) {
          setIsLoadingQuote(false);
        }
      }
    },
    [
      items,
      shippingAddress.provinceCode,
      shippingAddress.provinceName,
      shippingAddress.districtCode,
      shippingAddress.districtName,
      shippingAddress.wardCode,
      shippingAddress.wardName,
      shippingAddress.streetAddress,
      draft.paymentMethod,
      setConfirmedTotalVnd,
      setPaymentMethod,
    ],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadQuote(controller.signal);
    return () => controller.abort();
  }, [loadQuote]);

  const selectedMethod: PaymentMethod = draft.paymentMethod ?? 'Cod';

  const handlePlaceOrder = async () => {
    if (!quote || quote.totalVnd === null || !hasRecipientInfo || items.length === 0) {
      return;
    }

    setSubmitError(null);
    setTotalChangedNotice(null);
    setIsSubmitting(true);

    try {
      const response = await createOrder({
        idempotencyKey: draft.idempotencyKey,
        items: items.map((i) => ({ sku: i.sku, quantity: i.quantity })),
        recipientName: recipient.recipientName.trim(),
        recipientPhone: recipient.recipientPhone.trim(),
        shippingAddress: {
          provinceCode: shippingAddress.provinceCode || shippingAddress.provinceName.trim(),
          provinceName: shippingAddress.provinceName.trim(),
          districtCode: shippingAddress.districtCode || shippingAddress.districtName.trim(),
          districtName: shippingAddress.districtName.trim(),
          wardCode: shippingAddress.wardCode || shippingAddress.wardName.trim(),
          wardName: shippingAddress.wardName.trim(),
          streetAddress: shippingAddress.streetAddress.trim(),
        },
        note: recipient.note.trim() || null,
        paymentMethod: selectedMethod,
        confirmedTotalVnd: quote.totalVnd,
        campaign: getCampaign()?.values,
        browserMatch: matchingData(),
      });

      try {
        window.sessionStorage.setItem(
          `${ORDER_RESULT_STORAGE_PREFIX}${response.publicOrderCode}`,
          JSON.stringify(response),
        );
      } catch {
        // Ignore sessionStorage write errors
      }

      trackPurchase(response);
      clearCart();
      resetDraft();
      navigate(`/cam-on/${encodeURIComponent(response.publicOrderCode)}`, {
        replace: true,
        state: { order: response },
      });
    } catch (error: unknown) {
      if (error instanceof ApiError && error.errorCode === 'ORDER_TOTAL_CHANGED') {
        setTotalChangedNotice(error.message);
        regenerateIdempotencyKey();
        await loadQuote();
      } else if (
        error instanceof ApiError &&
        (error.errorCode === 'INSUFFICIENT_STOCK' || error.errorCode === 'PRODUCT_OUT_OF_STOCK')
      ) {
        regenerateIdempotencyKey();
        setSubmitError(
          `${error.message} Vui lòng quay lại Giỏ hàng để điều chỉnh số lượng phù hợp tồn kho hiện tại.`,
        );
        await loadQuote();
      } else if (error instanceof ApiError && error.errorCode === 'IDEMPOTENCY_CONFLICT') {
        regenerateIdempotencyKey();
        setSubmitError(
          'Đơn hàng có thay đổi so với phiên trước. Khóa xác nhận đã được làm mới — vui lòng bấm Đặt hàng lại.',
        );
      } else if (error instanceof ApiError) {
        setSubmitError(error.message);
      } else {
        setSubmitError('Không thể gửi đơn hàng lúc này. Vui lòng thử lại.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const canSubmit =
    Boolean(quote) &&
    quote?.totalVnd !== null &&
    hasRecipientInfo &&
    items.length > 0 &&
    !isLoadingQuote &&
    !isSubmitting;

  return (
    <Container className={styles.page}>
      <CheckoutSteps currentStep="review" />

      <SectionHeading
        eyebrow="Bước 3 · Xác nhận"
        title="Xem lại đơn hàng và thanh toán"
        description="Kiểm tra người nhận, sản phẩm, quà tặng, phí giao hàng và chọn phương thức thanh toán trước khi gửi đơn."
      />

      {!hasRecipientInfo ? (
        <Alert tone="warning" title="Chưa đủ thông tin người nhận">
          Vui lòng hoàn thiện đầy đủ họ tên, số điện thoại và địa chỉ giao hàng ở{' '}
          <Link to="/dat-hang/nhan-hang" className={styles.policyLink}>
            bước Thông tin nhận hàng
          </Link>
          .
        </Alert>
      ) : null}

      {quoteError ? (
        <Alert tone="danger" title="Không thể tải báo giá đơn hàng">
          {quoteError}
        </Alert>
      ) : null}

      {totalChangedNotice ? (
        <Alert tone="warning" title="Giá hoặc phí giao vừa cập nhật">
          {totalChangedNotice}
        </Alert>
      ) : null}

      {submitError ? (
        <Alert tone="danger" title="Đặt hàng chưa thành công">
          {submitError}
        </Alert>
      ) : null}

      <div className={styles.layout}>
        <div className={styles.mainColumn}>
          <Card padding="lg">
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}>Thông tin người nhận</h2>
              <Link to="/dat-hang/nhan-hang" className={styles.editLink}>
                Chỉnh sửa
              </Link>
            </div>

            <dl className={styles.infoList}>
              <div className={styles.infoRow}>
                <dt>Người nhận</dt>
                <dd>{recipient.recipientName.trim() || 'Chưa nhập họ tên'}</dd>
              </div>
              <div className={styles.infoRow}>
                <dt>Số điện thoại</dt>
                <dd>{recipient.recipientPhone.trim() || 'Chưa nhập số điện thoại'}</dd>
              </div>
              <div className={styles.infoRow}>
                <dt>Địa chỉ</dt>
                <dd>{formattedAddress || 'Chưa nhập địa chỉ nhận hàng'}</dd>
              </div>
              {recipient.note.trim() ? (
                <div className={styles.infoRow}>
                  <dt>Ghi chú</dt>
                  <dd>{recipient.note.trim()}</dd>
                </div>
              ) : null}
            </dl>
          </Card>

          <Card padding="lg">
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}>Sản phẩm và quà tặng</h2>
              <Link to="/gio-hang" className={styles.editLink}>
                Sửa giỏ hàng
              </Link>
            </div>

            {items.length === 0 ? (
              <p className={styles.muted}>Giỏ hàng đang trống. Vui lòng chọn sản phẩm trước.</p>
            ) : quote ? (
              <ul className={styles.lineList}>
                {quote.purchaseLines.map((line) => (
                  <li key={line.sku} className={styles.lineItem}>
                    <span>
                      <strong>{line.productName}</strong> ({line.sku}) × {line.quantity}
                    </span>
                    <strong>{formatVnd(line.lineTotalVnd)}</strong>
                  </li>
                ))}
                {quote.giftLines.map((gift) => (
                  <li key={`gift-${gift.sku}`} className={styles.lineItem}>
                    <span>
                      <strong>{gift.productName}</strong> × {gift.quantity}{' '}
                      <Badge tone="gift">Quà tặng · 0 ₫</Badge>
                    </span>
                    <strong>0 ₫</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.muted}>Đang tính chi tiết dòng hàng từ máy chủ...</p>
            )}
          </Card>

          <Card padding="lg">
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}>Phương thức thanh toán</h2>
              <Badge tone="brand">Chọn 1 phương thức</Badge>
            </div>

            <div className={styles.paymentOptions} role="radiogroup" aria-label="Phương thức thanh toán">
              {(
                quote?.availablePaymentMethods ?? [
                  {
                    method: 'Cod' as PaymentMethod,
                    label: 'Thanh toán khi nhận hàng (COD)',
                    description:
                      'Kiểm tra kiện hàng và thanh toán trực tiếp cho đơn vị vận chuyển theo tổng tiền đã xác nhận.',
                    isEnabled: true,
                  },
                  {
                    method: 'VietQr' as PaymentMethod,
                    label: 'Chuyển khoản VietQR',
                    description:
                      'Hiển thị mã QR cùng số tiền và mã đơn làm nội dung chuyển khoản sau khi tạo đơn.',
                    isEnabled: true,
                  },
                ]
              ).map((pm) => {
                const isSelected = selectedMethod === pm.method;
                return (
                  <label
                    key={pm.method}
                    className={`${styles.paymentOptionCard} ${isSelected ? styles.paymentOptionSelected : ''} ${!pm.isEnabled ? styles.paymentOptionDisabled : ''}`}
                  >
                    <div className={styles.paymentOptionHeader}>
                      <span className={styles.paymentRadioLabel}>
                        <input
                          type="radio"
                          name="paymentMethod"
                          value={pm.method}
                          checked={isSelected}
                          disabled={!pm.isEnabled || isSubmitting}
                          onChange={() => setPaymentMethod(pm.method)}
                        />
                        <span className={styles.paymentOptionTitle}>{pm.label}</span>
                      </span>
                      <Badge tone={pm.method === 'Cod' ? 'brand' : 'warning'}>
                        {pm.method === 'Cod' ? 'Trả tiền khi nhận' : 'Chờ đối soát CK'}
                      </Badge>
                    </div>
                    <p className={styles.muted}>{pm.description}</p>
                  </label>
                );
              })}
            </div>
          </Card>
        </div>

        <aside className={styles.summaryColumn} aria-label="Tổng hợp thanh toán">
          <Card padding="lg" className={styles.summaryCard}>
            <h2 className={styles.cardTitle}>Chi tiết thanh toán</h2>

            <dl className={styles.summaryList}>
              <div className={styles.summaryRow}>
                <dt>Tạm tính</dt>
                <dd>{quote ? formatVnd(quote.subtotalVnd) : '—'}</dd>
              </div>
              <div className={styles.summaryRow}>
                <dt>Quà tặng tự động</dt>
                <dd>
                  {quote && quote.giftLines.length > 0
                    ? `${quote.giftLines.reduce((s, g) => s + g.quantity, 0)} bơm tay · 0 ₫`
                    : 'Không áp dụng'}
                </dd>
              </div>
              <div className={styles.summaryRow}>
                <dt>
                  Phí giao hàng {quote?.isShippingFeeSample ? '(phí mẫu)' : ''}
                </dt>
                <dd>
                  {quote?.shippingFeeVnd !== null && quote?.shippingFeeVnd !== undefined
                    ? formatVnd(quote.shippingFeeVnd)
                    : 'Cần đủ địa chỉ'}
                </dd>
              </div>
              <div className={`${styles.summaryRow} ${styles.summaryTotal}`}>
                <dt>Tổng cộng</dt>
                <dd>
                  {quote?.totalVnd !== null && quote?.totalVnd !== undefined
                    ? formatVnd(quote.totalVnd)
                    : '—'}
                </dd>
              </div>
            </dl>

            <Button
              type="button"
              variant="primary"
              size="lg"
              fullWidth
              disabled={!canSubmit}
              isLoading={isSubmitting}
              onClick={() => void handlePlaceOrder()}
            >
              {quote?.totalVnd !== null && quote?.totalVnd !== undefined
                ? `Đặt hàng — ${formatVnd(quote.totalVnd)}`
                : 'Đặt hàng'}
            </Button>

            <p className={styles.policyLinks}>
              Bằng việc đặt hàng, bạn đã xem{' '}
              <Link
                to="/thong-tin/doi-tra"
                state={CHECKOUT_RETURN_STATE}
                className={styles.policyLink}
              >
                Chính sách đổi trả và hoàn tiền
              </Link>{' '}
              và{' '}
              <Link
                to="/thong-tin/bao-mat"
                state={CHECKOUT_RETURN_STATE}
                className={styles.policyLink}
              >
                Chính sách bảo mật
              </Link>
              .
            </p>

            <p className={styles.idempotencyNote}>
              Mã chống gửi trùng: {draft.idempotencyKey}
            </p>
          </Card>
        </aside>
      </div>
    </Container>
  );
}
