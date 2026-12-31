// DECISIONS-3112 9.3: the account remembers the language, so mails and pushes follow it.
// Sent when a signed-in user chooses a language, and once after sign-in when the browser has a stored choice and the
// account has none. A browser default (no stored choice) is never sent, an account choice is never overwritten here.
import { api, getSessionItem } from '@/lib/api';
import { LANG_COOKIE, accountLanguageSync, parseLang, type Lang } from '@/lib/i18n';

/** The stored choice of this browser (the cookie), null when the visitor never chose. */
export function storedLang(): Lang | null {
  if (typeof document === 'undefined') return null;
  const m = document.cookie.match(new RegExp(`(?:^|; )${LANG_COOKIE}=([^;]*)`));
  return parseLang(m ? decodeURIComponent(m[1]) : null);
}

/** The language the page is shown in (set by the head script and LanguageProvider), Turkish outside a browser. */
export function pageLang(): Lang {
  return typeof document === 'undefined' ? 'tr' : parseLang(document.documentElement.lang) ?? 'tr';
}

/** Saves the choice on the signed-in account; silent without a session or on failure (the page language still changes). */
export async function saveAccountLanguage(lang: Lang): Promise<void> {
  if (!getSessionItem('waylo_token')) return;
  try {
    await api.put('/api/me/language', { language: lang });
  } catch {
    // the next sign-in sends it again
  }
}

/**
 * After sign-in (DECISIONS-3112 9.3): a browser without a stored choice takes the account's language (cookie written,
 * page reloaded when it differs); a stored choice of this browser wins and goes to the account when it differs.
 */
export async function syncAccountLanguage(landing?: string): Promise<void> {
  try {
    const me = await api.get<{ language?: string | null }>('/api/me');
    const { apply, send } = accountLanguageSync(me.data?.language, storedLang());
    if (send) await api.put('/api/me/language', { language: send });
    if (apply && typeof document !== 'undefined') {
      document.cookie = `${LANG_COOKIE}=${apply}; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax`;
      // A full load, so the server renders in the account language; to the page the sign-in was going to anyway.
      if (document.documentElement.lang !== apply) window.location.assign(landing ?? window.location.href);
    }
  } catch {
    // not important enough to bother the user
  }
}
