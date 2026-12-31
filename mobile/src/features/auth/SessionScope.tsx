import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { useToast } from '@/components/Toast';
import { translate } from '@/i18n/i18n';
import { useT } from '@/i18n/LanguageContext';

/** PERSONA-FIXES 8.4. */
export const SESSION_ENDED_TEXT = translate(null, 'tr', 'Oturumunuz kapandı. Sepetiniz giriş yapınca geri gelir.');

/** Says once that the session ended by itself (inside ToastProvider). */
export function SessionNotice() {
  const { sessionEnded, dismissSessionEnded } = useAuth();
  const toast = useToast();
  const { t } = useT();
  useEffect(() => {
    if (!sessionEnded) return;
    toast.show(t(SESSION_ENDED_TEXT));
    dismissSessionEnded();
  }, [sessionEnded, dismissSessionEnded, toast, t]);
  return null;
}

/**
 * PERSONA-FIXES 8.1: the next key of the personal subtree. A guest signing in keeps everything (plan, trip context,
 * home form survive the login detour). Leaving an account (logout, expired session) or another account signing in
 * gets a fresh subtree, so nothing personal of the first person stays.
 */
export function nextSessionKey(prevUser: string | null, nextUser: string | null, key: number): number {
  return prevUser === nextUser || prevUser === null ? key : key + 1;
}

/** Remounts its children only when `nextSessionKey` says so (never on guest to user). */
export function SessionScope({ children }: { children: ReactNode }) {
  const userId = useAuth().user?.id ?? null;
  const [scope, setScope] = useState({ userId, key: 0 });
  let current = scope;
  if (scope.userId !== userId) {
    current = { userId, key: nextSessionKey(scope.userId, userId, scope.key) };
    setScope(current);
  }
  return <Fragment key={current.key}>{children}</Fragment>;
}
