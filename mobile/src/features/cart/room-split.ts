/**
 * D146 "Odaları ayrı ayrı iptal edebileyim" (opt-in, 2 rooms and more). The cart keeps one hotel line; at checkout the
 * N-room quote becomes N quotes of one room each, with the party of each room as the customer saw it (quote.roomGuests,
 * children ages in order like hotel-service RoomGroupSplit.withAges), and the order gets N HOTEL items: own hold, own
 * voucher, each cancellable alone (D105). Only when the N one-room quotes add up to the N-room quote to the kuruş and
 * the order stays within the item limit; otherwise the line goes as one item and the customer reads why.
 * The holds stay all or none: the package order releases the first rooms when a later one fails.
 * Twin of mobile/src/features/cart/room-split.ts, keep both identical below this comment.
 */
import type { SpecialDraft } from '@/features/specialRequests/specialRequests';

type T = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fill: T = (s, v) => s.replace(/\{(\w+)\}/g, (a, k: string) => (v && k in v ? String(v[k]) : a));

export const SPLIT_ROOMS_LABEL = 'Odaları ayrı ayrı iptal edebileyim';
export const SPLIT_ROOMS_HINT = 'Her oda ayrı bir rezervasyon olur: ayrı belge, ayrı iptal. Fiyat aynı kalır.';
export const ALL_ROOMS_PREFIX = 'Bütün odalar için: ';

export interface SplitQuote {
  quoteId: string; hotelId: string; roomTypeId: string; ratePlanId: string; checkIn: string; checkOut: string;
  rooms: number; adults: number; childrenAges?: number[] | null; roomGuests?: { adults: number; children: number }[] | null;
  currency: string; totalAmount: number;
}

export interface RoomParty { adults: number; childrenAges: number[] }

/** The party of each room in room order, or null when the quote does not say it (old quote, one room). */
export function roomParties(q: Pick<SplitQuote, 'rooms' | 'childrenAges' | 'roomGuests'>): RoomParty[] | null {
  const g = q.roomGuests;
  if (!g || g.length !== q.rooms || q.rooms < 2) return null;
  const ages = q.childrenAges ?? [];
  if (g.reduce((a, r) => a + r.children, 0) !== ages.length) return null;
  let next = 0;
  return g.map(r => {
    const out = { adults: r.adults, childrenAges: ages.slice(next, next + r.children) };
    next += r.children;
    return out;
  });
}

const kurus = (n: number) => Math.round(n * 100);

/**
 * Special request per room: guest names to their own room, the general text to the first room with
 * "Bütün odalar için: " in front. Nothing for a room without anything.
 */
export function roomSpecials(d: SpecialDraft | null | undefined, rooms: number): (SpecialDraft | undefined)[] {
  const text = (d?.text ?? '').trim();
  const names = d?.guestNames ?? [];
  return Array.from({ length: rooms }, (_, k) => {
    const own = names[k] && names[k].some(n => n.trim()) ? [names[k]] : undefined;
    const t = k === 0 && text ? ALL_ROOMS_PREFIX + text : '';
    if (!t && !own) return undefined;
    return own ? { text: t, guestNames: own } : { text: t };
  });
}

/**
 * hog 01.01.2027 (#e15fcad9): from the second room on, the first typed name is that room's own lead guest (it went as a
 * further name next to the account holder, the server refused two names and room 2 lost them). Last word = surname.
 */
export const SPLIT_LEAD_MISSING = '{room}. oda için ilk misafirin adını ve soyadını yazın.';

export function leadOf(name: string): { first: string; last: string } | null {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return w.length >= 2 ? { first: w.slice(0, -1).join(' '), last: w[w.length - 1] } : null;
}

const firstTyped = (names: string[] | undefined) => (names ?? []).map(n => n.trim()).find(Boolean) ?? null;

/** The sentence that stops the order when the first name of room 2+ is a single word (never a made-up surname). */
export function splitNameProblem(d: SpecialDraft | null | undefined, rooms: number, t: T = fill): string | null {
  const names = d?.guestNames ?? [];
  for (let k = 1; k < rooms; k++) {
    const f = firstTyped(names[k]);
    if (f && !leadOf(f)) return t(SPLIT_LEAD_MISSING, { room: k + 1 });
  }
  return null;
}

/** Room k (0-based) of a split order: its own lead guest (room 2+) and the names left as further guests. */
export function roomLead(d: SpecialDraft | null | undefined, k: number): { lead: { first: string; last: string } | null; rest: string[] } {
  const own = (d?.guestNames?.[k] ?? []).map(n => n.trim()).filter(Boolean);
  if (k === 0 || !own.length) return { lead: null, rest: own };
  const lead = leadOf(own[0]);
  return lead ? { lead, rest: own.slice(1) } : { lead: null, rest: own };
}

