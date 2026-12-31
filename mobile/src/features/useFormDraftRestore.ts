import { useEffect, useRef } from 'react';
import { useIsFocused } from 'expo-router';
import { formDraftUserChanged, takeFormDraft } from '@/features/formDraft';

/**
 * Restores a guest's form draft once after the sign-in, on the FOCUSED screen only: while the sign-in finishes the old
 * screen under the login screen is still mounted and would swallow the draft before the real one is pushed.
 */
export function useFormDraftRestore<T>(key: string, userId: string | null, apply: (draft: T) => void): void {
  const focused = useIsFocused();
  const applyRef = useRef(apply);
  useEffect(() => { applyRef.current = apply; });
  useEffect(() => {
    if (!focused) return;
    formDraftUserChanged(userId);
    const d = takeFormDraft<T>(key, userId);
    if (d) applyRef.current(d);
  }, [key, userId, focused]);
}
