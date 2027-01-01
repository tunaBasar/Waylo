import { chunks, ticketFor, tripEndMs, withoutIdentity, stillKept, KEEP_AFTER_TRIP_MS } from '../src/features/orders/savedTicket';

// y10 01.01.2027: what the phone keeps of a paid order for the way to the bus without internet.
const NOW = Date.parse('2027-01-01T05:09:00+03:00');
const order = (over: Record<string, unknown> = {}) => ({
  id: 'o1', status: 'CONFIRMED', totalAmount: 900, currency: 'TRY',
  items: [{ id: 'i1', vertical: 'BUS', pickupAt: '2027-01-03T22:30:00', returnAt: null,
    bus: { passengers: [{ firstName: 'Ali', lastName: 'Yılmaz', seatNo: 12, identityNumber: '10000000146', identityType: 'TCKN' }] } }],
  ...over,
}) as never;

describe('saved ticket', () => {
  it('keeps a paid order of a coming trip, without identity numbers, until 7 days after the trip', () => {
    const t = ticketFor(order(), [{ voucherId: 'v1', payload: 'WAYLO1:x', status: 'ACTIVE' } as never], NOW)!;
    expect(t).not.toBeNull();
    const json = JSON.stringify(t);
    expect(json).not.toContain('10000000146');
    expect(json).toContain('"identityType":"TCKN"');
    expect(json).toContain('"seatNo":12');
    expect(json).toContain('WAYLO1:x');
    expect(Date.parse(t.keepUntil)).toBe(tripEndMs(order())! + KEEP_AFTER_TRIP_MS);
    expect(stillKept(t, Date.parse(t.keepUntil) + 1)).toBe(false);
  });

  it('keeps nothing for an unpaid order or a trip that ended more than 7 days ago', () => {
    expect(ticketFor(order({ status: 'PENDING' }), null, NOW)).toBeNull();
    expect(ticketFor(order(), null, Date.parse('2027-01-11T00:00:00+03:00'))).toBeNull();
  });

  it('removes identity numbers at any depth and splits long values for the keystore', () => {
    expect(withoutIdentity({ a: [{ passportNumber: 'U1', tckn: '1', name: 'x' }] })).toEqual({ a: [{ name: 'x' }] });
    const c = chunks('x'.repeat(4000), 1800);
    expect(c.map(s => s.length)).toEqual([1800, 1800, 400]);
  });
});
