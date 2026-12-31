import * as G from '@/features/bus/guardian';
import { busCartRequest, newPassenger, passengersReady } from '@/features/bus/seats';

const card = (seatNo: number, birthDate: string, extra: Partial<G.GuardianFields> = {}): G.GuardianFields =>
  ({ seatNo, birthDate, guardianSeatNo: null, guardianName: '', guardianPhone: '', ...extra });

describe('bus guardian (twin of the web lib/bus-guardian)', () => {
  it('counts the age on the departure day', () => {
    expect(G.ageOnDay('2009-07-15', '2027-07-15')).toBe(18);
    expect(G.needsGuardian('2009-07-16', '2027-07-15')).toBe(true);
    expect(G.needsGuardian('2008-02-29', '2026-02-28')).toBe(true);
    expect(G.needsGuardian('2008-02-29', '2026-03-01')).toBe(false);
  });

  it('rejects missing and impossible birth dates', () => {
    expect(G.birthDateError('', '2027-01-01')).toBe(G.BIRTH_DATE_REQUIRED_TEXT);
    expect(G.birthDateError('invalid', '2027-01-01')).toBe(G.BIRTH_DATE_INVALID_TEXT);
    expect(G.birthDateError('2027-01-02', '2027-01-01')).toBe(G.BIRTH_DATE_INVALID_TEXT);
  });

  it('an adult of the same purchase can be the guardian, then only the phone is sent', () => {
    const adult = card(1, '1990-05-01');
    const child = card(2, '2015-06-01', { guardianSeatNo: 1, guardianPhone: '0532 111 22 33' });
    expect(G.guardianErrors(child, [adult, child], '2027-01-01')).toEqual({});
    expect(G.guardianPayload(child, '2027-01-01')).toEqual({ birthDate: '2015-06-01', guardianSeatNo: 1, guardianPhone: '0532 111 22 33' });
  });

  it('the cart request carries the birth date and readiness waits for the guardian', () => {
    const a = { ...newPassenger(1, 'FEMALE'), firstName: 'Ayşe', lastName: 'Yılmaz', identityNumber: '10000000146', birthDate: '2015-06-01' };
    expect(passengersReady([a], new Set(), '2027-01-01')).toBe(false);
    const withGuardian = { ...a, guardianName: 'Fatma Yılmaz', guardianPhone: '05321112233' };
    expect(passengersReady([withGuardian], new Set(), '2027-01-01')).toBe(true);
    const req = busCartRequest({ tripId: 't', fromSeq: 0, toSeq: 1, departureAt: '2027-01-01T22:00:00' }, [withGuardian],
      { phone: '05321112233', email: 'a@b.co', kvkkConsent: true });
    expect(req.passengers[0]).toMatchObject({ birthDate: '2015-06-01', guardianName: 'Fatma Yılmaz', guardianPhone: '05321112233' });
  });

  it('old tickets have no guardian line', () => {
    expect(G.guardianLine(undefined)).toBeNull();
    expect(G.guardianLine('Ayşe Yılmaz')).toBe('Veli: Ayşe Yılmaz');
  });
});
