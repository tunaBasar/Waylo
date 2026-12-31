import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const toUrl = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const transpile = src => ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const apiStub = 'const api = { get: async (url) => globalThis.__apiGet(url), getWithTotal: async (url) => globalThis.__apiGetWithTotal(url) };\n';
const stripApi = src => apiStub + src.replace(/import \{[^}]+\} from '\.\/api';\n?/, '');

const placesSrc = await readFile(new URL('../src/lib/places.ts', import.meta.url), 'utf8');
const placesUrl = toUrl(transpile(stripApi(placesSrc)));
const planSrc = await readFile(new URL('../src/lib/plan.ts', import.meta.url), 'utf8');
const shortDateUrl = `data:text/javascript;base64,${Buffer.from(ts.transpileModule(await readFile(new URL('../src/lib/short-date.ts', import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString('base64')}`;
const roomsUrl = toUrl(transpile(await readFile(new URL('../src/lib/rooms.ts', import.meta.url), 'utf8')));
const m = await import(toUrl(transpile(stripApi(planSrc).replace("from './places'", `from '${placesUrl}'`).replaceAll("from './rooms'", `from '${roomsUrl}'`).replace("from './short-date'", `from '${shortDateUrl}'`))));

const day = (date, amount) => ({ date, available: amount != null, price: amount == null ? null : { amount, currency: 'TRY' } });

test('compactPrice rounds and uses dot thousands separators', () => {
  assert.equal(m.compactPrice(1250), '1.250');
  assert.equal(m.compactPrice(999.6), '1.000');
  assert.equal(m.compactPrice(85), '85');
  assert.equal(m.compactPrice(1234567), '1.234.567');
});

test('dayCellLabel: price with TL, full days "dolu"', () => {
  assert.equal(m.dayCellLabel(day('2026-12-12', 1250)), '12 Aralık, 1.250 TL');
  assert.equal(m.dayCellLabel(day('2026-12-12', null)), '12 Aralık, dolu');
  assert.equal(m.dayCellLabel({ date: '2026-02-03', available: true, price: { amount: 10, currency: 'EUR' } }), '3 Şubat, 10 EUR');
});

test('rangeError: every night of the range must be available', () => {
  const days = [day('2026-12-01', 100), day('2026-12-02', 100), day('2026-12-03', null), day('2026-12-04', 100)];
  assert.equal(m.rangeError(days, '2026-12-01', '2026-12-03'), null); // check-out day may be full
  assert.equal(m.rangeError(days, '2026-12-01', '2026-12-04'), m.RANGE_UNAVAILABLE_TEXT);
  assert.equal(m.rangeError(days, '2026-12-04', '2026-12-06'), m.RANGE_UNAVAILABLE_TEXT); // outside the calendar
  assert.equal(m.rangeError(days, '2026-12-02', '2026-12-02'), m.RANGE_ORDER_TEXT);
  assert.equal(m.RANGE_UNAVAILABLE_TEXT, 'Seçtiğiniz aralıkta müsait olmayan gece var.');
});

test('clickDay: first click check-in, later click check-out, bad range keeps it with the error', () => {
  const days = [day('2026-12-01', 100), day('2026-12-02', 100), day('2026-12-03', null), day('2026-12-04', 100)];
  let r = m.clickDay({ checkIn: null, checkOut: null }, days[0], days);
  assert.deepEqual(r, { range: { checkIn: '2026-12-01', checkOut: null }, error: null });
  r = m.clickDay(r.range, days[2], days);
  assert.deepEqual(r.range, { checkIn: '2026-12-01', checkOut: '2026-12-03' });
  const bad = m.clickDay({ checkIn: '2026-12-01', checkOut: null }, days[3], days);
  assert.deepEqual(bad, { range: { checkIn: '2026-12-01', checkOut: null }, error: m.RANGE_UNAVAILABLE_TEXT });
  // after a full range, a click restarts; a full day cannot be a check-in
  assert.deepEqual(m.clickDay(r.range, days[1], days).range, { checkIn: '2026-12-02', checkOut: null });
  assert.deepEqual(m.clickDay({ checkIn: null, checkOut: null }, days[2], days).range, { checkIn: null, checkOut: null });
  assert.equal(m.isDayClickable(days[2], { checkIn: null, checkOut: null }), false);
  assert.equal(m.isDayClickable(days[2], { checkIn: '2026-12-01', checkOut: null }), true);
  assert.equal(m.inRange('2026-12-02', r.range), true);
  assert.equal(m.inRange('2026-12-04', r.range), false);
});

