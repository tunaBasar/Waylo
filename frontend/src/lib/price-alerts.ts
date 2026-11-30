import { api } from './api';

/** One price alert as crm-service returns it (SEARCH-DISCOVERY-CONTRACT.md section 18.1). */
export interface PriceAlert {
  id: string;
  vertical: 'FLIGHT' | 'BUS';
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
}

export interface PriceAlertRequest {
  vertical: 'FLIGHT' | 'BUS';
  origin: string;
  destination: string;
  travelDate: string;
  adults?: number;
}

export const PRICE_ALERT_BUTTON_LABEL = 'Fiyat alarmi kur';
export const PRICE_ALERTS_EMPTY_TEXT = 'Henuz fiyat alarminiz yok. Ucus veya otobus aramasinin altindan kurabilirsiniz.';
export const PRICE_ALERT_FAILED_TEXT = 'Fiyat alarmi kurulamadi. Tekrar deneyin.';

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
export function createResultText(result: number | string | null | undefined): string {
  if (result === 201) return 'Fiyat alarmi kuruldu. Fiyat duserse bildirim gelir.';
  if (result === 200) return 'Bu arama icin alarminiz zaten var.';
  if (result === 'PRICE_ALERT_LIMIT') return 'En fazla 10 aktif fiyat alarminiz olabilir.';
  if (result === 'PRICE_ALERT_INVALID') return 'Bu arama icin alarm kurulamaz. Tarih ve yolcu sayisini kontrol edin.';
  return PRICE_ALERT_FAILED_TEXT;
}

/** "IST -> AYT" (buses: the city names). */
export function alertRoute(a: Pick<PriceAlert, 'origin' | 'destination'>): string {
  return `${a.origin} -> ${a.destination}`;
}

/** "12 Aralik 2026" from a yyyy-MM-dd date, independent of the machine time zone. */
export function alertDateText(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** "2 yolcu" for flights, null for buses. */
export function alertPassengersText(a: Pick<PriceAlert, 'vertical' | 'adults'>): string | null {
  return a.vertical === 'FLIGHT' ? `${a.adults} yolcu` : null;
}

const money = (v: number, currency: string) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(v);

/** "Ilk fiyat 1.650,00 TL"; null when no baseline price was read. */
export function alertFirstPriceText(a: Pick<PriceAlert, 'baselinePrice' | 'currency'>): string | null {
  return a.baselinePrice == null ? null : `Ilk fiyat ${money(a.baselinePrice, a.currency ?? 'TRY')}`;
}

/** "Simdi 1.480,00 TL" or "Satista yok" when nothing is on sale. */
export function alertNowPriceText(a: Pick<PriceAlert, 'lastPrice' | 'currency'>): string {
  return a.lastPrice == null ? 'Satista yok' : `Simdi ${money(a.lastPrice, a.currency ?? 'TRY')}`;
}

export function alertStatusText(status: PriceAlert['status']): string {
  return status === 'ACTIVE' ? 'Aktif' : 'Suresi doldu';
}

/** The search page of this alert, in the keys those pages read (flights: from/to/date/adults>1, bus: from/to/date). */
export function alertSearchUrl(a: Pick<PriceAlert, 'vertical' | 'origin' | 'destination' | 'travelDate' | 'adults'>): string {
  const q = new URLSearchParams({ from: a.origin, to: a.destination, date: a.travelDate });
  if (a.vertical === 'FLIGHT') {
    if (a.adults > 1) q.set('adults', String(a.adults));
    return `/flights?${q}`;
  }
  return `/bus?${q}`;
}
