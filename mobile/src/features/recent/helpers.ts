/** Recent searches (SEARCH-DISCOVERY-CONTRACT.md section 12): pure helpers. Never holds names, identities, prices or tokens. */
import { trT, type TFn } from '@/i18n/i18n';

export type HotelRecent = { city: string; checkIn: string; checkOut: string; rooms: number; adults: number; childrenAges: number[] };
export type FlightRecent = {
  from: string; to: string; fromLabel: string; toLabel: string; date: string; /** Passengers 2..9; absent (old entries) means 1. */ adults?: number; /** Round trip: the return day (yyyy-MM-dd). Absent (old entries) means one-way. */ returnDate?: string;
  /** FLIGHT-CHILDREN-CONTRACT 5: ages of the children (2-17, D119; old 2-11 entries stay valid) and lap infants (0-1); absent (old entries) means none. */
  childAges?: number[]; infantAges?: number[];
};
/** Branch mode: both ids set. City mode (section 26): `city` set, ids empty, labels = the city. Old entries have no city. */
export type CarRecent = { city?: string; pickupBranchId: string; returnBranchId: string; pickupLabel: string; returnLabel: string; pickupAt: string; returnAt: string };

export type BusRecent = { fromCity: string; toCity: string; date: string };

export type RecentStore = { hotel: HotelRecent[]; flight: FlightRecent[]; car: CarRecent[]; bus: BusRecent[] };
export type RecentKind = keyof RecentStore;

export const MAX_RECENT = 5;
export const emptyRecent = (): RecentStore => ({ hotel: [], flight: [], car: [], bus: [] });

const monthsShort = (t: TFn) => [t('Oca'), t('Şub'), t('Mar'), t('Nis'), t('May'), t('Haz'), t('Tem'), t('Ağu'), t('Eyl'), t('Eki'), t('Kas'), t('Ara')];
const monthsLong = (t: TFn) => [t('Ocak'), t('Şubat'), t('Mart'), t('Nisan'), t('Mayıs'), t('Haziran'), t('Temmuz'), t('Ağustos'), t('Eylül'), t('Ekim'), t('Kasım'), t('Aralık')];

type Ymd = { y: number; m: number; d: number };
function ymd(iso: string): Ymd | null {
  const mt = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!mt) return null;
  const m = Number(mt[2]);
  const d = Number(mt[3]);
  return m >= 1 && m <= 12 && d >= 1 && d <= 31 ? { y: Number(mt[1]), m, d } : null;
}
const hhmm = (iso: string) => (/T(\d{2}:\d{2})/.exec(iso)?.[1] ?? '');

function day(iso: string, months: string[]): string {
  const v = ymd(iso);
  return v ? `${v.d} ${months[v.m - 1]}` : iso;
}
/** "6-8 Ara", or "28 Kas-2 Ara" across months. */
function range(a: string, b: string, months: string[]): string {
  const x = ymd(a);
  const z = ymd(b);
  if (!x || !z) return `${day(a, months)}-${day(b, months)}`;
  return x.m === z.m && x.y === z.y ? `${x.d}-${z.d} ${months[z.m - 1]}` : `${day(a, months)}-${day(b, months)}`;
}
const adultsText = (n: number, t: TFn) => t('{count} yetişkin', { count: n });

const agesIn = (v: unknown, lo: number, hi: number): number[] | null =>
  (Array.isArray(v) && v.every((a) => Number.isInteger(a) && a >= lo && a <= hi) ? [...(v as number[])] : null);

/** Party of a flight entry: old entries and invalid mixes are the adults alone (FLIGHT-CHILDREN-CONTRACT 1). */
export function flightRecentParty(e: { adults?: unknown; childAges?: unknown; infantAges?: unknown }): { adults: number; childAges: number[]; infantAges: number[] } {
  const adults = typeof e.adults === 'number' && Number.isInteger(e.adults) ? Math.min(9, Math.max(1, e.adults)) : 1;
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
  return [adultsText(p.adults, t), p.childAges.length ? t('{count} çocuk', { count: p.childAges.length }) : null, p.infantAges.length ? t('{count} bebek', { count: p.infantAges.length }) : null].filter(Boolean).join(', ');
}

