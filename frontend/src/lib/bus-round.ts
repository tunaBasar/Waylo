/**
 * z4 (nurse, second round): a bus leg bought for a round trip plan (the idea list said "otobüs gidiş dönüş") keeps its
 * return in the cart item like the flight's `round`, so the cart says "Dönüş otobüsü seçilmedi" until a bus back is in the
 * cart, with a prefilled return search (cities swapped, the check-out day, the party) and "Tek yön kalsın".
 * The return seat page offers "Gidişteki yolcuları kullan": names, gender and birth dates of the outbound item; its
 * identity numbers exist only in this visit's memory (the stored cart never has them).
 * Pure, no imports: twin of mobile/src/features/plan/busRound.ts.
 */
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export const RETURN_BUS_MISSING_TEXT = 'Dönüş otobüsü seçilmedi';
export const SEARCH_RETURN_BUS_TEXT = 'Dönüş seferini ara';
export const USE_OUTBOUND_TRAVELLERS_TEXT = 'Gidişteki yolcuları kullan';

export interface BusRound { returnDate: string; from: string; to: string; adults: number; children?: number; infants?: number }
interface BusLike { vertical: string; when?: { departAt?: string | null; from?: string; to?: string } | null; request: Record<string, unknown>; busRound?: BusRound }

const fold = (s: string | null | undefined) => (s ?? '').trim().toLocaleLowerCase('tr');

/** The return of an outbound bus of a bus plan (leaves on or before the check-in day), null otherwise. */
export function busRoundOf(plan: { hotel?: unknown; checkIn?: string; checkOut?: string; transport?: string } | null | undefined,
  trip: { departureDay: string; from: string; to: string }, party: { adults: number; children?: number; infants?: number }): BusRound | null {
  if (!plan?.hotel || plan.transport !== 'BUS' || !plan.checkIn || !plan.checkOut || trip.departureDay > plan.checkIn) return null;
  if (!trip.from.trim() || !trip.to.trim()) return null;
  return { returnDate: plan.checkOut, from: trip.to.trim(), to: trip.from.trim(), adults: Math.max(1, party.adults),
    ...(party.children ? { children: party.children } : {}), ...(party.infants ? { infants: party.infants } : {}) };
}

/** Query of the return search: cities swapped, the return day, the party, the planner's return leg. */
export function busReturnParams(r: BusRound): Record<string, string> {
  return { from: r.from, to: r.to, date: r.returnDate, adults: String(r.adults),
    ...(r.children ? { children: String(r.children) } : {}), ...(r.infants ? { infants: String(r.infants) } : {}), leg: 'return' };
}

/** A bus on the return route leaving on or after the return day is in the cart. */
export function busReturnInCart(items: BusLike[], r: BusRound): boolean {
  return items.some(i => i.vertical === 'BUS' && fold(i.when?.from) === fold(r.from) && fold(i.when?.to) === fold(r.to)
    && !!i.when?.departAt && i.when.departAt.slice(0, 10) >= r.returnDate);
}

/** Returns of round trip buses not in the cart yet (one per route and day). */
export function missingBusReturns(items: BusLike[]): BusRound[] {
  const out: BusRound[] = [];
  for (const i of items) {
    const r = i.busRound;
    if (i.vertical !== 'BUS' || !r || busReturnInCart(items, r)) continue;
    if (!out.some(x => x.returnDate === r.returnDate && x.from === r.from && x.to === r.to)) out.push(r);
  }
  return out;
}

/** "Dönüş otobüsü seçilmedi. Dönüş: Trabzon - Ankara, 12.02.2027" */
export const missingBusReturnText = (r: BusRound, t: TFn = trT): string =>
  `${t(RETURN_BUS_MISSING_TEXT)}. ${t('Dönüş: {from} - {to}, {date}', { from: r.from, to: r.to, date: r.returnDate.replace(/^(\d{4})-(\d{2})-(\d{2})$/, t('Ocak') === 'Ocak' ? '$3.$2.$1' : '$3/$2/$1') })}`;

export interface OutboundTraveller { firstName: string; lastName: string; gender?: string; birthDate?: string; identityType: 'TCKN' | 'PASSPORT'; identityNumber: string; nationality: string }

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** "Ayşe Nur Yılmaz" → first "Ayşe Nur", last "Yılmaz". */
function splitName(full: string): { firstName: string; lastName: string } {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return { firstName: parts[0] ?? '', lastName: '' };
  return { firstName: parts.slice(0, -1).join(' '), lastName: parts[parts.length - 1] };
}

/**
 * Passengers of the latest bus item that went the other way (from → to of this search reversed), [] when none.
 * identityNumber is whatever the in-memory cart item holds: empty after a reload, because the stored cart drops it.
 */
export function outboundBusTravellers(items: BusLike[], from: string, to: string): OutboundTraveller[] {
  const hit = [...items].reverse().find(i => i.vertical === 'BUS' && fold(i.when?.from) === fold(to) && fold(i.when?.to) === fold(from));
  const raw = hit?.request.passengers;
  if (!Array.isArray(raw)) return [];
  return raw.filter((p): p is Record<string, unknown> => !!p && typeof p === 'object').map(p => ({
    ...splitName(str(p.name)),
    identityType: p.identityType === 'PASSPORT' ? 'PASSPORT' as const : 'TCKN' as const,
    identityNumber: str(p.identityNumber), nationality: str(p.nationality),
    ...(typeof p.gender === 'string' ? { gender: p.gender } : {}),
    ...(str(p.birthDate) ? { birthDate: str(p.birthDate) } : {}),
  }));
}
