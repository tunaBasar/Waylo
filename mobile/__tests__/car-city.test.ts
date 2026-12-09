import {
  activeCarFilterCount, applyCarFilters, carCompanyCounts, carSpecLine, categoryOptions, cityEmptyText, companyBranchLine,
  DEFAULT_CAR_FILTERS, fuelOptions, sortCars, transmissionOptions, type CarRow,
} from '@/features/cars/filters';
import { branchCitySuggestions, branchesOfCity, resolveBranchCity } from '@/features/cars/city';
import { NO_MATCH_TEXT, summaryText } from '@/features/results/filters';
import { buildCarsReturn, carsReturnSignature, parseCarsReturn } from '@/features/returnState';
import { addRecent, chipLabel, chipText, parseRecent, type CarRecent } from '@/features/recent/helpers';

const o = (p: Partial<CarRow> & { id?: string }): CarRow & { id?: string } => ({
  totalAmount: 1000, depositAmount: 500, category: 'ECONOMY', transmission: 'MANUAL', fuelType: 'PETROL', companyName: 'Pusula', branchName: 'Merkez', ...p,
});

describe('car filters (section 26)', () => {
  it('sorts by total, ties by company then branch', () => {
    const list = [
      o({ id: 'c', totalAmount: 900, companyName: 'Yol', branchName: 'A' }),
      o({ id: 'b', totalAmount: 900, companyName: 'Pusula', branchName: 'Liman' }),
      o({ id: 'a', totalAmount: 900, companyName: 'Pusula', branchName: 'Havalimanı' }),
      o({ id: 'd', totalAmount: 500, companyName: 'Zirve' }),
    ];
    expect(sortCars(list, 'price').map((x) => x.id)).toEqual(['d', 'a', 'b', 'c']);
  });

  it('sorts by deposit, ties by total', () => {
    const list = [o({ id: 'a', depositAmount: 800, totalAmount: 100 }), o({ id: 'b', depositAmount: 300, totalAmount: 900 }), o({ id: 'c', depositAmount: 300, totalAmount: 400 })];
    expect(sortCars(list, 'deposit').map((x) => x.id)).toEqual(['c', 'b', 'a']);
  });

  it('counts companies and hides the filter for one company', () => {
    expect(carCompanyCounts([o({}), o({}), o({ companyName: 'Anadolu' })])).toEqual([{ name: 'Anadolu', count: 1 }, { name: 'Pusula', count: 2 }]);
    expect(carCompanyCounts([o({}), o({})])).toEqual([]);
    expect(carCompanyCounts([o({ companyName: undefined })])).toEqual([]);
  });

  it('offers only present values in label order', () => {
    const list = [o({ fuelType: 'ELECTRIC', category: 'SUV', transmission: 'AUTOMATIC' }), o({ fuelType: 'DIESEL', category: 'ECONOMY' }), o({ fuelType: 'DIESEL' })];
    expect(fuelOptions(list)).toEqual(['DIESEL', 'ELECTRIC']);
    expect(categoryOptions(list)).toEqual(['ECONOMY', 'SUV']);
    expect(transmissionOptions(list)).toEqual(['AUTOMATIC', 'MANUAL']);
  });

  it('combines filters', () => {
    const list = [o({ id: 'a', companyName: 'Yol', transmission: 'AUTOMATIC' }), o({ id: 'b', transmission: 'AUTOMATIC', fuelType: 'HYBRID' }), o({ id: 'c' })];
    const f = { ...DEFAULT_CAR_FILTERS, companies: ['Pusula'], transmissions: ['AUTOMATIC'] };
    expect(applyCarFilters(list, f).map((x) => x.id)).toEqual(['b']);
    expect(applyCarFilters(list, { ...f, fuels: ['LPG'] })).toEqual([]);
    expect(activeCarFilterCount({ ...f, categories: ['SUV'] })).toBe(3);
    expect(applyCarFilters(list, DEFAULT_CAR_FILTERS)).toHaveLength(3);
  });

  it('texts', () => {
    expect(summaryText('car', 16, 5)).toBe('16 araçtan 5 tanesi gösteriliyor');
    expect(summaryText('car', 16, 0)).toBe(NO_MATCH_TEXT);
    expect(summaryText('flight', 7, 3)).toBe('7 uçuştan 3 tanesi gösteriliyor');
    expect(carSpecLine({ category: 'LUXURY', transmission: 'AUTOMATIC', fuelType: 'HYBRID', seatCount: 5 })).toBe('Lüks · Otomatik · Hibrit · 5 koltuk');
    expect(carSpecLine({ category: 'X', transmission: 'MANUAL', fuelType: 'LPG', seatCount: 2 })).toBe('X · Manuel · LPG · 2 koltuk');
    expect(companyBranchLine({ companyName: 'Pusula Araç Kiralama', branchName: 'İstanbul Havalimanı (IST)' })).toBe('Pusula Araç Kiralama · İstanbul Havalimanı (IST)');
    expect(companyBranchLine({})).toBeNull();
    expect(cityEmptyText('Antalya')).toBe('Bu tarihlerde Antalya için müsait araç yok. Bir şube seçerseniz nedenlerini görürsünüz.');
  });
});

