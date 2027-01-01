import { ApiError, type SeatState } from '@/api';
import { busPolicyText } from '@/features/format';
import {
  busCartRequest, newPassenger, busErrorMessage, conflictSeats, contactErrors, contactReady, neighborSeat,
  NO_WITHDRAWAL_NOTE, passengersReady, saleInfoLines, seatBlockedByGender, seatRows, seatRuleText, seatsPerRow,
} from '@/features/bus/seats';

/** Valid TCKN from nine digits with the official algorithm. */
const tckn = (nine: string) => {
  const d = nine.split('').map(Number);
  d.push((((d[0] + d[2] + d[4] + d[6] + d[8]) * 7 - (d[1] + d[3] + d[5] + d[7])) % 10 + 10) % 10);
  d.push(d.reduce((a, b) => a + b, 0) % 10);
  return d.join('');
};

const seat = (seatNo: number, available = true, occupantGender: SeatState['occupantGender'] = null): SeatState => ({ seatNo, available, occupantGender });

describe('bus seat helpers', () => {
  it('seatsPerRow and seatRows', () => {
    expect(seatsPerRow('TWO_PLUS_TWO')).toBe(4);
    expect(seatsPerRow('TWO_PLUS_ONE')).toBe(3);
    const rows = seatRows('TWO_PLUS_ONE', [1, 2, 3, 4, 5, 6].map((n) => seat(n)));
    expect(rows).toHaveLength(2);
    expect(rows[0][0].map((s) => s.seatNo)).toEqual([1, 2]);
    expect(rows[0][1].map((s) => s.seatNo)).toEqual([3]);
  });
  it('neighborSeat', () => {
    expect(neighborSeat('TWO_PLUS_TWO', 1)).toBe(2);
    expect(neighborSeat('TWO_PLUS_TWO', 2)).toBe(1);
    expect(neighborSeat('TWO_PLUS_TWO', 3)).toBe(4);
    expect(neighborSeat('TWO_PLUS_ONE', 3)).toBeNull();
    expect(neighborSeat('TWO_PLUS_ONE', 4)).toBe(5);
  });
  it('gender rule', () => {
    const seats = [seat(1), seat(2, false, 'FEMALE'), seat(3), seat(4)];
    expect(seatBlockedByGender('TWO_PLUS_TWO', seats, 1, 'MALE', [])).toBe(true);
    expect(seatBlockedByGender('TWO_PLUS_TWO', seats, 1, 'FEMALE', [])).toBe(false);
    expect(seatBlockedByGender('TWO_PLUS_TWO', seats, 3, 'MALE', [])).toBe(false);
    const picked = [{ ...newPassenger(1, 'MALE'), firstName: 'Ali', lastName: 'Veli', identityNumber: tckn('123456789') }];
    expect([...conflictSeats('TWO_PLUS_TWO', seats, picked)]).toEqual([1]);
    expect(passengersReady(picked, conflictSeats('TWO_PLUS_TWO', seats, picked))).toBe(false);
  });
  it('company setting (section 4) lifts the gender rule, texts name it as the company rule', () => {
    const seats = [seat(1), seat(2, false, 'FEMALE'), seat(3), seat(4)];
    expect(seatBlockedByGender('TWO_PLUS_TWO', seats, 1, 'MALE', [], true)).toBe(false);
    const picked = [{ ...newPassenger(1, 'MALE'), firstName: 'Ali', lastName: 'Veli', identityNumber: tckn('123456789') }];
    expect([...conflictSeats('TWO_PLUS_TWO', seats, picked, true)]).toEqual([]);
    expect(seatRuleText(false)).toMatch(/^Firma kuralı: .*oturamaz/);
    expect(seatRuleText(undefined)).toMatch(/^Firma kuralı: /);
    expect(seatRuleText(true)).toMatch(/izin veriyor/);
  });
  it('passengersReady needs first and last names', () => {
    expect(passengersReady([], new Set())).toBe(false);
    const ok = { ...newPassenger(1, 'MALE'), identityNumber: tckn('123456789'), birthDate: '1990-05-01' };
    expect(passengersReady([{ ...ok, firstName: 'Ay', lastName: '' }], new Set())).toBe(false);
    expect(passengersReady([{ ...ok, firstName: '', lastName: 'Ay' }], new Set())).toBe(false);
    expect(passengersReady([{ ...ok, firstName: 'A', lastName: 'Y' }], new Set(), '2027-01-01')).toBe(true);
    expect(passengersReady([{ ...ok, firstName: 'A', lastName: 'Y', birthDate: '' }], new Set(), '2027-01-01')).toBe(false);
    expect(passengersReady([{ ...ok, firstName: 'A', lastName: 'Y', identityNumber: '123' }], new Set())).toBe(false);
    const other = { ...newPassenger(2, 'MALE'), firstName: 'Ali', lastName: 'Veli', identityNumber: tckn('123456789') };
    expect(passengersReady([{ ...ok, firstName: 'A', lastName: 'Y' }, other], new Set())).toBe(false);
  });
  it('contact and KVKK consent (section 3)', () => {
    expect(contactErrors('+90 532 000 00 00', 'a@b.co')).toEqual({});
    expect(contactErrors('12ab345', 'a@b.co').phone).toBe('Geçerli bir telefon numarası girin.');
    expect(contactErrors('123456', 'a@b.co').phone).toBeDefined();
    expect(contactErrors('05320000000', 'yok').email).toBe('Geçerli bir e-posta adresi girin.');
    expect(contactReady({ phone: '05320000000', email: 'a@b.co', kvkkConsent: false })).toBe(false);
    expect(contactReady({ phone: '05320000000', email: 'a@b.co', kvkkConsent: true })).toBe(true);
  });
  it('pre-contract lines (section 6.1)', () => {
    const full = {
      carrierName: 'Acme Turizm', carrierAuthorizationType: 'D1', carrierAuthorizationNumber: 'D1-123',
      agentTradeName: 'Waylo Seyahat Acentası (DEMO)', agentMersisNumber: '0000000000000000', agentAuthorizationNumber: 'F1-DEMO-0001', agentAddress: 'DEMO',
    };
    expect(saleInfoLines(full)).toEqual([
      'Taşıyıcı: Acme Turizm. Bileti Waylo aracılığıyla satın alıyorsunuz.',
      'Taşıyıcının yetki belgesi: D1 D1-123',
      'Aracı acente: Waylo Seyahat Acentası (DEMO), MERSİS 0000000000000000, acente yetki belgesi F1-DEMO-0001',
    ]);
    expect(saleInfoLines({ ...full, carrierName: null })).toHaveLength(1);
    expect(saleInfoLines(undefined)).toEqual([]);
    expect(busPolicyText({ policy: 'FREE_UNTIL', freeHoursBefore: 12 })).toMatch(/12 saat.*6 ay geçerli açık bilet/);
    expect(busPolicyText({ policy: 'FREE_UNTIL', freeHoursBefore: 12 }, '2027-03-10T17:00:00Z', new Date('2027-03-10T05:00:00Z'))).toMatch(/^Tam iade süresi geçti/);
    expect(busPolicyText({ policy: 'FREE_UNTIL', freeHoursBefore: 12 }, '2027-03-10T17:00:00Z', new Date('2027-03-10T17:00:00Z'))).toBe('Kalkış gerçekleşti, iptal yapılamaz');
    expect(NO_WITHDRAWAL_NOTE).toBe('Yolcu taşımacılığında 14 günlük cayma hakkı yoktur.');
  });
  it('cart request matches the web shape', () => {
    const contact = { phone: ' 0532 000 00 00 ', email: ' a@b.co ', kvkkConsent: true };
    expect(busCartRequest({ tripId: 't', fromSeq: 0, toSeq: 2 }, [{ ...newPassenger(4, 'FEMALE'), firstName: ' Ayşe ', lastName: ' Y ', identityNumber: tckn('123456789') }], contact))
      .toEqual({
        tripId: 't', fromSeq: 0, toSeq: 2,
        passengers: [{ seatNo: 4, name: 'Ayşe Y', gender: 'FEMALE', identityType: 'TCKN', identityNumber: tckn('123456789'), birthDate: '' }],
        contactPhone: '0532 000 00 00', contactEmail: 'a@b.co', kvkkConsent: true,
      });
    const disabled = busCartRequest({ tripId: 't', fromSeq: 0, toSeq: 2 }, [{ ...newPassenger(1, 'MALE'), firstName: 'A', lastName: 'B', disabled: true, identityNumber: tckn('123456789') }], contact);
    expect(disabled.passengers[0]).toMatchObject({ disabled: true });
  });
  it('error texts', () => {
    expect(busErrorMessage(new ApiError('x', 409, 'SEAT_TAKEN'), 'f')).toMatch(/az önce satıldı/);
    expect(busErrorMessage(new ApiError('x', 409, 'SEAT_GENDER_CONFLICT'), 'f')).toMatch(/^Firma kuralı: .*cinsiyet/);
    expect(busErrorMessage(new ApiError('x', 422, 'KVKK_CONSENT_REQUIRED'), 'f')).toMatch(/aydınlatma metnini/);
    expect(busErrorMessage(new ApiError('x', 422, 'INVALID_CONTACT'), 'f')).toMatch(/İletişim bilgileri/);
    expect(busErrorMessage(new ApiError('server text', 400, 'OTHER'), 'f')).toBe('server text');
    expect(busErrorMessage('boom', 'fallback')).toBe('fallback');
  });
});
