/**
 * hog 01.01: what the flight page does with the answer of its own offer request (/own) or a re-find (/again).
 * Cheaper or equal at the same conditions goes on without asking (the server says SAME), with one quiet line when it fell;
 * dearer or other conditions ask once (CHANGED); GONE says so; SHARED keeps the offer. An offer the page switched to is its
 * own request: it is never asked for again, so a price that moves at every search asks at most once per page.
 */
export interface AgainAnswer { kind: 'SAME' | 'CHANGED' | 'GONE' | 'SHARED'; offer: { offerId: string } | null; oldTotal: number | null; newTotal: number | null }
export type AgainStep =
  | { action: 'switch'; offerId: string; fellBy: number | null; newTotal: number | null }
  | { action: 'ask'; answer: AgainAnswer }
  | { action: 'gone' }
  | { action: 'keep' };

export function againStep(r: AgainAnswer): AgainStep {
  if (r.kind === 'SAME' && r.offer) {
    const fell = r.oldTotal != null && r.newTotal != null && r.newTotal < r.oldTotal ? Math.round((r.oldTotal - r.newTotal) * 100) / 100 : null;
    return { action: 'switch', offerId: r.offer.offerId, fellBy: fell, newTotal: r.newTotal };
  }
  if (r.kind === 'CHANGED' && r.offer) return { action: 'ask', answer: r };
  if (r.kind === 'GONE') return { action: 'gone' };
  return { action: 'keep' };
}

/** Offers that already are the page's own request; ask() is true once per offer id. */
export class OwnOffers {
  private readonly ids = new Set<string>();
  ask(offerId: string): boolean {
    if (this.ids.has(offerId)) return false;
    this.ids.add(offerId);
    return true;
  }
  mark(offerId: string): void { this.ids.add(offerId); }
}
