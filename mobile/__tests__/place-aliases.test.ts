import { api } from '@/api';
import { aliasSuggestions, withAliases } from '@/features/places/placeAliases';
import type { Suggestion } from '@/features/places/fold';

jest.mock('@/api', () => ({ api: { get: jest.fn() } }));

const city = (c: string): Suggestion => ({ key: c, title: c, value: c });

test('a region row per city, the city itself is not repeated', () => {
  expect(aliasSuggestions([{ alias: 'Kapadokya', cities: ['Nevşehir', 'Kayseri'], airports: [] }, { alias: 'Kayseri', cities: ['Kayseri'], airports: [] }])
    .map((s) => s.title)).toEqual(['Kapadokya (Nevşehir)', 'Kapadokya (Kayseri)']);
});

test('alias cities stay only when the bus list knows them, first and once', async () => {
  (api.get as jest.Mock).mockResolvedValue([{ alias: 'Kapadokya', cities: ['Nevşehir', 'Köln'], airports: [] }]);
  const bus = async (q: string) => (q === 'Nevşehir' ? [city('Nevşehir')] : q === 'Kapadokya' ? [city('Nevşehir')] : []);
  const rows = await withAliases(bus)('Kapadokya');
  expect(rows.map((r) => r.title)).toEqual(['Kapadokya (Nevşehir)']);
});
