import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = ts.transpileModule(await readFile(new URL('../src/lib/business-money.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const m = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));

test('D137: 1.500 TL night with %10, the steps of the payment code', () => {
  const e = m.hotelNightExample(0.1);
  assert.equal(e.commission, 150);
  // B = 1500 / 1.12 = 1339.2857; KDV 133.93, konaklama vergisi 26.79; base 1339.28; stopaj %1 half up 13.39
  assert.equal(e.base, 1339.28);
  assert.equal(e.withheld, 13.39);
  assert.equal(e.arrives, 1336.61);
  assert.equal(e.arrivesExempt, 1350);
  const t = m.hotelNightExampleText(0.1);
  assert.match(t, /1\.500 TL bir gecede Waylo'nun payı %10 ile 150 TL/);
  assert.match(t, /size 1\.336,61 TL gelir, stopaj muafiyetiniz varsa 1\.350 TL/);
});

test('D137: one sentence, the day number only when the admin set one (D124)', () => {
  assert.match(m.hotelMoneySentence(7), /kodu girişte okutulunca .* iyzico .* çekilebilir bakiye .* 7 iş günü içinde hesabınıza geçer\.$/);
  assert.doesNotMatch(m.hotelMoneySentence(null), /iş günü/);
  assert.equal(m.hotelMoneySentence(null).split('. ').length, 1);
});
