// Recent searches (SEARCH-DISCOVERY-CONTRACT.md section 12): client-only, newest first, max 5 per vertical.
// Never stores passenger names, identity numbers, prices or tokens.

type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);
// Customer texts are Turkish source keys: constants are translated where shown, functions take `t` last.
const t: TFn = trT;

export const RECENT_KEY = 'waylo.recentSearches.v1';
export const RECENT_MAX = 5;

export interface HotelRecent { city: string; checkIn: string; checkOut: string; rooms: number; adults: number; childrenAges: number[] }
export interface FlightRecent {
  from: string; to: string; fromLabel: string; toLabel: string; date: string; /** missing in old entries = 1 */ adults?: number; /** round trip: the return day (yyyy-MM-dd); missing in old entries = one-way */ returnDate?: string;
  /** FLIGHT-CHILDREN-CONTRACT 5: ages of the children (2-17, D119; old 2-11 entries stay valid) and lap infants (0-1); missing in old entries = none. */
  childAges?: number[]; infantAges?: number[];
}
export interface CarRecent { pickupBranchId: string; returnBranchId: string; pickupLabel: string; returnLabel: string; pickupAt: string; returnAt: string }

export interface BusRecent { fromCity: string; toCity: string; date: string }

export interface RecentMap { hotel: HotelRecent; flight: FlightRecent; car: CarRecent; bus: BusRecent }
export type RecentKind = keyof RecentMap;
export type RecentStore = { [K in RecentKind]: RecentMap[K][] };

// Turkish source keys, translated where shown.
const MONTHS_SHORT = [t('Oca'), t('Sub'), t('Mar'), t('Nis'), t('May'), t('Haz'), t('Tem'), t('Agu'), t('Eyl'), t('Eki'), t('Kas'), t('Ara')];
const MONTHS_LONG = [t('Ocak'), t('Şubat'), t('Mart'), t('Nisan'), t('Mayıs'), t('Haziran'), t('Temmuz'), t('Ağustos'), t('Eylül'), t('Ekim'), t('Kasım'), t('Aralık')];

const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isIsoDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v);

/** Passenger count of a flight entry: integer 1..9, missing or junk (old entries) = 1. */
export function flightRecentAdults(e: { adults?: unknown }): number {
  const n = e.adults;
  return typeof n === 'number' && Number.isInteger(n) ? Math.min(9, Math.max(1, n)) : 1;
}

/** Return day of a flight entry: a valid yyyy-MM-dd not before the departure, else null (old entries and junk = one-way). */
export function flightRecentReturn(e: { date?: unknown; returnDate?: unknown }): string | null {
  const r = e.returnDate;
  if (typeof r !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r)) return null;
  return typeof e.date === 'string' && r >= e.date.slice(0, 10) ? r : null;
}

const agesIn = (v: unknown, lo: number, hi: number): number[] | null =>
  (Array.isArray(v) && v.every(a => Number.isInteger(a) && a >= lo && a <= hi) ? [...(v as number[])] : null);

/** Party of a flight entry: old entries and invalid mixes are the adults alone (FLIGHT-CHILDREN-CONTRACT 1). */
export function flightRecentParty(e: { adults?: unknown; childAges?: unknown; infantAges?: unknown }): { adults: number; childAges: number[]; infantAges: number[] } {
  const adults = flightRecentAdults(e);
  const childAges = e.childAges === undefined ? [] : agesIn(e.childAges, 2, 17);
  const infantAges = e.infantAges === undefined ? [] : agesIn(e.infantAges, 0, 1);
  if (!childAges || !infantAges || childAges.length > 8 || adults + childAges.length > 9 || infantAges.length > adults) return { adults, childAges: [], infantAges: [] };
  return { adults, childAges, infantAges };
}

/** Entry fields of the ages: only the non-empty lists, so adult-only entries stay as before. */
export function flightRecentAgesField(p: { childAges?: number[]; infantAges?: number[] }): { childAges?: number[]; infantAges?: number[] } {
  return { ...(p.childAges?.length ? { childAges: [...p.childAges] } : {}), ...(p.infantAges?.length ? { infantAges: [...p.infantAges] } : {}) };
}

/** Chip party: "2 yolcu" for adults only (unchanged), "1 yetişkin, 1 çocuk, 1 bebek" with children or infants, '' for one adult. */
export function flightRecentPartyText(e: FlightRecent, t: TFn = trT): string {
  const p = flightRecentParty(e);
  if (p.childAges.length + p.infantAges.length === 0) return p.adults > 1 ? t('{count} yolcu', { count: p.adults }) : '';
  return [t('{count} yetişkin', { count: p.adults }), p.childAges.length ? t('{count} çocuk', { count: p.childAges.length }) : null, p.infantAges.length ? t('{count} bebek', { count: p.infantAges.length }) : null].filter(Boolean).join(', ');
}

