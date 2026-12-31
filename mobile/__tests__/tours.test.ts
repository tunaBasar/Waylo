import {
  ageOn, cancelTermsText, isoFromTr, needsGuardian, partyTotal, passengerNumber, tourOrderRequest, validateTravellers, EMPTY_TRAVELLER,
} from '@/features/tours/tours';
import { isSimpleCancelVertical, itemCancelLabel } from '@/features/orders/itemCancel';

const DEP = '2027-06-10';
const t = (over: Partial<typeof EMPTY_TRAVELLER>) => ({ ...EMPTY_TRAVELLER, firstName: 'Ayşe', lastName: 'Yılmaz', identityNumber: '10000000146', birthDate: '1980-01-01', ...over });

describe('tours (twin of frontend/src/lib/tours.ts)', () => {
  it('counts the age on the departure day; 18 on the day is an adult', () => {
    expect(ageOn('2009-06-10', DEP)).toBe(18);
    expect(needsGuardian('2009-06-11', DEP)).toBe(true);
  });
  it('sums child and adult prices plus single rooms', () => {
    expect(partyTotal({ priceAdult: 10000, priceChild: 6000, childMaxAge: 11, singleSupplement: 2500 }, ['1980-01-01', '2019-01-01'], DEP, 1)).toBe(18500);
  });
  it('asks a minor for a guardian, or an adult of the purchase and a phone', () => {
    expect(validateTravellers([t({ birthDate: '2012-03-01' })], DEP, '2027-01-05', { minAge: null, maxAge: null })[0].guardianName).toBeTruthy();
    expect(validateTravellers([t({}), t({ identityNumber: '11111111110', birthDate: '2012-03-01', guardianOf: 1, guardianPhone: '+905320000000' })],
      DEP, '2027-01-05', { minAge: null, maxAge: null })).toEqual([{}, {}]);
  });
  it('builds one TOUR item and reads the passenger number', () => {
    const body = tourOrderRequest('d1', [t({})], 0, { phone: '+905320000000', email: 'a@b.co' });
    expect(body.items[0].vertical).toBe('TOUR');
    expect(passengerNumber('Item 0: Passenger 3: x')).toBe(3);
    expect(cancelTermsText(null)).toMatch(/30 gün öncesine kadar ücretsiz iptal/);
  });
  it('turns GG.AA.YYYY into an ISO date', () => {
    expect(isoFromTr('10.06.2027')).toBe('2027-06-10');
    expect(isoFromTr('10.06.27')).toBe('');
  });
  it('lets a tour item be cancelled on its own', () => {
    expect(isSimpleCancelVertical('TOUR')).toBe(true);
    expect(itemCancelLabel('TOUR')).toBe('Bu turu iptal et');
  });
});
