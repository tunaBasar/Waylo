'use client';

// DECISIONS-3112-CONTRACT 9.1/9.2: the language and display currency of this page. The server reads the cookies and
// passes the same values here, so the first client render equals the server HTML (no flash, no hydration warning).

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, setApiText } from '@/lib/api';
import { usePathname } from 'next/navigation';
import { LANG_AUTO_COOKIE, LANG_COOKIE, isTurkishOnlyPath, localeOf, translate, type Dictionary, type Lang, type Values } from '@/lib/i18n';
import { CURRENCY_COOKIE, foreignAmount, istanbulToday, type DisplayCurrency, type FxRate } from '@/lib/fx';
import { saveAccountLanguage } from '@/lib/account-language';

type Ctx = {
  lang: Lang;
  dict: Dictionary | null;
  currency: DisplayCurrency;
  rates: readonly FxRate[] | null;
  /** This page view chose the language from the browser (no stored choice yet). */
  detected: boolean;
};

const LanguageCtx = createContext<Ctx>({ lang: 'tr', dict: null, currency: 'TRY', rates: null, detected: false });

const YEAR = 60 * 60 * 24 * 365;

function writeCookie(name: string, value: string) {
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${YEAR}; SameSite=Lax`;
}

let ratesRequest: Promise<FxRate[] | null> | null = null;

/** GET /api/fx-rates once per page load; a failure shows no foreign amount and is tried again on the next load. */
function loadRates(): Promise<FxRate[] | null> {
  ratesRequest ??= api.get<{ rates: FxRate[] }>('/api/fx-rates')
    .then(r => r.data?.rates ?? null)
    .catch(() => { ratesRequest = null; return null; });
  return ratesRequest;
}

export function LanguageProvider({ lang: chosen, dict, currency, persistLang, children }: {
  lang: Lang; dict: Dictionary | null; currency: DisplayCurrency;
  /** First visit: the browser decided, the cookie keeps that so later visits match. */
  persistLang: boolean;
  children: ReactNode;
}) {
  // Partner, admin and /isletme stay Turkish, also in <html lang>, whatever the cookie says.
  const lang: Lang = isTurkishOnlyPath(usePathname()) ? 'tr' : chosen;
  const [rates, setRates] = useState<readonly FxRate[] | null>(null);
  // The sentences api.ts builds itself follow the page language (set during render so the first request already has it).
  setApiText(text => translate(dict, lang, text));
  useEffect(() => {
    document.documentElement.lang = lang;
    // First detected view: remember that the way-back bar was shown. Not the language cookie: a browser default is no
    // choice, so a later sign-in still takes the account's language (DECISIONS-3112 9.3).
    if (persistLang) writeCookie(LANG_AUTO_COOKIE, chosen);
  }, [lang, chosen, persistLang]);
  useEffect(() => {
    if (currency === 'TRY') return;
    let alive = true;
    loadRates().then(r => { if (alive) setRates(r); });
    return () => { alive = false; };
  }, [currency]);
  const value = useMemo<Ctx>(() => ({ lang, dict, currency, rates, detected: persistLang }), [lang, dict, currency, rates, persistLang]);
  return <LanguageCtx.Provider value={value}>{children}</LanguageCtx.Provider>;
}

/** Stores the language and reloads, so server and client render the new language together. */
/** sessionStorage key: which language control had the focus before the reload, so it gets it back (keyboard users). */
export const LANG_FOCUS_KEY = 'waylo.langFocus';

export function chooseLang(lang: Lang, focusBack?: string) {
  writeCookie(LANG_COOKIE, lang);
  if (focusBack) { try { window.sessionStorage.setItem(LANG_FOCUS_KEY, focusBack); } catch { /* private mode: no focus return */ } }
  // DECISIONS-3112 9.3: a signed-in user's choice goes to the account too (mails and pushes); at most 2 s before the reload
  void Promise.race([saveAccountLanguage(lang), new Promise(r => setTimeout(r, 2000))]).finally(() => window.location.reload());
}

/** Stores the display currency and reloads (same reason as chooseLang). */
export function chooseCurrency(currency: DisplayCurrency) {
  writeCookie(CURRENCY_COOKIE, currency);
  window.location.reload();
}

/**
 * The translation helper (twin of the app's useT): `t('Türkçe metin', values)`, plus the locale for dates and numbers.
 * Without a provider (tests, partner and admin screens) everything stays Turkish.
 */
export function useT() {
  const { lang, dict } = useContext(LanguageCtx);
  const t = useCallback((text: string, values?: Values) => translate(dict, lang, text, values), [dict, lang]);
  return { t, lang, locale: localeOf(lang) };
}

/** True on the first page view when the browser chose the language (the way-back note uses it). */
export function useDetectedLanguage(): boolean {
  return useContext(LanguageCtx).detected;
}

/** The display currency and the "yaklaşık € 65" text for a lira amount, or null when none may be shown. */
export function useForeignPrice() {
  const { lang, dict, currency, rates } = useContext(LanguageCtx);
  const approx = useCallback((tryAmount: number | null | undefined): string | null => {
    const amount = foreignAmount(tryAmount, currency, rates, istanbulToday(), localeOf(lang));
    return amount == null ? null : translate(dict, lang, 'yaklaşık {amount}', { amount });
  }, [currency, rates, lang, dict]);
  return { currency, approx };
}
