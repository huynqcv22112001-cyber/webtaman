import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '@/shared/api';
import {
  Alert,
  ArrowLeftIcon,
  Button,
  CatalogIcon,
  CreditCardIcon,
  ExternalLinkIcon,
  FormField,
  LogInIcon,
  ShieldIcon,
} from '@/shared/components';
import { useAdminAuth } from '../store/AdminAuthContext';
import styles from './LoginPage.module.css';

const STOREFRONT_URL = import.meta.env.VITE_STOREFRONT_URL || 'http://localhost:5173';

interface LoginLocationState {
  from?: string;
}

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isAuthenticated, profile, apiHealth } = useAdminAuth();

  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ username?: string; password?: string }>({});
  const [submitError, setSubmitError] = useState<{
    title: string;
    detail: string;
    code?: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const redirectTarget = (location.state as LoginLocationState | null)?.from || '/';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: { username?: string; password?: string } = {};

    const trimmedUsername = username.trim();
    if (!trimmedUsername) {
      nextErrors.username = 'Vui lòng nhập tên đăng nhập quản trị.';
    }
    if (!password) {
      nextErrors.password = 'Vui lòng nhập mật khẩu.';
    }

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setSubmitError(null);
    setIsSubmitting(true);

    try {
      await login({ username: trimmedUsername, password });
      navigate(redirectTarget, { replace: true });
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        if (error.status === 501) {
          setSubmitError({
            title: 'Endpoint đăng nhập đang ở trạng thái 501 Stub',
            detail:
              error.message ||
              'Store.Admin.Api (:5001) chưa kích hoạt xác thực thật. Bạn vẫn có thể mở chế độ xem khung vận hành bên dưới.',
            code: error.errorCode,
          });
        } else if (error.status === 401) {
          setSubmitError({
            title: 'Sai thông tin đăng nhập',
            detail:
              error.message ||
              'Tên đăng nhập hoặc mật khẩu không chính xác. Vui lòng thử lại.',
            code: error.errorCode,
          });
        } else {
          setSubmitError({
            title: 'Không thể đăng nhập vào Store.Admin.Api',
            detail: error.message,
            code: error.errorCode,
          });
        }
      } else {
        setSubmitError({
          title: 'Lỗi không xác định',
          detail: 'Không thể hoàn tất yêu cầu đăng nhập. Vui lòng thử lại.',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className={styles.page}>
      <aside className={styles.brandPane}>
        <div className={styles.brandTop}>
          <div className={styles.logoRow}>
            <img
              src="/images/logo-tam-an-white.png"
              alt="Tâm An Since 2018"
              className={styles.logoImage}
              width={118}
              height={44}
            />
            <div>
              <p className={styles.logoSub}>Back-Office Operations Portal</p>
            </div>
          </div>
        </div>

        <div className={styles.brandBody}>
          <span className={styles.envChip}>
            <span className={styles.envDot} aria-hidden="true" />
            Cổng quản trị tách biệt · Port 5174
          </span>

          <h1 className={styles.headline}>Điều phối đơn hàng &amp; danh mục Tâm An</h1>

          <p className={styles.lead}>
            Khu vực vận hành nội bộ tách riêng khỏi cửa hàng bán lẻ. Sử dụng phiên cookie
            HttpOnly kết nối trực tiếp tới <span className="mono">Store.Admin.Api</span>.
          </p>

          <ul className={styles.capabilityList}>
            <li className={styles.capabilityItem}>
              <span className={styles.capabilityIcon}>
                <CreditCardIcon size={18} />
              </span>
              <div>
                <p className={styles.capabilityTitle}>Đối soát COD &amp; chuyển khoản VietQR</p>
                <p className={styles.capabilityDesc}>
                  Xác nhận tiền về theo mã đơn công khai, tách bạch hoàn toàn khỏi trạng thái giao vận.
                </p>
              </div>
            </li>
            <li className={styles.capabilityItem}>
              <span className={styles.capabilityIcon}>
                <CatalogIcon size={18} />
              </span>
              <div>
                <p className={styles.capabilityTitle}>Quản trị 12 SKU, giá mẫu &amp; mở bán</p>
                <p className={styles.capabilityDesc}>
                  Duyệt giá chính thức cho túi 100×120 cm, cập nhật trạng thái tồn kho theo thời gian thực.
                </p>
              </div>
            </li>
            <li className={styles.capabilityItem}>
              <span className={styles.capabilityIcon}>
                <ShieldIcon size={18} />
              </span>
              <div>
                <p className={styles.capabilityTitle}>Nhật ký kiểm toán từng mốc đơn</p>
                <p className={styles.capabilityDesc}>
                  Ghi nhận người thao tác, thời điểm chuyển trạng thái và mã vận đơn bàn giao.
                </p>
              </div>
            </li>
          </ul>
        </div>

        <div className={styles.brandFooter}>
          <span>API Endpoint</span>
          <code className={styles.endpointCode}>POST /api/admin/auth/login</code>
        </div>
      </aside>

      <main className={styles.formPane}>
        <div className={styles.card}>
          <header className={styles.cardHeader}>
            <span className={styles.cardEyebrow}>Xác thực nhân sự vận hành</span>
            <h2 className={styles.cardTitle}>Đăng nhập Tâm An Console</h2>
            <p className={styles.cardSubtitle}>
              Nhập tài khoản quản trị được cấp để truy cập dữ liệu đơn hàng và danh mục thật.
            </p>
          </header>

          {isAuthenticated && profile && (
            <Alert
              tone="success"
              title={`Đang đăng nhập với ${profile.displayName}`}
              description={`Tài khoản @${profile.username} (${profile.role}) đã có phiên hợp lệ.`}
              action={
                <Link to="/">
                  <Button size="sm">Vào Console</Button>
                </Link>
              }
            />
          )}

          {submitError && (
            <Alert
              tone={submitError.code === 'FEATURE_NOT_IMPLEMENTED' ? 'warning' : 'danger'}
              title={submitError.title}
              description={
                <>
                  {submitError.detail}
                  {submitError.code && (
                    <div style={{ marginTop: 6 }}>
                      <code className="mono" style={{ fontSize: '0.75rem' }}>
                        errorCode: {submitError.code}
                      </code>
                    </div>
                  )}
                </>
              }
            />
          )}

          {!submitError && apiHealth === 'stub-501' && (
            <Alert
              tone="info"
              title="Store.Admin.Api đang chạy bản khung (501)"
              description="Bạn có thể thử gửi biểu mẫu để kiểm tra phản hồi RFC 7807 hoặc mở trực tiếp chế độ xem khung Console bên dưới."
            />
          )}

          <form className={styles.form} onSubmit={handleSubmit} noValidate>
            <FormField
              id="admin-username"
              label="Tên đăng nhập"
              required
              error={fieldErrors.username}
            >
              <input
                id="admin-username"
                name="username"
                type="text"
                autoComplete="username"
                className="admin-input"
                placeholder="admin"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                aria-invalid={Boolean(fieldErrors.username)}
                disabled={isSubmitting}
              />
            </FormField>

            <FormField
              id="admin-password"
              label="Mật khẩu"
              required
              error={fieldErrors.password}
            >
              <div className={styles.passwordWrap}>
                <input
                  id="admin-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className={`admin-input ${styles.passwordInput}`}
                  placeholder="Nhập mật khẩu quản trị"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.password)}
                  disabled={isSubmitting}
                />
                <button
                  type="button"
                  className={styles.togglePassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  {showPassword ? 'Ẩn' : 'Hiện'}
                </button>
              </div>
            </FormField>

            <Button
              type="submit"
              size="lg"
              fullWidth
              isLoading={isSubmitting}
              leftIcon={<LogInIcon size={17} />}
            >
              Đăng nhập hệ thống quản trị
            </Button>
          </form>

          <div className={styles.divider}>Hoặc điều hướng nhanh</div>

          <div className={styles.footerLinks}>
            <Link to="/" className={styles.previewLink}>
              <ArrowLeftIcon size={16} />
              <span>Mở Console ở chế độ xem khung</span>
            </Link>

            <a
              href={STOREFRONT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.storefrontLink}
            >
              <span>Mở cửa hàng bán lẻ Tâm An (:5173)</span>
              <ExternalLinkIcon size={14} />
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}
