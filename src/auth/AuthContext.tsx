import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  ApiError,
  getAuthStatus,
  loginOwner,
  logoutOwner,
  setupOwner,
  type ApiUser,
} from '../services/apiClient';

export type AuthPhase = 'loading' | 'unreachable' | 'setup' | 'login' | 'authenticated';

export interface AuthActionResult {
  ok: boolean;
  error?: string;
}

interface AuthContextValue {
  phase: AuthPhase;
  user: ApiUser | null;
  error: string | null;
  busy: boolean;
  refreshStatus: () => Promise<void>;
  setup: (input: {
    setupSecret: string;
    username?: string;
    password: string;
  }) => Promise<AuthActionResult>;
  login: (input: { username?: string; password: string }) => Promise<AuthActionResult>;
  logout: () => Promise<void>;
  markSessionExpired: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [phase, setPhase] = useState<AuthPhase>('loading');
  const [user, setUser] = useState<ApiUser | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refreshStatus = useCallback(async () => {
    setPhase('loading');
    setError(null);
    try {
      const status = await getAuthStatus();
      if (status.setupRequired) {
        setUser(null);
        setPhase('setup');
      } else if (status.authenticated && status.user) {
        setUser(status.user);
        setPhase('authenticated');
      } else {
        setUser(null);
        setPhase('login');
      }
    } catch (err) {
      setUser(null);
      setPhase('unreachable');
      setError(
        errorMessage(
          err,
          'Unable to reach the workspace server. Check that the backend is running and try again.'
        )
      );
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const setup = useCallback(
    async (input: { setupSecret: string; username?: string; password: string }): Promise<AuthActionResult> => {
      setBusy(true);
      setError(null);
      try {
        const response = await setupOwner(input);
        setUser(response.user);
        setPhase('authenticated');
        return { ok: true };
      } catch (err) {
        const message = errorMessage(err, 'Owner setup failed.');
        setError(message);
        if (err instanceof ApiError && err.status === 409) {
          // Setup already completed elsewhere; re-check the real status.
          void refreshStatus();
        }
        return { ok: false, error: message };
      } finally {
        setBusy(false);
      }
    },
    [refreshStatus]
  );

  const login = useCallback(
    async (input: { username?: string; password: string }): Promise<AuthActionResult> => {
      setBusy(true);
      setError(null);
      try {
        const response = await loginOwner(input);
        setUser(response.user);
        setPhase('authenticated');
        return { ok: true };
      } catch (err) {
        const message = errorMessage(err, 'Sign in failed.');
        setError(message);
        return { ok: false, error: message };
      } finally {
        setBusy(false);
      }
    },
    []
  );

  const logout = useCallback(async () => {
    setBusy(true);
    let logoutError: string | null = null;
    try {
      await logoutOwner();
    } catch (err) {
      logoutError = errorMessage(err, 'Unable to reach the server to revoke the session.');
    } finally {
      setUser(null);
      setPhase('login');
      setError(logoutError);
      setBusy(false);
    }
  }, []);

  const markSessionExpired = useCallback(() => {
    setUser(null);
    setPhase('login');
    setError('Your session expired. Please sign in again.');
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      phase,
      user,
      error,
      busy,
      refreshStatus,
      setup,
      login,
      logout,
      markSessionExpired,
    }),
    [phase, user, error, busy, refreshStatus, setup, login, logout, markSessionExpired]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
