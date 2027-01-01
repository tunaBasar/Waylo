import { readFileSync } from 'fs';
import { join } from 'path';
import {
  adminActions, checkoutPackageField, foldCity, includedLines, partnerActions, startBounds, validateRequest,
  type CuratedPackage, type CuratedPackageRequest,
} from '@/features/packages/curatedPackages';
import {
  clampAdults, cityNightsText, firstStart, isPackageUnavailable, packageRoomsFirst, presetOriginAirport, skipCar, skipTransport, stayCheck, stayFromText, tagFollowsHotel,
} from '@/features/packages/packagePlan';
import { toPackageRequest } from '@/features/cart/CartContext';
import type { CalendarDay } from '@/api';
import { legSeated, legTotalsText, planHotelChildAges, planLegAges, planPartyLimits, planPartyText, resizeAges } from '@/features/plan/planParty';
import { calendarQueryString, discoverQueryString } from '@/features/hotels/api';

describe('APP4 discover children', () => {
  it('discover query carries childrenAges only when present', () => {
    const base = { city: 'Bodrum', adults: 2, page: 0, size: 10, sort: 'price' as const };
    expect(discoverQueryString(base)).toBe('city=Bodrum&adults=2&page=0&size=10&sort=price');
    expect(discoverQueryString({ ...base, childrenAges: [] })).toBe('city=Bodrum&adults=2&page=0&size=10&sort=price');
    expect(discoverQueryString({ ...base, childrenAges: [8, 0] })).toBe('city=Bodrum&adults=2&page=0&size=10&sort=price&childrenAges=8&childrenAges=0');
  });
});

describe('APP3 hotel step children', () => {
  it('hotel children = plan children and infants, valid ages, max 10', () => {
    expect(planHotelChildAges({ childAges: [8, 4], infantAges: [1] })).toEqual([8, 4, 1]);
    expect(planHotelChildAges(null)).toEqual([]);
    expect(planHotelChildAges({ childAges: [18, -1, 5] })).toEqual([5]);
    expect(planHotelChildAges({ childAges: [15, 11] })).toEqual([15, 11]);
    expect(planHotelChildAges({ childAges: [2, 2, 2, 2, 2, 2, 2, 2], infantAges: [0, 0, 0] })).toHaveLength(10);
  });
  it('calendar query carries childrenAges only when present', () => {
    expect(calendarQueryString({ from: '2026-12-01', days: 60, adults: 3 })).toBe('from=2026-12-01&days=60&adults=3&rooms=1');
    expect(calendarQueryString({ from: '2026-12-01', days: 60, adults: 2, childrenAges: [] })).toBe('from=2026-12-01&days=60&adults=2&rooms=1');
    expect(calendarQueryString({ from: '2026-12-01', days: 60, adults: 2, childrenAges: [8, 1] })).toBe('from=2026-12-01&days=60&adults=2&rooms=1&childrenAges=8&childrenAges=1');
  });
});

