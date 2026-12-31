/**
 * A page left with router.push stays alive hidden (cacheComponents keeps it in a React Activity), and a page left with a
 * full load (payment page) may come back from the browser's back-forward cache. Either way its state is the state of the
 * moment it was left: busy buttons, open dialogs, notices of the last visit. lib/use-page-shown runs a reset at each return.
 *
 * Framework-free part: calls `onRestore` when the browser restores the page from its back-forward cache.
 * Returns the unsubscribe function.
 */
export function watchPageRestore(target: Pick<Window, 'addEventListener' | 'removeEventListener'>, onRestore: () => void): () => void {
  const handler = (event: Event) => { if ((event as PageTransitionEvent).persisted) onRestore(); };
  target.addEventListener('pageshow', handler);
  return () => target.removeEventListener('pageshow', handler);
}
