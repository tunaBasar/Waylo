import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// Compile hotel-stay.ts, strip the api/types/partner imports, and import via data: URL.
let sequence = 0;
const roomsStub = (await import('node:fs/promises').then(f => f.readFile(new URL('../src/lib/rooms.ts', import.meta.url), 'utf8'))).replace(/export interface RoomGuests[^\n]*\n/, '');
const shortDateSource = await readFile(new URL('../src/lib/short-date.ts', import.meta.url), 'utf8'); // import-free
async function mod() {
  const source = await readFile(new URL('../src/lib/hotel-stay.ts', import.meta.url), 'utf8');
  // Strip the three imports that pull in api, types, partner - replace with a stub for api.
  const stripped = source
    .replace(/import \{ api \} from '@\/lib\/api';\n?/, 'const api = { get: async () => ({}), post: async () => ({}), put: async () => ({}), patch: async () => ({}), del: async () => ({}); };\n')
    .replace(/import type { Hotel } from '@\/lib\/types';\n?/, '')
    .replace(/import type { MealPlan, CancellationPolicy } from '@\/lib\/partner';\n?/, '')
    .replace(/import \{[^}]*\} from '@\/lib\/rooms';\n?/, roomsStub)
    .replace(/import \{[^}]*\} from '@\/lib\/short-date';\n?/, shortDateSource);
  const { outputText } = ts.transpileModule(stripped, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}#${sequence++}`);
}

const m = await mod();

// Helper: build a query and mutate a field for out-of-range testing.
const mk = (overrides = {}) => ({
  checkIn: '2026-10-23',
  checkOut: '2026-10-25',
  rooms: 1,
  adults: 1,
  childrenAges: [],
  ...overrides,
});

// ── todayIso ─────────────────────────────────────────────────────────────
test('todayIso is the Istanbul day (UTC+3), whatever the device zone', async () => {
  const m = await mod();
  assert.strictEqual(m.todayIso(new Date('2026-11-28T20:59:00Z')), '2026-11-28');
  assert.strictEqual(m.todayIso(new Date('2026-11-28T21:00:00Z')), '2026-11-29');
});

test('todayIso at year boundary', async () => {
  const m = await mod();
  assert.strictEqual(m.todayIso(new Date('2026-12-31T20:59:59Z')), '2026-12-31');
  assert.strictEqual(m.todayIso(new Date('2026-12-31T21:00:00Z')), '2027-01-01');
});

// ── addDaysIso ───────────────────────────────────────────────────────────
test('addDaysIso basic', () => {
  assert.strictEqual(m.addDaysIso('2026-10-22', 1), '2026-10-23');
  assert.strictEqual(m.addDaysIso('2026-10-22', 0), '2026-10-22');
  assert.strictEqual(m.addDaysIso('2026-10-22', -1), '2026-10-21');
});

test('addDaysIso month boundary', () => {
  assert.strictEqual(m.addDaysIso('2026-01-31', 1), '2026-02-01');
  assert.strictEqual(m.addDaysIso('2026-02-28', 1), '2026-03-01');
});

test('addDaysIso year boundary', () => {
  assert.strictEqual(m.addDaysIso('2026-12-31', 1), '2027-01-01');
});

test('addDaysIso leap year', () => {
  assert.strictEqual(m.addDaysIso('2024-02-28', 1), '2024-02-29');
  assert.strictEqual(m.addDaysIso('2024-02-29', 1), '2024-03-01');
});

test('addDaysIso large offset', () => {
  assert.strictEqual(m.addDaysIso('2026-01-01', 365), '2027-01-01');
});

// ── nightsBetween ────────────────────────────────────────────────────────
test('nightsBetween basic', () => {
  assert.strictEqual(m.nightsBetween('2026-10-22', '2026-10-23'), 1);
  assert.strictEqual(m.nightsBetween('2026-10-22', '2026-10-25'), 3);
});

test('nightsBetween zero', () => {
  assert.strictEqual(m.nightsBetween('2026-10-22', '2026-10-22'), 0);
});

test('nightsBetween cross month', () => {
  assert.strictEqual(m.nightsBetween('2026-01-30', '2026-02-01'), 2);
});

test('nightsBetween cross year', () => {
  assert.strictEqual(m.nightsBetween('2026-12-30', '2027-01-02'), 3);
});

// ── validateStay ─────────────────────────────────────────────────────────
test('validateStay valid query returns null', () => {
  assert.strictEqual(m.validateStay({
    checkIn: '2026-10-23',
    checkOut: '2026-10-25',
    rooms: 1,
    adults: 2,
    childrenAges: [],
  }, '2026-10-22'), null);
});

test('validateStay past checkIn', () => {
  const err = m.validateStay(mk({ checkIn: '2026-10-20', checkOut: '2026-10-22' }), '2026-10-22');
  assert(err !== null);
  assert(typeof err === 'string' && err.includes('bugünden önce'));
});

