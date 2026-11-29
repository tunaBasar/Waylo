'use client';

import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { clearCart } from './cart';
import { clearAllRecent } from './recent-searches';
import { clearRecentHotels } from './recent-hotels';
import { isPublicBrowsePath, loginUrl, postLoginTarget } from './surface';
import { AuthError, verifyEmailSentPath } from './email-verification';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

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
  login: (email: string, password: string, next?: string | null) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: (redirectTo?: string) => void;
  forgotPassword: (email: string) => Promise<void>;
  resetPassword: (token: string, newPassword: string) => Promise<void>;
  verifyEmail: (token: string) => Promise<{ success: boolean; message: string }>;
  resendVerification: (email: string) => Promise<void>;
  updateUser: (patch: Partial<User>) => void;
  applyAuthResponse: (authData: AuthData) => void;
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

const PUBLIC_PATHS = ['/login', '/register', '/forgot-password', '/reset-password', '/verify', '/verify-email-sent'];

async function authFetch<T>(endpoint: string, options?: RequestInit): Promise<ApiResponse<T>> {
  try {
    const res = await fetch(`${API_BASE}${endpoint}`, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    const data: ApiResponse<T> = await res.json();
    return data;
  } catch {
    return { success: false, message: 'Sunucuya baglanilamiyor. Lutfen daha sonra tekrar deneyin.', data: null };
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    if (typeof window === 'undefined') return null;
    const storedUser = localStorage.getItem('waylo_user');
    if (!storedUser) return null;
    try { return JSON.parse(storedUser) as User; } catch { return null; }
  });
  const [token, setToken] = useState<string | null>(() => typeof window === 'undefined' ? null : localStorage.getItem('waylo_token'));
  const [loading] = useState(false);
  const router = useRouter();
  const pathname = usePathname();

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

  const persistAuth = useCallback((authData: AuthData) => {
    const userData: User = {
      id: authData.userId,
      firstName: authData.firstName,
      lastName: authData.lastName,
      email: authData.email,
      role: authData.role,
      emailVerified: authData.emailVerified,
    };
    // Persist first: setUser triggers effects (e.g. the customer layout's membership fetch) that read
    // the token from localStorage. Writing it afterwards made that first request go out unauthenticated.
    localStorage.setItem('waylo_user', JSON.stringify(userData));
    localStorage.setItem('waylo_token', authData.token);
    localStorage.setItem('waylo_refresh', authData.refreshToken);
    setUser(userData);
    setToken(authData.token);
  }, []);

  const login = useCallback(async (email: string, password: string, next?: string | null) => {
    const res = await authFetch<AuthData>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });

    if (!res.success || !res.data) {
      throw new AuthError(res.message || 'Giris basarisiz', res.code);
    }

    persistAuth(res.data);
    router.push(postLoginTarget(res.data.role, next));
  }, [router, persistAuth]);

  const register = useCallback(async (data: RegisterData) => {
    const res = await authFetch<{ email: string; emailVerified: boolean }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    });

    if (!res.success || !res.data) {
      throw new Error(res.message || 'Kayit basarisiz');
    }

    router.push(verifyEmailSentPath(res.data.email));
  }, [router]);

  const logout = useCallback((redirectTo = '/login') => {
    const refreshToken = localStorage.getItem('waylo_refresh');
    if (refreshToken) {
      fetch(`${API_BASE}/api/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      }).catch(() => {}); // best-effort server-side logout: the local session is cleared right below regardless, nothing to show
    }
    clearAllRecent(); // shared devices: recent searches go with the session
    clearRecentHotels(); // and the recently viewed hotels
    clearCart(); // before waylo_user goes away: the cart is keyed by it
    setUser(null);
    setToken(null);
    localStorage.removeItem('waylo_user');
    localStorage.removeItem('waylo_token');
    localStorage.removeItem('waylo_refresh');
    router.push(redirectTo);
  }, [router]);

  const forgotPassword = useCallback(async (email: string) => {
    const res = await authFetch<void>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });

    if (!res.success) {
      throw new Error(res.message);
    }
  }, []);

  const resetPassword = useCallback(async (resetToken: string, newPassword: string) => {
    const res = await authFetch<void>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token: resetToken, newPassword }),
    });

    if (!res.success) {
      throw new Error(res.message);
    }
  }, []);

  const verifyEmail = useCallback(async (verificationToken: string) => {
    const res = await authFetch<void>(`/api/auth/verify?token=${encodeURIComponent(verificationToken)}`);
    return { success: res.success, message: res.message };
  }, []);

  const resendVerification = useCallback(async (email: string) => {
    const res = await authFetch<void>(`/api/auth/resend-verification?email=${encodeURIComponent(email)}`, {
      method: 'POST',
    });

    if (!res.success) {
      throw new Error(res.message);
    }
  }, []);

  const updateUser = useCallback((patch: Partial<User>) => {
    setUser(prev => {
      const next = prev ? { ...prev, ...patch } : null;
      if (next) {
        localStorage.setItem('waylo_user', JSON.stringify(next));
      }
      return next;
    });
  }, []);

  const applyAuthResponse = useCallback((authData: AuthData) => {
    persistAuth(authData);
  }, [persistAuth]);

  return (
    <AuthContext.Provider value={{
      user, loading, token,
      login, register, logout,
      forgotPassword, resetPassword, verifyEmail, resendVerification,
      updateUser, applyAuthResponse,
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