export type SplitResult =
  | { ok: true; quoteIds: string[] }
  | { ok: false; reason: string };

/**
 * Makes the one-room quotes and checks them. `create` is POST /api/quotes. `roomsLeft` is how many more items the order
 * may take beyond this line (item limit 10).
 */
export async function splitQuote(q: SplitQuote, roomsLeft: number,
  create: (body: { hotelId: string; roomTypeId: string; ratePlanId: string; checkIn: string; checkOut: string; rooms: number; adults: number; childrenAges: number[] }) => Promise<{ quoteId: string; totalAmount: number; currency: string }>,
  money: (amount: number, currency: string) => string, t: T = fill): Promise<SplitResult> {
  const parties = roomParties(q);
  if (!parties) return { ok: false, reason: t('Odaların kişi dağılımı bilinmiyor, odalar tek rezervasyon olarak alındı.') };
  if (parties.length - 1 > roomsLeft) {
    return { ok: false, reason: t('Bir siparişte en fazla 10 kalem olabilir, odalar tek rezervasyon olarak alındı.') };
  }
  let made: { quoteId: string; totalAmount: number; currency: string }[];
  try {
    made = await Promise.all(parties.map(p => create({ hotelId: q.hotelId, roomTypeId: q.roomTypeId, ratePlanId: q.ratePlanId,
      checkIn: q.checkIn, checkOut: q.checkOut, rooms: 1, adults: p.adults, childrenAges: p.childrenAges })));
  } catch {
    return { ok: false, reason: t('Odalar ayrı ayrı fiyatlanamadı, odalar tek rezervasyon olarak alındı.') };
  }
  const sum = made.reduce((a, m) => a + kurus(m.totalAmount), 0);
  if (made.some(m => m.currency !== q.currency) || sum !== kurus(q.totalAmount)) {
    return { ok: false, reason: t('Tek tek odaların toplamı ({sum}) birlikte fiyattan ({total}) farklı, odalar tek rezervasyon olarak alındı.',
      { sum: money(sum / 100, q.currency), total: money(q.totalAmount, q.currency) }) };
  }
  return { ok: true, quoteIds: made.map(m => m.quoteId) };
}

/** Lines as the checkout sends them: a ticked hotel line becomes one line per room with its own quote and request. */
export interface SplitLine { vertical: string; request: Record<string, unknown>; special?: SpecialDraft; splitRooms?: boolean }

/**
 * D146 checkout: every ticked hotel line of 2+ rooms becomes its rooms when splitQuote agrees, else stays one line.
 * `reasons` are the sentences for the lines that stayed one. The item limit counts all lines after the split.
 */
export async function expandSplitRooms<L extends SplitLine>(lines: L[], getQuote: (id: string) => Promise<SplitQuote>,
  create: Parameters<typeof splitQuote>[2], money: (amount: number, currency: string) => string, t: T = fill,
  maxItems = 10): Promise<{ lines: L[]; reasons: string[] }> {
  const out: L[] = [];
  const reasons: string[] = [];
  let count = lines.length;
  for (const l of lines) {
    const quoteId = typeof l.request.quoteId === 'string' ? l.request.quoteId : null;
    if (l.vertical !== 'HOTEL' || !l.splitRooms || !quoteId) { out.push(l); continue; }
    let q: SplitQuote;
    try { q = await getQuote(quoteId); } catch { out.push(l); reasons.push(t('Odalar ayrı ayrı fiyatlanamadı, odalar tek rezervasyon olarak alındı.')); continue; }
    if (q.rooms < 2) { out.push(l); continue; }
    const r = await splitQuote(q, maxItems - count, create, money, t);
    if (!r.ok) { out.push(l); reasons.push(r.reason); continue; }
    const problem = splitNameProblem(l.special, r.quoteIds.length, t);
    if (problem) throw new Error(problem); // callers check first; a name is never dropped or completed silently
    const specials = roomSpecials(l.special, r.quoteIds.length);
    r.quoteIds.forEach((id, k) => {
      const { lead, rest } = roomLead(l.special, k);
      if (!lead) { out.push({ ...l, request: { ...l.request, quoteId: id }, special: specials[k], splitRooms: false }); return; }
      // room 2+: the first typed name is this room's lead guest, the others stay its further names
      const { guestFirstName: _f, guestLastName: _l, ...base } = l.request;
      void _f; void _l;
      const sp = specials[k];
      const special = rest.length ? { text: sp?.text ?? '', guestNames: [rest] } : (sp?.text ? { text: sp.text } : undefined);
      out.push({ ...l, request: { ...base, quoteId: id, guestFirstName: lead.first, guestLastName: lead.last }, special, splitRooms: false });
    });
    count += r.quoteIds.length - 1;
  }
  return { lines: out, reasons };
}
