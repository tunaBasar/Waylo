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
  trip?: { flightNumber?: string; departureDate?: string; passengers?: number };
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

function dayNumber(iso: string | undefined): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000 : NaN;
}

/** "30.12.2026 - 01.01.2027 · 2 gece" (no night count when the dates do not make sense). */
export function stayLine(checkIn: string, checkOut: string, t: DisplayT = fill): string {
  const nights = dayNumber(checkOut) - dayNumber(checkIn);
  const range = `${turkishDates(checkIn)} - ${turkishDates(checkOut)}`;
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

export function cartItemDisplay(item: DisplayItem, t: DisplayT = fill): { title: string; subtitle: string } {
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
      const model = carModelText(comma > 0 ? label.slice(0, comma) : label);
      const pickup = str(item.request?.pickupAt);
      const back = str(item.request?.returnAt);
      const dates = pickup && back
        ? `${turkishDates(pickup.slice(0, 16))} - ${turkishDates(back.slice(0, 16))}`
        : turkishDates(comma > 0 ? label.slice(comma + 2) : '');
      return { title: cut(model), subtitle: join([dates, place]) };
    }
    case 'FLIGHT': {
      const comma = label.lastIndexOf(', ');
      const route = (comma > 0 ? label.slice(0, comma) : label).replace(/\s*->\s*/g, ' → ');
      const people = comma > 0 ? label.slice(comma + 2) : '';
      const pax = item.trip?.passengers ? t('{count} yolcu', { count: item.trip.passengers }) : people;
      return { title: cut(route), subtitle: join([item.trip?.departureDate && turkishDates(item.trip.departureDate), pax]) };
    }
    case 'BUS': {
      const m = /^(.+?) - (.+?) koltuk(?:\s+(.*))?$/.exec(label);
      if (!m) return { title: cut(label), subtitle: place };
      const route = `${m[1]} → ${m[2]}`;
      return { title: cut(place ? `${place} · ${route}` : route), subtitle: m[3] ? t('Koltuk {m}', { m: m[3] }) : '' };
    }
    case 'TOUR': {
      const at = item.tour?.departureAt ? turkishDates(item.tour.departureAt) : '';
      const people = item.tour?.travellers ? t('{count} kişi', { count: item.tour.travellers }) : '';
      return { title: cut(label || t('Tur')), subtitle: join([at, people, place]) };
    }
    default:
      return { title: cut(turkishDates(label)), subtitle: place };
  }
}
