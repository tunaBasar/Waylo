'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useT } from '@/lib/i18n-context';
import { translateTitle } from '@/lib/page-title';

/**
 * English visitors: translates the tab title that Next sets from the static Turkish metadata, now and after every
 * route change (a <title> observer, since the metadata is applied after navigation). Turkish visitors: does nothing.
 */
export function DocumentTitle() {
  const { t, lang } = useT();
  const pathname = usePathname();
  useEffect(() => {
    if (lang !== 'en') return;
    const apply = () => {
      const next = translateTitle(document.title, t);
      if (next !== document.title) document.title = next;
    };
    apply();
    const el = document.querySelector('title');
    if (!el) return;
    const observer = new MutationObserver(apply);
    observer.observe(el, { childList: true, characterData: true, subtree: true });
    return () => observer.disconnect();
  }, [lang, t, pathname]);
  return null;
}
