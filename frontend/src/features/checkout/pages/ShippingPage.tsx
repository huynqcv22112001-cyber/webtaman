import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button, Card, Container, FormField, SectionHeading } from '@/shared/components';
import { isValidVietnamesePhone, normalizeVietnamesePhone } from '@/shared/utils';
import { useCart } from '@/features/cart';
import { requestCheckoutQuote } from '../api/checkoutApi';
import { track } from '@/features/marketing/meta';
import { CheckoutSteps } from '../components/CheckoutSteps';
import { useCheckoutDraft } from '../store/CheckoutDraftContext';
import styles from './ShippingPage.module.css';

interface ShippingFieldErrors {
  recipientName?: string;
  recipientPhone?: string;
  provinceName?: string;
  districtName?: string;
  wardName?: string;
  streetAddress?: string;
}

export function ShippingPage() {
  const navigate = useNavigate();
  const { items, totalQuantity } = useCart();
  const { draft, updateRecipient, updateShippingAddress } = useCheckoutDraft();
  const tracked = useRef(false);
  useEffect(() => {
    if (!import.meta.env.VITE_META_PIXEL_ID || !items.length || tracked.current) return;
    const controller = new AbortController();
    void requestCheckoutQuote({ items: [...items] }, controller.signal).then(quote => {
      if (controller.signal.aborted || tracked.current) return;
      tracked.current = true;
      track('InitiateCheckout', { content_ids: items.map(i => i.sku), num_items: totalQuantity, value: quote.subtotalVnd, currency: 'VND' });
    }).catch(() => {});
    return () => controller.abort();
  }, [items, totalQuantity]);
  const { recipient } = draft;
  const { shippingAddress } = recipient;
  const [errors, setErrors] = useState<ShippingFieldErrors>({});

  const clearError = (field: keyof ShippingFieldErrors) => {
    setErrors((prev) => {
      if (!prev[field]) {
        return prev;
      }
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleProvinceChange = (value: string) => {
    // When changing an upper administrative level, clear lower levels so the customer re-selects them.
    updateShippingAddress({
      provinceCode: '',
      provinceName: value,
      districtCode: '',
      districtName: '',
      wardCode: '',
      wardName: '',
    });
    clearError('provinceName');
    clearError('districtName');
    clearError('wardName');
  };

  const handleDistrictChange = (value: string) => {
    updateShippingAddress({
      districtCode: '',
      districtName: value,
      wardCode: '',
      wardName: '',
    });
    clearError('districtName');
    clearError('wardName');
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const nextErrors: ShippingFieldErrors = {};
    const normalizedPhone = normalizeVietnamesePhone(recipient.recipientPhone);

    if (!recipient.recipientName.trim()) {
      nextErrors.recipientName = 'Vui lòng nhập họ và tên người nhận.';
    }
    if (!normalizedPhone) {
      nextErrors.recipientPhone = 'Vui lòng nhập số điện thoại nhận hàng.';
    } else if (!isValidVietnamesePhone(normalizedPhone)) {
      nextErrors.recipientPhone =
        'Số điện thoại cần đủ 10 chữ số hợp lệ tại Việt Nam (ví dụ 0901234567).';
    }
    if (!shippingAddress.provinceName.trim()) {
      nextErrors.provinceName = 'Vui lòng nhập hoặc chọn Tỉnh / Thành phố.';
    }
    if (!shippingAddress.districtName.trim()) {
      nextErrors.districtName = 'Vui lòng nhập hoặc chọn Quận / Huyện.';
    }
    if (!shippingAddress.wardName.trim()) {
      nextErrors.wardName = 'Vui lòng nhập hoặc chọn Phường / Xã.';
    }
    if (!shippingAddress.streetAddress.trim()) {
      nextErrors.streetAddress = 'Vui lòng nhập số nhà và tên đường.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    updateRecipient({
      recipientPhone: normalizedPhone,
      shippingAddress: {
        ...shippingAddress,
        provinceCode: shippingAddress.provinceCode.trim() || shippingAddress.provinceName.trim(),
        districtCode: shippingAddress.districtCode.trim() || shippingAddress.districtName.trim(),
        wardCode: shippingAddress.wardCode.trim() || shippingAddress.wardName.trim(),
      },
    });
    navigate('/dat-hang/xem-lai');
  };

  return (
    <Container className={styles.page}>
      <CheckoutSteps currentStep="shipping" />

      <SectionHeading
        eyebrow="Bước 2 · Nhận hàng"
        title="Thông tin nhận hàng"
        description="Thông tin được giữ lại tự động khi bạn quay lại chỉnh sửa giỏ hàng hoặc chuyển qua bước xem lại."
      />

      <div className={styles.layout}>
        <Card padding="lg">
          <form className={styles.form} onSubmit={handleSubmit} noValidate>
            <div className={`${styles.fieldGrid} ${styles.fieldGridTwo}`}>
              <FormField
                id="shipping-recipient-name"
                label="Họ và tên người nhận"
                required
                error={errors.recipientName}
              >
                <input
                  id="shipping-recipient-name"
                  type="text"
                  autoComplete="name"
                  className={styles.input}
                  aria-invalid={Boolean(errors.recipientName)}
                  aria-describedby={
                    errors.recipientName ? 'shipping-recipient-name-error' : undefined
                  }
                  value={recipient.recipientName}
                  onChange={(event) => {
                    updateRecipient({ recipientName: event.target.value });
                    clearError('recipientName');
                  }}
                  placeholder="Ví dụ: Nguyễn Minh Anh"
                />
              </FormField>

              <FormField
                id="shipping-phone"
                label="Số điện thoại"
                required
                hint="Dùng 10 chữ số để giao hàng và tra cứu đơn sau này."
                error={errors.recipientPhone}
              >
                <input
                  id="shipping-phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                  className={styles.input}
                  aria-invalid={Boolean(errors.recipientPhone)}
                  aria-describedby={
                    errors.recipientPhone ? 'shipping-phone-error' : 'shipping-phone-hint'
                  }
                  value={recipient.recipientPhone}
                  onChange={(event) => {
                    updateRecipient({ recipientPhone: event.target.value });
                    clearError('recipientPhone');
                  }}
                  placeholder="0901234567"
                />
              </FormField>
            </div>

            <div className={`${styles.fieldGrid} ${styles.fieldGridThree}`}>
              <FormField
                id="shipping-province"
                label="Tỉnh / Thành phố"
                required
                hint="Đổi cấp trên sẽ xóa cấp dưới."
                error={errors.provinceName}
              >
                <input
                  id="shipping-province"
                  type="text"
                  autoComplete="address-level1"
                  className={styles.input}
                  aria-invalid={Boolean(errors.provinceName)}
                  aria-describedby={
                    errors.provinceName ? 'shipping-province-error' : 'shipping-province-hint'
                  }
                  value={shippingAddress.provinceName}
                  onChange={(event) => handleProvinceChange(event.target.value)}
                  placeholder="Chờ danh mục địa danh"
                />
              </FormField>

              <FormField
                id="shipping-district"
                label="Quận / Huyện"
                required
                error={errors.districtName}
              >
                <input
                  id="shipping-district"
                  type="text"
                  autoComplete="address-level2"
                  className={styles.input}
                  aria-invalid={Boolean(errors.districtName)}
                  aria-describedby={errors.districtName ? 'shipping-district-error' : undefined}
                  value={shippingAddress.districtName}
                  disabled={!shippingAddress.provinceName.trim()}
                  onChange={(event) => handleDistrictChange(event.target.value)}
                  placeholder={
                    shippingAddress.provinceName.trim() ? 'Nhập Quận / Huyện' : 'Chọn Tỉnh/TP trước'
                  }
                />
              </FormField>

              <FormField
                id="shipping-ward"
                label="Phường / Xã"
                required
                error={errors.wardName}
              >
                <input
                  id="shipping-ward"
                  type="text"
                  autoComplete="address-level3"
                  className={styles.input}
                  aria-invalid={Boolean(errors.wardName)}
                  aria-describedby={errors.wardName ? 'shipping-ward-error' : undefined}
                  value={shippingAddress.wardName}
                  disabled={!shippingAddress.districtName.trim()}
                  onChange={(event) => {
                    updateShippingAddress({ wardCode: '', wardName: event.target.value });
                    clearError('wardName');
                  }}
                  placeholder={
                    shippingAddress.districtName.trim()
                      ? 'Nhập Phường / Xã'
                      : 'Chọn Quận/Huyện trước'
                  }
                />
              </FormField>
            </div>

            <FormField
              id="shipping-street"
              label="Số nhà, tên đường"
              required
              error={errors.streetAddress}
            >
              <input
                id="shipping-street"
                type="text"
                autoComplete="street-address"
                className={styles.input}
                aria-invalid={Boolean(errors.streetAddress)}
                aria-describedby={errors.streetAddress ? 'shipping-street-error' : undefined}
                value={shippingAddress.streetAddress}
                onChange={(event) => {
                  updateShippingAddress({ streetAddress: event.target.value });
                  clearError('streetAddress');
                }}
                placeholder="Ví dụ: 123 Nguyễn Trãi"
              />
            </FormField>

            <FormField
              id="shipping-note"
              label="Ghi chú giao hàng (tùy chọn)"
              hint="Ví dụ: Giao giờ hành chính hoặc gọi trước khi đến."
            >
              <textarea
                id="shipping-note"
                className={styles.textarea}
                aria-describedby="shipping-note-hint"
                value={recipient.note}
                onChange={(event) => updateRecipient({ note: event.target.value })}
                placeholder="Ghi chú thêm cho người giao hàng..."
              />
            </FormField>

            <Alert tone="info">
              Ba ô Tỉnh/Thành, Quận/Huyện, Phường/Xã sẽ được nối vào bộ danh mục địa danh chọn nối tiếp khi chốt dữ
              liệu vận chuyển ở giai đoạn hoàn thiện tính năng.
            </Alert>

            <div className={styles.formActions}>
              <Link to="/gio-hang" className={styles.backLink}>
                ← Quay lại giỏ hàng
              </Link>
              <Button type="submit" variant="primary" size="lg">
                Tiếp tục xem lại đơn
              </Button>
            </div>
          </form>
        </Card>

        <aside className={styles.summaryColumn} aria-label="Tóm tắt giỏ hàng">
          <Card padding="lg" className={styles.summaryCard}>
            <h2 className={styles.summaryTitle}>Tóm tắt hàng hóa</h2>
            <dl className={styles.summaryList}>
              <div className={styles.summaryRow}>
                <dt>Số dòng sản phẩm</dt>
                <dd>{items.length}</dd>
              </div>
              <div className={styles.summaryRow}>
                <dt>Tổng số lượng</dt>
                <dd>{totalQuantity}</dd>
              </div>
              <div className={styles.summaryRow}>
                <dt>Phí giao hàng</dt>
                <dd>Xác định tại bước xem lại</dd>
              </div>
            </dl>

            {items.length === 0 ? (
              <Alert tone="warning" title="Giỏ hàng đang trống">
                Bạn chưa chọn sản phẩm nào. Bạn vẫn có thể xem trước khung biểu mẫu hoặc quay lại trang chủ để thêm
                hàng.
              </Alert>
            ) : null}
          </Card>
        </aside>
      </div>
    </Container>
  );
}
