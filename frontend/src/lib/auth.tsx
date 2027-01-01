'use client';

import { createContext, useContext, useState, useEffect, useLayoutEffect, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { clearCart } from './cart';
import { clearAllRecent } from './recent-searches';
import { clearRecentHotels } from './recent-hotels';
import { isPublicBrowsePath, loginUrl, postLoginTarget } from './surface';
import { panelLanding } from './post-login-panel';
import { AuthError, verifyPath } from './email-verification';
import { clearPendingNext, readPendingNext, savePendingNext } from './pending-next';
import { INITIAL_SESSION, readStoredSession, type SessionState } from './auth-session';
import { clearSession, getSessionItem, saveSession, sessionArea, setRefreshSharing, setSessionItem } from './api';
import { clearTabLeftovers } from './tab-leftovers';
import { announceLogout, announceTokens, askOpenTabs, clearSignedOut, listenToOtherTabs, markSignedOut, userIdOf, withRefreshLock } from './session-share';
import { formDraftUserChanged } from './form-draft';
import { pageLang, storedLang, syncAccountLanguage } from './account-language';
import { clearRedirectDraft, restoreDraftAfterRedirect } from './form-draft-redirect';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

// useLayoutEffect warns during SSR; on the server nothing runs after render anyway.
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  emailVerified: boolean;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  token: string | null;
  login: (email: string, password: string, next?: string | null, rememberMe?: boolean) => Promise<void>;
  register: (data: RegisterData, next?: string | null) => Promise<void>;
  logout: (redirectTo?: string) => void;
  forgotPassword: (email: string) => Promise<void>;
  resetPassword: (email: string, code: string, newPassword: string) => Promise<void>;
  verifyEmailCode: (email: string, code: string, next?: string | null) => Promise<void>;
  resendVerification: (email: string) => Promise<void>;
  updateUser: (patch: Partial<User>) => void;
  applyAuthResponse: (authData: AuthData) => void;
  /** GOOGLE-SIGNIN-CONTRACT.md: posts the Google ID token and signs the user in like login does. */
  loginWithGoogle: (idToken: string, next?: string | null, rememberMe?: boolean) => Promise<void>;
}

interface RegisterData {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T | null;
  code?: string;
}

interface AuthData {
  token: string;
  refreshToken: string;
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  emailVerified: boolean;
}

const AuthContext = createContext<AuthContextType | null>(null);

// z6 (finding 183): /hesap-kapatildi is read right after the closing, signed out; behind the guard it fell to /login?next=
const PUBLIC_PATHS = ['/login', '/register', '/forgot-password', '/reset-password', '/verify', '/verify-email-sent', '/hesap-kapatildi'];

