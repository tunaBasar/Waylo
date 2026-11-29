import { ApiError, type SeatState } from '@/api';
import { busCartRequest, newPassenger, busErrorMessage, conflictSeats, neighborSeat, passengersReady, seatBlockedByGender, seatRows, seatsPerRow } from '@/features/bus/seats';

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
    const picked = [{ ...newPassenger(1, 'MALE'), name: 'Ali Veli', identityNumber: tckn('123456789') }];
    expect([...conflictSeats('TWO_PLUS_TWO', seats, picked)]).toEqual([1]);
    expect(passengersReady(picked, conflictSeats('TWO_PLUS_TWO', seats, picked))).toBe(false);
  });
  it('passengersReady needs names', () => {
    expect(passengersReady([], new Set())).toBe(false);
    const ok = { ...newPassenger(1, 'MALE'), identityNumber: tckn('123456789') };
    expect(passengersReady([{ ...ok, name: 'A' }], new Set())).toBe(false);
    expect(passengersReady([{ ...ok, name: 'Ay' }], new Set())).toBe(true);
    expect(passengersReady([{ ...ok, name: 'Ay', identityNumber: '123' }], new Set())).toBe(false);
    const other = { ...newPassenger(2, 'MALE'), name: 'Ali', identityNumber: tckn('123456789') };
    expect(passengersReady([{ ...ok, name: 'Ay' }, other], new Set())).toBe(false);
  });
  it('cart request matches the web shape', () => {
    expect(busCartRequest({ tripId: 't', fromSeq: 0, toSeq: 2 }, [{ ...newPassenger(4, 'FEMALE'), name: ' Ayse Y ', identityNumber: tckn('123456789') }]))
      .toEqual({ tripId: 't', fromSeq: 0, toSeq: 2, passengers: [{ seatNo: 4, name: 'Ayse Y', gender: 'FEMALE', identityType: 'TCKN', identityNumber: tckn('123456789') }] });
  });
  it('error texts', () => {
    expect(busErrorMessage(new ApiError('x', 409, 'SEAT_TAKEN'), 'f')).toMatch(/az önce satıldı/);
    expect(busErrorMessage(new ApiError('x', 409, 'SEAT_GENDER_CONFLICT'), 'f')).toMatch(/cinsiyet/);
    expect(busErrorMessage(new ApiError('server text', 400, 'OTHER'), 'f')).toBe('server text');
    expect(busErrorMessage('boom', 'fallback')).toBe('fallback');
  });
});
