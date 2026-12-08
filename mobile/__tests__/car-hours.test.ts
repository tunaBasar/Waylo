import { clampDate, closedReasonText, hoursNote, hoursWindow, timeText } from '@/features/cars/hours';

const W = { open: '09:00', close: '18:00' };

describe('car branch hours', () => {
  it('builds the widest window and ignores unusable hours', () => {
    expect(hoursWindow([{ openTime: '08:00:00', closeTime: '17:00:00' }, { openTime: '09:30:00', closeTime: '22:00:00' }])).toEqual({ open: '08:00', close: '22:00' });
    expect(hoursWindow([])).toBeNull();
    expect(hoursWindow([{ openTime: 'x', closeTime: 'y' }])).toBeNull();
  });

  it('keeps times inside the window, closing time included', () => {
    expect(clampDate(new Date(2026, 11, 10, 9, 0), W).changed).toBe(false);
    expect(clampDate(new Date(2026, 11, 10, 18, 0), W).changed).toBe(false);
    expect(clampDate(new Date(2026, 11, 10, 12, 30), W).changed).toBe(false);
  });

  it('moves early and late times to the nearest valid slot on the same day', () => {
    const early = clampDate(new Date(2026, 11, 10, 7, 0), W);
    expect(early.changed).toBe(true);
    expect(timeText(early.date)).toBe('09:00');
    expect(early.date.getDate()).toBe(10);
    const late = clampDate(new Date(2026, 11, 10, 21, 30), W);
    expect(timeText(late.date)).toBe('18:00');
    expect(clampDate(new Date(2026, 11, 10, 6, 0), { open: '09:15', close: '17:45' }).date.getMinutes()).toBe(30);
    expect(clampDate(new Date(2026, 11, 10, 6, 0), null).changed).toBe(false);
  });

  it('uses the contract wording', () => {
    expect(hoursNote(W, '09:00')).toBe('Şube 09:00–18:00 arası açık, saat 09:00 olarak ayarlandı.');
    expect(closedReasonText(W)).toBe('Seçtiğiniz saat şube çalışma saatleri (09:00–18:00) dışında.');
  });
});
