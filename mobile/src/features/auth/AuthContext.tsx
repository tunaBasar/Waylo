import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, setSessionExpiredListener, type AuthData, type Profile } from '@/api';
import { clearCart } from '@/features/cart/storage';
import { clearRecentSearches } from '@/features/recent/storage';
import { clearRecentHotels } from '@/features/recentHotels/storage';
import { clearOrdersSnapshot } from '@/features/orders/cache';
import { defaultPushDeps, registerForPush, unregisterFromPush } from '@/features/push/registration';

interface AuthState {
  user: Profile | null;
  /** true while the stored session is being validated on app start */
  loading: boolean;
  /**
   * Sign in. `leaveAuthScreens` runs after the credentials are accepted but BEFORE the user is published, so the
   * login screen can take itself off the stack while it is still allowed; the auth guard then has nothing to evict.
   */
  login(email: string, password: string, leaveAuthScreens?: () => void): Promise<void>;
  register(d: { firstName: string; lastName: string; email: string; password: string }): Promise<{ email: string }>;
  /** `leaveProtectedScreens` runs before the user is cleared (same idea as login), so the guard has nothing to evict. */
  logout(leaveProtectedScreens?: () => void): Promise<void>;
  forgotPassword(email: string): Promise<void>;
  refreshProfile(): Promise<void>;
  /** Store a fresh token pair (after password change the server revokes other sessions). */
  applyAuth(d: { token: string; refreshToken: string }): Promise<void>;
  /** Local sign-out without calling the server (account deleted). */
  clearSession(): Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshProfile = useCallback(async () => {
    setUser(await api.get<Profile>('/api/me'));
  }, []);

  useEffect(() => {
    setSessionExpiredListener(() => setUser(null));
    let alive = true;
    (async () => {
      try {
        if (await api.tokens.get()) await refreshProfile();
      } catch {
        // offline or expired: stay signed out in UI, tokens are kept unless the client cleared them
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; setSessionExpiredListener(null); };
  }, [refreshProfile]);

  const login = useCallback(async (email: string, password: string, leaveAuthScreens?: () => void) => {
    const d = await api.publicPost<AuthData>('/api/auth/login', { email, password });
    await api.tokens.set({ token: d.token, refreshToken: d.refreshToken });
    let profile: Profile;
    try { profile = await api.get<Profile>('/api/me'); }
    catch (e) { await api.tokens.clear(); throw e; }
    if (leaveAuthScreens) {
      leaveAuthScreens();
      // let the navigator commit the pop before the guard flips
      await new Promise((r) => setTimeout(r, 0));
    }
    setUser(profile);
    void registerForPush(defaultPushDeps);
  }, []);

  const register = useCallback(async (body: { firstName: string; lastName: string; email: string; password: string }) =>
    api.publicPost<{ email: string }>('/api/auth/register', body), []);

  const logout = useCallback(async (leaveProtectedScreens?: () => void) => {
    await unregisterFromPush(defaultPushDeps); // needs the session, so before tokens are cleared
    const t = await api.tokens.get();
    if (t) api.publicPost('/api/auth/logout', { refreshToken: t.refreshToken }).catch(() => {});
    await api.tokens.clear();
    await clearOrdersSnapshot();
    await clearCart(user?.id);
    await clearRecentSearches();
    await clearRecentHotels();
    if (leaveProtectedScreens) {
      leaveProtectedScreens();
      // let the navigator commit before the guard flips
      await new Promise((r) => setTimeout(r, 0));
    }
    setUser(null);
  }, [user?.id]);

  const applyAuth = useCallback(async (d: { token: string; refreshToken: string }) => {
    await api.tokens.set({ token: d.token, refreshToken: d.refreshToken });
  }, []);
  const clearSession = useCallback(async () => { await api.tokens.clear(); await clearOrdersSnapshot(); await clearCart(user?.id); setUser(null); }, [user?.id]);

  const forgotPassword = useCallback(async (email: string) => {
    await api.publicPost('/api/auth/forgot-password', { email });
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, register, logout, forgotPassword, refreshProfile, applyAuth, clearSession }),
    [user, loading, login, register, logout, forgotPassword, refreshProfile, applyAuth, clearSession],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('AuthProvider missing');
  return v;
}
