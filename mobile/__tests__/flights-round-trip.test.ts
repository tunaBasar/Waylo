import type { CartItem } from '@/api';
import { money } from '@/features/format';
import { bothInCartText, clampReturn, legTitle, returnDateError } from '@/features/flights/roundTrip';
import { addRecent, chipLabel, chipText, parseRecent, type FlightRecent } from '@/features/recent/helpers';

const TODAY = '2026-12-03';

test('return date: required, not in the past, not before the departure, same day allowed', () => {
  expect(returnDateError('2026-12-08', null, TODAY)).toBe('Dönüş tarihini seçin.');
  expect(returnDateError('2026-12-08', '', TODAY)).toBe('Dönüş tarihini seçin.');
  expect(returnDateError('2026-12-08', '2026-12-07', TODAY)).toBe('Dönüş tarihi gidiş tarihinden önce olamaz.');
  expect(returnDateError('2026-12-01', '2026-12-02', TODAY)).toBe('Geçmiş bir tarih seçilemez.');
  expect(returnDateError('2026-12-08', '2026-12-08', TODAY)).toBeNull();
  expect(returnDateError('2026-12-08', '2026-12-12', TODAY)).toBeNull();
});

test('a later departure pulls the return date along', () => {
  expect(clampReturn('2026-12-10', '2026-12-08')).toBe('2026-12-10');
  expect(clampReturn('2026-12-08', '2026-12-12')).toBe('2026-12-12');
});

test('leg titles', () => {
  expect(legTitle('out', 'IST', 'AYT', '2026-12-08')).toBe('Gidiş: IST → AYT, 8 Aralık');
  expect(legTitle('back', 'AYT', 'IST', '2026-12-12')).toBe('Dönüş: AYT → IST, 12 Aralık');
});

const offer = (id: string, no: string, departureTime: string) => ({ offerId: id, flightNumber: no, departureTime, cabin: 'ECONOMY' });
const cartItem = (id: string, offerId: string, amount: number, currency = 'TRY'): CartItem => ({ id, vertical: 'FLIGHT', label: 'x', amount, currency, request: { offerId } });

test('both legs in the cart give the summary with the sum, one leg or none give nothing', () => {
  const out = [offer('o1', 'TK1', '2026-12-08T08:00:00Z')];
  const back = [offer('o2', 'TK2', '2026-12-12T08:00:00Z')];
  const items = [cartItem('a', 'o1', 1700), cartItem('b', 'o2', 1700)];
  const text = bothInCartText(items, out, back);
  expect(text).toContain('Gidiş ve dönüş sepette:');
  expect(text).toBe(`Gidiş ve dönüş sepette: ${money(3400, 'TRY')}`);
  expect(bothInCartText([items[0]], out, back)).toBeNull();
  expect(bothInCartText([], out, back)).toBeNull();
  expect(bothInCartText([cartItem('a', 'o1', 10, 'TRY'), cartItem('b', 'o2', 10, 'EUR')], out, back)).toBeNull();
});

const base: FlightRecent = { from: 'IST', to: 'AYT', fromLabel: 'İstanbul', toLabel: 'Antalya', date: '2026-12-08' };

test('recent searches keep the return date and treat old entries as one-way', () => {
  const round: FlightRecent = { ...base, adults: 2, returnDate: '2026-12-12' };
  const stored = JSON.stringify({ flight: [round, base] });
  const parsed = parseRecent(stored).flight;
  expect(parsed[0].returnDate).toBe('2026-12-12');
  expect(parsed[1].returnDate).toBeUndefined();
  // a return before the departure is dropped on load
  expect(parseRecent(JSON.stringify({ flight: [{ ...base, returnDate: '2026-12-01' }] })).flight[0].returnDate).toBeUndefined();
  // one-way and round trip of the same route are different searches
  expect(addRecent('flight', [base], { ...base, returnDate: '2026-12-12' })).toHaveLength(2);
  expect(addRecent('flight', [round], { ...round })).toHaveLength(1);
});

test('chips name the return day', () => {
  expect(chipText('flight', base)).toBe('IST → AYT · 8 Ara');
  expect(chipText('flight', { ...base, returnDate: '2026-12-12' })).toBe('IST ⇄ AYT · 8 Ara-12 Ara');
  expect(chipLabel('flight', { ...base, returnDate: '2026-12-12' })).toContain('12 Aralık dönüş');
});
