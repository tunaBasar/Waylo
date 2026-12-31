/**
 * Live run 31.12: Google sign-in on the web can leave the page (full redirect), and the in-memory form draft
 * (lib/form-draft) is lost with it. While the sign-in page is open the draft is also kept in sessionStorage, without any
 * identity or passport number (those are typed again), and put back into memory on the next page load. Removed once
 * restored, on logout and after 30 minutes. Web only: the app keeps its draft in memory (no page reload there).
 */
import { peekFormDraft, saveFormDraft } from './form-draft';

export const REDIRECT_DRAFT_KEY = 'waylo.formDraft.redirect';
export const REDIRECT_DRAFT_MAX_AGE_MS = 30 * 60 * 1000;

interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

/** Field names that carry an identity document number; their values are emptied before anything is stored. */
const IDENTITY_FIELD = /^(identityNumber|passportNumber|passportNo|passport|tckn|nationalId|documentNumber|idNumber)$/i;

/** Deep copy with every identity number emptied (strings become '', anything else null). */
export function withoutIdentityNumbers(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutIdentityNumbers);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = IDENTITY_FIELD.test(k) ? (typeof v === 'string' ? '' : null) : withoutIdentityNumbers(v);
    }
    return out;
  }
  return value;
}

function store(s?: Store | null): Store | null {
  if (s !== undefined) return s;
  try { return typeof window === 'undefined' ? null : window.sessionStorage; } catch { return null; }
}

/** Called by the sign-in pages: keeps the current draft (if any) through a possible full page redirect. */
export function keepDraftForRedirect(now: number = Date.now(), s?: Store | null): void {
  const st = store(s);
  const d = peekFormDraft();
  if (!st || !d) return;
  try { st.setItem(REDIRECT_DRAFT_KEY, JSON.stringify({ key: d.key, data: withoutIdentityNumbers(d.data), at: now })); } catch { /* full or blocked */ }
}

/** Called once on page load: a kept draft goes back into memory (lib/form-draft), then the copy is removed. */
export function restoreDraftAfterRedirect(now: number = Date.now(), s?: Store | null): boolean {
  const st = store(s);
  if (!st) return false;
  let raw: string | null = null;
  try { raw = st.getItem(REDIRECT_DRAFT_KEY); st.removeItem(REDIRECT_DRAFT_KEY); } catch { return false; }
  if (!raw || peekFormDraft()) return false; // memory wins: the page did not reload
  try {
    const d = JSON.parse(raw) as { key?: unknown; data?: unknown; at?: unknown };
    if (typeof d.key !== 'string' || typeof d.at !== 'number' || now - d.at > REDIRECT_DRAFT_MAX_AGE_MS) return false;
    saveFormDraft(d.key, d.data);
    return true;
  } catch { return false; }
}

/** Logout: no typed form outlives the session. */
export function clearRedirectDraft(s?: Store | null): void {
  try { store(s)?.removeItem(REDIRECT_DRAFT_KEY); } catch { /* blocked */ }
}
