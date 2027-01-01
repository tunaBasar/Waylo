import { budgetLine } from '../src/features/plan/budgetLine';
import { busRoundOf, missingBusReturns, outboundBusTravellers } from '../src/features/plan/busRound';

// z4: twin of frontend/test/z4-budget-bus.test.mjs (the helpers are twins, see mobile/__tests__/twins.test.ts).
const fmt = (n: number) => `₺${n.toLocaleString('tr-TR')}`;
const plan = { hotel: { id: 'h' }, checkIn: '2027-02-08', checkOut: '2027-02-12', transport: 'BUS' };

describe('z4 budget and bus return', () => {
  it('says how far over the budget or how much is left', () => {
    expect(budgetLine(6000, { amount: 11400, currency: 'TRY' }, fmt)).toEqual({ text: 'Bütçeniz ₺6.000, ₺5.400 üstündesiniz.', over: true });
    expect(budgetLine(6000, { amount: 6000, currency: 'TRY' }, fmt).text).toBe('Bütçeniz ₺6.000, ₺0 kaldı.');
  });
  it('keeps the return of an outbound plan bus until a bus back is in the cart', () => {
    const r = busRoundOf(plan, { departureDay: '2027-02-08', from: 'Ankara', to: 'Trabzon' }, { adults: 1 })!;
    const out = { vertical: 'BUS', when: { departAt: '2027-02-08T21:00', from: 'Ankara', to: 'Trabzon' }, request: { passengers: [{ name: 'Elif Kaya', gender: 'FEMALE', birthDate: '1995-04-02' }] }, busRound: r };
    expect(missingBusReturns([out])).toEqual([r]);
    expect(missingBusReturns([out, { vertical: 'BUS', when: { departAt: '2027-02-12T20:00', from: 'Trabzon', to: 'Ankara' }, request: {} }])).toEqual([]);
    expect(outboundBusTravellers([out], 'Trabzon', 'Ankara')[0]).toMatchObject({ firstName: 'Elif', lastName: 'Kaya', birthDate: '1995-04-02', identityNumber: '' });
  });
});
