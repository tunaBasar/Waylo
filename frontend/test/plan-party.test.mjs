import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const toUrl = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const transpile = src => ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const read = p => readFile(new URL(p, import.meta.url), 'utf8');

const partyUrl = toUrl(transpile(await read('../src/lib/flight-party.ts')));
const tripUrl = toUrl(transpile(await read('../src/lib/trip-context.ts')));
const fareUrl = toUrl(transpile(await read('../src/lib/flight-child-fare.ts')));
const m = await import(toUrl(transpile((await read('../src/lib/plan-party.ts'))
  .replace("from './flight-child-fare'", `from '${fareUrl}'`).replace("from './flight-party'", `from '${partyUrl}'`).replace("from './trip-context'", `from '${tripUrl}'`))));
const pkg = await import(toUrl(transpile(await read('../src/lib/package-plan.ts'))));

const apiStub = 'const api = { get: async () => ({}), getWithTotal: async () => ({}) };\n';
const stripApi = src => apiStub + src.replace(/import \{[^}]+\} from '\.\/api';\n?/, '');
const placesUrl = toUrl(transpile(stripApi(await read('../src/lib/places.ts'))));
const shortDateUrl = `data:text/javascript;base64,${Buffer.from(ts.transpileModule(await readFile(new URL('../src/lib/short-date.ts', import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString('base64')}`;
const roomsUrl = toUrl(transpile(await read('../src/lib/rooms.ts')));
const plan = await import(toUrl(transpile(stripApi(await read('../src/lib/plan.ts')).replace("from './places'", `from '${placesUrl}'`).replaceAll("from './rooms'", `from '${roomsUrl}'`).replace("from './short-date'", `from '${shortDateUrl}'`))));