describe('branch cities', () => {
  const branches = [
    { id: '1', city: 'İstanbul' }, { id: '2', city: 'istanbul' }, { id: '3', city: 'Antalya' }, { id: '4', city: 'İzmir' },
  ];
  it('suggests distinct cities, prefix first', () => {
    const s = branchCitySuggestions(branches, 'ist');
    expect(s.map((x) => x.title)).toEqual(['İstanbul']);
    expect(s[0].subtitle).toBe('2 şube');
    expect(branchCitySuggestions(branches, 'a').map((x) => x.title)[0]).toBe('Antalya');
    expect(branchCitySuggestions(branches, ' ')).toEqual([]);
  });
  it('resolves typed text and lists the city branches', () => {
    expect(resolveBranchCity(branches, 'ISTANBUL')).toBe('İstanbul');
    expect(resolveBranchCity(branches, 'Ist')).toBeNull();
    expect(branchesOfCity(branches, 'İstanbul').map((b) => b.id)).toEqual(['1', '2']);
    expect(branchesOfCity(branches, '')).toEqual([]);
  });
});

describe('cars return state with city mode', () => {
  const now = new Date(2026, 10, 30, 9, 0);
  const q = (url: string) => Object.fromEntries(new URLSearchParams(url.split('?')[1]));
  it('round trips city mode', () => {
    const url = buildCarsReturn({ pickupBranchId: null, returnBranchId: null, city: 'İstanbul', pickupAt: new Date(2026, 11, 1, 10, 0), returnAt: new Date(2026, 11, 3, 10, 0), driverAge: 30 });
    expect(url.startsWith('/cars?city=')).toBe(true);
    expect(parseCarsReturn(q(url), now)).toEqual({ pickupBranchId: null, returnBranchId: null, city: 'İstanbul', pickupAt: new Date(2026, 11, 1, 10, 0), returnAt: new Date(2026, 11, 3, 10, 0), driverAge: 30 });
    expect(carsReturnSignature(q(url), now)).toContain('city=İstanbul');
  });
  it('keeps branch mode and old links', () => {
    const url = buildCarsReturn({ pickupBranchId: 'b-1', returnBranchId: 'b-2', city: 'Antalya', pickupAt: new Date(2026, 11, 1, 10, 0), returnAt: new Date(2026, 11, 2, 10, 0), driverAge: 27 });
    expect(parseCarsReturn(q(url), now)).toMatchObject({ pickupBranchId: 'b-1', returnBranchId: 'b-2', city: 'Antalya' });
    expect(parseCarsReturn({ pickup: 'b1' }, now)).toEqual({ pickupBranchId: 'b1', returnBranchId: 'b1' });
    expect(parseCarsReturn({}, now)).toBeNull();
    expect(parseCarsReturn({ city: 'x'.repeat(81) }, now)).toBeNull();
  });
});

describe('car recent searches with city mode', () => {
  const branch: CarRecent = { pickupBranchId: 'b1', returnBranchId: 'b1', pickupLabel: 'Antalya Havalimanı', returnLabel: 'Antalya Havalimanı', pickupAt: '2026-12-06T10:00:00', returnAt: '2026-12-08T10:00:00' };
  const city = (c: string): CarRecent => ({ city: c, pickupBranchId: '', returnBranchId: '', pickupLabel: c, returnLabel: c, pickupAt: '2026-12-06T10:00:00', returnAt: '2026-12-08T10:00:00' });
  it('reads old entries and city entries, drops city-less entries without ids', () => {
    const raw = JSON.stringify({ car: [branch, city('İzmir'), { ...city('x'), city: undefined }] });
    expect(parseRecent(raw).car).toEqual([branch, city('İzmir')]);
  });
  it('keeps two cities apart and shows the city chip', () => {
    expect(addRecent('car', [city('İzmir')], city('Antalya'))).toHaveLength(2);
    expect(addRecent('car', [city('İzmir')], city('İzmir'))).toHaveLength(1);
    expect(chipText('car', city('İzmir'))).toBe('İzmir · Tüm şubeler · 6 Ara 10:00');
    expect(chipLabel('car', city('İzmir'))).toContain('Son arama: İzmir, tüm şubeler');
    expect(chipText('car', branch)).toBe('Antalya Havalimanı · 6 Ara 10:00');
  });
});
