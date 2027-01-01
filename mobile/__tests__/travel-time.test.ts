import { arrivalDayOffset, durationText, orderTravelText, travelMinutes } from '@/features/travelTime';

describe('travel time', () => {
  it('flight of 85 minutes', () => {
    const m = travelMinutes('2026-12-08T08:45:00Z', '2026-12-08T10:10:00Z');
    expect(m).toBe(85);
    expect(durationText(m)).toBe('1 sa 25 dk');
  });
  it('overnight bus 6 h 30 min with +1', () => {
    const dep = '2026-12-08T22:30:00';
    const arr = '2026-12-09T05:00:00';
    expect(durationText(travelMinutes(dep, arr))).toBe('6 sa 30 dk');
    expect(arrivalDayOffset(dep, arr, false)).toBe(1);
  });
  it('45 minutes and exactly 1 hour', () => {
    expect(durationText(45)).toBe('45 dk');
    expect(durationText(60)).toBe('1 sa');
  });
  it('flight 23:30 -> 00:40 Istanbul is +1', () => {
    expect(arrivalDayOffset('2026-12-08T20:30:00Z', '2026-12-08T21:40:00Z')).toBe(1);
  });
  it('flight 00:00 -> 01:00 Istanbul is same day', () => {
    expect(arrivalDayOffset('2026-12-08T21:00:00Z', '2026-12-08T22:00:00Z')).toBe(0);
  });
  it('order travel text for an overnight bus', () => {
    expect(orderTravelText('2026-12-08T22:30:00', '2026-12-09T05:00:00', 'bus')).toBe('Varış 05:00 (ertesi gün) · 6 sa 30 dk');
  });
  it('order travel text for a direct flight', () => {
    expect(orderTravelText('2026-12-08T08:45:00Z', '2026-12-08T10:10:00Z', 'flight')).toBe('Varış 13:10 · 1 sa 25 dk · Aktarmasız');
  });
  it('order travel text for a flight landing after midnight', () => {
    expect(orderTravelText('2026-12-08T20:30:00Z', '2026-12-08T21:40:00Z', 'flight')).toBe('Varış 00:40 (ertesi gün) · 1 sa 10 dk · Aktarmasız');
  });
  it('order travel text is null without arrival or when arrival precedes departure', () => {
    expect(orderTravelText('2026-12-08T08:45:00Z', null, 'flight')).toBeNull();
    expect(orderTravelText('2026-12-08T10:10:00Z', '2026-12-08T08:45:00Z', 'flight')).toBeNull();
  });
});

// hog 01.01 (order #353e22f8): twin of frontend/test/travel-time.test.mjs
describe('orderFlightText', () => {
  it('domestic direct, abroad direct, one stop over midnight, old order without segments', () => {
    const { orderFlightText } = jest.requireActual('../src/features/travelTime');
    expect(orderFlightText({ departureAt: '2027-02-10T05:30:00Z', arrivalAt: '2027-02-10T06:45:00Z' }, 'Aktarmasız', true)).toBe('Varış 09:45 · 1 sa 15 dk · Aktarmasız');
    expect(orderFlightText({ departureAt: '2027-02-05T02:05:00Z', arrivalAt: '2027-02-05T05:54:00Z', departureLocal: '2027-02-05T03:05:00', arrivalLocal: '2027-02-05T08:54:00' }, 'Aktarmasız', false))
      .toBe('Varış 08:54 · 3 sa 49 dk · Aktarmasız');
    expect(orderFlightText({ departureAt: '2027-02-10T16:20:00Z', arrivalAt: '2027-02-11T09:10:00Z',
      segments: [{ departureLocal: '2027-02-10T19:20:00', arrivalLocal: '2027-02-10T21:40:00' }, { departureLocal: '2027-02-11T08:10:00', arrivalLocal: '2027-02-11T09:10:00' }] },
    '1 aktarma (BCN, 10 sa 30 dk)', false)).toBe('Varış 09:10 (ertesi gün) · 16 sa 50 dk · 1 aktarma (BCN, 10 sa 30 dk)');
    expect(orderFlightText({ departureAt: '2027-02-10T16:20:00Z', arrivalAt: '2027-02-11T09:10:00Z' }, 'Aktarmasız', false)).toBe('16 sa 50 dk · Aktarmasız');
    expect(orderFlightText({ departureAt: '2027-02-10T16:20:00Z', arrivalAt: '2027-02-11T09:10:00Z' }, '', false)).toBe('16 sa 50 dk');
  });
});