test('monthGrid pads to Monday and splits months', () => {
  // 2026-11-29 is a Sunday, 2026-12-01 a Tuesday
  const grid = m.monthGrid([day('2026-11-29', 1), day('2026-11-30', 1), day('2026-12-01', 1)]);
  assert.equal(grid.length, 2);
  assert.equal(grid[0].title, 'Kasım 2026');
  assert.equal(grid[0].cells.filter(c => c === null).length, 6);
  assert.equal(grid[0].cells.length, 8);
  assert.equal(grid[1].title, 'Aralık 2026');
  assert.equal(grid[1].cells.filter(c => c === null).length, 1);
  assert.equal(m.dayNumber('2026-12-01'), 1);
});

test('date texts and shifting', () => {
  assert.equal(m.ddMM('2026-01-05'), '05.01');
  assert.equal(m.stayText('2026-12-30', '2027-01-02'), '30.12.2026 - 02.01.2027 · 3 gece');
  assert.equal(m.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(m.shiftDate('2026-12-10', -1, '2026-12-10'), null);
  assert.equal(m.shiftDate('2026-12-10', 1, '2026-12-10'), '2026-12-11');
});

test('query builders follow the contract', () => {
  const q = new URLSearchParams(m.discoverQuery({ city: ' İzmir ', adults: 2, from: '2026-11-29', page: 1, sort: 'rating' }));
  assert.deepEqual(Object.fromEntries(q), { city: 'İzmir', adults: '2', from: '2026-11-29', days: '30', page: '1', size: '10', sort: 'rating' });
  assert.deepEqual(Object.fromEntries(new URLSearchParams(m.calendarQuery({ from: '2026-11-29', adults: 3 }))),
    { from: '2026-11-29', days: '60', adults: '3', rooms: '1' });
  assert.equal(m.planUrl('Muğla', 4, '2026-12-29'), `/plan?city=${encodeURIComponent('Muğla')}&adults=4&from=2026-12-29`);
  assert.equal(m.parseFrom('2026-12-29', '2026-11-29'), '2026-12-29');
  assert.equal(m.parseFrom('2026-11-01', '2026-11-29'), '2026-11-29');
  assert.equal(m.parseFrom('bad', '2026-11-29'), '2026-11-29');
  assert.equal(m.windowText('2026-11-29', '2026-11-29'), 'Önümüzdeki 30 gün');
  assert.equal(m.windowText('2026-12-29', '2026-11-29'), '1-2 ay sonra');
  assert.equal(m.windowText('2027-01-28', '2026-11-29'), '2-3 ay sonra');
  assert.equal(m.windowText('2026-12-01', '2026-11-29'), '01.12.2026 itibarıyla 30 gün');
  assert.equal(m.legQuery('ESB', 'ADB', '2026-12-01'), 'from=ESB&to=ADB&date=2026-12-01');
  assert.equal(m.parseSort('stars'), 'stars');
  assert.equal(m.parseSort('x'), 'price');
  assert.equal(m.clampAdults('12'), 10);
  assert.equal(m.clampAdults('0'), 1);
  assert.equal(m.clampAdults(undefined), 2);
});

test('planApi calls the contract URLs and discover reads the total', async () => {
  const urls = [];
  globalThis.__apiGet = async url => { urls.push(url); return { data: [] }; };
  globalThis.__apiGetWithTotal = async url => { urls.push(url); return { body: { data: [] }, total: 7 }; };
  const res = await m.planApi.discover({ city: 'Antalya', adults: 2, from: '2026-11-29', page: 0, sort: 'price' });
  assert.equal(res.total, 7);
  await m.planApi.calendar('h 1', { from: '2026-11-29', adults: 2 });
  await m.planApi.airports('İzmir');
  await m.planApi.terminals('İzmir');
  await m.planApi.branches('İzmir');
  assert.ok(urls[0].startsWith('/api/hotels/discover?city=Antalya&'));
  assert.ok(urls[1].startsWith('/api/hotels/h%201/calendar?from=2026-11-29'));
  assert.ok(urls[2].startsWith('/api/airports/search?q='));
  assert.ok(urls[3].startsWith('/api/bus-terminals?q='));
  assert.ok(urls[4].startsWith('/api/car-branches?q='));
});

test('places of the hotel city match with Turkish folding', () => {
  const airports = [{ iataCode: 'ADB', name: 'İzmir Adnan Menderes', city: 'İzmir' }, { iataCode: 'ESB', name: 'Esenboğa', city: 'Ankara' }];
  assert.deepEqual(m.airportsForCity(airports, 'izmir').map(a => a.iataCode), ['ADB']);
  assert.equal(m.busCityFor([{ city: 'Ankara' }, { city: 'İzmir' }], 'IZMIR'), 'İzmir');
  assert.equal(m.busCityFor([{ city: 'Ankara' }], 'Muğla'), null);
  assert.deepEqual(m.branchesForCity([{ id: 'a', name: 'A', city: 'Muğla' }, { id: 'b', name: 'B', city: 'Bodrum' }], 'mugla').map(b => b.id), ['a']);
  assert.deepEqual(m.carTimes('2026-12-01', '2026-12-04'), { pickupDate: '2026-12-01', pickupTime: '12:00', returnDate: '2026-12-04', returnTime: '10:00' });
});

test('cart progress is derived from the cart items', () => {
  const items = [
    { id: '1', vertical: 'HOTEL', label: 'Deniz Otel - Double', amount: 1, currency: 'TRY', request: { quoteId: 'q' } },
    { id: '2', vertical: 'FLIGHT', label: 'TK1', amount: 1, currency: 'TRY', request: { offerId: 'f1' } },
    { id: '3', vertical: 'CAR', label: 'Egea', amount: 1, currency: 'TRY', request: { pickupAt: '2026-12-01T12:00:00', returnAt: '2026-12-04T10:00:00' } },
    { id: '4', vertical: 'BUS', label: 'Ankara - İzmir koltuk 3', amount: 1, currency: 'TRY', request: {} },
  ];
  assert.equal(m.busInCart(items, 'ankara', 'izmir'), true);
  assert.equal(m.busInCart(items, 'İzmir', 'Ankara'), false);
  assert.equal(m.carInCart(items, '2026-12-02', '2026-12-04'), false);
});

test('bus legs match by route and the trip ids listed for the leg date', () => {
  const items = [{ id: '4', vertical: 'BUS', label: 'Ankara - İzmir koltuk 3', amount: 1, currency: 'TRY', request: { tripId: 't1' } }];
  assert.equal(m.busLegInCart(items, 'ankara', 'izmir', ['t0', 't1']), true);
  assert.equal(m.busLegInCart(items, 'ankara', 'izmir', ['t2']), false);
  assert.equal(m.busLegInCart(items, 'İzmir', 'Ankara', ['t1']), false);
});

test('parsePlan keeps valid fields and drops malformed ones', () => {
  const full = { city: 'İzmir', adults: 3, hotel: { id: 'h', name: 'N', city: 'İzmir' }, from: '2026-11-29', checkIn: '2026-12-01', checkOut: '2026-12-03', transport: 'BUS' };
  assert.deepEqual(m.parsePlan(JSON.stringify(full)), full);
  assert.deepEqual(m.parsePlan(JSON.stringify({ city: 'A', adults: 50, hotel: { id: 'h' }, checkIn: '2026-12-03', checkOut: '2026-12-01', transport: 'BOAT' })),
    { city: 'A', adults: 10 });
  assert.equal(m.parsePlan(null), null);
  assert.equal(m.parsePlan('{bad'), null);
  assert.equal(m.parsePlan(JSON.stringify({ adults: 2 })), null);
});

test('budget: maxPrice in discover query, plan url, parsing, texts', () => {
  const q = new URLSearchParams(m.discoverQuery({ city: 'Antalya', adults: 2, from: '2026-11-29', page: 0, sort: 'price', maxPrice: 3000 }));
  assert.equal(q.get('maxPrice'), '3000');
  assert.equal(new URLSearchParams(m.discoverQuery({ city: 'Antalya', adults: 2, from: '2026-11-29', page: 0, sort: 'price', maxPrice: null })).has('maxPrice'), false);
  assert.equal(m.planUrl('Muğla', 4, '2026-12-29', 1500), `/plan?city=${encodeURIComponent('Muğla')}&adults=4&from=2026-12-29&maxPrice=1500`);
  assert.equal(m.parseMaxPrice('5000'), 5000);
  assert.equal(m.parseMaxPrice('4000'), null);
  assert.equal(m.parseMaxPrice(null), null);
  assert.deepEqual(m.PLAN_BUDGETS.map(b => b.label), ['Fark etmez', "1.500 TL'ye kadar", "3.000 TL'ye kadar", "5.000 TL'ye kadar"]);
  assert.equal(m.budgetText(3000), ' · en fazla 3.000 TL/gece');
  assert.equal(m.budgetText(null), '');
  assert.equal(m.emptyText(1500), m.EMPTY_BUDGET_TEXT);
  assert.equal(m.emptyText(null), m.EMPTY_TEXT);
  assert.equal(m.parsePlan(JSON.stringify({ city: 'Antalya', adults: 2, maxPrice: 3000 })).maxPrice, 3000);
  assert.equal(m.parsePlan(JSON.stringify({ city: 'Antalya', adults: 2, maxPrice: 7 })).maxPrice, undefined);
});

test('istanbulDay: local Istanbul day of an instant', () => {
  assert.equal(m.istanbulDay('2026-12-11T21:30:00Z'), '2026-12-12');
  assert.equal(m.istanbulDay('2026-12-12T11:45:00+03:00'), '2026-12-12');
  assert.equal(m.istanbulDay('2026-12-12T11:45:00'), '2026-12-12');
});

test('offersInCart: matches flight number and departure day, old items without trip never match', () => {
  const offers = [
    { offerId: 'a', flightNumber: 'WD5335', departureTime: '2026-12-12T08:45:00Z' },
    { offerId: 'b', flightNumber: 'WD5335', departureTime: '2026-12-13T08:45:00Z' },
    { offerId: 'c', flightNumber: 'WD9', departureTime: '2026-12-12T08:45:00Z' },
  ];
  const withTrip = { id: '1', vertical: 'FLIGHT', label: 'x', amount: 1, currency: 'TRY', request: { offerId: 'old' }, trip: { flightNumber: 'WD5335', departureDate: '2026-12-12' } };
  const old = { id: '2', vertical: 'FLIGHT', label: 'y', amount: 1, currency: 'TRY', request: { offerId: 'c' } };
  assert.deepEqual(m.offersInCart([withTrip, old], offers).map(o => o.offerId), ['a']);
  assert.deepEqual(m.offersInCart([old], offers), []);
  assert.deepEqual(m.offersInCart([], offers), []);
});

test('offersInCart/legCartEntries: cabin separates rows, one header entry per cart item, legacy item without cabin matches both', () => {
  const offers = [
    { offerId: 'e', flightNumber: 'WD5335', departureTime: '2026-12-12T08:45:00Z', cabin: 'ECONOMY' },
    { offerId: 'b', flightNumber: 'WD5335', departureTime: '2026-12-12T08:45:00Z', cabin: 'BUSINESS' },
  ];
  const mk = (id, cabin) => ({ id, vertical: 'FLIGHT', label: 'x', amount: 1, currency: 'TRY', request: {}, trip: { flightNumber: 'WD5335', departureDate: '2026-12-12', ...(cabin ? { cabin } : {}) } });
  assert.deepEqual(m.offersInCart([mk('1', 'ECONOMY')], offers).map(o => o.offerId), ['e']);
  assert.deepEqual(m.legCartEntries([mk('1', 'ECONOMY')], offers).map(e => e.cabin), ['ECONOMY']);
  assert.equal(m.legCartEntries([mk('1', 'ECONOMY'), mk('2', 'BUSINESS')], offers).length, 2);
  assert.deepEqual(m.offersInCart([mk('3')], offers).map(o => o.offerId), ['e', 'b']);
  assert.equal(m.legCartEntries([mk('3')], offers).length, 1);
});

test('planErrorText maps past-date codes to Turkish text, keeps other messages', () => {
  const text = 'Seçilen tarih geçmişte kaldı. Lütfen tarihi yenileyin.';
  assert.equal(m.planErrorText('INVALID_DATES', 'from cannot be in the past'), text);
  assert.equal(m.planErrorText('INVALID_DATE_RANGE', 'x'), text);
  assert.equal(m.planErrorText('OTHER', 'server says no'), 'server says no');
  assert.equal(m.planErrorText(null, 'plain'), 'plain');
});

test('legQuery carries adults, flightLegAdults caps at 9, busPlanHint', () => {
  assert.equal(m.legQuery('ESB', 'ADB', '2026-12-01', 2), 'from=ESB&to=ADB&date=2026-12-01&adults=2');
  assert.equal(m.flightLegAdults(2), 2);
  assert.equal(m.flightLegAdults(12), 9);
  assert.equal(m.flightLegAdults(0), 1);
  assert.equal(m.FLIGHT_LEG_LIMIT_NOTE, 'Uçak ayağı en fazla 9 yolcu için aranır.');
  // PERSONA-FIXES 12.2: the hint names the party; old links with only `adults` keep working.
  const get = o => k => o[k] ?? null;
  assert.equal(m.busPlanHint(get({ adults: '3' })), 'Planınızda 3 yetişkin var: 3 koltuk seçin.');
  assert.equal(m.busPlanHint(get({})), null);
  assert.equal(m.busPlanHint(get({ adults: '0' })), null);
  assert.equal(m.busPlanHint(get({ adults: 'abc' })), null);
});

// Same cases as mobile __tests__/plan-travel.test.ts (PERSONA-FIXES 12.1, 12.2, 12.3, 12.9).
const P = { get: o => k => o[k] ?? null };

test('12.2 bus party: seats for adults and children, a baby on a lap, link carries the party', () => {
  const fam = m.parseBusParty(P.get({ adults: '2', children: '1', infants: '1' }));
  assert.deepEqual(fam, { adults: 2, children: 1, infants: 1 });
  assert.equal(m.busSeatsNeeded(fam), 3);
  assert.equal(m.busPartyHint(fam), 'Planınızda 2 yetişkin, 1 çocuk, 1 bebek var: 3 koltuk seçin. Bebek kucakta yolculuk eder.');
  assert.equal(m.busPartyHint({ adults: 2, children: 1, infants: 0 }), 'Planınızda 2 yetişkin, 1 çocuk var: 3 koltuk seçin.');
  assert.equal(m.busPartyHint({ adults: 1, children: 0, infants: 1 }), 'Planınızda 1 yetişkin, 1 bebek var: 1 koltuk seçin. Bebek kucakta yolculuk eder.');
  assert.deepEqual(m.parseBusParty(P.get({ adults: '1', infants: '3' })), { adults: 1, children: 0, infants: 1 });
  assert.equal(m.parseBusParty(P.get({ children: '2' })), null);
  assert.equal(m.legQuery('Ankara', 'Antalya', '2027-01-20', 2, { children: 1, infants: 1 }), 'from=Ankara&to=Antalya&date=2027-01-20&adults=2&children=1&infants=1');
  assert.equal(m.legQuery('Antalya', 'Ankara', '2027-01-23', 2, { ret: true }), 'from=Antalya&to=Ankara&date=2027-01-23&adults=2&leg=return');
  assert.deepEqual(m.planBusParams(P.get({ adults: '2', children: '1', leg: 'return', sort: 'price' })), { adults: '2', children: '1', leg: 'return' });
  assert.deepEqual(m.planBusParams(P.get({ leg: 'return' })), {});
  assert.equal(m.busSeatShortText(3, 2), 'Planınızda 3 kişi için koltuk gerekiyor, bu seferde 2 koltuk seçtiniz.');
  assert.equal(m.busSeatShortText(3, 3), null);
});

test('12.3 travel days against hotel nights: first night on the road, last night missed', () => {
  assert.equal(m.arrivalNightText('2027-01-20', '2027-01-21T05:00'), "Otele 21.01 saat 05:00'ten sonra varırsınız, 20.01 gecesi yolda geçer.");
  assert.equal(m.arrivalNightText('2027-01-20', '2027-01-20T23:30'), null);
  assert.equal(m.returnNightText('2027-01-23', '2027-01-22T21:00'), 'Dönüşünüz 22.01, otel çıkışınız 23.01: son gece otelde kalmazsınız.');
  assert.equal(m.returnNightText('2027-01-23', '2027-01-23T10:00'), null);
  assert.equal(m.clockFrom('05:00'), "05:00'ten");
  assert.equal(m.clockFrom('21:30'), "21:30'dan");
  assert.equal(m.clockFrom('06:40'), "06:40'tan");
  assert.equal(m.clockFrom('09:00'), "09:00'dan");
  assert.equal(m.clockFrom('12:00'), "12:00'den");
  assert.equal(m.BUS_NEXT_DAY_TEXT, 'Ertesi gün varır, ilk gece yolda geçer');
  assert.equal(m.arrivesAfterCheckIn('2027-01-20', '2027-01-20T21:00:00', '2027-01-21T05:00:00'), true);
  assert.equal(m.arrivesAfterCheckIn('2027-01-20', '2027-01-20T08:00:00', '2027-01-20T16:00:00'), false);
  assert.equal(m.arrivesAfterCheckIn('2027-01-20', '2027-01-23T21:00:00', '2027-01-24T05:00:00'), false);
  assert.equal(m.arrivesAfterCheckIn(null, '2027-01-20T21:00:00', '2027-01-21T05:00:00'), false);
});

test('12.2/12.3 legNotes under a planned bus or flight item; 12.9 phone of the outbound bus', () => {
  const plan = { city: 'Antalya', adults: 2, childAges: [14], infantAges: [1], checkIn: '2027-01-20', checkOut: '2027-01-23', hotel: { id: 'h', name: 'H', city: 'Antalya' } };
  const bus = (id, label, departAt, arriveAt, seats, phone) => ({ id, vertical: 'BUS', label, amount: 1, currency: 'TRY',
    when: { departAt, arriveAt, from: '', to: '' }, request: { tripId: 't', passengers: Array.from({ length: seats }, () => ({})), ...(phone ? { contactPhone: phone } : {}) } });
  const out = bus('o', 'Ankara - Antalya koltuk 3, 4', '2027-01-20T21:00', '2027-01-21T05:00', 2, '05321234567');
  assert.deepEqual(m.legNotes(out, plan), [
    'Planınızda 3 kişi için koltuk gerekiyor, bu seferde 2 koltuk seçtiniz.',
    "Otele 21.01 saat 05:00'ten sonra varırsınız, 20.01 gecesi yolda geçer.",
  ]);
  const back = bus('r', 'Antalya - Ankara koltuk 1, 2, 3', '2027-01-22T21:00', '2027-01-23T05:00', 3);
  assert.deepEqual(m.legNotes(back, plan), ['Dönüşünüz 22.01, otel çıkışınız 23.01: son gece otelde kalmazsınız.']);
  assert.deepEqual(m.legNotes(bus('x', 'Ankara - İzmir koltuk 1', '2027-01-20T21:00', '2027-01-21T05:00', 1), plan), []);
  assert.deepEqual(m.legNotes(out, null), []);
  const flight = { id: 'f', vertical: 'FLIGHT', label: 'x', amount: 1, currency: 'TRY', request: {}, trip: { flightNumber: 'TK1', departureDate: '2027-01-22' },
    when: { departAt: '2027-01-22T19:00', arriveAt: '2027-01-22T20:10', from: 'AYT', to: 'ESB' } };
  assert.deepEqual(m.legNotes(flight, { ...plan, origin: { mode: 'FLIGHT', value: 'ESB', text: 'Ankara' } }), ['Dönüşünüz 22.01, otel çıkışınız 23.01: son gece otelde kalmazsınız.']);
  assert.equal(m.outboundBusPhone([out, back], plan), '05321234567');
  assert.equal(m.outboundBusPhone([back], plan), '');
  assert.equal(m.busDateLabel(P.get({ adults: '2', leg: 'return' })), 'Dönüş tarihi');
  assert.equal(m.busDateLabel(P.get({ leg: 'return' })), 'Tarih');
});

test('12.1 the district survives the planner: url, heading, stored plan', () => {
  assert.equal(m.planUrl('Antalya', 2, '2027-01-01', null, 'Kaş'), '/plan?city=Antalya&adults=2&from=2027-01-01&area=Ka%C5%9F');
  assert.equal(m.planUrl('Antalya', 2, '2027-01-01'), '/plan?city=Antalya&adults=2&from=2027-01-01');
  assert.equal(m.planListHeading('Antalya', 'Kaş'), 'Kaş (Antalya) otelleri');
  assert.equal(m.planListHeading('Antalya', null), 'Antalya otelleri');
  assert.equal(m.parsePlan(JSON.stringify({ city: 'Antalya', area: 'Kaş', adults: 2 })).area, 'Kaş');
  assert.equal(m.parsePlan(JSON.stringify({ city: 'Antalya', adults: 2 })).area, undefined);
});

test('legCartEntries carry the passenger count, legEntryText shows it only above 1', () => {
  const offers = [{ offerId: 'e', flightNumber: 'WD5335', departureTime: '2026-12-12T08:45:00Z', cabin: 'ECONOMY' }];
  const mk = (id, passengers) => ({ id, vertical: 'FLIGHT', label: 'x', amount: 1, currency: 'TRY', request: {}, trip: { flightNumber: 'WD5335', departureDate: '2026-12-12', cabin: 'ECONOMY', ...(passengers ? { passengers } : {}) } });
  const two = m.legCartEntries([mk('1', 2)], offers)[0];
  assert.equal(two.passengers, 2);
  assert.equal(m.legEntryText(two, '11:45', 'Ekonomi'), 'WD5335 11:45 Ekonomi, 2 yolcu');
  const old = m.legCartEntries([mk('2')], offers)[0];
  assert.equal(old.passengers, 1);
  assert.equal(m.legEntryText(old, '11:45', 'Ekonomi'), 'WD5335 11:45 Ekonomi');
});

test('savedOrigin and parsePlan keep the origin only for the chosen mode', () => {
  const raw = JSON.stringify({ city: 'Antalya', adults: 2, transport: 'FLIGHT', origin: { mode: 'FLIGHT', value: 'IST', text: 'İstanbul (IST)', dest: 'AYT' } });
  const plan = m.parsePlan(raw);
  assert.deepEqual(plan.origin, { mode: 'FLIGHT', value: 'IST', text: 'İstanbul (IST)', dest: 'AYT' });
  assert.equal(m.savedOrigin(plan, 'FLIGHT').value, 'IST');
  assert.equal(m.savedOrigin(plan, 'BUS'), null);
  assert.equal(m.savedOrigin(plan, undefined), null);
  assert.equal(m.savedOrigin(null, 'FLIGHT'), null);
  const bad = m.parsePlan(JSON.stringify({ city: 'Antalya', adults: 1, origin: { mode: 'CAR', value: 'x', text: 'y' } }));
  assert.equal(bad.origin, undefined);
  const noDest = m.parsePlan(JSON.stringify({ city: 'Antalya', adults: 1, origin: { mode: 'BUS', value: 'Ankara', text: 'Ankara' } }));
  assert.deepEqual(noDest.origin, { mode: 'BUS', value: 'Ankara', text: 'Ankara' });
});

test('cartLegs tells outbound from return by flight day and bus route; legStatusText words it', () => {
  const plan = { checkIn: '2026-12-10', checkOut: '2026-12-13', hotel: { city: 'Antalya' } };
  const flight = (id, departureDate) => ({ id, vertical: 'FLIGHT', label: id, amount: 1, currency: 'TRY', trip: { flightNumber: 'X1', departureDate }, request: { offerId: id } });
  const bus = (id, label) => ({ id, vertical: 'BUS', label, amount: 1, currency: 'TRY', request: { tripId: id } });
  assert.deepEqual(m.cartLegs([], plan), { outbound: false, ret: false });
  assert.deepEqual(m.cartLegs([flight('a', '2026-12-10')], plan), { outbound: true, ret: false });
  assert.deepEqual(m.cartLegs([flight('a', '2026-12-09'), flight('b', '2026-12-13')], plan), { outbound: true, ret: true });
  assert.deepEqual(m.cartLegs([flight('b', '2026-12-13')], plan), { outbound: false, ret: true });
  assert.deepEqual(m.cartLegs([flight('c', '2026-12-11')], plan), { outbound: false, ret: false });
  assert.deepEqual(m.cartLegs([bus('t1', 'İstanbul - Antalya koltuk 3')], plan), { outbound: true, ret: false });
  assert.deepEqual(m.cartLegs([bus('t2', 'ANTALYA - Ankara koltuk 5')], plan), { outbound: false, ret: true });
  assert.deepEqual(m.cartLegs([bus('t3', 'Ankara - Izmir koltuk 5')], plan), { outbound: false, ret: false });
  assert.deepEqual(m.cartLegs([flight('a', '2026-12-10')], null), { outbound: false, ret: false });
  assert.equal(m.legStatusText({ outbound: false, ret: false }), null);
  assert.equal(m.legStatusText({ outbound: true, ret: false }), 'Gidiş seferiniz sepette.');
  assert.equal(m.legStatusText({ outbound: false, ret: true }), 'Dönüş seferiniz sepette.');
  assert.equal(m.legStatusText({ outbound: true, ret: true }), 'Gidiş ve dönüş seferleriniz sepette.');
  assert.equal(m.RETURN_PROMPT, 'Dönüş seferinizi seçin');
  assert.equal(m.RETURN_LATER, 'Dönüşü sonra seçerim');
});
// ── PERSONA-FIXES 13: several rooms in one booking ─────────────────────────

test('13 roomsForParty: four people a room, never more than the adults or 10', () => {
  assert.equal(m.roomsForParty(2, 0), 1);
  assert.equal(m.roomsForParty(2, 2), 1);
  assert.equal(m.roomsForParty(3, 2), 2);
  assert.equal(m.roomsForParty(5, 0), 2);
  assert.equal(m.roomsForParty(1, 5), 1);
  assert.equal(m.roomsForParty(2, 8), 2);
  assert.equal(m.roomsForParty(10, 8), 5);
  assert.equal(m.roomsForParty(10, 40), 10);
  assert.equal(m.roomsForParty(0, 0), 1);
});

test('13 roomSplitText: from two rooms on, equal or numbered', () => {
  assert.equal(m.roomSplitText(null), null);
  assert.equal(m.roomSplitText([{ adults: 2, children: 0 }]), null);
  assert.equal(m.roomSplitText([{ adults: 2, children: 0 }, { adults: 2, children: 0 }]), 'Her odada 2 yetişkin');
  assert.equal(m.roomSplitText([{ adults: 2, children: 1 }, { adults: 2, children: 1 }]), 'Her odada 2 yetişkin, 1 çocuk');
  assert.equal(m.roomSplitText([{ adults: 3, children: 0 }, { adults: 2, children: 0 }]), '1. oda: 3 yetişkin, 2. oda: 2 yetişkin');
  assert.equal(m.roomSplitText([{ adults: 2, children: 1 }, { adults: 2, children: 0 }]), '1. oda: 2 yetişkin, 1 çocuk, 2. oda: 2 yetişkin');
});

test('13 rooms texts and nightly label', () => {
  assert.equal(m.nightlyForText(1), 'gecelik');
  assert.equal(m.nightlyForText(2), '2 oda, gecelik');
  assert.equal(m.roomsSubtitle(1), '');
  assert.equal(m.roomsSubtitle(2), ' · 2 oda');
});

test('13 planRooms follows the party until changed, kept between 1 and min(10, adults)', () => {
  assert.equal(m.planRooms({ adults: 6 }), 2);
  assert.equal(m.planRooms({ adults: 2, childAges: [5, 6, 7], infantAges: [1] }), 2);
  assert.equal(m.planRooms({ adults: 6, rooms: 3 }), 3);
  assert.equal(m.planRooms({ adults: 2, rooms: 5 }), 2);
  assert.equal(m.planRooms({ adults: 4, rooms: 0 }), 1);
  assert.equal(m.parsePlanRooms(null, 5, 0), 2);
  assert.equal(m.parsePlanRooms('3', 5, 0), 3);
  assert.equal(m.parsePlanRooms('abc', 5, 0), 2);
  assert.equal(m.customRooms(2, 5, 0), undefined);
  assert.equal(m.customRooms(3, 5, 0), 3);
});

test('13 URL round trip: rooms travels in plan, discover and calendar queries, left out when default', () => {
  assert.equal(m.planUrl('Antalya', 6, '2027-01-05', null, null, 3), '/plan?city=Antalya&adults=6&from=2027-01-05&rooms=3');
  assert.equal(m.planUrl('Antalya', 6, '2027-01-05', null, null, undefined), '/plan?city=Antalya&adults=6&from=2027-01-05');
  const url = new URL(`http://x${m.planUrl('Antalya', 6, '2027-01-05', 3000, 'Kaş', 3)}`);
  assert.equal(m.parsePlanRooms(url.searchParams.get('rooms'), 6, 0), 3);
  const d = new URLSearchParams(m.discoverQuery({ city: 'Antalya', adults: 6, rooms: 3, from: '2027-01-05', page: 0, sort: 'price' }));
  assert.equal(d.get('rooms'), '3');
  assert.equal(new URLSearchParams(m.discoverQuery({ city: 'Antalya', adults: 2, from: '2027-01-05', page: 0, sort: 'price' })).get('rooms'), null);
  assert.equal(new URLSearchParams(m.calendarQuery({ from: '2027-01-05', adults: 6, rooms: 3 })).get('rooms'), '3');
  assert.equal(new URLSearchParams(m.calendarQuery({ from: '2027-01-05', adults: 2 })).get('rooms'), '1');
});

test('13 saved plan without rooms still loads, own rooms is kept and clamped by the adults', () => {
  const old = m.parsePlan(JSON.stringify({ city: 'Antalya', adults: 5 }));
  assert.equal(old.rooms, undefined);
  assert.equal(m.planRooms(old), 2);
  assert.equal(m.parsePlan(JSON.stringify({ city: 'Antalya', adults: 5, rooms: 3 })).rooms, 3);
  assert.equal(m.parsePlan(JSON.stringify({ city: 'Antalya', adults: 2, rooms: 5 })).rooms, undefined);
  assert.equal(m.parsePlan(JSON.stringify({ city: 'Antalya', adults: 5, rooms: 'x' })).rooms, undefined);
});

test('13 empty text names the rooms and offers one more while more are possible', () => {
  assert.equal(m.emptyText(null, 2, 6, 0), 'Bu dönemde bu kişi sayısı için 2 odada yer bulunamadı.');
  
  assert.equal(m.emptyText(null, 1, 1), m.EMPTY_TEXT);
  assert.equal(m.emptyText(null, 6, 6), m.EMPTY_TEXT);
  assert.equal(m.emptyText(null, 1, 2, 0), m.EMPTY_TEXT); // a couple in one room: today's text
  assert.equal(m.emptyText(null, 1, 2, 1), 'Bu dönemde bu kişi sayısı için 1 odada yer bulunamadı.');
  assert.equal(m.emptyText(null, 2, 4, 0), m.EMPTY_TEXT);
  assert.equal(m.emptyText(null), m.EMPTY_TEXT);
  assert.equal(m.emptyText(3000, 2, 6), m.EMPTY_BUDGET_TEXT);
});
