// DECISIONS-3112 9.3: the account remembers the language, so mails and pushes follow it.
// Sent when a signed-in user chooses a language, and once after sign-in when the browser has a stored choice and the
// account has none. A browser default (no stored choice) is never sent, an account choice is never overwritten here.
import { api, getSessionItem } from '@/lib/api';
import { LANG_COOKIE, languageToSend, parseLang, type Lang } from '@/lib/i18n';

/** The stored choice of this browser (the cookie), null when the visitor never chose. */
export function storedLang(): Lang | null {
  if (typeof document === 'undefined') return null;
  const m = document.cookie.match(new RegExp(`(?:^|; )${LANG_COOKIE}=([^;]*)`));
  return parseLang(m ? decodeURIComponent(m[1]) : null);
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

/** After sign-in: copy the browser's stored choice to an account that has none. */
export async function syncAccountLanguage(): Promise<void> {
  const device = storedLang();
  if (!device) return;
  try {
    const me = await api.get<{ language?: string | null }>('/api/me');
    const lang = languageToSend(me.data?.language, device);
    if (lang) await api.put('/api/me/language', { language: lang });
  } catch {
    // not important enough to bother the user
  }
}
