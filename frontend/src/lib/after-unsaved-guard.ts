/**
 * PartnerShell's back/forward guard pushes an extra history entry while a form has unsaved changes and calls history.back()
 * once the flag goes false. A navigation started in that same moment lands on the guard entry and is undone by the back
 * (the new tour stayed on /partner/tour/new). Run `go` only after that back has arrived; returns a cancel function.
 */
interface GuardWindow {
  history: { state: unknown };
  addEventListener(type: 'popstate', fn: () => void): void;
  removeEventListener(type: 'popstate', fn: () => void): void;
}

export function runAfterGuardBack(win: GuardWindow, go: () => void): () => void {
  const state = win.history.state as { wayloGuard?: boolean } | null;
  if (state?.wayloGuard !== true) {
    go();
    return () => {};
  }
  const onPop = () => { win.removeEventListener('popstate', onPop); go(); };
  win.addEventListener('popstate', onPop);
  return () => win.removeEventListener('popstate', onPop);
}
