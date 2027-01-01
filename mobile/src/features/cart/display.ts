import { getActiveLocale, isTurkishLocale } from '@/i18n/activeLocale';
/** Cart line display (TRIP-FLOW): a real title and a Turkish date line, also for items stored before. Pure, unit tested. */
import type { CartItem } from '@/api';
import { nightsBetween } from '@/features/plan/plan';
import { departureText } from '@/features/tours/tours';
/** i7-6: one date form per language: "10.02.2027" / "10/02/2027". */
const dateSep = (): string => (isTurkishLocale(getActiveLocale()) ? '.' : '/');
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

const ISO_DT = /(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?/g;
const ISO_D = /(\d{4})-(\d{2})-(\d{2})/g;

/**
 * PERSONA-FIXES-CONTRACT 7.3: the item a failed cart order names ("2. kalem (TK100 IST - AYT): "), from the server's
 * "Item <index>: ..." message or its itemIndex; '' when the error names no item.
 */
export function itemFailPrefix(err: { message?: string; details?: Record<string, unknown> | null }, items: CartItem[], t: TFn = trT): string {
  const m = /^Item (\d+):/.exec(err.message ?? '');
  const raw = m ? Number(m[1]) : err.details?.itemIndex;
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0 || raw >= items.length) return '';
  return `${t('{number}. kalem ({label})', { number: raw + 1, label: cartItemView(items[raw], t).title || items[raw].label })}: `;
}

