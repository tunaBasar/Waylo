import { fold, pickExact, debounce, distinctCities, resolvePlace } from '@/features/places/fold';
import { airportToSuggestion, busCitiesToSuggestions, flightPlaceToSuggestion, hotelCityToSuggestion } from '@/features/places/api';
import { translate } from '@/i18n/i18n';
import en from '@/locales/en.json';

jest.mock('@/api', () => ({ api: { get: jest.fn() } }));

describe('fold', () => {
  it('folds Turkish letters and case', () => {
    expect(fold('  İZMİR ')).toBe('izmir');
    expect(fold('Şanlıurfa')).toBe('sanliurfa');
    expect(fold('Ağrı Çüö')).toBe('agri cuo');
    expect(fold('ISPARTA')).toBe('isparta');
  });
});

describe('pickExact', () => {
  const list = [
    { key: 'ESB', title: 'Ankara Esenboğa (ESB)', value: 'ESB' },
    { key: 'ank', title: 'Ankara', value: 'Ankara' },
  ];
  it('matches folded title or value', () => {
    expect(pickExact('esb', list)?.key).toBe('ESB');
    expect(pickExact('ANKARA', list)?.key).toBe('ank');
    expect(pickExact('ankara esenboga (esb)', list)?.key).toBe('ESB');
  });
  it('returns null for partial or empty text', () => {
    expect(pickExact('An', list)).toBeNull();
    expect(pickExact('  ', list)).toBeNull();
  });
});

describe('debounce', () => {
  it('fires once with the last args', () => {
    jest.useFakeTimers();
    const fn = jest.fn();
    const d = debounce(fn, 250);
    d('a'); d('b');
    jest.advanceTimersByTime(249);
    expect(fn).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('b');
    d('c'); d.cancel();
    jest.advanceTimersByTime(500);
    expect(fn).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });
});

describe('suggestion mapping', () => {
  it('maps airports, cities and bus terminals', () => {
    expect(airportToSuggestion({ iataCode: 'ESB', name: 'Ankara Esenboğa', city: 'Ankara' }))
      .toEqual({ key: 'ESB', title: 'Ankara Esenboğa (ESB)', subtitle: 'Ankara', value: 'ESB' });
    expect(hotelCityToSuggestion({ city: 'Antalya', hotelCount: 12 })).toEqual({ key: 'Antalya', title: 'Antalya', subtitle: '12 otel', value: 'Antalya' });
    const t = [{ city: 'Ankara' }, { city: 'ANKARA' }, { city: 'İzmir' }];
    expect(distinctCities(t)).toEqual([{ city: 'Ankara', count: 2 }, { city: 'İzmir', count: 1 }]);
    expect(busCitiesToSuggestions(t)[0]).toEqual({ key: 'Ankara', title: 'Ankara', subtitle: '2 terminal', value: 'Ankara' });
  });

  it('counts in English with the English translator (sweep 01.01.2027: "6 otel" in the English app)', () => {
    const tEn = (text: string, values?: Readonly<Record<string, string | number>>) => translate(en, 'en', text, values);
    expect(hotelCityToSuggestion({ city: 'Bodrum', hotelCount: 6 }, tEn).subtitle).toBe('6 hotels');
    expect(hotelCityToSuggestion({ city: 'Kaş', hotelCount: 1, label: 'Kaş (Antalya)' }, tEn).subtitle).toBe('1 hotel');
    expect(busCitiesToSuggestions([{ city: 'Ankara' }, { city: 'Ankara' }], tEn)[0].subtitle).toBe('2 terminals');
    expect(busCitiesToSuggestions([{ city: 'Ankara' }], tEn)[0].subtitle).toBe('1 terminal');
    expect(flightPlaceToSuggestion({ iataCode: 'IST', name: 'İstanbul', type: 'city' }, tEn).title).not.toMatch(/tüm havalimanları/);
  });
});

describe('resolvePlace', () => {
  const ank = { key: 'a', title: 'Ankara', value: 'Ankara' };
  it('keeps a still-matching selection without fetching', async () => {
    const f = jest.fn();
    expect(await resolvePlace('ankara', ank, f)).toBe(ank);
    expect(f).not.toHaveBeenCalled();
  });
  it('accepts an exact typed match and rejects others or failures', async () => {
    expect(await resolvePlace('ANKARA', null, async () => [ank])).toBe(ank);
    expect(await resolvePlace('An', null, async () => [ank])).toBeNull();
    expect(await resolvePlace('Ankara', null, async () => { throw new Error('x'); })).toBeNull();
    expect(await resolvePlace(' ', null, async () => [ank])).toBeNull();
  });
});
