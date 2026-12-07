import {
  activeFilterCount, applyFilters, cabinLabel, cabinOptions, companyCounts, DEFAULT_FILTERS, departureSlot, flightRow, busRow,
  NO_MATCH_TEXT, slotChipLabel, sortResults, summaryText, toggle, type ResultRow,
} from '@/features/results/filters';
import type { FlightOffer, TripOffer } from '@/api';

const r = (id: string, price: number, dep: string, arr: string, company = 'A', cabin: string | null = null) => ({ id, row: { price, dep, arr, company, cabin } as ResultRow });
const row = (x: { row: ResultRow }) => x.row;
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

describe('result filters (section 25)', () => {
  const list = [
    r('a', 1000, '2026-12-08T10:00:00Z', '2026-12-08T11:30:00Z'),
    r('b', 800, '2026-12-08T12:00:00Z', '2026-12-08T13:00:00Z'),
    r('c', 1000, '2026-12-08T06:00:00Z', '2026-12-08T07:00:00Z'),
    r('d', 1200, '2026-12-08T15:00:00Z', '2026-12-08T16:00:00Z'),
  ];

  it('cheapest first, price ties by departure', () => {
    expect(ids(sortResults(list, row, 'price'))).toEqual(['b', 'c', 'a', 'd']);
  });
  it('earliest and latest departure', () => {
    expect(ids(sortResults(list, row, 'early'))).toEqual(['c', 'a', 'b', 'd']);
    expect(ids(sortResults(list, row, 'late'))).toEqual(['d', 'b', 'a', 'c']);
  });
  it('shortest, duration ties by price', () => {
    expect(ids(sortResults(list, row, 'short'))).toEqual(['b', 'c', 'd', 'a']);
  });
  it('does not mutate the input', () => {
    sortResults(list, row, 'late');
    expect(ids(list)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('Istanbul slot of a UTC flight instant, with edges', () => {
    expect(departureSlot('2026-12-08T03:00:00Z')).toBe('morning'); // 06:00 TR
    expect(departureSlot('2026-12-08T02:59:00Z')).toBe('night'); // 05:59 TR
    expect(departureSlot('2026-12-08T21:00:00Z')).toBe('night'); // 00:00 TR next day
    expect(departureSlot('2026-12-08T20:59:00Z')).toBe('evening'); // 23:59 TR
    expect(departureSlot('2026-12-08T09:00:00Z')).toBe('noon'); // 12:00 TR
    expect(departureSlot('2026-12-08T08:59:00+03:00')).toBe('morning');
  });
  it('bus wall-clock times are read as written', () => {
    expect(departureSlot('2026-12-08T00:00:00')).toBe('night');
    expect(departureSlot('2026-12-08T23:59:00')).toBe('evening');
    expect(departureSlot('2026-12-08T05:59:00')).toBe('night');
    expect(departureSlot('2026-12-08T18:00:00')).toBe('evening');
    expect(departureSlot('junk')).toBeNull();
  });

  it('company counts and filtering', () => {
    const xs = [r('a', 1, '2026-12-08T10:00:00Z', '2026-12-08T11:00:00Z', 'Mavi Ufuk Hava Yolları'),
      r('b', 2, '2026-12-08T10:00:00Z', '2026-12-08T11:00:00Z', 'Anadolu'),
      r('c', 3, '2026-12-08T10:00:00Z', '2026-12-08T11:00:00Z', 'Mavi Ufuk Hava Yolları')];
    expect(companyCounts(xs, row)).toEqual([{ name: 'Anadolu', count: 1 }, { name: 'Mavi Ufuk Hava Yolları', count: 2 }]);
    expect(ids(applyFilters(xs, row, { ...DEFAULT_FILTERS, companies: ['Mavi Ufuk Hava Yolları'] }))).toEqual(['a', 'c']);
  });

  it('cabin options only when both exist', () => {
    const one = [r('a', 1, 'x', 'y', 'A', 'ECONOMY')];
    expect(cabinOptions(one, row)).toEqual([]);
    const both = [r('a', 1, 'x', 'y', 'A', 'BUSINESS'), r('b', 1, 'x', 'y', 'A', 'ECONOMY')];
    expect(cabinOptions(both, row)).toEqual(['ECONOMY', 'BUSINESS']);
    expect(ids(applyFilters(both, row, { ...DEFAULT_FILTERS, cabin: 'BUSINESS' }))).toEqual(['a']);
  });

  it('combines slot and company', () => {
    const f = { ...DEFAULT_FILTERS, slots: toggle([], 'noon' as const), companies: ['A'] };
    expect(ids(applyFilters(list, row, f))).toEqual(['b', 'a']); // d departs 18:00 Istanbul
    expect(activeFilterCount(f)).toBe(2);
    expect(toggle(['noon'], 'noon')).toEqual([]);
  });

  it('cabin labels in Turkish, unknown values as they are', () => {
    expect(cabinLabel('ECONOMY')).toBe('Ekonomi');
    expect(cabinLabel('BUSINESS')).toBe('Business');
    expect(cabinLabel('PREMIUM')).toBe('PREMIUM');
  });

  it('summary texts', () => {
    expect(summaryText('flight', 7, 3)).toBe('7 uçuştan 3 tanesi gösteriliyor');
    expect(summaryText('bus', 5, 2)).toBe('5 seferden 2 tanesi gösteriliyor');
    expect(summaryText('bus', 5, 0)).toBe(NO_MATCH_TEXT);
    expect(NO_MATCH_TEXT).toBe('Bu filtrelerle sonuç yok.');
    expect(slotChipLabel('noon')).toBe('Öğle 12:00-17:59');
  });

  it('rows from offers: group price for several adults, bus company fallback', () => {
    const o = { airline: 'X', totalAmount: 100, groupTotal: 300, departureTime: 'd', arrivalTime: 'a', cabin: 'ECONOMY' } as FlightOffer;
    expect(flightRow(o, 3).price).toBe(300);
    expect(flightRow(o, 1).price).toBe(100);
    const t = { companyName: null, fromCity: 'Ankara', toCity: 'İzmir', price: 50, departureAt: 'd', arrivalAt: 'a' } as TripOffer;
    expect(busRow(t).company).toBe('Ankara → İzmir');
  });
});
