// z8 #7, i2 #6, i1: on the web build a React Native Modal is a portal on top of the page, but the page behind stayed in
// the accessibility tree and for tools: "Antalya" was found twice (the home card behind the place search and the row
// in it), a screen reader or a click by name reached the covered card, and only Escape closed the search. While a
// modal is open the rest of the page is inert (no focus, no clicks, hidden from assistive tech). Native: nothing to do.
import { useEffect } from 'react';
import { Platform } from 'react-native';

export function useModalInert(open: boolean): void {
  useEffect(() => {
    if (!open || Platform.OS !== 'web' || typeof document === 'undefined') return;
    let made: Element[] = [];
    const id = setTimeout(() => {
      const dialogs = document.querySelectorAll('[aria-modal="true"]');
      const top = dialogs[dialogs.length - 1];
      if (!top) return;
      const keep = [...document.body.children].find((c) => c.contains(top));
      made = [...document.body.children].filter((c) => c !== keep && !c.hasAttribute('inert') && !c.hasAttribute('aria-hidden') && c.tagName !== 'SCRIPT');
      made.forEach((c) => { c.setAttribute('inert', ''); c.setAttribute('aria-hidden', 'true'); });
    }, 0);
    return () => { clearTimeout(id); made.forEach((c) => { c.removeAttribute('inert'); c.removeAttribute('aria-hidden'); }); };
  }, [open]);
}
