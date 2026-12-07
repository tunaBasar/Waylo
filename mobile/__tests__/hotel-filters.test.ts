import {
  activeHotelFilterCount, applyHotelFilters, DEFAULT_HOTEL_FILTERS, hotelFilterCounts, hotelSortLabel, sortHotels, starChipLabel, type HotelRow,
} from '@/features/hotels/filters';
import { NO_MATCH_TEXT, summaryText } from '@/features/results/filters';

const h = (name: string, starRating: number, total: number | null, score: number | null, reviews: number, mealPlan: string | null = null, policy: string | null = null): HotelRow => ({
  name, starRating, averageScore: score, reviewCount: reviews,
  cheapestOffer: total === null ? null : { totalAmount: total, mealPlan, cancellationPolicy: policy },
});

const list = [
  h('Çınar', 4, 3000, 4.5, 10, 'BREAKFAST', 'FREE_CANCELLATION'),
  h('Ada', 5, 5000, 4.8, 3, 'ROOM_ONLY', 'NON_REFUNDABLE'),
  h('Bahar', 3, null, null, 0),
  h('Deniz', 4, 2000, 3.9, 50, 'ALL_INCLUSIVE', null),
  h('Ege', 3, 3000, 4.5, 20),
];
const names = (xs: HotelRow[]) => xs.map((x) => x.name);

describe('hotel filters (section 28)', () => {
  it('sorts by stay total, hotels without a price last, ties by name in Turkish order', () => {
    expect(names(sortHotels(list, 'price'))).toEqual(['Deniz', 'Çınar', 'Ege', 'Ada', 'Bahar']);
  });

  it('sorts by score descending, then review count, hotels without reviews last', () => {
    expect(names(sortHotels(list, 'rating'))).toEqual(['Ada', 'Ege', 'Çınar', 'Deniz', 'Bahar']);
  });

  it('sorts by stars descending, then price', () => {
    expect(names(sortHotels(list, 'stars'))).toEqual(['Ada', 'Deniz', 'Çınar', 'Ege', 'Bahar']);
  });

  it('does not mutate the input', () => {
    const copy = [...list];
    sortHotels(list, 'rating');
    expect(list).toEqual(copy);
  });

  it('counts the chips and hides the ones with no match', () => {
    const c = hotelFilterCounts(list);
    expect(c.stars).toEqual([{ star: 3, count: 2 }, { star: 4, count: 2 }, { star: 5, count: 1 }]);
    expect(c.score4).toBe(3);
    expect(c.freeCancel).toBe(1);
    expect(c.breakfast).toBe(2);
    expect(hotelFilterCounts([h('X', 4, 100, null, 0)])).toEqual({ stars: [{ star: 4, count: 1 }], score4: 0, freeCancel: 0, breakfast: 0 });
  });

  it('combines filters', () => {
    expect(names(applyHotelFilters(list, { ...DEFAULT_HOTEL_FILTERS, stars: [4] }))).toEqual(['Deniz', 'Çınar']);
    expect(names(applyHotelFilters(list, { ...DEFAULT_HOTEL_FILTERS, stars: [3, 4], score4: true }))).toEqual(['Çınar', 'Ege']);
    expect(names(applyHotelFilters(list, { ...DEFAULT_HOTEL_FILTERS, breakfast: true }))).toEqual(['Deniz', 'Çınar']);
    expect(names(applyHotelFilters(list, { ...DEFAULT_HOTEL_FILTERS, freeCancel: true, breakfast: true }))).toEqual(['Çınar']);
    expect(applyHotelFilters(list, { ...DEFAULT_HOTEL_FILTERS, stars: [5], freeCancel: true })).toEqual([]);
  });

  it('counts active filters and labels', () => {
    expect(activeHotelFilterCount(DEFAULT_HOTEL_FILTERS)).toBe(0);
    expect(activeHotelFilterCount({ sort: 'stars', stars: [3, 5], score4: true, freeCancel: false, breakfast: true })).toBe(4);
    expect(hotelSortLabel('rating')).toBe('En yüksek puan');
    expect(starChipLabel(4, 3)).toBe('4 yıldız (3)');
  });

  it('builds the hotel summary without changing the other kinds', () => {
    expect(summaryText('hotel', 9, 3)).toBe('9 otelden 3 tanesi gösteriliyor');
    expect(summaryText('hotel', 9, 0)).toBe(NO_MATCH_TEXT);
    expect(summaryText('flight', 7, 3)).toBe('7 uçuştan 3 tanesi gösteriliyor');
    expect(summaryText('bus', 5, 2)).toBe('5 seferden 2 tanesi gösteriliyor');
    expect(summaryText('car', 16, 5)).toBe('16 araçtan 5 tanesi gösteriliyor');
  });
});
