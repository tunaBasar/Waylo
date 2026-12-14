'use client';

import { useSyncExternalStore } from 'react';

function subscribeTheme(cb: () => void): () => void {
  const obs = new MutationObserver(cb);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => obs.disconnect();
}

/** Current colour scheme from `data-theme` on <html> (set by lib/theme), followed live for the map style. */
export function useMapScheme(): 'light' | 'dark' {
  return useSyncExternalStore<'light' | 'dark'>(
    subscribeTheme,
    () => (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'),
    () => 'light',
  );
}

const DESKTOP = '(min-width: 1024px)';

function subscribeDesktop(cb: () => void): () => void {
  const mq = window.matchMedia(DESKTOP);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

/** True from 1024 px (the customer shell's desktop breakpoint). */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP).matches, () => false);
}

/** Smooth scrolling unless the user asked for reduced motion. */
export function scrollBehavior(): ScrollBehavior {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}
