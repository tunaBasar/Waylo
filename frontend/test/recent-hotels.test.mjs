import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/recent-hotels.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { addRecentHotel, parseRecentHotels, loadRecentHotels, recordRecentHotel, clearRecentHotels } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const e = (n, extra = {}) => ({ hotelId: `h${n}`, name: `Otel ${n}`, city: 'Izmir', coverUrl: null, viewedAt: '2026-11-29T00:00:00Z', ...extra });

test('addRecentHotel: newest first, dedupe moves to front, max 10, input untouched', () => {
  const list = [e(1), e(2), e(3)];
  const copy = JSON.stringify(list);
  assert.deepEqual(addRecentHotel(list, e(3)).map(x => x.hotelId), ['h3', 'h1', 'h2']);
  assert.equal(JSON.stringify(list), copy);
  let many = [];
  for (let i = 0; i < 12; i++) many = addRecentHotel(many, e(i));
  assert.equal(many.length, 10);
  assert.equal(many[0].hotelId, 'h11');
  assert.equal(many[9].hotelId, 'h2');
});

test('parseRecentHotels: malformed storage is empty, bad entries skipped, duplicates dropped', () => {
  assert.deepEqual(parseRecentHotels(null), []);
  assert.deepEqual(parseRecentHotels('not json'), []);
  assert.deepEqual(parseRecentHotels('{"a":1}'), []);
  const raw = JSON.stringify([e(1), { hotelId: 'x' }, null, e(1), e(2, { coverUrl: 'http://x/y' })]);
  assert.deepEqual(parseRecentHotels(raw).map(x => x.hotelId), ['h1', 'h2']);
});

test('storage helpers are SSR safe (no window) and never throw', () => {
  assert.deepEqual(loadRecentHotels(), []);
  assert.deepEqual(recordRecentHotel({ id: 'h1', name: 'A', city: 'B', coverUrl: null }).map(x => x.hotelId), ['h1']);
  assert.doesNotThrow(() => clearRecentHotels());
});
