import type { CartItem } from '@/api';
import { hasUntimedLeg, tripCarTimes } from '@/features/plan/tripTimes';

const item = (id: string, vertical: CartItem['vertical'], when?: CartItem['when']): CartItem =>
  ({ id, vertical, label: id, amount: 1, currency: 'TRY', request: {}, ...(when ? { when } : {}) });

describe('car times for cart items added before D100 (no when)', () => {
  const stay = { checkIn: '2026-12-16', checkOut: '2026-12-18' };
  it('old flight/bus items count as untimed, so the defaults note shows', () => {
    const old = [item('a', 'FLIGHT'), item('b', 'BUS')];
    expect(tripCarTimes(old, stay)).toBeNull();
    expect(hasUntimedLeg(old)).toBe(true);
  });
  it('timed legs and other verticals do not trigger the note', () => {
    const timed = item('a', 'FLIGHT', { departAt: '2026-12-16T06:30', arriveAt: '2026-12-16T07:55', from: 'IST', to: 'AYT' });
    expect(hasUntimedLeg([timed, item('h', 'HOTEL')])).toBe(false);
    expect(hasUntimedLeg([])).toBe(false);
    expect(hasUntimedLeg([timed, item('b', 'BUS', { departAt: 'bad', arriveAt: null, from: 'x', to: 'y' })])).toBe(true);
  });
});
