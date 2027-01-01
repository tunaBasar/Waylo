import { trT, translate, type TFn } from '@/i18n/i18n';
import { fmtDate, parseIsoDate } from '@/features/dates';
import { money } from '@/features/format';
import { fold } from '@/features/places/fold';
import { buildBusReturn } from '@/features/returnState';
import { hotelAlertExtraText, hotelAlertParty, hotelAlertQuery, hotelAlertTitle, type HotelAlertRequest } from './hotelAlert';

export type AlertVertical = 'FLIGHT' | 'BUS' | 'HOTEL';
export type AlertStatus = 'ACTIVE' | 'EXPIRED';

/** One alert of GET /api/price-alerts (SEARCH-DISCOVERY-CONTRACT.md 18.1). Prices are per passenger, null when unknown. */
export interface PriceAlert {
  id: string;
  vertical: AlertVertical;
  origin: string;
  destination: string;
  travelDate: string;
  adults: number;
  currency: string | null;
  baselinePrice: number | null;
  lastPrice: number | null;
  lastNotifiedPrice: number | null;
  status: AlertStatus;
  lastCheckedAt: string | null;
  createdAt: string;
  /** D130 HOTEL only */
  hotelId?: string | null; checkOut?: string | null; rooms?: number | null; childrenAges?: number[] | null; wishedPrice?: number | null;
}

export type PriceAlertRequest = { vertical: 'FLIGHT' | 'BUS'; origin: string; destination: string; travelDate: string; adults?: number } | HotelAlertRequest;

// Turkish source texts: the screens pass them through their t().
export const ALERT_CREATED_TEXT = translate(null, 'tr', 'Fiyat alarmı kuruldu.');
export const ALERT_EXISTS_TEXT = translate(null, 'tr', 'Bu arama için alarmınız zaten var.');
export const ALERT_LIMIT_TEXT = translate(null, 'tr', 'En fazla 10 aktif fiyat alarmınız olabilir.');
export const ALERT_FAILED_TEXT = translate(null, 'tr', 'Fiyat alarmı kurulamadı. Tekrar deneyin.');
export const ALERT_EMPTY_TEXT = translate(null, 'tr', 'Henüz fiyat alarmınız yok. Uçuş, otobüs veya otel aramasının altından kurabilirsiniz.');
export const ALERT_DELETE_FAILED_TEXT = translate(null, 'tr', 'Fiyat alarmı silinemedi. Tekrar deneyin.');

export function flightAlertRequest(q: { from: string; to: string; date: string; adults: number }): PriceAlertRequest {
  return { vertical: 'FLIGHT', origin: q.from.trim().toUpperCase(), destination: q.to.trim().toUpperCase(), travelDate: q.date, adults: q.adults };
}

export function busAlertRequest(q: { fromCity: string; toCity: string; date: string }): PriceAlertRequest {
  return { vertical: 'BUS', origin: q.fromCity.trim(), destination: q.toCity.trim(), travelDate: q.date };
}

const keyOf = (vertical: string, origin: string, destination: string, date: string, adults: number) =>
  `${vertical}|${fold(origin)}|${fold(destination)}|${date}|${adults}`;

/** The ACTIVE alert that already watches exactly this request (same folded key as the server), or null. */
export function findExistingAlert(list: PriceAlert[], r: PriceAlertRequest): PriceAlert | null {
  const k = keyOf(r.vertical, r.origin, r.destination, r.travelDate, r.vertical === 'BUS' ? 1 : (r.adults ?? 1));
  return list.find((a) => a.status === 'ACTIVE' && keyOf(a.vertical, a.origin, a.destination, a.travelDate, a.adults) === k) ?? null;
}

/** Turkish text of a failed create. */
export function alertErrorText(err: { status?: number; code?: string | null }, t: TFn = trT): string {
  if (err.code === 'PRICE_ALERT_LIMIT') return t(ALERT_LIMIT_TEXT);
  return t(ALERT_FAILED_TEXT);
}

export const alertRoute = (a: Pick<PriceAlert, 'origin' | 'destination'> & Partial<PriceAlert>, t: TFn = trT) =>
  (a.vertical === 'HOTEL' ? hotelAlertTitle({ ...a, travelDate: a.travelDate ?? '', adults: a.adults ?? 1 }, t) : `${a.origin} → ${a.destination}`);

export function alertDateText(iso: string): string {
  const d = parseIsoDate(iso);
  return d ? fmtDate(d) : iso;
}

/** "2 yolcu" for flights (also "1 yolcu"), nothing for buses. */
export const alertPassengersText = (a: Pick<PriceAlert, 'vertical' | 'adults'> & Partial<PriceAlert>, t: TFn = trT): string | null =>
  (a.vertical === 'HOTEL' ? hotelAlertParty(a as PriceAlert, t) : a.vertical === 'FLIGHT' ? t('{count} yolcu', { count: a.adults }) : null);

export function alertBaselineText(a: Pick<PriceAlert, 'baselinePrice' | 'currency'>, t: TFn = trT, locale = 'tr-TR'): string | null {
  return a.baselinePrice !== null && a.currency ? t('İlk fiyat: {price}', { price: money(a.baselinePrice, a.currency, locale) }) : null;
}

/** Current minimum, or "Satışta yok" when nothing is on sale. */
export function alertNowText(a: Pick<PriceAlert, 'lastPrice' | 'currency' | 'lastCheckedAt'>, t: TFn = trT, locale = 'tr-TR'): string | null {
  if (a.lastPrice !== null && a.currency) return t('Şimdi: {price}', { price: money(a.lastPrice, a.currency, locale) });
  return a.lastCheckedAt ? t('Satışta yok') : null;
}

export const alertStatusText = (a: Pick<PriceAlert, 'status'>, t: TFn = trT) => (a.status === 'ACTIVE' ? t('Aktif') : t('Süresi doldu'));

/** Screen row: one line per fact, empty facts left out (no fake data). */
export function alertRowLines(a: PriceAlert, t: TFn = trT, locale = 'tr-TR'): string[] {
  const who = alertPassengersText(a, t);
  // o3: a hotel alert also names its check-out day and the wished total
  const extra = hotelAlertExtraText(a, alertDateText, (n) => money(n, a.currency ?? 'TRY', locale), t);
  return [`${alertDateText(a.travelDate)}${who ? ` · ${who}` : ''}`, extra, alertBaselineText(a, t, locale), alertNowText(a, t, locale)]
    .filter((x): x is string => x !== null);
}

export function alertRowLabel(a: PriceAlert, t: TFn = trT, locale = 'tr-TR'): string {
  return [alertRoute(a, t), ...alertRowLines(a, t, locale), alertStatusText(a, t)].join(', ');
}

/** Tab path that re-opens the search of an alert: the bus tab reads from/to/date, the flights tab takes no params. */
export function alertSearchHref(a: PriceAlert): string {
  if (a.vertical === 'BUS') return buildBusReturn({ from: a.origin, to: a.destination, date: a.travelDate });
  if (a.vertical === 'HOTEL') return a.hotelId ? `/hotel/${encodeURIComponent(a.hotelId)}?${hotelAlertQuery(a)}` : `/hotels?${hotelAlertQuery(a)}`;
  return '/flights';
}
