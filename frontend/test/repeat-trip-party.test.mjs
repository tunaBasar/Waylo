import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// y9-supheci-3: "Bu yolculuğu tekrar al" keeps the party, the cart toast names the route only.
async function load(path) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const { repeatFlightSearch } = await load('../src/lib/company-profile.ts');
const { cartItemDisplay } = await load('../src/lib/cart-display.ts');
const { addedMessage } = await load('../src/lib/cart-add.ts');

const seg = (a, b) => [{ departureAirport: a, arrivalAirport: b }];
const leg = (no, a, b, passengers) => ({ vertical: 'FLIGHT', flight: { flightNumber: no, segments: seg(a, b), passengers } });

test('1 adult and a child of 9 on a round trip: adults=1 and childAges=9, never adults=2', () => {
  const items = [
    leg('ZZ1421', 'COV', 'ADB', [{ type: 'ADULT' }]), leg('ZZ1421', 'COV', 'ADB', [{ type: 'CHILD', age: 9 }]),
    leg('ZZ1422', 'ADB', 'COV', [{ type: 'ADULT' }]), leg('ZZ1422', 'ADB', 'COV', [{ type: 'CHILD', age: 9 }]),
  ];
  assert.equal(repeatFlightSearch(items), '/flights?from=COV&to=ADB&adults=1&childAges=9&trip=round');
});

test('one Duffel item with all passengers, an infant on a lap', () => {
  const items = [leg('DF1', 'IST', 'LHR', [{ type: 'ADULT' }, { type: 'ADULT' }, { type: 'CHILD', age: 5 }, { type: 'INFANT', age: 1 }])];
  assert.equal(repeatFlightSearch(items), '/flights?from=IST&to=LHR&adults=2&childAges=5&infantAges=1');
});

test('an unknown child age: the children stay out, the child never becomes an adult', () => {
  const items = [leg('ZZ1', 'COV', 'ADB', [{ type: 'ADULT' }]), leg('ZZ1', 'COV', 'ADB', [{ type: 'CHILD' }])];
  assert.equal(repeatFlightSearch(items), '/flights?from=COV&to=ADB&adults=1');
});

test('older items without passengers count one adult each', () => {
  assert.equal(repeatFlightSearch([leg('ZZ1', 'COV', 'ADB', null), leg('ZZ1', 'COV', 'ADB', null)]), '/flights?from=COV&to=ADB&adults=2');
});

test('the toast after adding names the flight, not "1 yetişkin" of a mixed party', () => {
  const item = { vertical: 'FLIGHT', label: 'ZZ1421 COV -> ADB, 1 yetişkin, 1 çocuk', trip: { flightNumber: 'ZZ1421', departureDate: '2027-02-10', passengers: 2, party: { adults: 1, children: 1, infants: 0 } }, request: {} };
  const d = cartItemDisplay(item);
  assert.equal(d.title, 'ZZ1421 COV → ADB');
  assert.equal(d.subtitle, '10.02.2027 · 1 yetişkin, 1 çocuk');
  assert.equal(addedMessage(d.title), 'ZZ1421 COV → ADB sepete eklendi');
});