test('validateStay checkOut equals checkIn', () => {
  const err = m.validateStay(mk({ checkIn: '2026-10-22', checkOut: '2026-10-22' }), '2026-10-22');
  assert(err !== null);
  assert(typeof err === 'string' && err.includes('sonra'));
});

test('validateStay 30 nights ok, 31 fails', () => {
  assert.strictEqual(m.validateStay({
    checkIn: '2026-10-01',
    checkOut: '2026-10-31',
    rooms: 1,
    adults: 1,
    childrenAges: [],
  }, '2026-10-01'), null);

  assert.strictEqual(m.validateStay({
    checkIn: '2026-10-01',
    checkOut: '2026-11-01',
    rooms: 1,
    adults: 1,
    childrenAges: [],
  }, '2026-10-01') !== null, true);
});

test('validateStay 31 nights fails', () => {
  const err = m.validateStay({
    checkIn: '2026-10-01',
    checkOut: '2026-11-01',
    rooms: 1,
    adults: 1,
    childrenAges: [],
  }, '2026-10-01');
  assert(err !== null);
  assert(typeof err === 'string' && err.includes('gece'));
});

test('validateStay rooms out of range', () => {
  assert(m.validateStay(mk({ rooms: 0 })) !== null);
  assert(m.validateStay(mk({ rooms: 11 })) !== null);
});

test('validateStay adults out of range', () => {
  assert(m.validateStay(mk({ adults: 0 })) !== null);
  assert(m.validateStay(mk({ adults: 21 })) !== null);
});

test('validateStay child age 18 fails, 17 ok', () => {
  const err = m.validateStay({
    checkIn: '2026-10-23',
    checkOut: '2026-10-25',
    rooms: 1,
    adults: 2,
    childrenAges: [18],
  }, '2026-10-22');
  assert(err !== null);
  assert(typeof err === 'string' && err.includes('yaş'));

  assert.strictEqual(m.validateStay({
    checkIn: '2026-10-23',
    checkOut: '2026-10-25',
    rooms: 1,
    adults: 2,
    childrenAges: [17],
  }, '2026-10-22'), null);
});

test('validateStay too many children', () => {
  const ages = Array.from({ length: 11 }, () => 5);
  assert(m.validateStay({
    checkIn: '2026-10-23',
    checkOut: '2026-10-25',
    rooms: 1,
    adults: 1,
    childrenAges: ages,
  }, '2026-10-22') !== null);
});

test('validateStay negative child age', () => {
  assert(m.validateStay({
    checkIn: '2026-10-23',
    checkOut: '2026-10-25',
    rooms: 1,
    adults: 1,
    childrenAges: [-1],
  }, '2026-10-22') !== null);
});

// ── stayQueryString ──────────────────────────────────────────────────────
test('stayQueryString basic', () => {
  const qs = m.stayQueryString({
    checkIn: '2026-10-22',
    checkOut: '2026-10-25',
    rooms: 2,
    adults: 3,
    childrenAges: [],
  });
  assert.strictEqual(qs, 'checkIn=2026-10-22&checkOut=2026-10-25&rooms=2&adults=3');
});

test('stayQueryString repeated childrenAges', () => {
  const qs = m.stayQueryString({
    checkIn: '2026-10-22',
    checkOut: '2026-10-25',
    rooms: 1,
    adults: 2,
    childrenAges: [3, 5],
  });
  assert.strictEqual(qs, 'checkIn=2026-10-22&checkOut=2026-10-25&rooms=1&adults=2&childrenAges=3&childrenAges=5');
});

test('stayQueryString no leading ?', () => {
  assert.ok(!m.stayQueryString({
    checkIn: '2026-10-22',
    checkOut: '2026-10-23',
    rooms: 1,
    adults: 1,
    childrenAges: [],
  }).startsWith('?'));
});

// ── parseStayQuery ───────────────────────────────────────────────────────
test('parseStayQuery round trip', () => {
  const original = {
    checkIn: '2026-10-22',
    checkOut: '2026-10-25',
    rooms: 2,
    adults: 3,
    childrenAges: [3, 5],
  };
  const qs = m.stayQueryString(original);
  const parsed = m.parseStayQuery(new URLSearchParams(qs));
  assert(parsed !== null);
  assert.deepStrictEqual(parsed, original);
});

test('parseStayQuery defaults', () => {
  const params = new URLSearchParams('checkIn=2026-10-22&checkOut=2026-10-25');
  const parsed = m.parseStayQuery(params);
  assert(parsed !== null);
  assert.strictEqual(parsed.rooms, 1);
  assert.strictEqual(parsed.adults, 1);
  assert.deepStrictEqual(parsed.childrenAges, []);
});

