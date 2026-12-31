import { cookies, headers } from 'next/headers';
import type { ReactNode } from 'react';
import { LanguageProvider } from '@/lib/i18n-context';
import { DETECT_FIRST_VISIT, LANG_AUTO_COOKIE, LANG_COOKIE, parseLang, resolveLang, type Dictionary } from '@/lib/i18n';
import { CURRENCY_COOKIE, parseCurrency } from '@/lib/fx';

/**
 * DECISIONS-3112-CONTRACT 9.1 (server side): the cookie, or on a first visit Accept-Language, decides the language of
 * this request. The English dictionary is sent only to English pages. Must sit inside a Suspense boundary
 * (cacheComponents: cookies are request data).
 */
export async function LanguageRoot({ children }: { children: ReactNode }) {
  const jar = await cookies();
  const stored = jar.get(LANG_COOKIE)?.value;
  const lang = resolveLang(stored, (await headers()).get('accept-language'));
  const dict: Dictionary | null = lang === 'en' ? (await import('@/locales/en.json')).default as Dictionary : null;
  return (
    <LanguageProvider lang={lang} dict={dict} currency={parseCurrency(jar.get(CURRENCY_COOKIE)?.value)}
      persistLang={DETECT_FIRST_VISIT && parseLang(stored) == null && !jar.get(LANG_AUTO_COOKIE)}>
      {children}
    </LanguageProvider>
  );
}

/**
 * Inline <head> script: sets <html lang> before the first paint from the same cookie, so the static shell already
 * carries the right language. Partner, admin and /isletme stay "tr". A first visit without cookie uses navigator.languages
 * like Accept-Language, only when DETECT_FIRST_VISIT is on.
 */
export const LANG_INIT_SCRIPT = `(function(){try{var d=document.documentElement;if(/^\\/(partner|admin|isletme)(\\/|$)/.test(location.pathname)){d.lang='tr';return;}var m=document.cookie.match(/(?:^|; )${LANG_COOKIE}=(tr|en)(?:;|$)/);var l=m?m[1]:null;if(!l&&${DETECT_FIRST_VISIT}){var a=navigator.languages||[navigator.language||''];for(var i=0;i<a.length&&!l;i++){var b=String(a[i]).toLowerCase().split(/[-_]/)[0];if(b==='tr'||b==='en')l=b;}}d.lang=l||'tr';}catch(e){}})();`;
