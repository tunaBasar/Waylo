import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/car-returns.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

test('i6: the city is not repeated when the branch name says it', () => {
  assert.equal(m.branchLabel({ name: 'Lacivert Antalya Havalimanı (AYT)', city: 'Antalya' }), 'Lacivert Antalya Havalimanı (AYT)');
  assert.equal(m.branchLabel({ name: 'Pusula Göreme Ofisi', city: 'Nevşehir' }), 'Pusula Göreme Ofisi (Nevşehir)');
});
test('i6: one-way option with its fee; a return not offered falls back to the pickup', () => {
  const opts = { pickupBranchId: 'a', oneWay: [{ branch: { id: 'b', name: 'Pusula Şişli Şehir Ofisi', city: 'İstanbul' }, oneWayFee: 450, currency: 'TRY' }] };
  assert.equal(m.returnOptionText(opts.oneWay[0], (v) => `₺${v}`), 'Pusula Şişli Şehir Ofisi (İstanbul), tek yön +₺450');
  assert.equal(m.keepReturn('a', 'b', opts), 'b');
  assert.equal(m.keepReturn('a', 'x', opts), 'a');
  assert.equal(m.keepReturn('a', 'b', null), 'a');
});
