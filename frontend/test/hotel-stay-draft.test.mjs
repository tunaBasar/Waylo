import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// y9-supheci-3: the rooms below the stay fields never belong to another stay than the fields.
const roomsStub = (await readFile(new URL('../src/lib/rooms.ts', import.meta.url), 'utf8')).replace(/export interface RoomGuests[^\n]*\n/, '');
const shortDateSource = await readFile(new URL('../src/lib/short-date.ts', import.meta.url), 'utf8');
const source = (await readFile(new URL('../src/lib/hotel-stay.ts', import.meta.url), 'utf8'))
  .replace(/import \{ api \} from '@\/lib\/api';\n?/, 'const api = {};\n')
  .replace(/import type { Hotel } from '@\/lib\/types';\n?/, '')
  .replace(/import type { MealPlan, CancellationPolicy } from '@\/lib\/partner';\n?/, '')
  .replace(/import \{[^}]*\} from '@\/lib\/rooms';\n?/, roomsStub)
  .replace(/import \{[^}]*\} from '@\/lib\/short-date';\n?/, shortDateSource);
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const TODAY = '2027-01-01';
const shown = { checkIn: '2027-02-10', checkOut: '2027-02-13', rooms: 1, adults: 1, childrenAges: [9] };

test('the same stay keeps the room list', () => {
  assert.equal(m.stayDraftState({ ...shown, childrenAges: [9] }, shown, TODAY), 'same');
});

test('no search shown or no fields yet: nothing to close', () => {
  assert.equal(m.stayDraftState(null, shown, TODAY), 'same');
  assert.equal(m.stayDraftState(shown, null, TODAY), 'same');
});

test('new valid dates (10-13 to 17-20 February) search again by themselves', () => {
  assert.equal(m.stayDraftState({ ...shown, checkIn: '2027-02-17', checkOut: '2027-02-20' }, shown, TODAY), 'search');
});

test('a changed party or number of rooms searches again too', () => {
  assert.equal(m.stayDraftState({ ...shown, adults: 2 }, shown, TODAY), 'search');
  assert.equal(m.stayDraftState({ ...shown, adults: 2, rooms: 2 }, shown, TODAY), 'search');
  assert.equal(m.stayDraftState({ ...shown, childrenAges: [] }, shown, TODAY), 'search');
  assert.equal(m.stayDraftState({ ...shown, childrenAges: [9, 4] }, shown, TODAY), 'search');
});

test('an incomplete stay closes the room list instead of showing the old one', () => {
  assert.equal(m.stayDraftState({ ...shown, checkIn: '2027-02-17', checkOut: '' }, shown, TODAY), 'stale');
  assert.equal(m.stayDraftState({ ...shown, adults: Number.NaN }, shown, TODAY), 'stale');
  assert.equal(m.stayDraftState({ ...shown, rooms: 3, adults: 2 }, shown, TODAY), 'stale');
});
