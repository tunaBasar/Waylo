import {
  alertBaselineText, alertDateText, alertErrorText, alertNowText, alertPassengersText, alertRoute, alertRowLabel, alertRowLines, alertSearchHref,
  alertStatusText, busAlertRequest, findExistingAlert, flightAlertRequest, ALERT_FAILED_TEXT, ALERT_LIMIT_TEXT, type PriceAlert,
} from '@/features/priceAlerts/helpers';
import { needsLogin } from '@/features/auth/gate';

const a = (o: Partial<PriceAlert> = {}): PriceAlert => ({
  id: 'p1', vertical: 'FLIGHT', origin: 'IST', destination: 'AYT', travelDate: '2026-12-12', adults: 2, currency: 'TRY',
  baselinePrice: 1650, lastPrice: 1480, lastNotifiedPrice: null, status: 'ACTIVE', lastCheckedAt: '2026-11-30T09:00:00Z', createdAt: '2026-11-30T08:00:00Z', ...o,
});
const plain = (s: string | null) => (s ?? '').replace(/\u00a0/g, ' ');

describe('price alert requests', () => {
  test('flight request upper-cases the codes and keeps adults', () => {
    expect(flightAlertRequest({ from: ' ist ', to: 'ayt', date: '2026-12-12', adults: 3 })).toEqual({ vertical: 'FLIGHT', origin: 'IST', destination: 'AYT', travelDate: '2026-12-12', adults: 3 });
  });
  test('bus request trims the cities and sends no adults', () => {
    expect(busAlertRequest({ fromCity: ' Ankara ', toCity: 'İzmir', date: '2026-12-12' })).toEqual({ vertical: 'BUS', origin: 'Ankara', destination: 'İzmir', travelDate: '2026-12-12' });
  });
});

describe('findExistingAlert', () => {
  test('matches the same folded key and ignores expired or other passenger counts', () => {
    const req = flightAlertRequest({ from: 'IST', to: 'AYT', date: '2026-12-12', adults: 2 });
    expect(findExistingAlert([a()], req)?.id).toBe('p1');
    expect(findExistingAlert([a({ adults: 1 })], req)).toBeNull();
    expect(findExistingAlert([a({ status: 'EXPIRED' })], req)).toBeNull();
    const bus = busAlertRequest({ fromCity: 'izmir', toCity: 'ANKARA', date: '2026-12-12' });
    expect(findExistingAlert([a({ id: 'b', vertical: 'BUS', origin: 'İzmir', destination: 'Ankara', adults: 1 })], bus)?.id).toBe('b');
  });
});

describe('alertErrorText', () => {
  test('limit and generic', () => {
    expect(alertErrorText({ status: 422, code: 'PRICE_ALERT_LIMIT' })).toBe(ALERT_LIMIT_TEXT);
    expect(ALERT_LIMIT_TEXT).toBe('En fazla 10 aktif fiyat alarmınız olabilir.');
    expect(alertErrorText({ status: 400, code: 'PRICE_ALERT_INVALID' })).toBe(ALERT_FAILED_TEXT);
    expect(alertErrorText({})).toBe('Fiyat alarmı kurulamadı. Tekrar deneyin.');
  });
});

describe('alert row formatting', () => {
  test('route, date, passengers and status', () => {
    expect(alertRoute(a())).toBe('IST → AYT');
    expect(alertDateText('2026-12-12')).toBe('12.12.2026');
    expect(alertDateText('bozuk')).toBe('bozuk');
    expect(alertPassengersText(a())).toBe('2 yolcu');
    expect(alertPassengersText(a({ vertical: 'BUS', adults: 1 }))).toBeNull();
    expect(alertStatusText(a())).toBe('Aktif');
    expect(alertStatusText(a({ status: 'EXPIRED' }))).toBe('Süresi doldu');
  });
  test('prices: first, now, not on sale, unknown', () => {
    expect(plain(alertBaselineText(a()))).toContain('İlk fiyat: ');
    expect(plain(alertBaselineText(a()))).toContain('1.650,00');
    expect(plain(alertNowText(a()))).toContain('Şimdi: ');
    expect(plain(alertNowText(a()))).toContain('1.480,00');
    expect(alertNowText(a({ lastPrice: null }))).toBe('Satışta yok');
    expect(alertNowText(a({ lastPrice: null, lastCheckedAt: null }))).toBeNull();
    expect(alertBaselineText(a({ baselinePrice: null }))).toBeNull();
  });
  test('row lines skip unknown facts and the label joins them', () => {
    expect(alertRowLines(a({ vertical: 'BUS', adults: 1, baselinePrice: null, lastPrice: null, lastCheckedAt: null, origin: 'Ankara', destination: 'İzmir' }))).toEqual(['12.12.2026']);
    expect(alertRowLines(a())[0]).toBe('12.12.2026 · 2 yolcu');
    expect(plain(alertRowLabel(a()))).toMatch(/^IST → AYT, 12\.12\.2026 · 2 yolcu, İlk fiyat: .*, Şimdi: .*, Aktif$/);
  });
});

describe('alertSearchHref and gate', () => {
  test('bus opens the bus tab with the search, flights open the tab', () => {
    expect(alertSearchHref(a({ vertical: 'BUS', origin: 'Ankara', destination: 'İzmir', adults: 1 }))).toBe('/bus?from=Ankara&to=%C4%B0zmir&date=2026-12-12');
    expect(alertSearchHref(a())).toBe('/flights');
  });
  test('the screen needs a login', () => {
    expect(needsLogin('/price-alerts')).toBe(true);
  });
});
