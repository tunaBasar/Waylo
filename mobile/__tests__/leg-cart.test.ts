import type { CartItem } from '@/api';
import { legInCart, localDayTime, offerInCart, tripOf } from '@/features/plan/legCart';
import { toPackageRequest } from '@/features/cart/CartContext';
import { checkoutErrorMessage } from '@/features/orders/api';

const o = (offerId: string, flightNumber: string, departureTime: string, cabin?: string) => ({ offerId, flightNumber, departureTime, ...(cabin ? { cabin } : {}) });
const item = (over: Partial<CartItem>): CartItem => ({ id: '1', vertical: 'FLIGHT', label: 'x', amount: 1, currency: 'TRY', request: { offerId: 'old' }, ...over });

describe('legCart', () => {
  it('reads the local day and time', () => {
    expect(localDayTime('2026-12-05T11:45:00')).toEqual({ day: '2026-12-05', time: '11:45' });
    expect(localDayTime('2026-12-05T22:30:00Z')).toEqual({ day: '2026-12-06', time: '01:30' });
    expect(tripOf(o('a', 'WD5335', '2026-12-05T11:45:00'))).toEqual({ flightNumber: 'WD5335', departureDate: '2026-12-05' });
  });
  it('matches by trip, ignores other days and old items', () => {
    const items = [item({ trip: { flightNumber: 'WD5335', departureDate: '2026-12-05' } })];
    expect(offerInCart(items, o('new', 'WD5335', '2026-12-05T11:45:00'))).toBe(true);
    expect(offerInCart(items, o('new', 'WD5335', '2026-12-06T11:45:00'))).toBe(false);
    expect(offerInCart(items, o('new', 'WD1', '2026-12-05T11:45:00'))).toBe(false);
    expect(offerInCart([item({})], o('new', 'WD5335', '2026-12-05T11:45:00'))).toBe(false);
    expect(offerInCart([item({})], o('old', 'WD5335', '2026-12-05T11:45:00'))).toBe(true);
  });
  it('builds the leg text', () => {
    const items = [item({ trip: { flightNumber: 'WD5335', departureDate: '2026-12-05' } })];
    const r = legInCart(items, [o('a', 'WD1', '2026-12-05T09:00:00'), o('b', 'WD5335', '2026-12-05T11:45:00')]);
    expect(r?.text).toBe('Sepette: WD5335 11:45');
    expect(legInCart([], [o('a', 'WD1', '2026-12-05T09:00:00')])).toBeNull();
  });
  it('matches the cabin, lists each cart item once, keeps legacy items matching both rows', () => {
    const t = '2026-12-05T11:45:00';
    const eco = item({ id: 'e', trip: { flightNumber: 'WD5335', departureDate: '2026-12-05', cabin: 'ECONOMY' } });
    const biz = item({ id: 'b', trip: { flightNumber: 'WD5335', departureDate: '2026-12-05', cabin: 'BUSINESS' } });
    const legacy = item({ id: 'l', trip: { flightNumber: 'WD5335', departureDate: '2026-12-05' } });
    const rows = [o('x', 'WD5335', t, 'ECONOMY'), o('y', 'WD5335', t, 'BUSINESS')];
    expect(offerInCart([eco], rows[0])).toBe(true);
    expect(offerInCart([eco], rows[1])).toBe(false);
    expect(legInCart([eco], rows)?.text).toBe('Sepette: WD5335 11:45 Ekonomi');
    expect(legInCart([eco, biz], rows)?.text).toBe('Sepette: WD5335 11:45 Ekonomi, WD5335 11:45 Business');
    expect(offerInCart([legacy], rows[0])).toBe(true);
    expect(offerInCart([legacy], rows[1])).toBe(true);
    expect(tripOf(rows[0])).toEqual({ flightNumber: 'WD5335', departureDate: '2026-12-05', cabin: 'ECONOMY' });
  });
  it('never sends trip in the order request', () => {
    const body = toPackageRequest([item({ trip: { flightNumber: 'WD5335', departureDate: '2026-12-05' } })]);
    expect(JSON.stringify(body)).not.toContain('trip');
    expect(JSON.stringify(body)).not.toContain('WD5335');
  });
});

describe('legCart with passenger counts', () => {
  const t = '2026-12-05T11:45:00';
  const group = (passengers?: number) => item({ trip: { flightNumber: 'WD5335', departureDate: '2026-12-05', cabin: 'ECONOMY', ...(passengers ? { passengers } : {}) } });
  it('tripOf carries the count only when given', () => {
    expect(tripOf(o('a', 'WD5335', t, 'ECONOMY'), 2)).toEqual({ flightNumber: 'WD5335', departureDate: '2026-12-05', cabin: 'ECONOMY', passengers: 2 });
    expect(tripOf(o('a', 'WD5335', t))?.passengers).toBeUndefined();
  });
  it('shows the count for groups, old trips without it mean one passenger', () => {
    const rows = [o('x', 'WD5335', t, 'ECONOMY')];
    expect(legInCart([group(2)], rows)?.text).toBe('Sepette: WD5335 11:45 Ekonomi, 2 yolcu');
    expect(legInCart([group(1)], rows)?.text).toBe('Sepette: WD5335 11:45 Ekonomi');
    expect(legInCart([group()], rows)?.text).toBe('Sepette: WD5335 11:45 Ekonomi');
    expect(offerInCart([group(3)], rows[0])).toBe(true);
  });
  it('the order request never contains trip or passenger counts, flight passengers are sent as is', () => {
    const flightPassengers = [{ firstName: 'Ali', lastName: 'Veli', identityType: 'TCKN', identityNumber: '10000000146' }];
    const body = toPackageRequest([item({ request: { offerId: 'o1', flightPassengers }, trip: { flightNumber: 'WD5335', departureDate: '2026-12-05', passengers: 2 } })]);
    expect(body.items[0]).toEqual({ vertical: 'FLIGHT', offerId: 'o1', flightPassengers });
    expect(JSON.stringify(body)).not.toContain('trip');
    expect(JSON.stringify(body)).not.toContain('WD5335');
  });
  it('checkout maps the new flight error codes', () => {
    expect(checkoutErrorMessage({ status: 400, code: 'DUPLICATE_IDENTITY', message: 'x' })).toBe('Aynı kimlik numarası birden fazla yolcuda kullanılamaz.');
    expect(checkoutErrorMessage({ status: 409, code: 'NO_SEAT_AVAILABLE' })).toBe('Bu kabinde yeterli boş koltuk kalmadı.');
    expect(checkoutErrorMessage({ status: 409 })).toBe('Müsaitlik kalmadı.');
    // i1: a 422 without a known code is no longer guessed to be an expired price lock
    expect(checkoutErrorMessage({ status: 422 }, 'cart')).toBe('Sepet satın alınamadı. Bilgileri kontrol edip tekrar deneyin.');
    expect(checkoutErrorMessage({ status: 422, code: 'QUOTE_EXPIRED' }, 'cart')).toBe('Sepetteki bir fiyat kilidinin süresi doldu. Ürünü kaldırıp yeniden seçin.');
  });
});
