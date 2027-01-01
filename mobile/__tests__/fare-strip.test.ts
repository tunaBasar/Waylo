import { cheapestDates, fareChips, stripPrice, stripStart, type FareDay } from '@/features/flights/fareStrip';

const day = (date: string, minPrice: number | null): FareDay => ({ date, minPrice, currency: minPrice === null ? null : 'TRY', flights: minPrice === null ? 0 : 2 });

test('strip starts 3 days before the selected date but never before today', () => {
  expect(stripStart('2026-12-10', '2026-11-29')).toBe('2026-12-07');
  expect(stripStart('2026-12-01', '2026-11-29')).toBe('2026-11-29');
  expect(stripStart('2026-11-29', '2026-11-29')).toBe('2026-11-29');
  expect(stripStart('2027-01-02', '2026-11-29')).toBe('2026-12-30');
  expect(stripStart('bad', '2026-11-29')).toBeNull();
});

test('price formatting is compact with dot thousands', () => {
  expect(stripPrice(1250)).toBe('1.250');
  expect(stripPrice(999.2)).toBe('1.000');
  expect(stripPrice(450.01)).toBe('451');
  expect(stripPrice(450)).toBe('450');
  expect(stripPrice(1234567)).toBe('1.234.567');
});

test('cheapest mark needs two priced days and a unique minimum', () => {
  expect(cheapestDates([day('2026-12-01', 900), day('2026-12-02', null)]).size).toBe(0);
  expect([...cheapestDates([day('2026-12-01', 900), day('2026-12-02', 700), day('2026-12-03', 700), day('2026-12-04', null)])]).toEqual([]);
  expect([...cheapestDates([day('2026-12-01', 900), day('2026-12-02', 700), day('2026-12-03', 800), day('2026-12-04', null)])]).toEqual(['2026-12-02']);
});

test('chips: texts, labels, selected and sold out day', () => {
  const chips = fareChips([day('2026-12-01', 1250), day('2026-12-02', null), day('2026-12-03', 1000)], '2026-12-01');
  expect(chips[0]).toMatchObject({ title: 'Sal 01.12', priceText: '1.250 TL', label: 'Salı 1 Aralık, en düşük 1.250 TL', selected: true, cheapest: false });
  expect(chips[1]).toMatchObject({ title: 'Çar 02.12', priceText: 'Fiyat için seçin', label: 'Çarşamba 2 Aralık, fiyat için seçin', hasPrice: false, selected: false });
  expect(chips[2]).toMatchObject({ title: 'Per 03.12', cheapest: true });
});

test('non TRY currency keeps its code; malformed entries are skipped', () => {
  const chips = fareChips([{ date: 'x', minPrice: 1, currency: 'EUR', flights: 1 }, { date: '2026-12-06', minPrice: 80, currency: 'EUR', flights: 1 }], '2026-12-06');
  expect(chips).toHaveLength(1);
  expect(chips[0].priceText).toBe('80 EUR');
  expect(chips[0].title).toBe('Paz 06.12');
});

test('bus chips use the custom empty word', () => {
  const chips = fareChips([{ date: '2026-12-01', minPrice: 450, currency: 'TRY', trips: 4 }, { date: '2026-12-02', minPrice: null, currency: null, trips: 0 }], '2026-12-01', 'Sefer yok');
  expect(chips[0].label).toBe('Salı 1 Aralık, en düşük 450 TL');
  expect(chips[1]).toMatchObject({ priceText: 'Sefer yok', label: 'Çarşamba 2 Aralık, sefer yok', hasPrice: false });
});