/** "2026-12-30" → "30.12.2026" (anything else unchanged). */
export const trDate = (iso: string): string => iso.replace(/^(\d{4})-(\d{2})-(\d{2})$/, (_m, y: string, mo: string, d: string) => `${d}${dateSep()}${mo}${dateSep()}${y}`);
/** "2026-12-30T12:00[:00]" → "30.12.2026 12:00". */
export const trDateTime = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]} ${m[4]}:${m[5]}` : iso;
};
/** Every ISO date or date-time inside a text in Turkish form (old cart labels). */
export const humanizeIso = (text: string): string =>
  text.replace(ISO_DT, (_m, y, mo, d, h, mi) => `${d}${dateSep()}${mo}${dateSep()}${y} ${h}:${mi}`).replace(ISO_D, (_m, y, mo, d) => `${d}${dateSep()}${mo}${dateSep()}${y}`);

/**
 * Car model as shown everywhere: adds "veya benzeri" only when the name does not already say "benzeri".
 * With a translator the Turkish suffix goes and the bare model goes into the translated sentence (web twin carModelText).
 */
export const carModelText = (model: string, t?: TFn): string => {
  const m = model.trim();
  if (!t) return /\bbenzeri\s*$/i.test(m) ? m : `${m} veya benzeri`;
  return t('{model} veya benzeri', { model: m.replace(/\s+(?:veya|ve) benzeri\s*$/i, '') });
};

/** Dates of a stored Turkish line in the reader's form: English 30/12/2026 (I18N-GLOSSARY). */
const shownDates = (text: string, t: TFn): string =>
  (t('Ocak') === 'Ocak' ? text : text.replace(/\b(\d{2})\.(\d{2})\.(\d{4})\b/g, '$1/$2/$3'));

/** "30.12.2026 - 01.01.2027 · 2 gece". */
export const stayDetail = (checkIn: string, checkOut: string, t: TFn = trT): string => {
  const n = nightsBetween(checkIn, checkOut);
  return `${trDate(checkIn)} - ${trDate(checkOut)}${n > 0 ? ` · ${t('{count} gece', { count: n })}` : ''}`;
};
/** "30.12.2026 12:00 - 01.01.2027 10:00, Antalya Havalimanı". */
export const rentalDetail = (pickupAt: string, returnAt: string, branch?: string | null): string =>
  `${trDateTime(pickupAt)} - ${trDateTime(returnAt)}${branch ? `, ${branch}` : ''}`;
/** "30.12.2026 09:30 - 13:45" (same-day arrival shows only the time). */
export const tripDetail = (departAt: string, arriveAt?: string | null): string => {
  const a = trDateTime(departAt);
  if (!arriveAt) return a;
  const b = trDateTime(arriveAt);
  return `${a} - ${b.slice(0, 10) === a.slice(0, 10) ? b.slice(11) : b}`;
};

/** 'Köln (CGN) - Antalya (AYT), 05.02.2027 03:05 - 08:54+1' (twin of web flightWhenLine). */
export const flightWhenLine = (w: NonNullable<CartItem['when']>): string => {
  const place = (name: string | null | undefined, code: string) => (name ? `${name} (${code})` : code);
  const hm = (x?: string | null) => (x && x.length >= 16 ? x.slice(11, 16) : '');
  const next = w.arriveAt && w.arriveAt.slice(0, 10) > w.departAt.slice(0, 10) ? '+1' : '';
  const route = w.from && w.to ? `${place(w.fromName, w.from)} - ${place(w.toName, w.to)}, ` : '';
  return `${route}${trDateTime(w.departAt).slice(0, 10)} ${hm(w.departAt)}${hm(w.arriveAt) ? ` - ${hm(w.arriveAt)}${next}` : ''}`;
};

/** Joins text parts as sentences: adds a full stop where a part ends without one. Empty parts are skipped. */
export const joinSentences = (...parts: (string | null | undefined)[]): string =>
  parts.map((p) => (p ?? '').trim()).filter(Boolean).map((p) => (/[.!?]$/.test(p) ? p : `${p}.`)).join(' ');

/** "Hizmet bedeli (49 TL × 6: 3 yolcu, 2 uçuş, bebek ücretsiz)" for the cart summary (i2: no "yolcu-bacak"). */
export const feeLineLabel = (perPassenger: number, legs: number, t: TFn = trT, locale = 'tr-TR', words = ''): string =>
  t('Hizmet bedeli ({amount} TL × {legs}: {words})', { legs, words, amount: perPassenger.toLocaleString(locale, { maximumFractionDigits: 2 }) });

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

/** Title and second line of a cart item. New items carry `detail`; old ones are rebuilt from label and request. */
/**
 * Never throws: an item stored by an older version (no request, trip, stay or tour, odd values) falls back to its stored
 * label and detail instead of breaking the whole cart.
 */
export function cartItemView(i: CartViewItem, t: TFn = trT): { title: string; detail: string | null } {
  try {
    return buildView({ ...i, label: typeof i.label === 'string' ? i.label : '', request: i.request && typeof i.request === 'object' ? i.request : {} }, t);
  } catch {
    return { title: typeof i.label === 'string' ? humanizeIso(i.label) : '', detail: typeof i.detail === 'string' ? i.detail : null };
  }
}

type CartViewItem = Pick<CartItem, 'vertical' | 'label'> & { request?: CartItem['request'] | null; detail?: string; stay?: { checkIn: string; checkOut: string };
  when?: CartItem['when']; trip?: CartItem['trip']; place?: string; tour?: CartItem['tour'] };

function buildView(i: Pick<CartItem, 'vertical' | 'label' | 'request'> & { detail?: string; stay?: { checkIn: string; checkOut: string };
  when?: CartItem['when']; trip?: CartItem['trip']; place?: string; tour?: CartItem['tour'] }, t: TFn = trT): { title: string; detail: string | null } {
  // Built when shown from the item's data, so a stored item follows the language; old items keep their stored text.
  const p0 = str(i.request?.pickupAt);
  const r0 = str(i.request?.returnAt);
  if (i.vertical === 'HOTEL' && i.stay) return { title: i.label, detail: shownDates(stayDetail(i.stay.checkIn, i.stay.checkOut, t), t) };
  if (i.vertical === 'FLIGHT' && i.when && i.trip?.flightNumber) {
    const party = i.trip.party;
    const who = party
      ? [t('{count} yetişkin', { count: party.adults }), party.children > 0 ? t('{count} çocuk', { count: party.children }) : null, party.infants > 0 ? t('{count} bebek', { count: party.infants }) : null].filter(Boolean).join(', ')
      : (i.trip.passengers ?? 1) > 1 ? t('{count} yolcu', { count: i.trip.passengers ?? 1 }) : '';
    // hog 01.01: 'Köln (CGN) - Antalya (AYT), 05.02.2027 03:05 - 08:54', the airports' own hours, +1 on the next day
    return { title: `${i.trip.flightNumber} ${i.when.from} → ${i.when.to}${who ? `, ${who}` : ''}`, detail: shownDates(flightWhenLine(i.when), t) };
  }
  if (i.vertical === 'CAR' && p0 && r0 && i.detail) {
    const branch = i.place ?? (i.detail.split(', ').slice(1).join(', ') || null);
    const tr = t('Ocak') === 'Ocak';
    return { title: tr ? i.label.split(', ')[0] : carModelText(i.label.split(', ')[0], t), detail: shownDates(rentalDetail(p0, r0, branch), t) };
  }
  if (i.vertical === 'TOUR' && i.tour?.departureAt) {
    // built when shown from the item's data (departure, party, agency), so it follows the reader's language
    const locale = t('Ocak') === 'Ocak' ? 'tr-TR' : 'en-GB';
    const agency = i.place ?? '';
    const at = { date: i.tour.departureAt.slice(0, 10), time: i.tour.departureAt.slice(11, 16) };
    return { title: i.label, detail: [departureText(at, locale), t('{count} kişi', { count: i.tour.travellers }), agency].filter(Boolean).join(', ') };
  }
  // y5: every bus line says day, hour, from and to (the item's `when`), also an item without its detail text
  if (i.vertical === 'BUS' && i.when) {
    const seats = /· koltuk (.+)$/.exec(i.detail ?? '')?.[1];
    return { title: i.label, detail: shownDates(`${tripDetail(i.when.departAt, i.when.arriveAt)}${seats ? ` · ${t('koltuk {seats}', { seats })}` : ''}`, t) };
  }
  if (i.detail) return { title: i.label, detail: shownDates(i.detail, t) };
  if (i.vertical === 'HOTEL') {
    const m = /^(.*?)\s*·\s*(\d{4}-\d{2}-\d{2}) - (\d{4}-\d{2}-\d{2})$/.exec(i.label);
    if (m) return { title: m[1].split(' · ')[0], detail: stayDetail(m[2], m[3], t) };
  }
  if (i.vertical === 'CAR') {
    const p = str(i.request?.pickupAt);
    const r = str(i.request?.returnAt);
    if (p && r) {
      const parts = i.label.replace(/,\s*\d{4}-\d{2}-\d{2}T[\d:]+$/, '').split(', ');
      return { title: carModelText(parts[0], t), detail: shownDates(rentalDetail(p, r, parts[1] ?? null), t) };
    }
  }
  return { title: humanizeIso(i.label), detail: null };
}
