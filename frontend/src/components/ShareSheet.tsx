'use client';

/**
 * One share component for hotel, tour, package and "Misafire gönder" (D142). On a phone (coarse pointer) the system
 * share sheet; on a desktop a panel with the full link or text in a field, "Kopyala" ("Bağlantı kopyalandı"),
 * WhatsApp and e-mail links. Desktop browsers with navigator.share gave a small cut-off bubble (z4, i4), so they get
 * the panel too.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { useT } from '@/lib/i18n-context';
import { COPIED_MESSAGE, COPIED_VISIBLE_MS, mailtoHref, whatsappHref } from '@/lib/share';

export interface ShareSheetData { title: string; text: string; url?: string | null }

function isPhone(): boolean {
  return typeof window !== 'undefined' && typeof navigator !== 'undefined' && typeof navigator.share === 'function'
    && !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
}

export function ShareSheet({ data, label, icon = 'share', className = '', testId = 'share' }: {
  data: () => ShareSheetData; label?: string; icon?: string; className?: string; testId?: string;
}) {
  const { t } = useT();
  const [open, setOpen] = useState<ShareSheetData | null>(null);
  const [status, setStatus] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fieldId = useId();
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function onClick() {
    const d = data();
    if (isPhone()) {
      try { await navigator.share({ title: d.title, text: d.text, ...(d.url ? { url: d.url } : {}) }); return; }
      catch (e) { if (e instanceof Error && e.name === 'AbortError') return; }
    }
    setStatus('');
    setOpen(o => (o ? null : d));
  }

  const value = open ? (open.url ? open.url : open.text) : '';
  async function copy() {
    try { await navigator.clipboard.writeText(value); setStatus(t(COPIED_MESSAGE)); }
    catch { setStatus(t('Kopyalanamadı, metni seçip kopyalayın.')); }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setStatus(''), COPIED_VISIBLE_MS);
  }
  const message = open ? (open.url ? `${open.text}\n${open.url}` : open.text) : '';

  return (
    <div className={className}>
      <button type="button" onClick={onClick} aria-expanded={!!open} data-testid={testId}
        className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-3 text-sm font-medium text-primary hover:bg-primary/10 hover:text-primary-pressed">
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">{icon}</span>{' '}{label ?? t('Paylaş')}
      </button>
      {open && (
        <div className="mt-2 w-full min-w-[18rem] space-y-2 rounded-xl bg-surface-container-lowest p-3 shadow-card" data-testid={`${testId}-panel`}>
          <label htmlFor={fieldId} className="block text-xs font-medium text-on-surface-variant">{open.url ? t('Bağlantı') : t('Metin')}</label>
          {open.url
            ? <input id={fieldId} readOnly value={value} onFocus={e => e.currentTarget.select()} data-testid={`${testId}-field`}
                className="w-full rounded-lg border border-outline/30 bg-surface px-2 py-2 text-sm text-on-surface" />
            : <textarea id={fieldId} readOnly value={value} rows={Math.min(10, value.split('\n').length + 1)} onFocus={e => e.currentTarget.select()} data-testid={`${testId}-field`}
                className="w-full rounded-lg border border-outline/30 bg-surface px-2 py-2 text-sm text-on-surface" />}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copy} className="min-h-11 rounded-lg bg-primary px-3 text-sm font-semibold text-on-primary">{t('Kopyala')}</button>
            <a href={whatsappHref(message)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-primary underline">WhatsApp</a>
            <a href={mailtoHref(open.title, message)} className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-primary underline">{t('E-posta')}</a>
          </div>
          <p role="status" aria-live="polite" className="text-xs text-on-surface-variant">{status}</p>
        </div>
      )}
    </div>
  );
}
