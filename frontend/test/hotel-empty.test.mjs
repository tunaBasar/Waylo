import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/hotel-empty.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

const rows = [{ name: 'A', stars: 3, free: true }, { name: 'B', stars: 5, free: false }, { name: 'C', stars: 5, free: false }];
const apply = (r, f) => r.filter(h => (f.stars.length === 0 || f.stars.includes(h.stars)) && (!f.free || h.free));
const named = (r, q) => r.filter(h => !q || h.name.includes(q));

test('i3: each step drops one filter, true counts, most first, empty steps left out', () => {
  const f = { sort: 'price', stars: [5], score4: false, free: true, breakfast: false };
  const steps = m.hotelLoosenSteps(rows, 'Z', f, apply, named);
  assert.deepEqual(steps, []);
  const s2 = m.hotelLoosenSteps(rows, '', f, apply, named);
  assert.deepEqual(s2.map(s => [s.key, s.count]), [['free', 2], ['stars', 1]]);
  assert.equal(m.loosenButtonText(s2[0].label, s2[0].count), '"Ücretsiz iptal" filtresini kaldırın (2 otel)');
  assert.equal(m.hotelLoosenSteps(rows, 'B', { ...f, free: false, stars: [3] }, apply, named)[0].label, '"B" aramasını kaldırın');
});

test('i3: amenity steps hide zero and loading counts', () => {
  const s = m.amenityLoosenSteps(['lift', 'spa', 'pool'], { lift: 3, spa: 0, pool: null }, c => ({ lift: 'Asansör' })[c] ?? c);
  assert.deepEqual(s, [{ code: 'lift', count: 3, text: '"Asansör" olmadan arayın (3 otel)' }]);
});