test('plan form labels and limits follow FLIGHT-CHILDREN-CONTRACT', () => {
  assert.equal(m.PLAN_ADULT_LABEL, 'Yetişkin');
  assert.equal(m.PLAN_CHILD_LABEL, 'Çocuk (2-17 yaş)');
  assert.equal(m.PLAN_INFANT_LABEL, 'Bebek (0-2 yaş, kucakta)');
  assert.equal(m.childAgeLabel(0), '1. çocuğun yaşı');
  assert.deepEqual(m.planPartyLimits(2), { children: 7, infants: 2 });
  assert.deepEqual(m.planPartyLimits(1), { children: 8, infants: 1 });
  assert.deepEqual(m.planPartyLimits(9), { children: 0, infants: 9 });
  assert.deepEqual(m.planPartyLimits(10), { children: 0, infants: 10 });
  assert.deepEqual(m.resizeAges([5], 3, 2), [5, 2, 2]);
  assert.deepEqual(m.resizeAges([5, 7], 1, 2), [5]);
  assert.deepEqual(m.CHILD_AGES, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
});

test('parseAges and the plan state keep only valid ages within the limits', () => {
  assert.deepEqual(m.parseAges({ childAges: [3, 1, 18, 'x', 8, 12], infantAges: [0, 1, 1] }, 2), { childAges: [3, 8, 12], infantAges: [0, 1] });
  assert.deepEqual(m.parseAges(null, 2), {});
  const p = plan.parsePlan(JSON.stringify({ city: 'Bodrum', adults: 2, childAges: [4, 18, 13], infantAges: [1, 0, 1] }));
  assert.deepEqual(p.childAges, [4, 13]);
  assert.deepEqual(p.infantAges, [1, 0]);
  assert.equal(plan.parsePlan(JSON.stringify({ city: 'Bodrum', adults: 2 })).childAges, undefined);
});

test('planLegAges prefers the plan party over the trip context', () => {
  assert.deepEqual(m.planLegAges({ childAges: [5] }, { childAges: [9], infantAges: [0] }, 2), { childAges: [5] });
  assert.deepEqual(m.planLegAges({}, { childAges: [9], infantAges: [0] }, 2), { childAges: [9], infantAges: [0] });
  assert.deepEqual(m.planLegAges(null, null, 2), {});
  // adults + children over 9 drops the children (contract filter)
  assert.deepEqual(m.planLegAges({ childAges: [5, 6] }, null, 8), {});
});

test('legTotalsText counts every seated passenger', () => {
  const nbsp = s => s.replace(/\u00a0/g, ' ');
  const priced = { totalAmount: 1000, currency: 'TRY', adults: 2, groupTotal: 3500, children: 1, infants: 1 };
  assert.equal(nbsp(m.legTotalsText(priced, { adults: 2, childAges: [5], infantAges: [0] })), '2 yetişkin, 1 çocuk, 1 bebek: ₺3.500,00');
  // not priced for the whole party: per seat x (adults + children)
  const perSeat = { totalAmount: 1000, currency: 'TRY', adults: 2, groupTotal: 2000 };
  assert.equal(nbsp(m.legTotalsText(perSeat, { adults: 2, childAges: [5] })), '2 yetişkin, 1 çocuk: ₺3.000,00');
  assert.equal(nbsp(m.legTotalsText(perSeat, { adults: 2 })), '2 yolcu: ₺2.000,00');
  // D124: an INTERNAL offer not priced for this party adds the child fare of the server, never the adult fare
  assert.equal(nbsp(m.legTotalsText({ ...perSeat, childFare: 750 }, { adults: 2, childAges: [5], infantAges: [0] })), '2 yetişkin, 1 çocuk, 1 bebek: ₺2.750,00');
  assert.equal(m.legTotalsText({ totalAmount: 1000, currency: 'TRY', adults: 1, groupTotal: 1000 }, { adults: 1 }), null);
  assert.equal(m.legSeated({ adults: 2, childAges: [3, 4] }), 4);
  assert.equal(m.planPartyText(2, { childAges: [3], infantAges: [0] }), '2 yetişkin, 1 çocuk, 1 bebek');
  assert.equal(m.planPartyText(3, null), '3 yetişkin');
  assert.deepEqual(m.agesOf({ childAges: [3], infantAges: [] }), { childAges: [3] });
});

test('legTotalsText carries the service fee of every seated passenger (table over party mixes)', () => {
  const nbsp = s => s.replace(/\u00a0/g, ' ');
  // the persona case: 2 adults, 1 child, 1 infant priced 5.238,75, 3 seated x 49 = 5.385,75 as on the offer page
  const o = { totalAmount: 1905, currency: 'TRY', adults: 2, children: 1, infants: 1, groupTotal: 5238.75 };
  const rows = [
    [{ adults: 2, childAges: [5], infantAges: [0] }, '2 yetişkin, 1 çocuk, 1 bebek: ₺5.385,75 (hizmet bedeli dahil)'],
    [{ adults: 2, childAges: [5] }, '2 yetişkin, 1 çocuk: ₺5.862,00 (hizmet bedeli dahil)'],
    [{ adults: 1, infantAges: [0] }, '1 yetişkin, 1 bebek: ₺1.954,00 (hizmet bedeli dahil)'],
    [{ adults: 2, childAges: [3, 9], infantAges: [0, 1] }, '2 yetişkin, 2 çocuk, 2 bebek: ₺7.816,00 (hizmet bedeli dahil)'],
  ];
  for (const [q, want] of rows) assert.equal(nbsp(m.legTotalsText(o, q, undefined, 'tr-TR', 49)), want);
  assert.equal(m.legTotalsText(o, { adults: 1 }, undefined, 'tr-TR', 49), null);
  assert.equal(nbsp(m.legTotalsText({ totalAmount: 1905, currency: 'TRY', adults: 3, groupTotal: 5715 }, { adults: 3 }, undefined, 'tr-TR', 49)), '3 yolcu: ₺5.862,00 (hizmet bedeli dahil)');
  // a foreign currency carries no TRY fee and no note
  assert.equal(nbsp(m.legTotalsText({ ...o, currency: 'EUR' }, { adults: 2, childAges: [5], infantAges: [0] }, undefined, 'tr-TR', 49)), '2 yetişkin, 1 çocuk, 1 bebek: €5.238,75');
});

test('hotel queries carry the plan children and infants as childrenAges', () => {
  assert.deepEqual(plan.planChildrenAges({ childAges: [5, 9], infantAges: [0] }), [5, 9, 0]);
  assert.deepEqual(plan.planChildrenAges(null), []);
  const d = new URLSearchParams(plan.discoverQuery({ city: 'Bodrum', adults: 2, from: '2026-12-20', page: 0, sort: 'price', childrenAges: [5, 0] }));
  assert.deepEqual(d.getAll('childrenAges'), ['5', '0']);
  // adult-only plans send exactly what they sent before
  assert.equal(plan.discoverQuery({ city: 'Bodrum', adults: 2, from: '2026-12-20', page: 0, sort: 'price', childrenAges: [] }),
    plan.discoverQuery({ city: 'Bodrum', adults: 2, from: '2026-12-20', page: 0, sort: 'price' }));
  assert.equal(plan.calendarQuery({ from: '2026-12-20', adults: 2 }), 'from=2026-12-20&days=60&adults=2&rooms=1');
  assert.equal(plan.calendarQuery({ from: '2026-12-20', adults: 2, childrenAges: [4, 1] }), 'from=2026-12-20&days=60&adults=2&rooms=1&childrenAges=4&childrenAges=1');
});

test('package origin airports: one preselected, several are choices', () => {
  const esb = { iataCode: 'ESB', name: 'Esenboğa', city: 'Ankara' };
  const ist = { iataCode: 'IST', name: 'İstanbul', city: 'İstanbul' };
  const saw = { iataCode: 'SAW', name: 'Sabiha Gökçen', city: 'İstanbul' };
  assert.deepEqual(pkg.originAirportChoice([esb, esb]), { preselect: esb, choices: [] });
  assert.deepEqual(pkg.originAirportChoice([ist, saw]), { preselect: null, choices: [ist, saw] });
  assert.deepEqual(pkg.originAirportChoice([]), { preselect: null, choices: [] });
});

test('the cart tag follows the package hotel', () => {
  const hotel = label => ({ vertical: 'HOTEL', label });
  const car = { vertical: 'CAR', label: 'Fiat Egea' };
  assert.equal(pkg.tagFollowsHotel([car], 'Deniz Otel'), true);
  assert.equal(pkg.tagFollowsHotel([hotel('Deniz Otel - Deniz manzaralı'), car], 'Deniz Otel'), true);
  assert.equal(pkg.tagFollowsHotel([hotel('Dağ Otel - Standart')], 'Deniz Otel'), false);
  assert.equal(pkg.tagFollowsHotel([hotel('Dağ Otel - Standart')], null), true);
  assert.equal(pkg.parseTagHotel('{"id":"p1","title":"T","hotelName":"Deniz Otel"}'), 'Deniz Otel');
  assert.equal(pkg.parseTagHotel('{"id":"p1","title":"T"}'), null);
  assert.deepEqual(pkg.parseTag('{"id":"p1","title":"T","hotelName":"Deniz Otel"}'), { id: 'p1', title: 'T' });
});

test('persona y9: the party of a hotel offer travels with the plan and is named at the total', () => {
  assert.deepEqual(m.quotePartyAges([6]), { childAges: [6], infantAges: [] });
  assert.deepEqual(m.quotePartyAges([6, 1, 0, 18]), { childAges: [6], infantAges: [1, 0] });
  assert.deepEqual(m.quotePartyAges(undefined), { childAges: [], infantAges: [] });
  assert.equal(m.quotePartyLine(2, [6]), '2 yetişkin, 1 çocuk için');
  assert.equal(m.quotePartyLine(2, []), '2 yetişkin için');
});
