/**
 * PERSONA-FIXES (live 31.12): what a guest typed into a booking form (passengers, birth dates, seats, bags) survives the
 * sign-in that "Sepete ekle" or the order button asks for. One draft, in memory only: never localStorage, AsyncStorage
 * or the URL, because it holds identity and passport numbers. Restored once after the sign-in, dropped on logout and once the
 * item is in the cart. Twin of the other surface's copy, keep both identical.
 */
interface Draft { key: string; data: unknown }

let draft: Draft | null = null;

/** Key of one form: kind, offer or trip id and the party, so another search never gets this form. */
export function formDraftKey(kind: 'flight' | 'bus' | 'tour' | 'group', id: string, party: string): string {
  return `${kind}:${id}:${party}`;
}

/** Keeps the form a guest typed under `key` (only guests are sent to the sign-in). */
export function saveFormDraft(key: string, data: unknown): void {
  draft = { key, data };
}

/** The draft of `key` for whoever signed in, once (it is gone afterwards). Nothing while nobody is signed in. */
export function takeFormDraft<T>(key: string, userId: string | null): T | null {
  if (!draft || userId === null || draft.key !== key) return null;
  const data = draft.data as T;
  draft = null;
  return data;
}

/** Logout (null) drops the draft: a typed form never outlives the session. */
export function formDraftUserChanged(userId: string | null): void {
  if (userId === null) draft = null;
}

/** Drops the draft (of `key` only, when given), e.g. once the item is in the cart. */
export function dropFormDraft(key?: string): void {
  if (!key || draft?.key === key) draft = null;
}

/** Test hook. */
export function peekFormDraftKey(): string | null {
  return draft?.key ?? null;
}

/** The kept draft without taking it (the web keeps a copy through a full page sign-in redirect). */
export function peekFormDraft(): { key: string; data: unknown } | null {
  return draft ? { key: draft.key, data: draft.data } : null;
}
