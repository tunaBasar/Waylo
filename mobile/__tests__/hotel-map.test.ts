import {
  boundsRegion, googleMapsLink, isPinnable, mapsLink, missingLine, nightlyLine, nightlyOf, pinBounds, pinLabel, pinPoint, pinText, pinnable,
  previewLabel, zoomRegion,
} from '@/features/hotel/map';

// HOTEL-MAP-CONTRACT 6; same cases as frontend/test/hotel-map.test.mjs.
const norm = (s: string | null) => (s ?? '').replace(/\u00a0/g, ' ');

describe('hotel map helpers', () => {
  it('isPinnable needs finite numbers in range, not both 0', () => {
    expect(isPinnable({ latitude: 36.88, longitude: 30.7 })).toBe(true);
    expect(isPinnable({ latitude: 0, longitude: 30 })).toBe(true);
    expect(isPinnable({ latitude: 0, longitude: 0 })).toBe(false);
    expect(isPinnable({ latitude: null, longitude: 30 })).toBe(false);
    expect(isPinnable({ latitude: 36 })).toBe(false);
    expect(isPinnable({ latitude: Number.NaN, longitude: 30 })).toBe(false);
    expect(isPinnable({ latitude: 91, longitude: 30 })).toBe(false);
    expect(isPinnable({ latitude: 36, longitude: -181 })).toBe(false);
    expect(isPinnable({ latitude: -90, longitude: 180 })).toBe(true);
    expect(isPinnable(null)).toBe(false);
  });

  it('pinPoint and pinnable keep only pinnable hotels', () => {
    expect(pinPoint({ latitude: 1, longitude: 2 })).toEqual({ latitude: 1, longitude: 2 });
    expect(pinPoint({ latitude: 0, longitude: 0 })).toBeNull();
    const list = [{ id: 'a', latitude: 1, longitude: 2 }, { id: 'b', latitude: null, longitude: null }, { id: 'c', latitude: 3, longitude: 4 }];
    expect(pinnable(list).map((h) => h.id)).toEqual(['a', 'c']);
  });

  it('pinBounds boxes all points', () => {
    expect(pinBounds([])).toBeNull();
    expect(pinBounds([{ latitude: 36, longitude: 30 }, { latitude: 37, longitude: 29 }, { latitude: 36.5, longitude: 31 }]))
      .toEqual({ minLat: 36, maxLat: 37, minLon: 29, maxLon: 31 });
    const one = boundsRegion({ minLat: 36, maxLat: 36, minLon: 30, maxLon: 30 });
    expect(one.latitude).toBe(36);
    expect(one.latitudeDelta).toBeCloseTo(360 / 2 ** 15);
    expect(zoomRegion({ latitude: 1, longitude: 2 }).longitudeDelta).toBeCloseTo(360 / 2 ** 15);
  });

  it('pin text and label use the nightly price in whole liras', () => {
    const n = nightlyOf({ totalAmount: 6301, nights: 2, currency: 'TRY' });
    expect(n).toEqual({ amount: 3151, currency: 'TRY' });
    expect(nightlyOf({ totalAmount: 100, nights: 0, currency: 'TRY' })).toBeNull();
    expect(nightlyOf(null)).toBeNull();
    expect(norm(pinText(n))).toBe('₺3.151');
    expect(pinText(null)).toBeNull();
    expect(norm(pinLabel('Deniz Otel', n))).toBe('Deniz Otel, gecelik ₺3.151');
    expect(pinLabel('Deniz Otel', null)).toBe('Deniz Otel');
    expect(norm(nightlyLine({ amount: 1550, currency: 'TRY' }))).toBe("Gecelik ₺1.550'den");
  });

  it('mapsLink per platform', () => {
    const p = { latitude: 36.88, longitude: 30.7 };
    expect(mapsLink('ios', p, 'Deniz Otel')).toBe('https://maps.apple.com/?ll=36.88,30.7&q=Deniz%20Otel');
    expect(mapsLink('android', p, 'Deniz Otel')).toBe('geo:36.88,30.7?q=36.88,30.7(Deniz%20Otel)');
    expect(mapsLink('web', p, 'Deniz Otel')).toBe('https://www.google.com/maps/search/?api=1&query=36.88,30.7');
    expect(googleMapsLink(p)).toBe('https://www.google.com/maps/search/?api=1&query=36.88,30.7');
  });

  it('missingLine counts results without coordinates', () => {
    expect(missingLine(5, 3)).toBe('2 otelin konumu henüz eklenmedi; bu oteller listede.');
    expect(missingLine(3, 3)).toBeNull();
  });

  it('previewLabel names the address and city', () => {
    expect(previewLabel('Lara Cd. 5', 'Antalya')).toBe('Otelin konumu: Lara Cd. 5, Antalya. Haritada açın');
    expect(previewLabel('', 'Antalya')).toBe('Otelin konumu: Antalya. Haritada açın');
  });
});
