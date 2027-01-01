import { api } from './api';
import { hotelAlertParty, hotelAlertQuery, hotelAlertTitle, type HotelAlertRequest } from './hotel-price-alert';
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

/** One price alert as crm-service returns it (SEARCH-DISCOVERY-CONTRACT.md section 18.1). */
export interface PriceAlert {
  id: string;
  vertical: 'FLIGHT' | 'BUS' | 'HOTEL';
  origin: string;
  destination: string;
  travelDate: string;
  adults: number;
  currency: string | null;
  baselinePrice: number | null;
  lastPrice: number | null;
  lastNotifiedPrice: number | null;
  status: 'ACTIVE' | 'EXPIRED';
  lastCheckedAt: string | null;
  createdAt: string;
  /** D130 HOTEL only */
  hotelId?: string | null; checkOut?: string | null; rooms?: number | null; childrenAges?: number[] | null; wishedPrice?: number | null;
}

export type PriceAlertRequest = {
  vertical: 'FLIGHT' | 'BUS';
  origin: string;
  destination: string;
  travelDate: string;
  adults?: number;
} | HotelAlertRequest;

export const priceAlertButtonLabel = (t: TFn = trT) => t('Fiyat alarmı kur');
export const PRICE_ALERT_BUTTON_LABEL = priceAlertButtonLabel();
export const priceAlertsEmptyText = (t: TFn = trT) => t('Henüz fiyat alarmınız yok. Uçuş, otobüs veya otel aramasının altından kurabilirsiniz.');
export const PRICE_ALERTS_EMPTY_TEXT = priceAlertsEmptyText();
export const priceAlertFailedText = (t: TFn = trT) => t('Fiyat alarmı kurulamadı. Tekrar deneyin.');
export const PRICE_ALERT_FAILED_TEXT = priceAlertFailedText();

const enc = encodeURIComponent;

export const priceAlertsApi = {
  list: () => api.get<PriceAlert[]>('/api/price-alerts'),
  create: (req: PriceAlertRequest) => api.postWithStatus<PriceAlert>('/api/price-alerts', req),
  remove: (id: string) => api.del(`/api/price-alerts/${enc(id)}`),
};

/** Alert request for the flight search that is shown (IATA codes upper case, adults as searched). */
export function alertRequestFromFlightSearch(s: { from: string; to: string; date: string; adults: number }): PriceAlertRequest {
  return { vertical: 'FLIGHT', origin: s.from.trim().toUpperCase(), destination: s.to.trim().toUpperCase(), travelDate: s.date, adults: s.adults };
}

/** Alert request for the bus search that is shown (cities as typed, trimmed; buses carry no passenger count). */
export function alertRequestFromBusSearch(s: { fromCity: string; toCity: string; date: string }): PriceAlertRequest {
  return { vertical: 'BUS', origin: s.fromCity.trim(), destination: s.toCity.trim(), travelDate: s.date };
}

/** Text under the button after a create call: 201 / 200 or the backend error code. */
export function createResultText(result: number | string | null | undefined, t: TFn = trT): string {
  if (result === 201) return t('Fiyat alarmı kuruldu. Fiyat düşerse bildirim gelir.');
  if (result === 200) return t('Bu arama için alarmınız zaten var.');
  if (result === 'PRICE_ALERT_LIMIT') return t('En fazla 10 aktif fiyat alarmınız olabilir.');
  if (result === 'PRICE_ALERT_INVALID') return t('Bu arama için alarm kurulamaz. Tarih ve yolcu sayısını kontrol edin.');
  return priceAlertFailedText(t);
}

/** "IST -> AYT" (buses: the city names). */
export function alertRoute(a: Pick<PriceAlert, 'origin' | 'destination'> & Partial<PriceAlert>, t: TFn = trT): string {
  if (a.vertical === 'HOTEL') return hotelAlertTitle({ ...a, travelDate: a.travelDate ?? '', adults: a.adults ?? 1 }, t);
  return `${a.origin} -> ${a.destination}`;
}

/** "12 Aralık 2026" from a yyyy-MM-dd date, independent of the machine time zone. */
export function alertDateText(iso: string, locale = 'tr-TR'): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** "2 yolcu" for flights, null for buses. */
export function alertPassengersText(a: Pick<PriceAlert, 'vertical' | 'adults'>, t: TFn = trT): string | null {
  if (a.vertical === 'HOTEL') return hotelAlertParty(a as PriceAlert, t);
  return a.vertical === 'FLIGHT' ? t('{count} yolcu', { count: a.adults }) : null;
}

const money = (v: number, currency: string, locale = 'tr-TR') => new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(v);

/** "Ilk fiyat 1.650,00 TL"; null when no baseline price was read. */
export function alertFirstPriceText(a: Pick<PriceAlert, 'baselinePrice' | 'currency'>, t: TFn = trT, locale = 'tr-TR'): string | null {
  return a.baselinePrice == null ? null : t('İlk fiyat {price}', { price: money(a.baselinePrice, a.currency ?? 'TRY', locale) });
}

/** "Simdi 1.480,00 TL" or "Satista yok" when nothing is on sale. */
export function alertNowPriceText(a: Pick<PriceAlert, 'lastPrice' | 'currency'>, t: TFn = trT, locale = 'tr-TR'): string {
  return a.lastPrice == null ? t('Satışta yok') : t('Şimdi {price}', { price: money(a.lastPrice, a.currency ?? 'TRY', locale) });
}

export function alertStatusText(status: PriceAlert['status'], t: TFn = trT): string {
  return status === 'ACTIVE' ? t('Aktif') : t('Süresi doldu');
}

/** The search page of this alert, in the keys those pages read (flights: from/to/date/adults>1, bus: from/to/date). */
export function alertSearchUrl(a: Pick<PriceAlert, 'vertical' | 'origin' | 'destination' | 'travelDate' | 'adults'> & Partial<PriceAlert>): string {
  if (a.vertical === 'HOTEL') return a.hotelId ? `/hotels/${encodeURIComponent(a.hotelId)}?${hotelAlertQuery(a)}` : `/hotels?${hotelAlertQuery(a)}`;
  const q = new URLSearchParams({ from: a.origin, to: a.destination, date: a.travelDate });
  if (a.vertical === 'FLIGHT') {
    if (a.adults > 1) q.set('adults', String(a.adults));
    return `/flights?${q}`;
  }
  return `/bus?${q}`;
}