// DECISIONS-3112-CONTRACT 9.1/9.2 (app): language and display currency, kept in AsyncStorage. The first start follows
// the phone. Nothing renders until the stored choice is read, so the app never shows the wrong language first.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '@/api';
import { LANG_STORAGE_KEY, localeOf, resolveLang, translate, type Dictionary, type Lang, type Values } from './i18n';
import { CURRENCY_STORAGE_KEY, foreignAmount, istanbulToday, parseCurrency, type DisplayCurrency, type FxRate } from './fx';
import en from '@/locales/en.json';
import { setActiveLocale } from './activeLocale';
import { registerLanguageApplier, saveAccountLanguage } from './accountLanguage';

const DICT = en as Dictionary;

type Ctx = {
  lang: Lang;
  currency: DisplayCurrency;
  rates: readonly FxRate[] | null;
  setLang: (l: Lang) => void;
  setCurrency: (c: DisplayCurrency) => void;
};

const LanguageCtx = createContext<Ctx>({ lang: 'tr', currency: 'TRY', rates: null, setLang: () => {}, setCurrency: () => {} });

/** The phone's language list (web: navigator.languages). */
export function phoneLanguages(): string[] {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined') return [...(navigator.languages ?? [navigator.language])].filter(Boolean);
  try { return [Intl.DateTimeFormat().resolvedOptions().locale]; } catch { return []; }
}

let ratesRequest: Promise<FxRate[] | null> | null = null;
function loadRates(): Promise<FxRate[] | null> {
  ratesRequest ??= api.get<{ rates: FxRate[] }>('/api/fx-rates')
    .then((r) => r?.rates ?? null)
    .catch(() => { ratesRequest = null; return null; });
  return ratesRequest;
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ lang: Lang; currency: DisplayCurrency } | null>(null);
  const [rates, setRates] = useState<readonly FxRate[] | null>(null);
  useEffect(() => {
    let alive = true;
    AsyncStorage.multiGet([LANG_STORAGE_KEY, CURRENCY_STORAGE_KEY])
      .then((rows) => {
        const m = Object.fromEntries(rows);
        if (!alive) return;
        const lang = resolveLang(m[LANG_STORAGE_KEY], phoneLanguages());
        setState({ lang, currency: parseCurrency(m[CURRENCY_STORAGE_KEY]) });
        // A phone default is no choice: nothing is stored, so a later sign-in still takes the account's language.
      })
      .catch(() => { if (alive) setState({ lang: resolveLang(null, phoneLanguages()), currency: 'TRY' }); });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    registerLanguageApplier((lang) => setState((s) => ({ currency: s?.currency ?? 'TRY', lang })));
    return () => registerLanguageApplier(null);
  }, []);
  const currency = state?.currency ?? 'TRY';
  useEffect(() => {
    if (currency === 'TRY') return;
    let alive = true;
    loadRates().then((r) => { if (alive) setRates(r); });
    return () => { alive = false; };
  }, [currency]);
  const setLang = useCallback((lang: Lang) => {
    setState((s) => ({ currency: s?.currency ?? 'TRY', lang }));
    AsyncStorage.setItem(LANG_STORAGE_KEY, lang).catch(() => {});
    void saveAccountLanguage(lang); // DECISIONS-3112 9.3: a signed-in user's choice goes to the account too
  }, []);
  const setCurrency = useCallback((c: DisplayCurrency) => {
    setState((s) => ({ lang: s?.lang ?? 'tr', currency: c }));
    AsyncStorage.setItem(CURRENCY_STORAGE_KEY, c).catch(() => {});
  }, []);
  const value = useMemo<Ctx>(() => ({ lang: state?.lang ?? 'tr', currency, rates, setLang, setCurrency }),
    [state?.lang, currency, rates, setLang, setCurrency]);
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined' && state) document.documentElement.lang = state.lang;
  }, [state]);
  if (!state) return null;
  setActiveLocale(localeOf(state.lang));
  return <LanguageCtx.Provider value={value}>{children}</LanguageCtx.Provider>;
}

/**
 * The translation helper (twin of the web's useT): `t('Türkçe metin', values)`, plus the locale for dates and numbers.
 * Without a provider (tests) everything stays Turkish.
 */
export function useT() {
  const { lang } = useContext(LanguageCtx);
  const t = useCallback((text: string, values?: Values) => translate(DICT, lang, text, values), [lang]);
  return { t, lang, locale: localeOf(lang) };
}

/** The choice for the settings screen. */
export function useLanguageChoice() {
  const { lang, currency, setLang, setCurrency } = useContext(LanguageCtx);
  return { lang, currency, setLang, setCurrency };
}

/** The display currency and the "yaklaşık € 65" text for a lira amount, or null when none may be shown. */
export function useForeignPrice() {
  const { lang, currency, rates } = useContext(LanguageCtx);
  const approx = useCallback((tryAmount: number | null | undefined): string | null => {
    const amount = foreignAmount(tryAmount, currency, rates, istanbulToday(), localeOf(lang));
    return amount == null ? null : translate(DICT, lang, 'yaklaşık {amount}', { amount });
  }, [currency, rates, lang]);
  return { currency, approx };
}
