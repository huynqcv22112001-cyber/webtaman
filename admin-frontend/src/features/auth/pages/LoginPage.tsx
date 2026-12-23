import { useState, type FormEvent } from 'react';
import { ApiError } from '@/shared/api';
import { Alert, Button, FormField, LogInIcon, ShieldIcon } from '@/shared/components';
import { useAdminAuth } from '../store/AdminAuthContext';
import styles from './LoginPage.module.css';

function loginError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.errorCode === 'SESSION_NOT_CONFIRMED') {
      return 'Không thể xác nhận phiên đăng nhập. Hãy kiểm tra cài đặt cookie và thử lại.';
    }
    if (error.status === 401 || error.status === 403) {
      return 'Tên đăng nhập hoặc mật khẩu không chính xác.';
    }
    if (error.status === 429) return 'Bạn đã thử quá nhiều lần. Vui lòng đợi một lát.';
    if (error.isNetworkError || error.isTimeout) return 'Mất kết nối. Hãy kiểm tra mạng và thử lại.';
  }
  return 'Không thể đăng nhập lúc này. Vui lòng thử lại sau.';
}

export function LoginPage({ notice }: { notice?: string }) {
  const { login } = useAdminAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    setSubmitted(true);
    setError('');
    if (!username.trim() || !password) return;

    setIsSubmitting(true);
    try {
      await login({ username: username.trim(), password });
    } catch (error: unknown) {
      setError(loginError(error));
      setIsSubmitting(false);
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.panel}>
        <div className={styles.brand}>
          <img
            className={styles.logo}
            src="/images/logo-tam-an-white.png"
            alt="Tâm An"
            width="135"
            height="50"
          />
          <svg viewBox="0 0 360 312" className={styles.parcel} aria-hidden="true">
            <defs>
              <linearGradient id="front" x2=".15" y2="1">
                <stop stopColor="#245265" />
                <stop offset="1" stopColor="#152F46" />
              </linearGradient>
              <linearGradient id="lid" x2=".75" y2="1">
                <stop stopColor="#316275" />
                <stop offset="1" stopColor="#267067" />
              </linearGradient>
            </defs>
            <g stroke="#63DEB4" fill="none">
              <path opacity=".28" d="m0 193 180 103 180-103M0 225l180-103 180 103" />
              <path strokeDasharray="4 5" opacity=".48" d="M56 215V73l124-69 124 69v142M180 296v-44" />
              <path opacity=".65" d="m40 222 16 9 16-9m216 0 16 9 16-9M164 286l16 10 16-10" />
            </g>
            <path fill="#08192F" opacity=".6" d="m180 139 124 68-124 70-124-70z" />
            <g stroke="#90DECE" strokeWidth="1.2" strokeLinejoin="round">
              <path fill="url(#front)" d="m80 91 100 56v116L80 207z" />
              <path fill="#112A40" d="m180 147 100-56v116l-100 56z" />
              <path fill="url(#lid)" d="m80 91 100-56 100 56-100 56z" />
            </g>
            <path fill="#6DE6BE" d="m114 72 28-16 100 56-28 16z" />
            <path fill="#27B48A" d="m214 128 28-16v43l-7-1-7 8-7-1-7 9z" />
            <g transform="matrix(1 .56 0 1 97 143)">
              <rect width="51" height="43" rx="3" fill="#DEF6F3" />
              <path d="M7 9h20M7 15h33" stroke="#456878" strokeWidth="3" />
              <path d="M7 24v12m4-12v12m5-12v12m3-12v12m6-12v12m7-12v12m4-12v12m7-12v12"
                stroke="#19374C" strokeWidth="2.5" />
            </g>
            <path d="M247 212v-16l-5 8m5-8 5 3m9 5v-16l-5 8m5-8 5 3m-25 30 26-15"
              stroke="#8BCDC1" strokeWidth="2" fill="none" strokeLinecap="round" />
          </svg>
          <span className={styles.internal}><ShieldIcon size={17} /> Dành cho nhân viên Tâm An</span>
        </div>
        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <header>
            <h1>Đăng nhập quản trị</h1>
            <p>Nhập tài khoản được cấp để tiếp tục.</p>
          </header>
          {error ? (
            <Alert tone="danger" title={error} />
          ) : notice && !submitted ? (
            <Alert tone="warning" title={notice} />
          ) : null}
          <FormField id="admin-username" label="Tên đăng nhập"
            error={submitted && !username.trim() ? 'Vui lòng nhập tên đăng nhập.' : null}>
            <input
              id="admin-username"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              required
              className="admin-input"
              placeholder="Nhập tên đăng nhập"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              aria-invalid={submitted && !username.trim()}
              disabled={isSubmitting}
            />
          </FormField>
          <FormField id="admin-password" label="Mật khẩu"
            error={submitted && !password ? 'Vui lòng nhập mật khẩu.' : null}>
            <div className={styles.passwordWrap}>
              <input
                id="admin-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                className="admin-input"
                placeholder="Nhập mật khẩu"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={submitted && !password}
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
          <Button type="submit" size="lg" fullWidth isLoading={isSubmitting}
            className={styles.submit} leftIcon={<LogInIcon size={17} />}>
            {isSubmitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </Button>
        </form>
      </div>
    </main>
  );
}
