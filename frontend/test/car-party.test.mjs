import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/car-party.ts', import.meta.url), 'utf8');
const m = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString('base64')}`);

test('y4: children and babies count; 9 people need two 7-seat cars', () => {
  const people = m.partySize({ adults: 5, childAges: [12, 8, 5], infantAges: [1] });
  assert.equal(people, 9);
  assert.equal(m.carsNeeded(7, people), 2);
  assert.equal(m.seatPartyText(7, people), '7 koltuk, 9 kişisiniz (çocuklar ve bebekler dahil). Bu araca sığmazsınız, 2 araç gerekir.');
  assert.equal(m.seatPartyText(5, 20), '5 koltuk, 20 kişisiniz (çocuklar ve bebekler dahil). Bu araca sığmazsınız. Daha büyük bir araç seçin.');
  assert.equal(m.seatPartyText(7, 6), null);
  assert.equal(m.seatPartyText(7, null), null);
});
