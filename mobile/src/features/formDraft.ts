/**
 * PERSONA-FIXES (live 31.12): what a guest typed into a booking form (passengers, birth dates, seats, bags) survives the
 * sign-in that "Sepete ekle" or the order button asks for. One draft, in memory only: never localStorage, AsyncStorage
 * or the URL, because it holds identity and passport numbers. Restored once after the sign-in, dropped on logout, when
 * another user signs in and once the item is in the cart. Twin of the other surface's copy, keep both identical.
 */
interface Draft { key: string; owner: string | null; data: unknown }

let draft: Draft | null = null;

/** Key of one form: kind, offer or trip id and the party, so another search never gets this form. */
export function formDraftKey(kind: 'flight' | 'bus', id: string, party: string): string {
  return `${kind}:${id}:${party}`;
}

/** Keeps the form of `key`; `owner` is the signed-in user's id when the session ended, null for a guest. */
export function saveFormDraft(key: string, data: unknown, owner: string | null): void {
  draft = { key, owner, data };
}

/**
 * The draft of `key` for the user who is signed in now, once (it is gone afterwards). A guest draft goes to whoever
 * signs in, a user's draft only back to that user; another user drops it. Nothing while nobody is signed in.
 */
export function takeFormDraft<T>(key: string, userId: string | null): T | null {
  if (!draft || userId === null) return null;
  if (draft.owner !== null && draft.owner !== userId) { draft = null; return null; }
  if (draft.key !== key) return null;
  const data = draft.data as T;
  draft = null;
  return data;
}

/** A user signed in or out: a draft that belongs to somebody else is dropped (logout passes null). */
export function formDraftUserChanged(userId: string | null): void {
  if (!draft) return;
  if (userId === null || (draft.owner !== null && draft.owner !== userId)) draft = null;
}

/** Drops the draft (of `key` only, when given), e.g. once the item is in the cart. */
export function dropFormDraft(key?: string): void {
  if (!key || draft?.key === key) draft = null;
}

/** Test hook. */
export function peekFormDraftKey(): string | null {
  return draft?.key ?? null;
}
