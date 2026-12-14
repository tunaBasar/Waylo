import { readFileSync } from 'fs';
import { join } from 'path';
import {
  adminActions, checkoutPackageField, foldCity, includedLines, partnerActions, startBounds, validateRequest,
  type CuratedPackage, type CuratedPackageRequest,
} from '@/features/packages/curatedPackages';
import {
  clampAdults, cityNightsText, firstStart, isPackageUnavailable, packageRoomsFirst, skipCar, skipTransport, stayCheck, stayFromText,
} from '@/features/packages/packagePlan';
import { toPackageRequest } from '@/features/cart/CartContext';
import type { CalendarDay } from '@/api';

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
