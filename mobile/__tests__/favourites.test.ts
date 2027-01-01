import { applyFavourite, favouriteErrorText, favouriteLabel, setPendingFavourite, takePendingFavourite } from '@/features/favourites/api';

describe('applyFavourite', () => {
  test('adds newest first without duplicates', () => {
    expect(applyFavourite(['a', 'b'], 'c', true)).toEqual(['c', 'a', 'b']);
    expect(applyFavourite(['a', 'b'], 'b', true)).toEqual(['b', 'a']);
  });
  test('removes and is idempotent', () => {
    expect(applyFavourite(['a', 'b'], 'a', false)).toEqual(['b']);
    expect(applyFavourite(['b'], 'a', false)).toEqual(['b']);
  });
});

describe('favouriteErrorText', () => {
  test('limit, offline and generic', () => {
    expect(favouriteErrorText({ status: 422, code: 'FAVOURITES_LIMIT' }, true)).toBe('En fazla 200 favori otel ekleyebilirsiniz.');
    expect(favouriteErrorText({ status: 0 }, true)).toBe('Bağlantı yok. Favori değiştirilemedi.');
    expect(favouriteErrorText({ status: 500 }, true)).toBe('Favorilere eklenemedi.');
    expect(favouriteErrorText({ status: 500 }, false)).toBe('Favorilerden çıkarılamadı.');
  });
});

test('labels', () => {
  expect(favouriteLabel(false)).toBe('Favorilere ekle');
  expect(favouriteLabel(true)).toBe('Favorilerden çıkar');
  // i5: the hotel's name follows the verb
  expect(favouriteLabel(false, undefined, 'Gümüş Çınar')).toBe('Favorilere ekle: Gümüş Çınar');
});

test('pending favourite is taken once', () => {
  setPendingFavourite('h1');
  expect(takePendingFavourite()).toBe('h1');
  expect(takePendingFavourite()).toBeNull();
});
