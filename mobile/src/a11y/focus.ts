// i5 (blind customer, 01.01.2027): one shared helper for the app, instead of one per screen.
// announce(): phones use AccessibilityInfo; the web build writes into one live region (created once).
// focusScreenTitle(): after a change of screen the focus goes to the visible screen title (role heading) instead of
// staying on the body (web build; on phones the native stack moves the screen reader to the new screen by itself).
// useRouteFocus(): the root layout calls it once.
import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { usePathname } from 'expo-router';

const LIVE_ID = 'waylo-app-live';

function liveRegion(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  let el = document.getElementById(LIVE_ID);
  if (!el) {
    el = document.createElement('div');
    el.id = LIVE_ID;
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-atomic', 'true');
    Object.assign(el.style, { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' });
    document.body.appendChild(el);
  }
  return el;
}

let timer: ReturnType<typeof setTimeout> | undefined;

export function announce(message: string): void {
  if (!message) return;
  if (Platform.OS !== 'web') { AccessibilityInfo.announceForAccessibility(message); return; }
  const el = liveRegion();
  if (!el) return;
  el.textContent = '';
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { el.textContent = message; }, 60);
}

function visible(el: HTMLElement): boolean {
  return el.offsetParent !== null || el.getClientRects().length > 0;
}

/** Web build: focuses the first visible screen title. Returns false when none is there yet. */
export function focusScreenTitle(): boolean {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
  const titles = Array.from(document.querySelectorAll<HTMLElement>('h1, [role="heading"]')).filter(visible);
  const el = titles.find(h => h.getAttribute('aria-level') === '1' || h.tagName === 'H1') ?? titles[0];
  if (!el) return false;
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  el.focus();
  return true;
}

export function useRouteFocus(): void {
  const pathname = usePathname();
  const first = useRef(true);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (first.current) { first.current = false; return; }
    let stopped = false;
    const before = document.activeElement;
    const started = Date.now();
    const tick = () => {
      if (stopped) return;
      const active = document.activeElement;
      if (active && active !== before && active !== document.body) return; // the user already moved on
      if (focusScreenTitle() || Date.now() - started > 2500) return;
      setTimeout(tick, 100);
    };
    const t = setTimeout(tick, 150);
    return () => { stopped = true; clearTimeout(t); };
  }, [pathname]);
}
