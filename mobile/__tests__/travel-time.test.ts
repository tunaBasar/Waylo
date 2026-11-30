import { arrivalDayOffset, durationText, travelMinutes } from '@/features/travelTime';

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
});