async function authFetch<T>(endpoint: string, options?: RequestInit): Promise<ApiResponse<T>> {
  try {
    const res = await fetch(`${API_BASE}${endpoint}`, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    const data: ApiResponse<T> = await res.json();
    return data;
  } catch {
    return { success: false, message: 'Sunucuya bağlanılamıyor. Lütfen daha sonra tekrar deneyin.', data: null };
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // F78: the first client render must equal the server render (nobody known, loading). The stored
  // session is read once after mount, before paint, and applied in one update.
  const [session, setSession] = useState<SessionState<User>>(INITIAL_SESSION);
  const { user, token, loading } = session;
  const router = useRouter();
  const pathname = usePathname();

  useIsomorphicLayoutEffect(() => {
    let storage: Storage | null = null;
    try { storage = sessionArea(); } catch { storage = null; }
    const stored = readStoredSession(storage);
    restoreDraftAfterRedirect(); // a booking form kept through a Google sign-in redirect (lib/form-draft-redirect)
    // A login/applyAuthResponse that already ran wins over the stored snapshot.
    if (stored.user) { setSession(prev => (prev.loading ? stored : prev)); return; }
    // D73 session of another tab (sessionStorage is per tab): ask the open tabs before counting as signed out
    let alive = true;
    void askOpenTabs().then(() => {
      if (!alive) return;
      // read the storage again: a taken session, or an own login that landed meanwhile (also a second dev-mode run)
      const next = readStoredSession(sessionArea());
      setSession(prev => (prev.loading ? next : prev));
    });
    return () => { alive = false; };
  }, []);

  // The tabs of this browser share the session: answer new tabs, follow a sign-out and new tokens of another tab.
  useEffect(() => {
    setRefreshSharing(withRefreshLock, announceTokens);
    return listenToOtherTabs({
      logout: () => { formDraftUserChanged(null); clearTabLeftovers(); clearSession(); setSession({ user: null, token: null, loading: false }); },
      tokens: token => setSession(prev => (prev.user ? { ...prev, token } : prev)),
    });
  }, []);

  useEffect(() => {
    const handleSessionExpired = () => router.replace('/login');
    window.addEventListener('waylo:session-expired', handleSessionExpired);
    return () => window.removeEventListener('waylo:session-expired', handleSessionExpired);
  }, [router]);

  // Redirect unauthenticated users
  useEffect(() => {
    if (!loading && !user && !PUBLIC_PATHS.some(p => pathname.startsWith(p)) && !isPublicBrowsePath(pathname)) {
      router.replace(loginUrl(pathname + (typeof window === 'undefined' ? '' : window.location.search)));
    }
  }, [user, loading, pathname, router]);

  /** rememberMe undefined keeps the storage of the current session (e.g. new tokens after a password change). */
  const persistAuth = useCallback((authData: AuthData, rememberMe?: boolean, landing?: string) => {
    const userData: User = {
      id: authData.userId,
      firstName: authData.firstName,
      lastName: authData.lastName,
      email: authData.email,
      role: authData.role,
      emailVerified: authData.emailVerified,
    };
    // Persist first: setUser triggers effects (e.g. the customer layout's membership fetch) that read
    // the token from storage. Writing it afterwards made that first request go out unauthenticated.
    // D73: "Beni hatırla" keeps the session in localStorage, otherwise sessionStorage (ends with the browser).
    const remember = rememberMe ?? sessionArea() === window.localStorage;
    clearSignedOut(); // a new login in this tab: other tabs may share it again
    saveSession({
      waylo_user: JSON.stringify(userData),
      waylo_token: authData.token,
      waylo_refresh: authData.refreshToken,
    }, remember);
    setSession({ user: userData, token: authData.token, loading: false });
    // DECISIONS-3112 9.3: account language without a stored choice (a full load of the landing page), else the choice to the account
    void syncAccountLanguage(landing);
  }, []);

  const login = useCallback(async (email: string, password: string, next?: string | null, rememberMe = false) => {
    const res = await authFetch<AuthData>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, rememberMe }),
    });

    if (!res.success || !res.data) {
      throw new AuthError(res.message || 'Giriş başarısız', res.code);
    }

    // an explicit next wins; otherwise a destination saved at sign-up (not expired) is used once
    const target = next || readPendingNext();
    clearPendingNext();
    const landing = await panelLanding(API_BASE, res.data.token, res.data.role, target, postLoginTarget(res.data.role, target));
    persistAuth(res.data, rememberMe, landing);
    router.push(landing);
  }, [router, persistAuth]);

  const register = useCallback(async (data: RegisterData, next?: string | null) => {
    const res = await authFetch<{ email: string; emailVerified: boolean }>('/api/auth/register', {
      method: 'POST',
      // DECISIONS-3112 9.3: a new account keeps the language of the page it was registered on (choice or browser default).
      body: JSON.stringify({ ...data, language: storedLang() ?? pageLang() }),
    });

    if (!res.success || !res.data) {
      throw new Error(res.message || 'Kayıt başarısız');
    }

    savePendingNext(next);
    router.push(verifyPath(res.data.email, next));
  }, [router]);

  const logout = useCallback((redirectTo = '/login') => {
    formDraftUserChanged(null); // a typed booking form never outlives the session (lib/form-draft)
    clearRedirectDraft();
    const refreshToken = getSessionItem('waylo_refresh');
    if (refreshToken) {
      fetch(`${API_BASE}/api/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      }).catch(() => {}); // best-effort server-side logout: the local session is cleared right below regardless, nothing to show
    }
    clearAllRecent(); // shared devices: recent searches go with the session
    clearRecentHotels(); // and the recently viewed hotels
    clearTabLeftovers(); // D144 2: trip context, planner and a kept form draft of this tab
    clearCart(); // before waylo_user goes away: the cart is keyed by it
    setSession({ user: null, token: null, loading: false });
    const leaving = userIdOf(getSessionItem('waylo_user'));
    clearSession();
    markSignedOut(); // F5 after this sign-out stays signed out (no session from another tab)
    announceLogout(leaving); // the other tabs of the same user sign out too, other accounts stay
    clearPendingNext();
    router.push(redirectTo);
  }, [router]);

  const forgotPassword = useCallback(async (email: string) => {
    const res = await authFetch<{ retryAfterSeconds?: number }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });

    if (!res.success) {
      throw new AuthError(res.message, res.code, res.data?.retryAfterSeconds);
    }
  }, []);

  const resetPassword = useCallback(async (email: string, code: string, newPassword: string) => {
    const res = await authFetch<void>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email, code, newPassword }),
    });

    if (!res.success) {
      throw new AuthError(res.message, res.code);
    }
  }, []);

  /** D72: the 6-digit code signs the user in (same answer as login). Not remembered: sessionStorage. */
  const verifyEmailCode = useCallback(async (email: string, code: string, next?: string | null) => {
    const res = await authFetch<AuthData>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ email, code, rememberMe: false }),
    });

    if (!res.success || !res.data) {
      throw new AuthError(res.message || 'Doğrulama başarısız', res.code);
    }

    const target = next || readPendingNext();
    clearPendingNext();
    const landing = postLoginTarget(res.data.role, target);
    persistAuth(res.data, false, landing);
    router.push(landing);
  }, [router, persistAuth]);

  const resendVerification = useCallback(async (email: string) => {
    const res = await authFetch<{ retryAfterSeconds?: number }>('/api/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });

    if (!res.success) {
      throw new AuthError(res.message, res.code, res.data?.retryAfterSeconds);
    }
  }, []);

  const updateUser = useCallback((patch: Partial<User>) => {
    setSession(prev => {
      const next = prev.user ? { ...prev.user, ...patch } : null;
      if (next) {
        setSessionItem('waylo_user', JSON.stringify(next));
      }
      return { ...prev, user: next };
    });
  }, []);

  const applyAuthResponse = useCallback((authData: AuthData) => {
    persistAuth(authData);
  }, [persistAuth]);

  const loginWithGoogle = useCallback(async (idToken: string, next?: string | null, rememberMe = false) => {
    const res = await authFetch<AuthData>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ idToken, rememberMe }),
    });
    if (!res.success || !res.data) {
      throw new AuthError(res.message || 'Google ile giriş yapılamadı. Lütfen tekrar deneyin.', res.code);
    }
    const target = next || readPendingNext();
    clearPendingNext();
    const landing = await panelLanding(API_BASE, res.data.token, res.data.role, target, postLoginTarget(res.data.role, target));
    persistAuth(res.data, rememberMe, landing);
    router.push(landing);
  }, [router, persistAuth]);

  return (
    <AuthContext.Provider value={{
      user, loading, token,
      login, register, logout,
      forgotPassword, resetPassword, verifyEmailCode, resendVerification,
      updateUser, applyAuthResponse, loginWithGoogle,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}