export function chipText(kind: 'hotel', e: HotelRecent, t?: TFn): string;
export function chipText(kind: 'flight', e: FlightRecent, t?: TFn): string;
export function chipText(kind: 'car', e: CarRecent, t?: TFn): string;
export function chipText(kind: 'bus', e: BusRecent, t?: TFn): string;
export function chipText(kind: RecentKind, e: HotelRecent | FlightRecent | CarRecent | BusRecent, t: TFn = trT): string {
  const MONTHS_SHORT = monthsShort(t);
  if (kind === 'hotel') { const h = e as HotelRecent; return `${h.city} · ${range(h.checkIn, h.checkOut, MONTHS_SHORT)} · ${adultsText(h.adults, t)}`; }
  if (kind === 'flight') { const f = e as FlightRecent; const who = flightRecentPartyText(f, t); return `${f.from} ${f.returnDate ? '⇄' : '→'} ${f.to} · ${day(f.date, MONTHS_SHORT)}${f.returnDate ? `-${day(f.returnDate, MONTHS_SHORT)}` : ''}${who ? ` · ${who}` : ''}`; }
  if (kind === 'bus') { const b = e as BusRecent; return `${b.fromCity} → ${b.toCity} · ${day(b.date, MONTHS_SHORT)}`; }
  const c = e as CarRecent;
  if (!c.pickupBranchId && c.city) return t('{city} · Tüm şubeler · {date} {time}', { city: c.city, date: day(c.pickupAt, MONTHS_SHORT), time: hhmm(c.pickupAt) }).trim();
  return `${c.pickupLabel} · ${day(c.pickupAt, MONTHS_SHORT)} ${hhmm(c.pickupAt)}`.trim();
}

export function chipLabel(kind: 'hotel', e: HotelRecent, t?: TFn): string;
export function chipLabel(kind: 'flight', e: FlightRecent, t?: TFn): string;
export function chipLabel(kind: 'car', e: CarRecent, t?: TFn): string;
export function chipLabel(kind: 'bus', e: BusRecent, t?: TFn): string;
export function chipLabel(kind: RecentKind, e: HotelRecent | FlightRecent | CarRecent | BusRecent, t: TFn = trT): string {
  const MONTHS_LONG = monthsLong(t);
  if (kind === 'hotel') { const h = e as HotelRecent; return t('Son arama: {city}, {dates}, {guests}', { city: h.city, dates: range(h.checkIn, h.checkOut, MONTHS_LONG), guests: adultsText(h.adults, t) }); }
  if (kind === 'flight') { const f = e as FlightRecent; const who = flightRecentPartyText(f, t);
    const v = { from: f.fromLabel, to: f.toLabel, date: day(f.date, MONTHS_LONG), returnDate: f.returnDate ? day(f.returnDate, MONTHS_LONG) : '', party: who };
    if (f.returnDate) return who ? t('Son arama: {from} - {to}, {date} gidiş, {returnDate} dönüş, {party}', v) : t('Son arama: {from} - {to}, {date} gidiş, {returnDate} dönüş', v);
    return who ? t('Son arama: {from} - {to}, {date}, {party}', v) : t('Son arama: {from} - {to}, {date}', v); }
  if (kind === 'bus') { const b = e as BusRecent; return t('Son arama: {from} - {to}, {date}', { from: b.fromCity, to: b.toCity, date: day(b.date, MONTHS_LONG) }); }
  const c = e as CarRecent;
  if (!c.pickupBranchId && c.city) return t('Son arama: {city}, tüm şubeler, {date} {time}', { city: c.city, date: day(c.pickupAt, MONTHS_LONG), time: hhmm(c.pickupAt) }).trim();
  return t('Son arama: {place}, {date} {time}', { place: c.pickupLabel, date: day(c.pickupAt, MONTHS_LONG), time: hhmm(c.pickupAt) }).trim();
}

const keyOf: { [K in RecentKind]: (e: RecentStore[K][number]) => string } = {
  hotel: (e) => JSON.stringify([e.city, e.checkIn, e.checkOut, e.rooms, e.adults, e.childrenAges]),
  flight: (e) => JSON.stringify([e.from, e.to, e.date, e.adults ?? 1, e.returnDate ?? null, e.childAges ?? [], e.infantAges ?? []]),
  car: (e) => JSON.stringify([e.pickupBranchId || `city:${e.city ?? ''}`, e.returnBranchId, e.pickupAt, e.returnAt]),
  bus: (e) => JSON.stringify([e.fromCity, e.toCity, e.date]),
};

