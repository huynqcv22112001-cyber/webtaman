import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  ADMIN_SESSION_EXPIRED,
  adminApi,
  ApiError,
  cancelAdminRequests,
  clearQueryCache,
  isAbortError,
} from '@/shared/api';
import type { AdminLoginRequest, AdminProfileDto } from '@/shared/types';

type AdminSession =
  | { status: 'loading' }
  | { status: 'anonymous'; notice?: string }
  | { status: 'authenticated'; profile: AdminProfileDto };

type AdminAuthContextValue = AdminSession & {
  login: (payload: AdminLoginRequest) => Promise<void>;
  logout: () => Promise<void>;
};

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);
const expiredMessage = 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';

function resetSessionData() {
  cancelAdminRequests();
  clearQueryCache();
}

async function getProfile(signal?: AbortSignal) {
  const profile = await adminApi.getMe({ signal });
  // A static host may return the SPA HTML with HTTP 200 if the API is unavailable.
  if (
    typeof profile?.id !== 'string' ||
    !profile.id.trim() ||
    typeof profile.username !== 'string' ||
    !profile.username.trim() ||
    typeof profile.displayName !== 'string' ||
    typeof profile.role !== 'string'
  ) {
    throw new Error('Không thể xác minh tài khoản quản trị.');
  }
  return profile;
}

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AdminSession>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    getProfile(controller.signal)
      .then((profile) => {
        if (!controller.signal.aborted) setSession({ status: 'authenticated', profile });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        const unauthorized = error instanceof ApiError && [401, 403].includes(error.status);
        setSession({
          status: 'anonymous',
          notice: unauthorized ? undefined : 'Không thể kiểm tra phiên. Vui lòng thử đăng nhập lại.',
        });
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (session.status !== 'authenticated') return;
    const controller = new AbortController();
    function expireSession() {
      resetSessionData();
      setSession({ status: 'anonymous', notice: expiredMessage });
    }
    // A different tab may have logged out or switched accounts.
    async function checkOnReturn() {
      if (document.hidden || session.status !== 'authenticated') return;
      try {
        const profile = await getProfile(controller.signal);
        if (!controller.signal.aborted && profile.id !== session.profile.id) expireSession();
      } catch (error: unknown) {
        if (error instanceof ApiError && [401, 403].includes(error.status)) expireSession();
      }
    }
    window.addEventListener(ADMIN_SESSION_EXPIRED, expireSession);
    document.addEventListener('visibilitychange', checkOnReturn);
    return () => {
      controller.abort();
      window.removeEventListener(ADMIN_SESSION_EXPIRED, expireSession);
      document.removeEventListener('visibilitychange', checkOnReturn);
    };
  }, [session]);

  const login = useCallback(async (payload: AdminLoginRequest) => {
    await adminApi.login(payload);
    // Confirm the browser received the session cookie before mounting any admin page.
    const profile = await getProfile().catch((error: unknown) => {
      if (error instanceof ApiError && error.status === 401) {
        throw new ApiError('Không thể xác nhận phiên đăng nhập.', 401, 'SESSION_NOT_CONFIRMED');
      }
      throw error;
    });
    resetSessionData();
    setSession({ status: 'authenticated', profile });
  }, []);

  const logout = useCallback(async () => {
    resetSessionData();
    setSession({ status: 'loading' });
    try {
      await adminApi.logout();
      setSession({ status: 'anonymous' });
    } catch (error: unknown) {
      setSession({
        status: 'anonymous',
        notice: error instanceof ApiError && error.status === 401
          ? undefined
          : 'Máy chủ chưa xác nhận đăng xuất. Hãy kiểm tra kết nối trước khi rời thiết bị.',
      });
    }
  }, []);

  return (
    <AdminAuthContext.Provider value={{ ...session, login, logout }}>
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  }
  return ctx;
}
