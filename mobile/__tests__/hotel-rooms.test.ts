import type { AvailableOffer } from '../src/api';
import { capacityText, groupRooms, nightlyAmount, roomCancelLine, roomMealText } from '../src/features/hotels/rooms';

const offer = (p: Partial<AvailableOffer>): AvailableOffer => ({
  roomTypeId: 'sea', roomTypeName: 'Deniz manzaralı oda', ratePlanId: 'r', ratePlanName: 'x', mealPlan: 'HALF_BOARD',
  cancellationPolicy: 'FREE_CANCELLATION', freeCancellationDaysBefore: 5, nights: 2, currency: 'TRY', totalAmount: 10000, ...p,
});

describe('room groups (APP-HOME-CONTRACT 2.2)', () => {
  it('groups rate plans by room type, plans and cards cheapest first', () => {
    const g = groupRooms([
      offer({ ratePlanId: 'flex', totalAmount: 12000 }), offer({ ratePlanId: 'nonref', totalAmount: 10000, cancellationPolicy: 'NON_REFUNDABLE' }),
      offer({ roomTypeId: 'std', ratePlanId: 's', totalAmount: 8000 }),
    ]);
    expect(g.map((x) => x[0].roomTypeId)).toEqual(['std', 'sea']);
    expect(g[1].map((o) => o.ratePlanId)).toEqual(['nonref', 'flex']);
  });
  it('names meal plans in Turkish', () => {
    expect(['ROOM_ONLY', 'BREAKFAST', 'HALF_BOARD', 'FULL_BOARD', 'ALL_INCLUSIVE'].map((m) => roomMealText(m)))
      .toEqual(['Sadece oda', 'Oda kahvaltı', 'Yarım pansiyon', 'Tam pansiyon', 'Her şey dahil']);
  });
  it('writes the cancellation line', () => {
    const now = new Date('2026-12-01T10:00:00');
    expect(roomCancelLine(offer({}), '2026-12-19', now)).toEqual({ free: true, text: '5 gün öncesine kadar ücretsiz iptal' });
    expect(roomCancelLine(offer({ cancellationPolicy: 'NON_REFUNDABLE' }), '2026-12-19', now)).toEqual({ free: false, text: 'İade edilmez' });
    expect(roomCancelLine(offer({}), '2026-12-03', now)).toEqual({ free: false, text: 'İade edilmez' });
  });
  it('writes capacity and nightly price', () => {
    expect(capacityText({ maxAdults: 2, maxChildren: 1 })).toBe('En fazla 2 yetişkin, 1 çocuk (bebek dahil)');
    expect(capacityText({ maxAdults: 2, maxChildren: 0 })).toBe('En fazla 2 yetişkin');
    expect(capacityText({})).toBeNull();
    expect(nightlyAmount(offer({}))).toBe(5000);
  });
});
