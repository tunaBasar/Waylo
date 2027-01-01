/**
 * D144 2: what the tab keeps of a person (trip context "Son aramanızdaki bilgilerle dolduruldu", the planner, a form
 * draft kept through a sign-in redirect). Cleared at sign-out and at the closing of the account, so the next account
 * in the same tab starts empty. Import-free on purpose (the keys are those of trip-context, plan and form-draft-redirect).
 */
export const TAB_LEFTOVER_KEYS = ['waylo.tripContext.v1', 'waylo_plan', 'waylo.formDraft.redirect'] as const;

export function clearTabLeftovers(storage: Pick<Storage, 'removeItem'> | null = typeof window === 'undefined' ? null : window.sessionStorage): void {
  if (!storage) return;
  for (const k of TAB_LEFTOVER_KEYS) {
    try { storage.removeItem(k); } catch { /* blocked storage: nothing kept either */ }
  }
}