const validators: { [K in RecentKind]: (v: unknown) => v is RecentMap[K] } = {
  hotel: (v): v is HotelRecent => {
    const e = v as HotelRecent | null;
    return !!e && typeof e === 'object' && isStr(e.city) && isIsoDate(e.checkIn) && isIsoDate(e.checkOut)
      && isNum(e.rooms) && isNum(e.adults) && Array.isArray(e.childrenAges) && e.childrenAges.every(isNum);
  },
  flight: (v): v is FlightRecent => {
    const e = v as FlightRecent | null;
    return !!e && typeof e === 'object' && isStr(e.from) && isStr(e.to) && isStr(e.fromLabel) && isStr(e.toLabel) && isIsoDate(e.date);
  },
  car: (v): v is CarRecent => {
    const e = v as CarRecent | null;
    return !!e && typeof e === 'object' && isStr(e.pickupBranchId) && isStr(e.returnBranchId)
      && isStr(e.pickupLabel) && isStr(e.returnLabel) && isIsoDate(e.pickupAt) && isIsoDate(e.returnAt);
  },
  bus: (v): v is BusRecent => {
    const e = v as BusRecent | null;
    return !!e && typeof e === 'object' && isStr(e.fromCity) && isStr(e.toCity) && isIsoDate(e.date);
  },
};

/** First date of an entry as yyyy-mm-dd. */
export function firstDate<K extends RecentKind>(kind: K, entry: RecentMap[K]): string {
  const e = entry as unknown as Record<string, string>;
  const raw = kind === 'hotel' ? e.checkIn : kind === 'flight' || kind === 'bus' ? e.date : e.pickupAt;
  return raw.slice(0, 10);
}

export function emptyRecent(): RecentStore {
  return { hotel: [], flight: [], car: [], bus: [] };
}

/** Drops entries whose first date is before today (today = yyyy-mm-dd). */
export function dropPast<K extends RecentKind>(kind: K, list: RecentMap[K][], today: string): RecentMap[K][] {
  return list.filter(e => firstDate(kind, e) >= today);
}

/** Malformed storage is treated as empty; malformed entries are skipped. */
export function parseRecent(raw: string | null | undefined, today: string): RecentStore {
  const out = emptyRecent();
  if (!raw) return out;
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return out; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return out;
  const obj = data as Record<string, unknown>;
  (Object.keys(validators) as RecentKind[]).forEach(kind => {
    const list = obj[kind];
    if (!Array.isArray(list)) return;
    const valid = list.filter(validators[kind]) as never[];
    const norm = kind === 'flight' ? (valid as FlightRecent[]).map(({ returnDate: _drop, childAges: _c, infantAges: _i, ...e }) => {
      const ret = flightRecentReturn({ date: e.date, returnDate: _drop });
      const party = flightRecentParty({ adults: e.adults, childAges: _c, infantAges: _i });
      return { ...e, adults: flightRecentAdults(e), ...(ret ? { returnDate: ret } : {}), ...flightRecentAgesField(party) };
    }) as never[] : valid;
    (out[kind] as unknown[]) = dropPast(kind, norm, today).slice(0, RECENT_MAX);
  });
  return out;
}

const sameSearch = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Puts the entry first; the same search is moved to the front instead of duplicated; at most 5. */
export function addRecent<K extends RecentKind>(list: RecentMap[K][], entry: RecentMap[K]): RecentMap[K][] {
  return [entry, ...list.filter(e => !sameSearch(e, entry))].slice(0, RECENT_MAX);
}

const parts = (iso: string) => ({ y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)) - 1, d: Number(iso.slice(8, 10)) });

function dayMonth(iso: string, long: boolean, t: TFn): string {
  const p = parts(iso);
  const name = (long ? MONTHS_LONG : MONTHS_SHORT)[p.m];
  return `${p.d} ${name ? t(name) : ''}`;
}

function range(from: string, to: string, long: boolean, t: TFn): string {
  const a = parts(from), b = parts(to);
  if (from.slice(0, 10) === to.slice(0, 10)) return dayMonth(from, long, t);
  if (a.m === b.m && a.y === b.y) return `${a.d}-${dayMonth(to, long, t)}`;
  return `${dayMonth(from, long, t)}-${dayMonth(to, long, t)}`;
}

