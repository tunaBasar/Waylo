import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = (await readFile(new URL('../src/lib/room-split.ts', import.meta.url), 'utf8')).replace(/^import .*$/gm, '');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const rs = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const money = (a, c) => `${a.toFixed(2)} ${c}`;
const quote = { quoteId: 'q', hotelId: 'h', roomTypeId: 'r', ratePlanId: 'p', checkIn: '2027-02-01', checkOut: '2027-02-03', rooms: 3,
  adults: 5, childrenAges: [4, 9], roomGuests: [{ adults: 2, children: 1 }, { adults: 2, children: 1 }, { adults: 1, children: 0 }],
  currency: 'TRY', totalAmount: 3000.01 };

test('D146 roomParties: children ages in room order, null for one room or an unknown split', () => {
  assert.deepEqual(rs.roomParties(quote), [{ adults: 2, childrenAges: [4] }, { adults: 2, childrenAges: [9] }, { adults: 1, childrenAges: [] }]);
  assert.equal(rs.roomParties({ ...quote, rooms: 1, roomGuests: [{ adults: 5, children: 2 }] }), null);
  assert.equal(rs.roomParties({ ...quote, roomGuests: null }), null);
});

test('D146 roomSpecials: names to their room, the general text to room 1 for all rooms', () => {
  const s = rs.roomSpecials({ text: 'Yan yana odalar', guestNames: [['Can A'], [], ['Ece B']] }, 3);
  assert.deepEqual(s, [{ text: 'Bütün odalar için: Yan yana odalar', guestNames: [['Can A']] }, undefined, { text: '', guestNames: [['Ece B']] }]);
  assert.deepEqual(rs.roomSpecials(null, 2), [undefined, undefined]);
});

test('D146 splitQuote: same sum to the kuruş gives the rooms, else one item with the reason', async () => {
  const bodies = [];
  const create = prices => async b => { bodies.push(b); return { quoteId: `q${bodies.length}`, totalAmount: prices[bodies.length - 1], currency: 'TRY' }; };
  let r = await rs.splitQuote(quote, 9, create([1200.01, 1200, 600]), money);
  assert.deepEqual(r, { ok: true, quoteIds: ['q1', 'q2', 'q3'] });
  assert.deepEqual(bodies.map(b => [b.rooms, b.adults, b.childrenAges]), [[1, 2, [4]], [1, 2, [9]], [1, 1, []]]);
  bodies.length = 0;
  r = await rs.splitQuote(quote, 9, create([1200, 1200, 600]), money);
  assert.equal(r.ok, false);
  assert.match(r.reason, /3000\.00 TRY.*3000\.01 TRY/);
  r = await rs.splitQuote(quote, 1, create([1, 1, 1]), money);
  assert.equal(r.ok, false);
  assert.match(r.reason, /en fazla 10 kalem/);
  r = await rs.splitQuote(quote, 9, async () => { throw new Error('409'); }, money);
  assert.equal(r.ok, false);
});

test('D146 expandSplitRooms: a ticked line becomes its rooms, others stay, the limit counts all lines', async () => {
  let n = 0;
  const create = async () => ({ quoteId: `s${++n}`, totalAmount: 1000, currency: 'TRY' });
  const q = { ...quote, totalAmount: 3000 };
  const lines = [{ vertical: 'CAR', request: { x: 1 } }, { vertical: 'HOTEL', request: { quoteId: 'q', guestFirstName: 'Ayşe' }, special: { text: 'Sessiz' }, splitRooms: true }];
  const out = await rs.expandSplitRooms(lines, async () => q, create, money);
  assert.deepEqual(out.lines.map(l => [l.vertical, l.request.quoteId ?? null]), [['CAR', null], ['HOTEL', 's1'], ['HOTEL', 's2'], ['HOTEL', 's3']]);
  assert.equal(out.lines[1].request.guestFirstName, 'Ayşe');
  assert.equal(out.lines[1].special.text, 'Bütün odalar için: Sessiz');
  assert.deepEqual(out.reasons, []);
  const full = await rs.expandSplitRooms(lines, async () => q, create, money, undefined, 3);
  assert.equal(full.lines.length, 2);
  assert.equal(full.reasons.length, 1);
  const off = await rs.expandSplitRooms([{ ...lines[1], splitRooms: false }], async () => q, create, money);
  assert.equal(off.lines.length, 1);
});

test('#e15fcad9: from room 2 on the first typed name is that room\'s lead guest, the others stay its further names', async () => {
  let n = 0;
  const create = async () => ({ quoteId: `s${++n}`, totalAmount: 1000, currency: 'TRY' });
  const q = { ...quote, totalAmount: 3000 };
  const line = { vertical: 'HOTEL', request: { quoteId: 'q', guestFirstName: 'Hesap', guestLastName: 'Sahibi' },
    special: { text: '', guestNames: [['Ayten Kaplan'], ['Mert Yalçın', 'Selin Yalçın'], []] }, splitRooms: true };
  const out = (await rs.expandSplitRooms([line], async () => q, create, money)).lines;
  assert.deepEqual([out[0].request.guestFirstName, out[0].request.guestLastName, out[0].special.guestNames], ['Hesap', 'Sahibi', [['Ayten Kaplan']]]);
  assert.deepEqual([out[1].request.guestFirstName, out[1].request.guestLastName, out[1].special.guestNames], ['Mert', 'Yalçın', [['Selin Yalçın']]]);
  // room 3 without a typed name: as before (the account holder), no special request
  assert.deepEqual([out[2].request.guestFirstName, out[2].special], ['Hesap', undefined]);
  // a lead with a middle name keeps the last word as surname
  assert.deepEqual(rs.leadOf('Ayşe Nur Demir'), { first: 'Ayşe Nur', last: 'Demir' });
});

test('#e15fcad9: a single word as first name of room 2+ stops the order with the room number, never a made-up surname', async () => {
  const d = { text: '', guestNames: [['Ayten Kaplan'], ['Mert']] };
  assert.equal(rs.splitNameProblem(d, 2), '2. oda için ilk misafirin adını ve soyadını yazın.');
  assert.equal(rs.splitNameProblem({ text: '', guestNames: [['Ayten'], []] }, 2), null); // room 1 is as today
  assert.equal(rs.splitNameProblem(null, 2), null);
  const create = async () => ({ quoteId: 'x', totalAmount: 1500, currency: 'TRY' });
  const q2 = { ...quote, rooms: 2, adults: 4, childrenAges: [], roomGuests: [{ adults: 2, children: 0 }, { adults: 2, children: 0 }], totalAmount: 3000 };
  await assert.rejects(rs.expandSplitRooms([{ vertical: 'HOTEL', request: { quoteId: 'q' }, special: d, splitRooms: true }], async () => q2, create, money),
    /2\. oda/);
});

test('#e15fcad9: children stay in their room when room 2 gets its own lead', async () => {
  const seen = [];
  const create = async (b) => { seen.push(b.childrenAges); return { quoteId: `c${seen.length}`, totalAmount: 1000, currency: 'TRY' }; };
  const out = (await rs.expandSplitRooms([{ vertical: 'HOTEL', request: { quoteId: 'q' }, special: { text: '', guestNames: [[], ['Mert Yalçın']] }, splitRooms: true }],
    async () => ({ ...quote, totalAmount: 3000 }), create, money)).lines;
  assert.deepEqual(seen, [[4], [9], []]);
  assert.equal(out[1].request.guestLastName, 'Yalçın');
  assert.equal(out[1].special, undefined);
});
