import { isoDate, istanbulToday, validateStayDates } from '@/features/dates';
import { planWindow, shiftDate } from '@/features/plan/plan';

// Device 5 h ahead of Istanbul (UTC+8): 22:30 in Istanbul is 03:30 on the device, already the next day.
const deviceAhead = new Date('2026-11-30T19:30:00Z'); // 22:30 Istanbul, 01 Dec 00:30 at UTC+8 device
// Device 8 h behind Istanbul (UTC-5): 01:00 in Istanbul is still 17:00 the previous day on the device.
const deviceBehind = new Date('2026-11-29T22:00:00Z'); // 01:00 Istanbul on 30 Nov

describe('istanbulToday', () => {
  test('is local midnight of the Istanbul day, device ahead', () => {
    const d = istanbulToday(deviceAhead);
    expect(isoDate(d)).toBe('2026-11-30');
    expect([d.getHours(), d.getMinutes(), d.getSeconds()]).toEqual([0, 0, 0]);
  });
  test('is local midnight of the Istanbul day, device behind', () => {
    const d = istanbulToday(deviceBehind);
    expect(isoDate(d)).toBe('2026-11-30');
    expect([d.getHours(), d.getMinutes()]).toEqual([0, 0]);
  });
});

describe('validateStayDates with the Istanbul day', () => {
  test('device ahead: Istanbul today is accepted, yesterday is not', () => {
    const t = istanbulToday(deviceAhead);
    expect(validateStayDates('2026-11-30', '2026-12-01', t)).toBeNull();
    expect(validateStayDates('2026-11-29', '2026-12-01', t)).not.toBeNull();
  });
  test('device behind: Istanbul today is accepted, yesterday is not', () => {
    const t = istanbulToday(deviceBehind);
    expect(validateStayDates('2026-11-30', '2026-12-01', t)).toBeNull();
    expect(validateStayDates('2026-11-29', '2026-12-01', t)).not.toBeNull();
  });
});

describe('planWindow and shiftDate with the Istanbul day', () => {
  test('planWindow starts on the Istanbul day for both devices', () => {
    expect(planWindow('NOW', deviceAhead).from).toBe('2026-11-30');
    expect(planWindow('NOW', deviceBehind).from).toBe('2026-11-30');
    expect(planWindow('MONTH1', deviceBehind).from).toBe('2026-12-30');
  });
  test('shiftDate never goes before the Istanbul day', () => {
    expect(shiftDate('2026-12-01', -1, deviceAhead)).toBe('2026-11-30');
    expect(shiftDate('2026-11-30', -1, deviceAhead)).toBeNull();
    expect(shiftDate('2026-11-30', -1, deviceBehind)).toBeNull();
  });
});
