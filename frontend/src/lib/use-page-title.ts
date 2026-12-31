'use client';

import { useEffect } from 'react';

/**
 * Tab title of a detail page: the name of the tour or hotel ("Kapadokya Turu | Waylo") instead of the static "Tur" / "Otel"
 * of the layout metadata. Next may put its <title> back after a navigation, so the head is watched while the page lives.
 */
export function usePageTitle(name: string | null | undefined) {
  useEffect(() => {
    const clean = name?.trim();
    if (!clean) return;
    const want = `${clean} | Waylo`;
    const apply = () => { if (document.title !== want) document.title = want; };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, characterData: true, subtree: true });
    return () => observer.disconnect();
  }, [name]);
}
