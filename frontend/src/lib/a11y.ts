'use client';

/**
 * i5 (blind customer, 01.01.2027): one shared helper for focus and announcements, instead of one per page.
 * - announce(): one live region for the whole site (rendered once by <LiveRegion/> in the root layout). The text is
 *   cleared first and set a moment later, so the same sentence twice is read twice.
 * - focusHeading(): after a change of page or state, focus goes to the h1 of the content (or a given element) instead of
 *   falling to the body. The element gets tabIndex -1 so it can take the focus without entering the Tab order.
 * - useRouteFocus(): the layout calls it once; on every change of the path it waits for the new page's h1 and focuses it.
 */

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

import { LIVE_ASSERTIVE_ID, LIVE_POLITE_ID } from './live-ids';

export { LIVE_ASSERTIVE_ID, LIVE_POLITE_ID };

const timers: Record<string, ReturnType<typeof setTimeout> | undefined> = {};

export function announce(message: string, politeness: 'polite' | 'assertive' = 'polite'): void {
  if (typeof document === 'undefined' || !message) return;
  const id = politeness === 'assertive' ? LIVE_ASSERTIVE_ID : LIVE_POLITE_ID;
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = '';
  if (timers[id]) clearTimeout(timers[id]);
  if (clearTimers[id]) clearTimeout(clearTimers[id]);
  timers[id] = setTimeout(() => { el.textContent = message; }, 60);
  // D144 5: a sentence never stays for the next pages ("Ödeme tamamlandı" was read on every page after)
  clearTimers[id] = setTimeout(() => { if (el.textContent === message) el.textContent = ''; }, ANNOUNCE_CLEAR_MS);
}

/** D144 5: how long a sentence stays in the live region; it is also cleared on every change of the page. */
export const ANNOUNCE_CLEAR_MS = 8000;
const clearTimers: Record<string, ReturnType<typeof setTimeout> | undefined> = {};

/** Empties both live regions (change of page). */
export function clearAnnouncements(): void {
  if (typeof document === 'undefined') return;
  for (const id of [LIVE_POLITE_ID, LIVE_ASSERTIVE_ID]) {
    const el = document.getElementById(id);
    if (timers[id]) clearTimeout(timers[id]);
    if (clearTimers[id]) clearTimeout(clearTimers[id]);
    if (el) el.textContent = '';
  }
}

function focusable(el: HTMLElement): HTMLElement {
  if (!el.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) el.setAttribute('tabindex', '-1');
  return el;
}

/** Focuses `target` (element or CSS selector), else the first h1 of the main content, else the main element. */
export function focusHeading(target?: HTMLElement | string | null): boolean {
  if (typeof document === 'undefined') return false;
  let el: HTMLElement | null = null;
  if (typeof target === 'string') el = document.querySelector<HTMLElement>(target);
  else if (target) el = target;
  if (!el) el = document.querySelector<HTMLElement>('#icerik h1, main h1, h1');
  if (el && /^(Yükleniyor|Loading)/.test((el.textContent ?? '').trim())) return false; // wait for the real title
  if (!el) return false;
  focusable(el).focus({ preventScroll: false });
  return true;
}

/** Waits up to `ms` for the h1 of a page that loads its data first, then focuses it (or the main element). */
export function focusHeadingSoon(ms = 2500, fallback = '#icerik'): () => void {
  let stopped = false;
  const started = Date.now();
  const before = typeof document === 'undefined' ? null : document.activeElement;
  const tick = () => {
    if (stopped) return;
    // a user who already moved the focus somewhere new keeps it (the clicked link or the body do not count)
    const active = document.activeElement;
    if (active && active !== before && active !== document.body && active.id !== 'icerik') return;
    if (focusHeading()) return;
    if (Date.now() - started > ms) { const f = document.querySelector<HTMLElement>(fallback); if (f) focusable(f).focus(); return; }
    setTimeout(tick, 100);
  };
  setTimeout(tick, 50);
  return () => { stopped = true; };
}

/** In a layout: focus the new page's h1 after each change of the path (not on the first load, the browser handles that). */
export function useRouteFocus(): void {
  const pathname = usePathname();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    clearAnnouncements(); // D144 5: the last page's sentence does not follow to this one
    return focusHeadingSoon();
  }, [pathname]);
}