describe('APP2 helpers', () => {
  it('presetOriginAirport only for exactly one airport', () => {
    expect(presetOriginAirport([{ iataCode: 'ADB' }])).toEqual({ iataCode: 'ADB' });
    expect(presetOriginAirport([{ iataCode: 'IST' }, { iataCode: 'SAW' }])).toBeNull();
    expect(presetOriginAirport([])).toBeNull();
    expect(presetOriginAirport(null)).toBeNull();
  });
  it('tag follows the package hotel', () => {
    expect(tagFollowsHotel([], 'Mavi Otel')).toBe(true);
    expect(tagFollowsHotel([{ vertical: 'FLIGHT', label: 'WD1 IST → BJV' }], 'Mavi Otel')).toBe(true);
    expect(tagFollowsHotel([{ vertical: 'HOTEL', label: 'Mavi Otel · Deniz manzaralı' }], 'Mavi Otel')).toBe(true);
    expect(tagFollowsHotel([{ vertical: 'HOTEL', label: 'Yeşil Otel · Standart' }], 'Mavi Otel')).toBe(false);
    expect(tagFollowsHotel([{ vertical: 'HOTEL', label: 'Yeşil Otel · Standart' }], null)).toBe(true);
  });
  it('plan party limits and resize', () => {
    expect(planPartyLimits(2)).toEqual({ children: 7, infants: 2 });
    expect(planPartyLimits(9)).toEqual({ children: 0, infants: 9 });
    expect(planPartyLimits(1)).toEqual({ children: 8, infants: 1 });
    expect(resizeAges([5], 3, 2)).toEqual([5, 2, 2]);
    expect(resizeAges([5, 7], 1, 2)).toEqual([5]);
  });
  it('legs carry the plan party, else the trip party', () => {
    expect(planLegAges({ childAges: [8], infantAges: [1] }, { childAges: [4] }, 2)).toEqual({ childAges: [8], infantAges: [1] });
    expect(planLegAges({}, { childAges: [4] }, 2)).toEqual({ childAges: [4] });
    expect(planLegAges(null, null, 2)).toEqual({});
    // contract filter: adults + children <= 9, one infant per adult
    expect(planLegAges({ childAges: [8, 8] }, null, 8)).toEqual({});
    expect(planLegAges({ infantAges: [0, 1] }, null, 1)).toEqual({});
  });
  it('leg totals count every seated passenger', () => {
    const o = { totalAmount: 1000, currency: 'TRY' };
    expect(legSeated({ adults: 2, childAges: [8] })).toBe(3);
    expect(legTotalsText(o, { adults: 1 })).toBeNull();
    expect(legTotalsText(o, { adults: 2 })).toMatch(/^2 yolcu: .*2\.000,00/);
    expect(legTotalsText(o, { adults: 2, childAges: [8], infantAges: [1] })).toMatch(/^2 yetişkin, 1 çocuk, 1 bebek: .*3\.000,00/);
    expect(legTotalsText(o, { adults: 1, infantAges: [0] })).toMatch(/^1 yetişkin, 1 bebek: .*1\.000,00/);
    expect(legTotalsText({ ...o, adults: 1, children: 1, groupTotal: 2750 }, { adults: 1, childAges: [5] })).toMatch(/2\.750,00/);
    // D124: not priced for this party: the server's child fare, never the adult fare, for the child
    expect(legTotalsText({ ...o, childFare: 750 }, { adults: 2, childAges: [5], infantAges: [0] })).toMatch(/^2 yetişkin, 1 çocuk, 1 bebek: .*2\.750,00/);
    // the service fee of every seated passenger is in (infants pay none), the number of the offer page
    const p = { totalAmount: 1905, currency: 'TRY', adults: 2, children: 1, infants: 1, groupTotal: 5238.75 };
    for (const [q, want] of [
      [{ adults: 2, childAges: [5], infantAges: [0] }, /^2 yetişkin, 1 çocuk, 1 bebek: .*5\.385,75 \(hizmet bedeli dahil\)$/],
      [{ adults: 2, childAges: [5] }, /^2 yetişkin, 1 çocuk: .*5\.862,00 \(hizmet bedeli dahil\)$/],
      [{ adults: 1, infantAges: [0] }, /^1 yetişkin, 1 bebek: .*1\.954,00 \(hizmet bedeli dahil\)$/],
    ] as [{ adults: number; childAges?: number[]; infantAges?: number[] }, RegExp][]) expect(legTotalsText(p, q, undefined, 49)).toMatch(want);
    expect(legTotalsText({ totalAmount: 1905, currency: 'TRY', adults: 3, groupTotal: 5715 }, { adults: 3 }, undefined, 49)).toMatch(/^3 yolcu: .*5\.862,00 \(hizmet bedeli dahil\)$/);
    expect(legTotalsText({ ...p, currency: 'EUR' }, { adults: 2, childAges: [5], infantAges: [0] }, undefined, 49)).not.toMatch(/hizmet/);
    expect(planPartyText(2, { childAges: [4] })).toBe('2 yetişkin, 1 çocuk');
  });
});

const pkg = (over: Partial<CuratedPackage> = {}): CuratedPackage => ({
  id: 'p1', ownerType: 'PARTNER', creatorName: 'Ege Turizm', title: 'Bodrum kaçamağı', summary: 'Üç gece deniz kenarında.',
  description: null, city: 'Bodrum', nights: 3, startFrom: null, startTo: null,
  hotel: { id: 'h1', name: 'Mavi Otel', stars: 4, coverMediaId: null, coverCredit: null, roomTypeId: null, roomTypeName: null },
  transport: { mode: 'FLIGHT', originCity: 'İstanbul' }, car: null, publishedAt: null, ...over,
});

