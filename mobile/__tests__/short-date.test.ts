import { dayMonthText, dayMonthYearText, weekdayDayMonthText } from '@/features/shortDate';
import { fareChips } from '@/features/flights/fareStrip';

// I18N-GLOSSARY dates, twin of frontend/test/short-date.test.mjs.
describe('short dates', () => {
  it('Turkish stays as before', () => {
    expect(dayMonthText('2027-01-17')).toBe('17.01');
    expect(dayMonthYearText('2027-01-17')).toBe('17.01.2027');
    expect(weekdayDayMonthText('2027-01-17')).toBe('Paz 17.01');
  });
  it('English follows en-GB', () => {
    expect(dayMonthText('2027-01-17', 'en-GB')).toBe('17 Jan');
    expect(dayMonthYearText('2027-01-17', 'en-GB')).toBe('17/01/2027');
    expect(weekdayDayMonthText('2027-01-17', 'en-GB')).toBe('Sun 17 Jan');
  });
  it('fare strip chips', () => {
    const day = [{ date: '2027-01-17', minPrice: 1699, currency: 'TRY' }];
    expect(fareChips(day, '2027-01-17')[0].title).toBe('Paz 17.01');
    expect(fareChips(day, '2027-01-17', undefined, 0, (s) => s, 'en-GB')[0].title).toBe('Sun 17 Jan');
  });
});
