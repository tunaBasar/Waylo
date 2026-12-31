import { hotelPartyAges, planHotelChildAges, planHotelQuery, planPartyText } from '@/features/plan/planParty';
import { busLegInCart } from '@/features/plan/flow';
import type { CartItem } from '@/api';

// PERSONA-FIXES 8.2 and 8.3: the return address keeps the whole party, every heading names it.

test('the login return address of the planner hotel carries children and infants', () => {
  const q = new URLSearchParams(planHotelQuery(2, { childAges: [14], infantAges: [1] }, { checkIn: '2027-01-05', checkOut: '2027-01-07' }));
  expect(q.get('adults')).toBe('2');
  expect(q.get('childAges')).toBe('14');
  expect(q.get('infantAges')).toBe('1');
  expect(q.get('checkIn')).toBe('2027-01-05');
  expect(q.get('checkOut')).toBe('2027-01-07');
});

test('an adult-only address stays as before', () => {
  expect(planHotelQuery(2, {})).toBe('adults=2');
});

test('the hotel screen reads the children from the address when the plan is empty', () => {
  const q = new URLSearchParams(planHotelQuery(2, { childAges: [14], infantAges: [1] }));
  const ages = hotelPartyAges(null, { childAges: q.get('childAges') ?? undefined, infantAges: q.get('infantAges') ?? undefined });
  expect(ages).toEqual({ childAges: [14], infantAges: [1] });
  // the calendar, availability and quote take both as childrenAges: the family price, not the price for two
  expect(planHotelChildAges(ages)).toEqual([14, 1]);
});

test('the plan wins over the address; invalid ages are dropped', () => {
  expect(hotelPartyAges({ childAges: [9] }, { childAges: '14' })).toEqual({ childAges: [9], infantAges: [] });
  expect(hotelPartyAges(null, { childAges: '1,14,x,30', infantAges: '5,0' })).toEqual({ childAges: [14], infantAges: [0] });
});

test('the party text names everybody', () => {
  expect(planPartyText(2, { childAges: [14], infantAges: [1] })).toBe('2 yetişkin, 1 çocuk, 1 bebek');
  expect(planPartyText(2, {})).toBe('2 yetişkin');
});

test('8.6: the outbound bus counts even when the city is written in another case', () => {
  const bus: CartItem = {
    id: 'b', vertical: 'BUS', label: 'Metro · ANKARA - İZMİR', detail: '07.01.2027 09:00', amount: 500, currency: 'TRY', request: {},
    when: { departAt: '2027-01-07T09:00', arriveAt: null, from: 'ANKARA', to: 'İZMİR' },
  };
  expect(busLegInCart([bus], 'Ankara', 'İzmir')).toBe('Ankara - İzmir · 07.01.2027 09:00');
  expect(busLegInCart([bus], 'İzmir', 'Ankara')).toBeNull();
});
