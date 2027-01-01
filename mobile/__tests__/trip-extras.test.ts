import type { Branch, CartItem } from '@/api';
import { arrivalBranch, arrivalFirst, parseLocal, tripCarTimes, tripTimesNote } from '@/features/plan/tripTimes';
import { outboundTravellers, splitName } from '@/features/plan/travellers';
import { feeLineLabel, joinSentences } from '@/features/cart/display';

const leg = (id: string, vertical: 'FLIGHT' | 'BUS', departAt: string, arriveAt: string, from: string, to: string, request: Record<string, unknown> = {}): CartItem =>
  ({ id, vertical, label: id, amount: 1, currency: 'TRY', request, when: { departAt, arriveAt, from, to } });

describe('car times follow the trip', () => {
  const stay = { checkIn: '2026-12-16', checkOut: '2026-12-18' };
  it('pickup after landing, return before the flight home', () => {
    const t = tripCarTimes([leg('b', 'FLIGHT', '2026-12-18T09:50', '2026-12-18T11:05', 'AYT', 'IST'), leg('a', 'FLIGHT', '2026-12-16T06:30', '2026-12-16T07:55', 'IST', 'AYT')], stay);
    expect(t?.pickupAt).toEqual(new Date(2026, 11, 16, 9, 0));
    expect(t?.returnAt).toEqual(new Date(2026, 11, 18, 7, 30));
    expect(t?.arrivalPlace).toBe('AYT');
    expect(tripTimesNote({ pickupAt: t!.pickupAt, returnAt: t!.returnAt, mode: 'FLIGHT' })).toBe('Uçuşlarınıza göre ayarlandı: alış 16.12 09:00, teslim 18.12 07:30');
  });
  it('bus returns one hour before', () => {
    const t = tripCarTimes([leg('a', 'BUS', '2026-12-15T22:00', '2026-12-16T06:10', 'Ankara', 'Antalya'), leg('b', 'BUS', '2026-12-18T20:00', '2026-12-19T04:00', 'Antalya', 'Ankara')], stay);
    expect(t?.pickupAt).toEqual(new Date(2026, 11, 16, 7, 0));
    expect(t?.returnAt).toEqual(new Date(2026, 11, 18, 19, 0));
    expect(t?.mode).toBe('BUS');
  });
  it('needs both legs', () => {
    expect(tripCarTimes([leg('a', 'FLIGHT', '2026-12-16T06:30', '2026-12-16T07:55', 'IST', 'AYT')], stay)).toBeNull();
    expect(parseLocal('x')).toBeNull();
  });
  it('puts the airport branch first', () => {
    const br = (id: string, name: string): Branch => ({ id, name, city: 'Antalya', address: '' });
    const list = [br('1', 'Lara'), br('2', 'Antalya Havalimanı'), br('3', 'Otogar')];
    expect(arrivalBranch(list, 'FLIGHT', 'AYT')?.id).toBe('2');
    expect(arrivalBranch(list, 'BUS', 'Antalya')?.id).toBe('3');
    expect(arrivalFirst(list, list[1]).map((b) => b.id)).toEqual(['2', '1', '3']);
    expect(arrivalBranch([br('1', 'Lara')], 'FLIGHT', 'AYT')).toBeNull();
  });
});

describe('return travellers come from the outbound', () => {
  it('flight passengers without seats', () => {
    const out = leg('a', 'FLIGHT', '2026-12-16T06:30', '', 'IST', 'AYT', { flightPassengers: [{ firstName: 'Ayşe', lastName: 'Yılmaz', identityType: 'TCKN', identityNumber: '10000000146', seatNumber: '12A' }, { firstName: 'John', lastName: 'Doe', identityType: 'PASSPORT', identityNumber: 'U123', nationality: 'GB' }] });
    expect(outboundTravellers([out], 'FLIGHT')).toEqual([
      { firstName: 'Ayşe', lastName: 'Yılmaz', identityType: 'TCKN', identityNumber: '10000000146', nationality: '' },
      { firstName: 'John', lastName: 'Doe', identityType: 'PASSPORT', identityNumber: 'U123', nationality: 'GB' },
    ]);
  });
  it('the birth dates of a child and an infant ride along (persona i2)', () => {
    const out = leg('a', 'FLIGHT', '2026-12-16T06:30', '', 'IST', 'AYT', { flightPassengers: [
      { firstName: 'Ayşe', lastName: 'Yılmaz', identityType: 'TCKN', identityNumber: '10000000146' },
      { firstName: 'Can', lastName: 'Yılmaz', identityType: 'TCKN', identityNumber: '10000000147', birthDate: '2018-04-02' },
      { firstName: 'Ece', lastName: 'Yılmaz', identityType: 'TCKN', identityNumber: '10000000148', birthDate: '2025-09-30' },
    ] });
    expect(outboundTravellers([out], 'FLIGHT').map((t) => t.birthDate)).toEqual([undefined, '2018-04-02', '2025-09-30']);
  });
  it('bus passengers with split names and gender', () => {
    const out = leg('a', 'BUS', '2026-12-16T06:30', '', 'Ankara', 'Antalya', { passengers: [{ seatNo: 3, name: 'Ayşe Nur Yılmaz', gender: 'FEMALE', identityType: 'TCKN', identityNumber: '1' }] });
    expect(outboundTravellers([out], 'BUS')).toEqual([{ firstName: 'Ayşe Nur', lastName: 'Yılmaz', identityType: 'TCKN', identityNumber: '1', nationality: '', gender: 'FEMALE' }]);
    expect(splitName('Ali')).toEqual({ firstName: 'Ali', lastName: '' });
    expect(outboundTravellers([], 'BUS')).toEqual([]);
  });
});

describe('cart texts', () => {
  it('joins sentences and names the fee', () => {
    expect(joinSentences('16.12 öncesine kadar ücretsiz iptal', 'Hizmet bedeli iade edilmez.')).toBe('16.12 öncesine kadar ücretsiz iptal. Hizmet bedeli iade edilmez.');
    expect(joinSentences('Tamam.', null)).toBe('Tamam.');
    expect(feeLineLabel(49, 4, undefined, 'tr-TR', '2 yolcu, 2 uçuş')).toBe('Hizmet bedeli (49 TL × 4: 2 yolcu, 2 uçuş)');
  });
});