const timeOf = (iso: string) => iso.slice(11, 16);
const withTime = (iso: string, long: boolean, t: TFn) => `${dayMonth(iso, long, t)}${timeOf(iso) ? ` ${timeOf(iso)}` : ''}`;
const adultsText = (n: number, t: TFn) => t('{count} yetişkin', { count: n });

export function chipText<K extends RecentKind>(kind: K, entry: RecentMap[K], t: TFn = trT): string {
  if (kind === 'hotel') {
    const e = entry as HotelRecent;
    return `${e.city} \u00b7 ${range(e.checkIn, e.checkOut, false, t)} \u00b7 ${adultsText(e.adults, t)}`;
  }
  if (kind === 'flight') {
    const e = entry as FlightRecent;
    const ret = flightRecentReturn(e);
    const who = flightRecentPartyText(e, t);
    return `${e.from} ${ret ? '\u21c4' : '\u2192'} ${e.to} \u00b7 ${dayMonth(e.date, false, t)}${ret ? `-${dayMonth(ret, false, t)}` : ''}${who ? ` \u00b7 ${who}` : ''}`;
  }
  if (kind === 'bus') {
    const e = entry as BusRecent;
    return `${e.fromCity} -> ${e.toCity} \u00b7 ${dayMonth(e.date, false, t)}`;
  }
  const e = entry as CarRecent;
  return `${e.pickupLabel} \u00b7 ${withTime(e.pickupAt, false, t)}`;
}

export function chipLabel<K extends RecentKind>(kind: K, entry: RecentMap[K], t: TFn = trT): string {
  if (kind === 'hotel') {
    const e = entry as HotelRecent;
    return t('Son arama: {city}, {dates}, {guests}', { city: e.city, dates: range(e.checkIn, e.checkOut, true, t), guests: adultsText(e.adults, t) });
  }
  if (kind === 'flight') {
    const e = entry as FlightRecent;
    const ret = flightRecentReturn(e);
    const who = flightRecentPartyText(e, t);
    const v = { from: e.fromLabel, to: e.toLabel, date: dayMonth(e.date, true, t), returnDate: ret ? dayMonth(ret, true, t) : '', party: who };
    if (ret) return who ? t('Son arama: {from} - {to}, {date} gidiş, {returnDate} dönüş, {party}', v) : t('Son arama: {from} - {to}, {date} gidiş, {returnDate} dönüş', v);
    return who ? t('Son arama: {from} - {to}, {date}, {party}', v) : t('Son arama: {from} - {to}, {date}', v);
  }
  if (kind === 'bus') {
    const e = entry as BusRecent;
    return t('Son arama: {from} - {to}, {date}', { from: e.fromCity, to: e.toCity, date: dayMonth(e.date, true, t) });
  }
  const e = entry as CarRecent;
  return t('Son arama: {place}, {date} {time}', { place: e.pickupLabel, date: dayMonth(e.pickupAt, true, t), time: timeOf(e.pickupAt) }).trim();
}

// ---- localStorage access, guarded for SSR and blocked storage ----

const todayLocal = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

function storage(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; }
}

export function loadRecent<K extends RecentKind>(kind: K): RecentMap[K][] {
  const s = storage();
  if (!s) return [];
  try { return parseRecent(s.getItem(RECENT_KEY), todayLocal())[kind]; } catch { return []; }
}

function writeStore(store: RecentStore) {
  try { storage()?.setItem(RECENT_KEY, JSON.stringify(store)); } catch { /* storage full or blocked: recent searches are best effort */ }
}

function readStore(): RecentStore {
  try { return parseRecent(storage()?.getItem(RECENT_KEY), todayLocal()); } catch { return emptyRecent(); }
}

/** Saves the entry and returns the new list for that vertical. */
export function saveRecent<K extends RecentKind>(kind: K, entry: RecentMap[K]): RecentMap[K][] {
  if (!storage()) return [];
  const store = readStore();
  const next = addRecent<K>(store[kind] as RecentMap[K][], entry);
  (store[kind] as unknown[]) = next;
  writeStore(store);
  return next;
}

export function clearRecent(kind: RecentKind): void {
  if (!storage()) return;
  const store = readStore();
  store[kind] = [];
  writeStore(store);
}

/** Logout: shared devices must not keep the previous user's searches. */
export function clearAllRecent(): void {
  try { storage()?.removeItem(RECENT_KEY); } catch { /* blocked storage: nothing to clear */ }
}
