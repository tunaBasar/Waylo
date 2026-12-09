import { carModelText, cartItemView, humanizeIso, rentalDetail, stayDetail, trDate, trDateTime, tripDetail } from '@/features/cart/display';

describe('cart display', () => {
  it('formats Turkish dates', () => {
    expect(trDate('2026-12-30')).toBe('30.12.2026');
    expect(trDateTime('2026-12-30T12:00:00')).toBe('30.12.2026 12:00');
    expect(humanizeIso('A, 2026-12-30T12:00 / 2027-01-01')).toBe('A, 30.12.2026 12:00 / 01.01.2027');
    expect(stayDetail('2026-12-30', '2027-01-01')).toBe('30.12.2026 - 01.01.2027 · 2 gece');
    expect(rentalDetail('2026-12-30T12:00', '2027-01-01T10:00', 'Antalya Merkez')).toBe('30.12.2026 12:00 - 01.01.2027 10:00, Antalya Merkez');
    expect(tripDetail('2026-12-30T09:30', '2026-12-30T13:45')).toBe('30.12.2026 09:30 - 13:45');
    expect(tripDetail('2026-12-30T23:30', '2026-12-31T06:00')).toBe('30.12.2026 23:30 - 31.12.2026 06:00');
  });

  it('never repeats "benzeri" in the car model', () => {
    expect(carModelText('Renault Clio')).toBe('Renault Clio veya benzeri');
    expect(carModelText('Renault Clio veya benzeri')).toBe('Renault Clio veya benzeri');
    expect(carModelText('Fiat Egea ve benzeri ')).toBe('Fiat Egea ve benzeri');
  });

  it('uses the stored detail of new items', () => {
    expect(cartItemView({ vertical: 'HOTEL', label: 'Otel Ege · Aile odası', detail: '30.12.2026 - 01.01.2027 · 2 gece', request: {} }))
      .toEqual({ title: 'Otel Ege · Aile odası', detail: '30.12.2026 - 01.01.2027 · 2 gece' });
  });

  it('rebuilds old hotel and car items', () => {
    expect(cartItemView({ vertical: 'HOTEL', label: 'Aile odası · Kahvaltı dahil, 4 gün öncesine kadar ücretsiz iptal · 2026-12-30 - 2027-01-01', request: { quoteId: 'q' } }))
      .toEqual({ title: 'Aile odası', detail: '30.12.2026 - 01.01.2027 · 2 gece' });
    expect(cartItemView({ vertical: 'CAR', label: 'Renault Clio veya benzeri, 2026-12-30T12:00', request: { pickupAt: '2026-12-30T12:00', returnAt: '2027-01-01T10:00' } }))
      .toEqual({ title: 'Renault Clio veya benzeri', detail: '30.12.2026 12:00 - 01.01.2027 10:00' });
    expect(cartItemView({ vertical: 'CAR', label: 'Fiat Egea, Merkez, 2026-12-30T12:00', request: { pickupAt: '2026-12-30T12:00', returnAt: '2027-01-01T10:00' } }))
      .toEqual({ title: 'Fiat Egea veya benzeri', detail: '30.12.2026 12:00 - 01.01.2027 10:00, Merkez' });
  });

  it('humanizes other old labels', () => {
    expect(cartItemView({ vertical: 'BUS', label: 'Ankara - İzmir koltuk 3', request: {} })).toEqual({ title: 'Ankara - İzmir koltuk 3', detail: null });
  });
});
