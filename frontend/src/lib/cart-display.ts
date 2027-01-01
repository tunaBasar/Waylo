/**
 * How a cart item reads in the cart list and in the "sepete eklendi" toast: a title (hotel name, car model,
 * flight number and route, bus company and route) and a second line with Turkish dates.
 * Pure and import-free so node tests can load it. Old stored items may carry ISO dates in their label
 * ("2026-12-30 - 2027-01-01", "2026-12-30T12:00"): they are converted when shown, never rewritten.
 */

export interface DisplayItem {
  vertical: string;
  label: string;
  request?: Record<string, unknown>;
  trip?: { flightNumber?: string; departureDate?: string; passengers?: number; party?: { adults: number; children: number; infants: number } };
  /** bus (y5) and flight items: departure and arrival (local ISO), from and to, display only */
  when?: { departAt?: string | null; arriveAt?: string | null; from?: string; to?: string; fromName?: string | null; toName?: string | null } | null;
  /** hotel items: the stay, display only */
  stay?: { checkIn: string; checkOut: string };
  /** car items: pickup branch name, bus items: company name, tour items: agency, display only */
  place?: string;
  /** tour items: departure (Istanbul local 'YYYY-MM-DDTHH:mm') and traveller count, display only */
  tour?: { departureAt: string; travellers: number };
}

/** Translator of the page (useT().t); the default fills the Turkish text, so the helper stays import-free. */
export type DisplayT = (text: string, values?: Record<string, string | number>) => string;
const fill: DisplayT = (text, values) => text.replace(/\{(\w+)\}/g, (m, k: string) => (values && k in values ? String(values[k]) : m));

const ISO_DATE = /(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?)?/g;

/** "2026-12-30" -> "30.12.2026", "2026-12-30T12:00:00" -> "30.12.2026 12:00"; text without ISO dates is unchanged. */
export function turkishDates(text: string): string {
  return (text ?? '').replace(ISO_DATE, (_m, y: string, mo: string, d: string, h?: string, mi?: string) =>
    `${d}.${mo}.${y}${h !== undefined ? ` ${h}:${mi}` : ''}`);
}

/** Dates of a label in the reader's form: Turkish 30.12.2026, English 30/12/2026 (I18N-GLOSSARY). */
/** 'Köln (CGN) - Antalya (AYT), 05.02.2027 03:05 - 08:54+1' (day already shown in the reader's form). */
export function flightWhenLine(w: NonNullable<DisplayItem['when']>, day: string): string {
  const place = (name: string | null | undefined, code: string | undefined) => (name ? `${name} (${code ?? ''})` : code ?? '');
  const hm = (x?: string | null) => (x && x.length >= 16 ? x.slice(11, 16) : '');
  const next = w.arriveAt && w.departAt && w.arriveAt.slice(0, 10) > w.departAt.slice(0, 10) ? '+1' : '';
  const route = w.from && w.to ? `${place(w.fromName, w.from)} - ${place(w.toName, w.to)}, ` : '';
  return `${route}${day} ${hm(w.departAt)}${hm(w.arriveAt) ? ` - ${hm(w.arriveAt)}${next}` : ''}`;
}

function shownDates(text: string, t: DisplayT): string {
  const tr = turkishDates(text);
  return t('Ocak') === 'Ocak' ? tr : tr.replace(/\b(\d{2})\.(\d{2})\.(\d{4})\b/g, '$1/$2/$3');
}

function dayNumber(iso: string | undefined): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000 : NaN;
}

/** "30.12.2026 - 01.01.2027 · 2 gece" (no night count when the dates do not make sense). */
export function stayLine(checkIn: string, checkOut: string, t: DisplayT = fill): string {
  const nights = dayNumber(checkOut) - dayNumber(checkIn);
  const range = `${shownDates(checkIn, t)} - ${shownDates(checkOut, t)}`;
  return nights >= 1 ? `${range} · ${t('{count} gece', { count: nights })}` : range;
}

/**
 * "Renault Clio veya benzeri": the server already sends the model with the suffix, so it is added only when it is
 * missing, and a doubled suffix ("veya benzeri veya benzeri", "ve benzeri veya benzeri") collapses to one.
 */
export function carModelText(model: string | null | undefined, t: DisplayT = fill): string {
  const text = (model ?? '').trim().replace(/\s+/g, ' ');
  if (!text) return '';
  const collapsed = text.replace(/\b((?:veya|ve) benzeri)(?:\s+(?:veya|ve)\s+benzeri)+/gi, '$1');
  if (t === fill) return /benzeri/i.test(collapsed) ? collapsed : `${collapsed} veya benzeri`;
  // Other languages: the Turkish suffix from the server goes, the bare model goes into the translated sentence.
  const bare = collapsed.replace(/\s+(?:veya|ve) benzeri\s*$/i, '');
  return t('{model} veya benzeri', { model: bare });
}

const LABEL_MAX = 60;

