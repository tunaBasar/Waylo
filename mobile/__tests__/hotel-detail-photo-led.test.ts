import type { AvailableOffer } from '../src/api';
import { cheapestNightly, factTiles, freeCancelLastDay, photoStrip, ratingChip, ratingWord, untilText } from '../src/features/hotel/detail';

const offer = (o: Partial<AvailableOffer>): AvailableOffer => ({
  roomTypeId: 'rt', roomTypeName: 'Oda', ratePlanId: 'rp', ratePlanName: 'Standart', mealPlan: 'BREAKFAST',
  cancellationPolicy: 'FREE_CANCELLATION', freeCancellationDaysBefore: 2, nights: 2, currency: 'TRY', totalAmount: 6300, ...o,
});
const now = new Date(2026, 11, 10, 12, 0);

describe('ratingChip', () => {
  it('is null without reviews', () => {
    expect(ratingChip(4.6, 0)).toBeNull();
    expect(ratingChip(null, 10)).toBeNull();
    expect(ratingChip(undefined, undefined)).toBeNull();
  });
  it('formats score, word and count', () => {
    expect(ratingChip(4.56, 642)).toEqual({ score: '4,6', word: 'Harika', count: '642 yorum', label: 'Puan 5 üzerinden 4,6, Harika, 642 yorum' });
  });
  it('has no praise word for a weak score', () => {
    expect(ratingWord(3.2)).toBeNull();
    expect(ratingChip(3.2, 3)?.label).toBe('Puan 5 üzerinden 3,2, 3 yorum');
    expect(ratingWord(4)).toBe('Çok iyi');
    expect(ratingWord(3.5)).toBe('İyi');
  });
});

describe('untilText', () => {
  it('uses the Turkish dative', () => {
    expect(untilText('2026-12-18')).toBe("18 Aralık'a kadar");
    expect(untilText('2027-09-03')).toBe("3 Eylül'e kadar");
    expect(untilText('2027-10-01')).toBe("1 Ekim'e kadar");
  });
});

describe('freeCancelLastDay', () => {
  it('is the day before checkIn - N days', () => {
    expect(freeCancelLastDay(offer({ freeCancellationDaysBefore: 2 }), '2026-12-20', now)).toBe('2026-12-17');
  });
  it('is null for non-refundable, missing rule or a passed deadline', () => {
    expect(freeCancelLastDay(offer({ cancellationPolicy: 'NON_REFUNDABLE' }), '2026-12-20', now)).toBeNull();
    expect(freeCancelLastDay(offer({ freeCancellationDaysBefore: null }), '2026-12-20', now)).toBeNull();
    expect(freeCancelLastDay(offer({}), undefined, now)).toBeNull();
    expect(freeCancelLastDay(offer({ freeCancellationDaysBefore: 2 }), '2026-12-12', now)).toBeNull();
  });
});

describe('factTiles', () => {
  it('shows meal plan of the cheapest rate and free cancellation date', () => {
    const t = factTiles([offer({ totalAmount: 9000, mealPlan: 'HALF_BOARD' }), offer({ totalAmount: 6300, mealPlan: 'BREAKFAST' })], '2026-12-20', null, now);
    expect(t.map((x) => x.key)).toEqual(['meal', 'cancel']);
    expect(t[0].title).toBe('Oda kahvaltı');
    expect(t[1]).toMatchObject({ title: 'Ücretsiz iptal', detail: "17 Aralık'a kadar" });
  });
  it('says only "seçeneği" when just a dearer rate is free to cancel', () => {
    const t = factTiles([offer({ totalAmount: 9000 }), offer({ totalAmount: 6300, cancellationPolicy: 'NON_REFUNDABLE' })], '2026-12-20', null, now);
    expect(t[1]).toEqual({ key: 'cancel', icon: 'shield-check-outline', title: 'Ücretsiz iptal seçeneği' });
  });
  it('leaves unknown facts out', () => {
    expect(factTiles([], '2026-12-20', null, now)).toEqual([]);
    expect(factTiles([offer({ cancellationPolicy: 'NON_REFUNDABLE' })], '2026-12-20', undefined, now).map((x) => x.key)).toEqual(['meal']);
  });
  it('adds the sea distance only when known', () => {
    expect(factTiles([offer({})], '2026-12-20', 200, now)[2]).toMatchObject({ key: 'sea', title: 'Denize 200 m' });
    expect(factTiles([], null, 1500, now)[0].title).toBe('Denize 1,5 km');
  });
});

describe('cheapestNightly', () => {
  it('is the lowest rounded nightly price', () => {
    expect(cheapestNightly([offer({ totalAmount: 7000, nights: 2 }), offer({ totalAmount: 3150, nights: 1 })])).toEqual({ amount: 3150, currency: 'TRY' });
    expect(cheapestNightly([])).toBeNull();
    expect(cheapestNightly([offer({ nights: 0 })])).toBeNull();
  });
});

describe('photoStrip', () => {
  it('skips the hero, shows three and counts the rest', () => {
    expect(photoStrip([1, 2, 3, 4, 5, 6])).toEqual({ shown: [2, 3, 4], more: 2 });
    expect(photoStrip([1, 2])).toEqual({ shown: [2], more: 0 });
    expect(photoStrip([1])).toEqual({ shown: [], more: 0 });
  });
});