const req = (over: Partial<CuratedPackageRequest> = {}): CuratedPackageRequest => ({
  title: 'Bodrum kaçamağı', summary: 'Üç gece deniz kenarında.', nights: 3, hotelId: 'h1', transportMode: 'FLIGHT', originCity: 'İstanbul', ...over,
});

const day = (date: string, available = true, amount?: number): CalendarDay =>
  ({ date, available, price: amount != null ? { amount, currency: 'TRY' } : null } as unknown as CalendarDay);

describe('shared lib parity', () => {
  it('frontend and mobile copies are byte-identical', () => {
    const root = join(__dirname, '..', '..');
    const web = readFileSync(join(root, 'frontend', 'src', 'lib', 'curated-packages.ts'));
    const app = readFileSync(join(root, 'mobile', 'src', 'features', 'packages', 'curatedPackages.ts'));
    expect(app.equals(web)).toBe(true);
  });
});

describe('includedLines', () => {
  it('hotel with any room, flight, no car', () => {
    expect(includedLines(pkg())).toEqual([
      'Otel: Mavi Otel · Oda seçimi sizde · 3 gece',
      'Ulaşım: İstanbul çıkışlı uçak, gidiş-dönüş',
    ]);
  });
  it('room type, bus and car with category', () => {
    const p = pkg({
      hotel: { ...pkg().hotel, roomTypeId: 'r1', roomTypeName: 'Deniz manzaralı' },
      transport: { mode: 'BUS', originCity: 'Ankara' }, car: { branchId: 'b1', branchName: 'Bodrum Merkez', category: 'SUV' },
    });
    expect(includedLines(p)).toEqual([
      'Otel: Mavi Otel · Deniz manzaralı · 3 gece',
      'Ulaşım: Ankara çıkışlı otobüs, gidiş-dönüş',
      'Araç: Bodrum Merkez · SUV · konaklama boyunca',
    ]);
  });
  it('NONE has no transport line, car without category', () => {
    const p = pkg({ transport: { mode: 'NONE', originCity: null }, car: { branchId: 'b1', branchName: 'Merkez', category: null } });
    expect(includedLines(p)).toEqual(['Otel: Mavi Otel · Oda seçimi sizde · 3 gece', 'Araç: Merkez · konaklama boyunca']);
  });
});

describe('startBounds', () => {
  it('open window: today to today + 180', () => {
    expect(startBounds({ startFrom: null, startTo: null }, '2026-12-14')).toEqual({ min: '2026-12-14', max: '2027-06-12' });
  });
  it('future window start wins over today', () => {
    expect(startBounds({ startFrom: '2027-01-10', startTo: '2027-02-01' }, '2026-12-14')).toEqual({ min: '2027-01-10', max: '2027-02-01' });
  });
  it('ended window is null', () => {
    expect(startBounds({ startFrom: null, startTo: '2026-12-01' }, '2026-12-14')).toBeNull();
  });
});

describe('validateRequest', () => {
  it('valid request', () => expect(validateRequest(req(), 'Bodrum')).toBeNull());
  it('short title', () => expect(validateRequest(req({ title: 'Kısa' }))?.field).toBe('title'));
  it('nights out of range', () => expect(validateRequest(req({ nights: 22 }))?.field).toBe('nights'));
  it('origin equal to the hotel city, diacritics-insensitive', () => {
    expect(validateRequest(req({ originCity: 'istanbul' }), 'İSTANBUL')?.field).toBe('originCity');
  });
  it('NONE needs no origin', () => expect(validateRequest(req({ transportMode: 'NONE', originCity: null }))).toBeNull());
  it('car branch without name', () => expect(validateRequest(req({ carBranchId: 'b1', carBranchName: '' }))?.field).toBe('carBranchId'));
  it('bad category', () => expect(validateRequest(req({ carCategory: 'TRUCK' }))?.field).toBe('carCategory'));
  it('window order', () => expect(validateRequest(req({ startFrom: '2027-02-01', startTo: '2027-01-01' }))?.field).toBe('startTo'));
});

