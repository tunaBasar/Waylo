import { NO_BUS_CITY_TEXT, NO_BUS_TEXT, noBusOnDate } from '@/features/plan/plan';

jest.mock('@/api', () => ({ api: { get: jest.fn() } }));

const day = (date: string, minPrice: number | null) => ({ date, minPrice });

describe('bus dead end (UX-FIXES 9)', () => {
  it('texts offer the other modes', () => {
    expect(NO_BUS_TEXT).toBe('Bu tarihte otobüs yok. Uçak ya da araç kiralama seçeneklerine bakın.');
    expect(NO_BUS_CITY_TEXT).toContain('Uçak ya da araç kiralama');
  });

  it('noBusOnDate is true only when the loaded strip has no priced trip on that date', () => {
    const days = [day('2026-12-10', 900), day('2026-12-11', null)];
    expect(noBusOnDate(days, '2026-12-10')).toBe(false);
    expect(noBusOnDate(days, '2026-12-11')).toBe(true);
    expect(noBusOnDate(days, '2026-12-20')).toBe(true);
  });

  it('noBusOnDate never claims "no bus" while the strip is unknown', () => {
    expect(noBusOnDate(null, '2026-12-10')).toBe(false);
    expect(noBusOnDate(undefined, '2026-12-10')).toBe(false);
    expect(noBusOnDate([], '2026-12-10')).toBe(false);
  });
});
