import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, setSessionExpiredListener, type AuthData, type Profile } from '@/api';
import { clearCart } from '@/features/cart/storage';
import { clearRecentSearches } from '@/features/recent/storage';
import { clearRecentHotels } from '@/features/recentHotels/storage';
import { clearOrdersSnapshot } from '@/features/orders/cache';
import { clearTickets } from '@/features/orders/ticketStore';
import { defaultPushDeps, registerForPush, unregisterFromPush } from '@/features/push/registration';
import { loginBody, resetPasswordBody, verifyEmailBody } from '@/features/auth/code';
import { googleLoginBody } from '@/features/auth/google';
import { formDraftUserChanged } from '@/features/formDraft';
import { storedLang, syncAccountLanguage } from '@/i18n/accountLanguage';
import { resolveLang } from '@/i18n/i18n';
import { phoneLanguages } from '@/i18n/LanguageContext';

interface AuthState {
  user: Profile | null;
  /** true while the stored session is being validated on app start */
  loading: boolean;
  /**
   * Sign in. `leaveAuthScreens` runs after the credentials are accepted but BEFORE the user is published, so the
   * login screen can take itself off the stack while it is still allowed; the auth guard then has nothing to evict.
   */
  login(email: string, password: string, leaveAuthScreens?: () => void): Promise<void>;
  /** GOOGLE-SIGNIN-CONTRACT.md: signs in with a Google ID token (Android development build). */
  loginWithGoogle(idToken: string, leaveAuthScreens?: () => void): Promise<void>;
  register(d: { firstName: string; lastName: string; email: string; password: string }): Promise<{ email: string }>;
  /** `leaveProtectedScreens` runs before the user is cleared (same idea as login), so the guard has nothing to evict. */
  logout(leaveProtectedScreens?: () => void): Promise<void>;
  forgotPassword(email: string): Promise<void>;
  /** D72: the 6-digit code verifies the e-mail and signs the user in (remembered, 30 days). */
  verifyEmailCode(email: string, code: string, leaveAuthScreens?: () => void): Promise<void>;
  resendVerification(email: string): Promise<void>;
  resetPassword(email: string, code: string, newPassword: string): Promise<void>;
  refreshProfile(): Promise<void>;
  /** Store a fresh token pair (after password change the server revokes other sessions). */
  applyAuth(d: { token: string; refreshToken: string }): Promise<void>;
  /** Local sign-out without calling the server (account deleted). */
  clearSession(): Promise<void>;
  /** PERSONA-FIXES 8.4: the signed-in session ended by itself (refresh failed); the app says so once. */
  sessionEnded: boolean;
  dismissSessionEnded(): void;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionEnded, setSessionEnded] = useState(false);
  const userRef = useRef<Profile | null>(null);
  useEffect(() => { userRef.current = user; }, [user]);
  const dismissSessionEnded = useCallback(() => setSessionEnded(false), []);

  const refreshProfile = useCallback(async () => {
    setUser(await api.get<Profile>('/api/me'));
  }, []);

  useEffect(() => {
    setSessionExpiredListener(() => {
      if (userRef.current) setSessionEnded(true);
      setUser(null);
    });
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

  /** Stores the tokens, loads the profile and publishes the user (login and code verification). */
  const signIn = useCallback(async (d: AuthData, leaveAuthScreens?: () => void) => {
    await api.tokens.set({ token: d.token, refreshToken: d.refreshToken });
    let profile: Profile;
    try { profile = await api.get<Profile>('/api/me'); }
    catch (e) { await api.tokens.clear(); throw e; }
    if (leaveAuthScreens) {
      leaveAuthScreens();
      // let the navigator commit the pop before the guard flips
      await new Promise((r) => setTimeout(r, 0));
    }
    setSessionEnded(false);
    setUser(profile);
    void registerForPush(defaultPushDeps);
    void syncAccountLanguage(profile.language); // DECISIONS-3112 9.3
  }, []);

  // D73: mobile always asks for the remembered (30-day) refresh family.
  const login = useCallback(async (email: string, password: string, leaveAuthScreens?: () => void) => {
    await signIn(await api.publicPost<AuthData>('/api/auth/login', loginBody(email, password)), leaveAuthScreens);
  }, [signIn]);

  const loginWithGoogle = useCallback(async (idToken: string, leaveAuthScreens?: () => void) => {
    await signIn(await api.publicPost<AuthData>('/api/auth/google', googleLoginBody(idToken)), leaveAuthScreens);
  }, [signIn]);

  const verifyEmailCode = useCallback(async (email: string, code: string, leaveAuthScreens?: () => void) => {
    await signIn(await api.publicPost<AuthData>('/api/auth/verify-email', verifyEmailBody(email, code)), leaveAuthScreens);
  }, [signIn]);

  const resendVerification = useCallback(async (email: string) => {
    await api.publicPost('/api/auth/resend-verification', { email });
  }, []);

  const resetPassword = useCallback(async (email: string, code: string, newPassword: string) => {
    await api.publicPost('/api/auth/reset-password', resetPasswordBody(email, code, newPassword));
  }, []);

  const register = useCallback(async (body: { firstName: string; lastName: string; email: string; password: string }) => {
    // DECISIONS-3112 9.3: a new account keeps the language the app is shown in (stored choice or phone default).
    const language = (await storedLang()) ?? resolveLang(null, phoneLanguages());
    return api.publicPost<{ email: string }>('/api/auth/register', { ...body, language });
  }, []);

  const logout = useCallback(async (leaveProtectedScreens?: () => void) => {
    formDraftUserChanged(null); // a typed booking form never outlives the session (features/formDraft)
    await unregisterFromPush(defaultPushDeps); // needs the session, so before tokens are cleared
    const t = await api.tokens.get();
    if (t) api.publicPost('/api/auth/logout', { refreshToken: t.refreshToken }).catch(() => {});
    await api.tokens.clear();
    await clearOrdersSnapshot();
    await clearTickets();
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
  // D144 2: after the closing the device keeps nothing of the account (recents too, as at sign-out)
  const clearSession = useCallback(async () => { formDraftUserChanged(null); await api.tokens.clear(); await clearOrdersSnapshot(); await clearTickets(); await clearCart(user?.id); await clearRecentSearches(); await clearRecentHotels(); setUser(null); }, [user?.id]);

  const forgotPassword = useCallback(async (email: string) => {
    await api.publicPost('/api/auth/forgot-password', { email });
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, loginWithGoogle, register, logout, forgotPassword, verifyEmailCode, resendVerification, resetPassword, refreshProfile, applyAuth, clearSession, sessionEnded, dismissSessionEnded }),
    [sessionEnded, dismissSessionEnded, user, loading, login, loginWithGoogle, register, logout, forgotPassword, verifyEmailCode, resendVerification, resetPassword, refreshProfile, applyAuth, clearSession],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('AuthProvider missing');
  return v;
}