describe('panel actions', () => {
  it('partner', () => {
    expect(partnerActions('DRAFT')).toEqual(['EDIT', 'SUBMIT', 'ARCHIVE']);
    expect(partnerActions('PUBLISHED')).toEqual(['WITHDRAW', 'ARCHIVE']);
    expect(partnerActions('ARCHIVED')).toEqual([]);
  });
  it('admin', () => {
    expect(adminActions({ ownerType: 'WAYLO', status: 'DRAFT' })).toEqual(['EDIT', 'PUBLISH', 'ARCHIVE']);
    expect(adminActions({ ownerType: 'WAYLO', status: 'PUBLISHED' })).toEqual(['UNPUBLISH', 'ARCHIVE']);
    expect(adminActions({ ownerType: 'PARTNER', status: 'PENDING_REVIEW' })).toEqual(['PUBLISH', 'REJECT', 'ARCHIVE']);
    expect(adminActions({ ownerType: 'PARTNER', status: 'PUBLISHED' })).toEqual(['REJECT', 'ARCHIVE']);
    expect(adminActions({ ownerType: 'PARTNER', status: 'ARCHIVED' })).toEqual([]);
  });
});

describe('foldCity and checkoutPackageField', () => {
  it('folds Turkish letters and case', () => {
    expect(foldCity('  İzmir ')).toBe('izmir');
    expect(foldCity('ÇANAKKALE')).toBe(foldCity('çanakkale'));
    expect(foldCity('Şanlıurfa')).toBe('sanliurfa');
  });
  it('checkout field only with a tag', () => {
    expect(checkoutPackageField({ id: 'p1', title: 'X' })).toEqual({ curatedPackageId: 'p1' });
    expect(checkoutPackageField(null)).toEqual({});
  });
  it('toPackageRequest carries the tag', () => {
    expect(toPackageRequest([], undefined, undefined, { id: 'p1', title: 'X' })).toEqual({ items: [], curatedPackageId: 'p1' });
    expect(toPackageRequest([])).toEqual({ items: [] });
  });
});

describe('app helpers', () => {
  const days = [day('2027-01-01', true, 1000), day('2027-01-02', false), day('2027-01-03', true, 1200), day('2027-01-04', true, 1300), day('2027-01-05', true, 900)];
  it('stayCheck', () => {
    expect(stayCheck(days, '2027-01-03', 3)).toEqual({ state: 'ok', total: 3400 });
    expect(stayCheck(days, '2027-01-01', 2)).toEqual({ state: 'full', total: null });
    expect(stayCheck(days, '2027-01-05', 2)).toEqual({ state: 'unknown', total: null });
    expect(stayCheck([day('2027-01-01'), day('2027-01-02')], '2027-01-01', 2)).toEqual({ state: 'ok', total: null });
  });
  it('firstStart', () => {
    expect(firstStart(days, { min: '2027-01-01', max: '2027-01-31' }, 2)).toBe('2027-01-03');
    expect(firstStart(days, null, 2)).toBeNull();
    expect(firstStart([], { min: '2027-01-01', max: '2027-01-31' }, 2)).toBe('2027-01-01');
  });
  it('texts and limits', () => {
    expect(stayFromText(12500)).toBe("Konaklama 12.500 TL'den başlıyor");
    expect(cityNightsText({ city: 'Bodrum', nights: 3 })).toBe('Bodrum · 3 gece');
    expect(clampAdults(12, 'FLIGHT')).toBe(9);
    expect(clampAdults(7, 'BUS')).toBe(5);
    expect(clampAdults(0, 'NONE')).toBe(1);
  });
  it('package room first', () => {
    const g = [[{ roomTypeId: 'a' }], [{ roomTypeId: 'b' }], [{ roomTypeId: 'c' }]];
    expect(packageRoomsFirst(g, 'c').map((x) => x[0].roomTypeId)).toEqual(['c', 'a', 'b']);
    expect(packageRoomsFirst(g, null)).toBe(g);
    expect(packageRoomsFirst(g, 'z').map((x) => x[0].roomTypeId)).toEqual(['a', 'b', 'c']);
  });
  it('skips and unavailable', () => {
    const preset = { id: 'p', title: 't', roomTypeId: null, carBranchId: null, carCategory: null, transportMode: 'NONE' as const, originCity: null };
    expect(skipTransport(preset)).toBe(true);
    expect(skipCar(preset)).toBe(true);
    expect(skipCar({ ...preset, carBranchId: 'b' })).toBe(false);
    expect(skipCar(null)).toBe(false);
    expect(isPackageUnavailable({ status: 422, code: 'PACKAGE_UNAVAILABLE' })).toBe(true);
    expect(isPackageUnavailable({ status: 422, code: 'QUOTE_EXPIRED' })).toBe(false);
  });
});
