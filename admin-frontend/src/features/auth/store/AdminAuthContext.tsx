import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  adminApi,
  ApiError,
  clearQueryCache,
  isAbortError,
  prefetchDashboard,
} from '@/shared/api';
import type { AdminLoginRequest, AdminProfileDto } from '@/shared/types';

export type AdminAuthStatus = 'loading' | 'authenticated' | 'preview';

export type AdminApiHealth =
  | 'checking'
  | 'connected'
  | 'unauthorized'
  | 'stub-501'
  | 'offline';

export interface AdminAuthContextValue {
  status: AdminAuthStatus;
  apiHealth: AdminApiHealth;
  profile: AdminProfileDto | null;
  isAuthenticated: boolean;
  isPreviewMode: boolean;
  lastError: string | null;
  refreshSession: () => Promise<void>;
  login: (payload: AdminLoginRequest) => Promise<AdminProfileDto>;
  logout: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AdminAuthStatus>('loading');
  const [apiHealth, setApiHealth] = useState<AdminApiHealth>('checking');
  const [profile, setProfile] = useState<AdminProfileDto | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  const refreshSession = useCallback(async (signal?: AbortSignal) => {
    setApiHealth('checking');
    try {
      const me = await adminApi.getMe({ signal });
      setProfile(me);
      setStatus('authenticated');
      setApiHealth('connected');
      setLastError(null);
    } catch (error: unknown) {
      if (isAbortError(error)) {
        return;
      }

      setProfile(null);
      // Graceful non-blocking preview mode so operators/devs can inspect all console screens
      // while backend Admin Auth returns 401/501 or is offline.
      setStatus('preview');

      if (error instanceof ApiError) {
        if (error.status === 401 || error.status === 403) {
          setApiHealth('unauthorized');
          setLastError(error.message);
        } else if (error.status === 501) {
          setApiHealth('stub-501');
          setLastError(error.message);
        } else {
          setApiHealth('offline');
          setLastError(error.message);
        }
      } else {
        setApiHealth('offline');
        setLastError('Không thể xác minh phiên đăng nhập từ Store.Admin.Api.');
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refreshSession(controller.signal);
    return () => controller.abort();
  }, [refreshSession]);

  const login = useCallback(async (payload: AdminLoginRequest): Promise<AdminProfileDto> => {
    const me = await adminApi.login(payload);
    clearQueryCache();
    setProfile(me);
    setStatus('authenticated');
    setApiHealth('connected');
    setLastError(null);
    prefetchDashboard();
    return me;
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    try {
      await adminApi.logout();
    } catch {
      // Clear local client state even if backend returns 401/501 during early setup.
    } finally {
      clearQueryCache();
      setProfile(null);
      setStatus('preview');
      setApiHealth('unauthorized');
    }
  }, []);

  const value = useMemo<AdminAuthContextValue>(
    () => ({
      status,
      apiHealth,
      profile,
      isAuthenticated: status === 'authenticated' && profile !== null,
      isPreviewMode: status !== 'authenticated',
      lastError,
      refreshSession,
      login,
      logout,
    }),
    [status, apiHealth, profile, lastError, refreshSession, login, logout],
  );

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  }
  return ctx;
}