function cut(text: string): string {
  const t = text.trim().replace(/\s+/g, ' ');
  return t.length > LABEL_MAX ? `${t.slice(0, LABEL_MAX - 1).trimEnd()}…` : t;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const join = (parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(' · ');

/**
 * Never throws: an item stored by an older version (no request, trip, stay or tour, odd values) falls back to its stored
 * label instead of breaking the whole cart.
 */
export function cartItemDisplay(item: DisplayItem, t: DisplayT = fill): { title: string; subtitle: string } {
  try {
    return buildDisplay({ ...item, label: typeof item?.label === 'string' ? item.label : '' }, t);
  } catch {
    return { title: cut(turkishDates(typeof item?.label === 'string' ? item.label : '')), subtitle: typeof item?.place === 'string' ? item.place : '' };
  }
}

function buildDisplay(item: DisplayItem, t: DisplayT): { title: string; subtitle: string } {
  const label = (item.label ?? '').trim();
  const place = (item.place ?? '').trim();
  switch (item.vertical) {
    case 'HOTEL': {
      const dated = /^\d{4}-\d{2}-\d{2}/.test(label);
      const at = dated ? -1 : label.indexOf(' - ');
      const name = dated ? t('Otel') : (at > 0 ? label.slice(0, at) : label) || t('Otel');
      const rest = dated ? label : (at > 0 ? label.slice(at + 3) : '');
      let range = '';
      if (item.stay) range = stayLine(item.stay.checkIn, item.stay.checkOut, t);
      else {
        const m = /(\d{4}-\d{2}-\d{2})\s*[-–]\s*(\d{4}-\d{2}-\d{2})/.exec(rest);
        range = m ? stayLine(m[1], m[2], t) : '';
      }
      const room = turkishDates(rest.replace(/\d{4}-\d{2}-\d{2}\s*[-–]\s*\d{4}-\d{2}-\d{2}/, '')).replace(/^[\s\-–]+|[\s\-–]+$/g, '');
      return { title: cut(name), subtitle: join([room, range]) };
    }
    case 'CAR': {
      const comma = label.indexOf(', ');
      const model = carModelText(comma > 0 ? label.slice(0, comma) : label, t);
      const pickup = str(item.request?.pickupAt);
      const back = str(item.request?.returnAt);
      const dates = pickup && back
        ? `${shownDates(pickup.slice(0, 16), t)} - ${shownDates(back.slice(0, 16), t)}`
        : shownDates(comma > 0 ? label.slice(comma + 2) : '', t);
      return { title: cut(model), subtitle: join([dates, place]) };
    }
    case 'FLIGHT': {
      // y9-supheci-3: the route ends at the first comma ("TK1 IST -> AYT, 1 yetişkin, 1 çocuk"), the party never sits in the title
      const comma = label.indexOf(', ');
      const route = (comma > 0 ? label.slice(0, comma) : label).replace(/\s*->\s*/g, ' → ');
      const people = comma > 0 ? label.slice(comma + 2) : '';
      const party = item.trip?.party;
      // the party is built when shown, so a stored item follows the language; old items keep their label part
      const pax = party
        ? [t('{count} yetişkin', { count: party.adults }), party.children > 0 && t('{count} çocuk', { count: party.children }), party.infants > 0 && t('{count} bebek', { count: party.infants })].filter(Boolean).join(', ')
        : item.trip?.passengers ? t('{count} yolcu', { count: item.trip.passengers }) : people;
      // hog 01.01: the line says what is bought: 'Köln (CGN) - Antalya (AYT), 05.02.2027 03:05 - 08:54' from the airports'
      // own hours (when.departAt/arriveAt), +1 when it lands the next day; an item without `when` keeps the day only
      const w = item.when;
      const line = w?.departAt ? flightWhenLine(w, shownDates(w.departAt.slice(0, 10), t)) : item.trip?.departureDate && shownDates(item.trip.departureDate, t);
      return { title: cut(route), subtitle: join([line, pax]) };
    }
    case 'BUS': {
      const m = /^(.*?) - (.*?) koltuk(?:\s+(.*))?$/.exec(label);
      // y5 (Okan): every bus line says what is bought: company, from, to, day and hour (the item's `when`), then the seats
      const w = item.when;
      const from = (m?.[1] || w?.from || '').trim(), to = (m?.[2] || w?.to || '').trim();
      const route = from && to ? `${from} → ${to}` : label;
      const hm = (x?: string | null) => (x && x.length >= 16 ? x.slice(11, 16) : '');
      const when = w?.departAt ? `${shownDates(w.departAt.slice(0, 10), t)} ${hm(w.departAt)}${hm(w.arriveAt) ? ` - ${hm(w.arriveAt)}` : ''}` : '';
      return { title: cut(place ? `${place} · ${route}` : route), subtitle: join([when, m?.[3] ? t('Koltuk {m}', { m: m[3] }) : '']) };
    }
    case 'TOUR': {
      const at = item.tour?.departureAt ? shownDates(item.tour.departureAt, t) : '';
      const people = item.tour?.travellers ? t('{count} kişi', { count: item.tour.travellers }) : '';
      return { title: cut(label || t('Tur')), subtitle: join([at, people, place]) };
    }
    default:
      return { title: cut(turkishDates(label)), subtitle: place };
  }
}
