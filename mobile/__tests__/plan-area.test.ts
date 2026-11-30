import { airportFallbackNote, busFallbackNote, fallbackPlace } from '../src/features/plan/plan';

describe('fallbackPlace', () => {
  it('returns the province when it differs from the city', () => {
    expect(fallbackPlace('Göreme', 'Nevşehir')).toBe('Nevşehir');
  });
  it('is null without a province', () => {
    expect(fallbackPlace('Göreme', null)).toBeNull();
    expect(fallbackPlace('Göreme', undefined)).toBeNull();
    expect(fallbackPlace('Göreme', '  ')).toBeNull();
  });
  it('is null when the province equals the city (folded)', () => {
    expect(fallbackPlace('Izmir', 'İzmir')).toBeNull();
    expect(fallbackPlace('ankara', 'Ankara')).toBeNull();
  });
});

describe('fallback notes', () => {
  it('writes the Turkish notes', () => {
    expect(airportFallbackNote('Göreme', 'Nevşehir')).toBe('Göreme için Nevşehir havalimanları gösteriliyor.');
    expect(busFallbackNote('Göreme', 'Nevşehir')).toBe('Göreme için Nevşehir otogarları gösteriliyor.');
  });
});
