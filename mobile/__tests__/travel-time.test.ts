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