/** Newest first, same search moves to the front, at most MAX_RECENT. */
export function addRecent<K extends RecentKind>(kind: K, list: RecentStore[K], entry: RecentStore[K][number]): RecentStore[K] {
  const key = keyOf[kind] as (e: RecentStore[K][number]) => string;
  const k = key(entry);
  return [entry, ...list.filter((e) => key(e) !== k)].slice(0, MAX_RECENT) as RecentStore[K];
}

const firstDate = (kind: RecentKind, e: HotelRecent | FlightRecent | CarRecent | BusRecent): string =>
  kind === 'hotel' ? (e as HotelRecent).checkIn : kind === 'flight' ? (e as FlightRecent).date : kind === 'bus' ? (e as BusRecent).date : (e as CarRecent).pickupAt;

/** Drops entries whose first date is before `todayIso` (yyyy-mm-dd). */
export function dropPast<K extends RecentKind>(kind: K, list: RecentStore[K], todayIso: string): RecentStore[K] {
  return (list as (HotelRecent | FlightRecent | CarRecent | BusRecent)[]).filter((e) => firstDate(kind, e).slice(0, 10) >= todayIso) as RecentStore[K];
}

const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const int = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

function hotel(v: unknown): HotelRecent | null {
  if (!isRec(v) || !str(v.city) || !str(v.checkIn) || !str(v.checkOut) || !int(v.rooms) || !int(v.adults)) return null;
  if (!Array.isArray(v.childrenAges) || !v.childrenAges.every(int)) return null;
  return { city: v.city, checkIn: v.checkIn, checkOut: v.checkOut, rooms: v.rooms, adults: v.adults, childrenAges: v.childrenAges as number[] };
}
function flight(v: unknown): FlightRecent | null {
  if (!isRec(v) || !str(v.from) || !str(v.to) || !str(v.fromLabel) || !str(v.toLabel) || !str(v.date)) return null;
  const adults = int(v.adults) && v.adults >= 2 && v.adults <= 9 ? v.adults : undefined;
  const party = flightRecentParty({ adults: adults ?? 1, childAges: v.childAges, infantAges: v.infantAges });
  return { from: v.from, to: v.to, fromLabel: v.fromLabel, toLabel: v.toLabel, date: v.date, ...(adults ? { adults } : {}), ...(str(v.returnDate) && /^\d{4}-\d{2}-\d{2}$/.test(v.returnDate) && v.returnDate >= v.date ? { returnDate: v.returnDate } : {}), ...flightRecentAgesField(party) };
}
function car(v: unknown): CarRecent | null {
  if (!isRec(v) || !str(v.pickupLabel) || !str(v.returnLabel) || !str(v.pickupAt) || !str(v.returnAt)) return null;
  const city = str(v.city) ? v.city : undefined;
  if (str(v.pickupBranchId) && str(v.returnBranchId)) {
    return { ...(city ? { city } : {}), pickupBranchId: v.pickupBranchId, returnBranchId: v.returnBranchId, pickupLabel: v.pickupLabel, returnLabel: v.returnLabel, pickupAt: v.pickupAt, returnAt: v.returnAt };
  }
  if (!city) return null;
  return { city, pickupBranchId: '', returnBranchId: '', pickupLabel: v.pickupLabel, returnLabel: v.returnLabel, pickupAt: v.pickupAt, returnAt: v.returnAt };
}
function bus(v: unknown): BusRecent | null {
  if (!isRec(v) || !str(v.fromCity) || !str(v.toCity) || !str(v.date)) return null;
  return { fromCity: v.fromCity, toCity: v.toCity, date: v.date };
}
function keep<T>(v: unknown, f: (x: unknown) => T | null): T[] {
  return Array.isArray(v) ? v.map(f).filter((x): x is T => x !== null).slice(0, MAX_RECENT) : [];
}

/** Malformed storage is treated as empty; bad entries are skipped. */
export function parseRecent(raw: string | null | undefined): RecentStore {
  if (!raw) return emptyRecent();
  try {
    const v: unknown = JSON.parse(raw);
    if (!isRec(v) || Array.isArray(v)) return emptyRecent();
    return { hotel: keep(v.hotel, hotel), flight: keep(v.flight, flight), car: keep(v.car, car), bus: keep(v.bus, bus) };
  } catch { return emptyRecent(); }
}
