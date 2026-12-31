// DECISIONS-3112 9.3 (app): the account remembers the language, so mails and pushes follow it (same rule as the web's
// lib/account-language.ts). Sent when a signed-in user chooses, and once after sign-in when the phone has a stored
// choice and the account has none. Never overwrites an account choice.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '@/api';
import { LANG_STORAGE_KEY, accountLanguageSync, parseLang, type Lang } from './i18n';

export async function storedLang(): Promise<Lang | null> {
  try {
    return parseLang(await AsyncStorage.getItem(LANG_STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Saves the choice on the signed-in account; silent without a session or on failure. */
export async function saveAccountLanguage(lang: Lang): Promise<void> {
  try {
    if (!(await api.tokens.get())) return;
    await api.put('/api/me/language', { language: lang });
  } catch {
    // the next sign-in sends it again
  }
}

/** LanguageProvider registers how the app switches language without saving to the account (used after sign-in). */
let applyLanguage: ((lang: Lang) => void) | null = null;
export function registerLanguageApplier(fn: ((lang: Lang) => void) | null): void { applyLanguage = fn; }

/**
 * After sign-in, with the freshly loaded profile (DECISIONS-3112 9.3, same rule as the web): a phone without a stored
 * choice takes the account's language and stores it; a stored choice of this phone wins and goes to the account.
 */
export async function syncAccountLanguage(accountLanguage: string | null | undefined): Promise<void> {
  const { apply, send } = accountLanguageSync(accountLanguage, await storedLang());
  if (send) await saveAccountLanguage(send);
  if (apply) {
    await AsyncStorage.setItem(LANG_STORAGE_KEY, apply).catch(() => {});
    applyLanguage?.(apply);
  }
}
