import { fmtDate, parseIsoDate } from '@/features/dates';
import { money } from '@/features/format';
import { fold } from '@/features/places/fold';
import { buildBusReturn } from '@/features/returnState';

export type AlertVertical = 'FLIGHT' | 'BUS';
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
}

export interface PriceAlertRequest { vertical: AlertVertical; origin: string; destination: string; travelDate: string; adults?: number }

export const ALERT_CREATED_TEXT = 'Fiyat alarmı kuruldu. Fiyat düşerse bildirim gelir.';
export const ALERT_EXISTS_TEXT = 'Bu arama için alarmınız zaten var.';
export const ALERT_LIMIT_TEXT = 'En fazla 10 aktif fiyat alarmınız olabilir.';
export const ALERT_FAILED_TEXT = 'Fiyat alarmı kurulamadı. Tekrar deneyin.';
export const ALERT_EMPTY_TEXT = 'Henüz fiyat alarmınız yok. Uçuş veya otobüs aramasının altından kurabilirsiniz.';
export const ALERT_DELETE_FAILED_TEXT = 'Fiyat alarmı silinemedi. Tekrar deneyin.';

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
export function alertErrorText(err: { status?: number; code?: string | null }): string {
  if (err.code === 'PRICE_ALERT_LIMIT') return ALERT_LIMIT_TEXT;
  return ALERT_FAILED_TEXT;
}

export const alertRoute = (a: Pick<PriceAlert, 'origin' | 'destination'>) => `${a.origin} → ${a.destination}`;

export function alertDateText(iso: string): string {
  const d = parseIsoDate(iso);
  return d ? fmtDate(d) : iso;
}

/** "2 yolcu" for flights (also "1 yolcu"), nothing for buses. */
export const alertPassengersText = (a: Pick<PriceAlert, 'vertical' | 'adults'>): string | null => (a.vertical === 'FLIGHT' ? `${a.adults} yolcu` : null);

export function alertBaselineText(a: Pick<PriceAlert, 'baselinePrice' | 'currency'>): string | null {
  return a.baselinePrice !== null && a.currency ? `İlk fiyat: ${money(a.baselinePrice, a.currency)}` : null;
}

/** Current minimum, or "Satışta yok" when nothing is on sale. */
export function alertNowText(a: Pick<PriceAlert, 'lastPrice' | 'currency' | 'lastCheckedAt'>): string | null {
  if (a.lastPrice !== null && a.currency) return `Şimdi: ${money(a.lastPrice, a.currency)}`;
  return a.lastCheckedAt ? 'Satışta yok' : null;
}

export const alertStatusText = (a: Pick<PriceAlert, 'status'>) => (a.status === 'ACTIVE' ? 'Aktif' : 'Süresi doldu');

/** Screen row: one line per fact, empty facts left out (no fake data). */
export function alertRowLines(a: PriceAlert): string[] {
  return [`${alertDateText(a.travelDate)}${alertPassengersText(a) ? ` · ${alertPassengersText(a)}` : ''}`, alertBaselineText(a), alertNowText(a)]
    .filter((x): x is string => x !== null);
}

export function alertRowLabel(a: PriceAlert): string {
  return [alertRoute(a), ...alertRowLines(a), alertStatusText(a)].join(', ');
}

/** Tab path that re-opens the search of an alert: the bus tab reads from/to/date, the flights tab takes no params. */
export function alertSearchHref(a: PriceAlert): string {
  if (a.vertical === 'BUS') return buildBusReturn({ from: a.origin, to: a.destination, date: a.travelDate });
  return '/flights';
}
