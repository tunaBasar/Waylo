'use client';

// DECISIONS-3112-CONTRACT 9.1/9.2: the language and display currency choice (header, footer, settings).

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { chooseCurrency, chooseLang, LANG_FOCUS_KEY, useForeignPrice, useT } from '@/lib/i18n-context';
import { DISPLAY_CURRENCIES, type DisplayCurrency } from '@/lib/fx';
import type { Lang } from '@/lib/i18n';

/**
 * After a language switch (a reload) the control that was used gets the focus back and a polite live region says the
 * new language, so a keyboard or screen reader user does not start again at "Skip to content".
 */
function useFocusBack(id: string) {
  const ref = useRef<HTMLButtonElement>(null);
  const [said, setSaid] = useState('');
  const { lang } = useT();
  useEffect(() => {
    let mine = false;
    try { mine = window.sessionStorage.getItem(LANG_FOCUS_KEY) === id; if (mine) window.sessionStorage.removeItem(LANG_FOCUS_KEY); } catch { /* none */ }
    if (!mine) return;
    ref.current?.focus();
    const timer = window.setTimeout(() => setSaid(lang === 'en' ? 'Language: English' : 'Dil: Türkçe'), 300);
    return () => window.clearTimeout(timer);
  }, [id, lang]);
  const live = <span role="status" aria-live="polite" className="sr-only">{said}</span>;
  return { ref, live };
}

const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface';

/** Header: one button that switches to the other language; the label is written in that language. */
export function LanguageToggle({ className }: { className?: string }) {
  const { lang } = useT();
  const { ref, live } = useFocusBack('header');
  const other: Lang = lang === 'tr' ? 'en' : 'tr';
  return (
    <>
    {live}
    <button ref={ref} type="button" onClick={() => chooseLang(other, 'header')} lang={other}
      className={cn('flex h-11 min-w-11 items-center justify-center gap-1 rounded-full px-2 text-sm font-semibold text-on-surface-variant transition-colors hover:bg-surface-container-low hover:text-on-surface active:bg-surface-container', FOCUS, className)}>
      <span aria-hidden="true" className="material-symbols-outlined text-[22px]">language</span>
      {/* WCAG 2.5.3: the spoken name starts with the visible "EN" (axe label-content-name-mismatch) */}
      <span>{other.toUpperCase()}</span><span className="sr-only"> {other === 'en' ? 'English' : 'Türkçe'}</span>
    </button>
    </>
  );
}

/** Footer: both languages as links, the current one marked. */
export function LanguageFooterLinks({ className }: { className?: string }) {
  const { lang, t } = useT();
  const { currency } = useForeignPrice();
  const { ref, live } = useFocusBack('footer');
  const item = (l: Lang, label: string) => (
    <button key={l} ref={lang === l ? ref : undefined} type="button" lang={l} aria-pressed={lang === l} onClick={() => { if (lang !== l) chooseLang(l, 'footer'); }}
      className={cn('flex min-h-11 items-center rounded-lg px-1 font-semibold hover:text-on-surface active:opacity-70', lang === l && 'text-on-surface underline underline-offset-4', 'outline-none focus-visible:ring-2 focus-visible:ring-primary')}>
      {label}
    </button>
  );
  return (
    <div role="group" aria-label={t('Dil')} className={cn('flex items-center gap-2', className)}>
      {live}
      {item('tr', 'Türkçe')}
      {item('en', 'English')}
      {/* 9.2: a guest without an account picks the display currency here too (settings need a sign-in). */}
      <label className="ml-2 flex min-h-11 items-center gap-1">
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">currency_exchange</span>
        <select aria-label={t('Gösterilen para birimi')} value={currency} onChange={e => chooseCurrency(e.target.value as DisplayCurrency)} data-testid="footer-currency"
          className="min-h-11 rounded-lg bg-transparent px-1 font-semibold text-on-surface outline-none focus-visible:ring-2 focus-visible:ring-primary">
          {DISPLAY_CURRENCIES.map(value => <option key={value} value={value}>{CURRENCY_LABEL[value]}</option>)}
        </select>
      </label>
    </div>
  );
}

const option = (selected: boolean) => cn(
  'flex min-h-11 cursor-pointer flex-col items-center justify-center rounded-xl border px-2 py-2 text-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary active:scale-[0.98]',
  selected ? 'border-primary bg-primary-container text-on-primary-container' : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container',
);

const CURRENCY_LABEL: Record<DisplayCurrency, string> = { TRY: '₺ TRY', EUR: '€ EUR', USD: '$ USD', GBP: '£ GBP' };

/** Settings: language and display currency, kept in cookies on this browser. */
export function LanguageSettings() {
  const { lang, t } = useT();
  const { currency } = useForeignPrice();
  return (
    <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5 space-y-5">
      <fieldset>
        <legend className="flex items-center gap-2 mb-3 text-sm font-semibold text-on-surface">
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-lg">language</span>
          {t('Dil')}
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {([['tr', 'Türkçe'], ['en', 'English']] as const).map(([value, label]) => (
            <label key={value} lang={value} className={option(lang === value)}>
              <input type="radio" name="lang" value={value} checked={lang === value}
                onChange={() => chooseLang(value)} className="sr-only" />
              <span className="text-sm font-semibold">{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="flex items-center gap-2 mb-1 text-sm font-semibold text-on-surface">
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-lg">currency_exchange</span>
          {t('Gösterilen para birimi')}
        </legend>
        <p className="mb-3 text-xs text-on-surface-variant">
          {t('Fiyatlar her zaman önce Türk lirası ile gösterilir, yanında yaklaşık tutar yer alır. Ödeme her zaman Türk lirası ile alınır.')}
        </p>
        <div className="grid grid-cols-4 gap-2">
          {DISPLAY_CURRENCIES.map(value => (
            <label key={value} className={option(currency === value)}>
              <input type="radio" name="currency" value={value} checked={currency === value}
                onChange={() => chooseCurrency(value)} className="sr-only" />
              <span className="text-sm font-semibold">{CURRENCY_LABEL[value]}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
