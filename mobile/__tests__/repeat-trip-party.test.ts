import { repeatFlightSearch } from '../src/features/orders/company-profile';

// y9-supheci-3: twin of frontend/test/repeat-trip-party.test.mjs, "Bu yolculuğu tekrar al" keeps the party.
const leg = (no: string, a: string, b: string, passengers: { type: string; age?: number }[] | null) =>
  ({ vertical: 'FLIGHT', flight: { flightNumber: no, segments: [{ departureAirport: a, arrivalAirport: b }], passengers } });

test('1 adult and a child of 9 on a round trip', () => {
  expect(repeatFlightSearch([
    leg('ZZ1421', 'COV', 'ADB', [{ type: 'ADULT' }]), leg('ZZ1421', 'COV', 'ADB', [{ type: 'CHILD', age: 9 }]),
    leg('ZZ1422', 'ADB', 'COV', [{ type: 'ADULT' }]), leg('ZZ1422', 'ADB', 'COV', [{ type: 'CHILD', age: 9 }]),
  ])).toBe('/flights?from=COV&to=ADB&adults=1&childAges=9&trip=round');
});

test('infants, unknown ages and older items', () => {
  expect(repeatFlightSearch([leg('DF1', 'IST', 'LHR', [{ type: 'ADULT' }, { type: 'ADULT' }, { type: 'CHILD', age: 5 }, { type: 'INFANT', age: 1 }])]))
    .toBe('/flights?from=IST&to=LHR&adults=2&childAges=5&infantAges=1');
  expect(repeatFlightSearch([leg('ZZ1', 'COV', 'ADB', [{ type: 'ADULT' }]), leg('ZZ1', 'COV', 'ADB', [{ type: 'CHILD' }])])).toBe('/flights?from=COV&to=ADB&adults=1');
  expect(repeatFlightSearch([leg('ZZ1', 'COV', 'ADB', null), leg('ZZ1', 'COV', 'ADB', null)])).toBe('/flights?from=COV&to=ADB&adults=2');
});