test('parseStayQuery missing checkIn returns null', () => {
  assert.strictEqual(m.parseStayQuery(new URLSearchParams('checkOut=2026-10-25')), null);
});

test('parseStayQuery missing checkOut returns null', () => {
  assert.strictEqual(m.parseStayQuery(new URLSearchParams('checkIn=2026-10-22')), null);
});

test('parseStayQuery ignores non-numeric childrenAges', () => {
  const params = new URLSearchParams('checkIn=2026-10-22&checkOut=2026-10-25&childrenAges=3&childrenAges=abc&childrenAges=5');
  const parsed = m.parseStayQuery(params);
  assert(parsed !== null);
  assert.deepStrictEqual(parsed.childrenAges, [3, 5]);
});

test('emptyReasonText explains each reason', async () => {
  const { emptyReasonText } = await mod();
  // the day of the customer's language, never the ISO date of the API
  assert.equal(emptyReasonText({ code: 'NO_STOCK', date: '2027-02-03' }), 'Bu tarihlerde oda kalmadı (03.02.2027)');
  assert.match(emptyReasonText({ code: 'NO_STOCK', date: '2027-02-03' }, undefined, 'en'), /\(03\/02\/2027\)/);
  assert.match(emptyReasonText({ code: 'NO_PRICE_FOR_OCCUPANCY', date: '2026-12-02' }), /fiyat.*02\.12\.2026/);
  assert.match(emptyReasonText({ code: 'NO_ROOM_TYPE_FOR_GROUP', date: null }), /oda tipi/);
  assert.match(emptyReasonText(null), /uygun oda yok/);
});

test('shiftStay keeps the number of nights', async () => {
  const { shiftStay } = await mod();
  assert.deepEqual(shiftStay({ checkIn: '2026-12-01', checkOut: '2026-12-04' }, '2026-12-10'),
    { checkIn: '2026-12-10', checkOut: '2026-12-13' });
});
// ── PERSONA-FIXES 13 ─────────────────────────────────────────────────────

test('13.3 roomsNeeded gives the rooms text, null keeps the 9.2 text', async () => {
  const { emptyReasonText } = await mod();
  assert.equal(emptyReasonText({ code: 'NO_ROOM_TYPE_FOR_GROUP', date: null, roomsNeeded: 3 }), 'Bu otelde bu kişi sayısı için en az 3 oda gerekir.');
  assert.match(emptyReasonText({ code: 'NO_ROOM_TYPE_FOR_GROUP', date: null, roomsNeeded: null, largestRoomGuests: 4, freeRooms: 1 }), /En büyük oda 4 kişilik/);
  assert.equal(emptyReasonText({ code: 'NO_ROOM_TYPE_FOR_GROUP', date: null }), 'Bu grup için uygun oda tipi yok');
});

test('13.3 the button text and helpers of rooms.ts', async () => {
  const r = await mod();
  assert.equal(r.roomsNeededButton(3), '3 odayla göster');
  assert.equal(r.planRoomsEmptyButton(3), '3 odayla ara');
  assert.equal(r.moreRoomsOf(2, 6), 3);
  assert.equal(r.moreRoomsOf(2, 4), null); // four people in two rooms
  assert.equal(r.moreRoomsOf(1, 2, 0), null); // a couple
  assert.equal(r.moreRoomsOf(1, 2, 1), 2);
  assert.equal(r.moreRoomsOf(1, 1, 3), null); // one adult: never more rooms than adults
  assert.equal(r.moreRoomsOf(6, 6), null);
  assert.equal(r.moreRoomsOf(10, 20), null);
  assert.equal(r.listRoomsEmptyText(2), 'Bu tarihlerde bu kişi sayısı için 2 odada yer bulunamadı.');
});

test('13.7 validateStay never allows more rooms than adults', async () => {
  const { validateStay } = await mod();
  const q = { checkIn: '2027-01-10', checkOut: '2027-01-12', rooms: 3, adults: 2, childrenAges: [] };
  assert.equal(validateStay(q, '2027-01-01'), 'Her odada en az bir yetişkin olmalı.');
  assert.equal(validateStay({ ...q, adults: 3 }, '2027-01-01'), null);
});

test('13.5 a link without rooms uses the party default, with rooms it is kept', async () => {
  const { parseStayQuery } = await mod();
  const base = 'checkIn=2027-01-10&checkOut=2027-01-12&adults=5';
  assert.equal(parseStayQuery(new URLSearchParams(base)).rooms, 2);
  assert.equal(parseStayQuery(new URLSearchParams(`${base}&rooms=3`)).rooms, 3);
  assert.equal(parseStayQuery(new URLSearchParams('checkIn=2027-01-10&checkOut=2027-01-12')).rooms, 1);
});
