/**
 * The document bands of PartnerShell load once per organization. An upload on a documents page announces itself here so
 * the band ("Eksik firma belgeleri") reloads at once instead of after a full page load.
 */
export const DOCUMENTS_CHANGED_EVENT = 'waylo:documents-changed';

interface EventTargetLike {
  dispatchEvent(e: Event): boolean;
  addEventListener(type: string, fn: () => void): void;
  removeEventListener(type: string, fn: () => void): void;
}

const target = (): EventTargetLike | null => (typeof window === 'undefined' ? null : window);

export function notifyDocumentsChanged(t: EventTargetLike | null = target()): void {
  t?.dispatchEvent(new Event(DOCUMENTS_CHANGED_EVENT));
}

/** Calls fn on every announced change; returns the unsubscribe function (use it as an effect cleanup). */
export function onDocumentsChanged(fn: () => void, t: EventTargetLike | null = target()): () => void {
  t?.addEventListener(DOCUMENTS_CHANGED_EVENT, fn);
  return () => t?.removeEventListener(DOCUMENTS_CHANGED_EVENT, fn);
}
