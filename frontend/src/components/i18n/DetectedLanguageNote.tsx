'use client';

// DECISIONS-3112-CONTRACT 9.1: the first visit follows the browser. When that picked English, a thin bar written in
// Turkish offers the way back, so a Turkish reader on an English browser is one tap from Turkish. Shown on that first
// page view only (the cookie is written at the same time, later views carry a stored choice).

import { useState } from 'react';
import { chooseLang, useDetectedLanguage, useT } from '@/lib/i18n-context';

export function DetectedLanguageNote() {
  const detected = useDetectedLanguage();
  const { lang, t } = useT();
  const [closed, setClosed] = useState(false);
  if (!detected || lang !== 'en' || closed) return null;
  return (
    <div role="region" aria-label={t('Dil')} data-testid="detected-language-note"
      className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-surface-container px-4 py-2 text-sm text-on-surface">
      {/* Deliberately Turkish, not t(): it speaks to the Turkish reader on an English browser. */}
      <span lang="tr">Sayfa tarayıcınızın diline göre İngilizce açıldı.</span>
      <button type="button" lang="tr" onClick={() => chooseLang('tr')}
        className="min-h-11 rounded-lg px-2 font-semibold text-primary underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-primary">
        Türkçe devam et
      </button>
      <button type="button" onClick={() => setClosed(true)} aria-label={t('Kapat')}
        className="flex h-11 w-11 items-center justify-center rounded-full outline-none hover:bg-surface-container-high focus-visible:ring-2 focus-visible:ring-primary">
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">close</span>
      </button>
    </div>
  );
}
