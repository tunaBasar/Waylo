import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = ts.transpileModule((await readFile(new URL('../src/lib/quick-room.ts', import.meta.url), 'utf8')).replace("import { api } from './api';", 'const api = {};'),
  { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const m = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));

test('D137: Turkish prices are read as the owner writes them', () => {
  assert.equal(m.parsePrice('1500'), 1500);
  assert.equal(m.parsePrice('1.500'), 1500);
  assert.equal(m.parsePrice('1.500,50'), 1500.5);
  assert.equal(m.parsePrice('15,5'), 15.5);
  assert.equal(m.parsePrice('abc'), null);
  assert.equal(m.parsePrice('0'), null);
});

test('D137: the form asks no code; empty free days means not refundable', () => {
  const f = { ...m.QUICK_ROOM_EMPTY, name: 'Deniz manzaralı', rooms: '6', persons: '2', nightPrice: '1.500', freeDays: '' };
  assert.deepEqual(m.quickRoomErrors(f), {});
  const b = m.quickRoomBody(f);
  assert.deepEqual(b, { name: 'Deniz manzaralı', rooms: 6, persons: 2, nightPrice: 1500, breakfastIncluded: true, freeCancellationDaysBefore: null });
  assert.match(m.quickRoomSummary(f), /6 oda, 2 kişi, gecesi 1\.500, kahvaltı dahil, iade yok\. Bugünden başlayarak 365 gün/);
});

test('D137: field errors in plain words, own codes checked only when typed', () => {
  const e = m.quickRoomErrors({ ...m.QUICK_ROOM_EMPTY, rooms: '0', nightPrice: '', roomCode: 'a' });
  assert.ok(e.name && e.rooms && e.nightPrice && e.roomCode);
  assert.equal(e.planCode, undefined);
});
