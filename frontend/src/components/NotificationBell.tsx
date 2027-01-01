'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { badgeText, notificationHref, unreadCount, whenText, type AppNotification } from '@/lib/app-notifications';
import { useT } from '@/lib/i18n-context';

const SEEN_KEY = 'waylo.notifications.seenAt';
const POLL_MS = 60000;

/** Last time the panel was opened (the badge only shows once the list has loaded, so SSR and hydration agree). */
function readSeenAt(): string | null {
  if (typeof window === 'undefined') return null;
  try { return window.localStorage.getItem(SEEN_KEY); } catch { return null; }
}

/**
 * Bell for the customer header: unread count and a panel with the in-app notification list
 * (GET /api/notifications/me), so a split consent code reaches a web user inside the app.
 * Unread = newer than the last time the panel was opened (the backend has no read flag).
 */
export function NotificationBell() {
  const { t, locale } = useT();
  const [list, setList] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(false);
  const [seenAt, setSeenAt] = useState<string | null>(readSeenAt);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    api.get<AppNotification[]>('/api/notifications/me')
      .then(r => { setList(r.data ?? []); setError(false); })
      .catch(() => setError(true));
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, POLL_MS);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const unread = list ? unreadCount(list, seenAt) : 0;
  const badge = badgeText(unread);

  const toggle = () => {
    if (!open) {
      load();
    } else {
      const now = new Date().toISOString();
      setSeenAt(now);
      try { window.localStorage.setItem(SEEN_KEY, now); } catch { /* storage unavailable */ }
    }
    setOpen(o => !o);
  };

  // a11y round 2: the name carries what the badge shows ("9+"), so the visible text is part of the name (WCAG 2.5.3)
  return (
    <div ref={box} className="relative" data-testid="notification-bell">
      <button type="button" onClick={toggle} aria-label={badge ? t('Bildirimler, {count} yeni', { count: badge }) : t('Bildirimler')}
        aria-expanded={open} data-testid="notification-bell-button"
        className="relative flex h-11 w-11 items-center justify-center rounded-full text-on-surface-variant transition hover:bg-surface-container">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7" />
          <path d="M10 20a2 2 0 0 0 4 0" />
        </svg>
        {badge && (
          <span data-testid="notification-badge" className="num absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-error px-1 text-center text-[10px] font-bold leading-4 text-on-error">{badge}</span>
        )}
      </button>
      {open && (
        <div role="dialog" aria-label={t('Bildirimler')} data-testid="notification-panel"
          className="absolute right-0 z-50 mt-2 w-80 max-w-[90vw] space-y-2 rounded-2xl border border-outline-variant bg-surface p-3 shadow-lg">
          <p className="text-sm font-semibold text-on-surface">{t('Bildirimler')}</p>
          {error && !list && <p className="text-xs text-error">{t('Bildirimler yüklenemedi.')}</p>}
          {list && list.length === 0 && <p className="text-xs text-on-surface-variant">{t('Henüz bildirim yok.')}</p>}
          <ul className="max-h-96 space-y-2 overflow-y-auto">
            {(list ?? []).map(n => {
              const href = notificationHref(n);
              const content = (
                <>
                  {n.subject && <span className="block text-xs font-semibold text-on-surface">{n.subject}</span>}
                  <span className="block whitespace-pre-line text-xs text-on-surface-variant">{n.body}</span>
                  <span className="num block text-[10px] text-on-surface-variant">{whenText(n.createdAt, locale)}</span>
                </>
              );
              return (
                <li key={n.id} data-testid="notification-item" className="rounded-xl bg-surface-container p-2">
                  {href ? <Link href={href} onClick={() => setOpen(false)}>{content}</Link> : content}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}