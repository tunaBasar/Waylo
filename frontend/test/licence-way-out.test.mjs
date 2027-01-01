import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/licence-way-out.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('licence refusal offers upload and, with other items, going on without the car', async () => {
  const { licenceWayOut, cameFromCart, LICENCE_FROM_CART_PATH } = await load();
  const mix = [{ vertical: 'CAR' }, { vertical: 'HOTEL' }];
  assert.deepEqual(licenceWayOut('DRIVER_LICENCE_REQUIRED', mix), { upload: true, dropCar: true });
  assert.deepEqual(licenceWayOut('DRIVER_LICENCE_PENDING', [{ vertical: 'CAR' }]), { upload: true, dropCar: false });
  assert.deepEqual(licenceWayOut('HOLD_EXPIRED', mix), { upload: false, dropCar: false });
  assert.deepEqual(licenceWayOut('DRIVER_LICENCE_REQUIRED', [{ vertical: 'HOTEL' }]), { upload: false, dropCar: false });
  assert.equal(cameFromCart('sepet'), true);
  assert.equal(cameFromCart(null), false);
  assert.match(LICENCE_FROM_CART_PATH, /sonra=sepet#ehliyet$/);
});
