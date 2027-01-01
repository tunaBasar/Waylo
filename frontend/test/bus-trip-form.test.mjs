import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(path) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const f = await load('../src/lib/bus-trip-form.ts');
const g = await load('../src/lib/form-gate.ts');
const b = await load('../src/lib/bus-boarding-rules.ts');

const kemal = {
  busId: 'b1', code: 'EK-0102-2130', now: '2027-01-01T10:30:00', fullPrice: '800',
  stops: [{ terminalId: 'ist', arrivalAt: '', departureAt: '2027-01-02T21:30' }, { terminalId: 'ank', arrivalAt: '2027-01-03T02:30', departureAt: '' }],
};

test('s3 (1): Kemal\'s trip (first stop only departure, last only arrival) is fine and completed', () => {
  assert.equal(f.tripFormProblem(kemal), null);
  const s = f.completeStops(kemal.stops);
  assert.equal(s[0].arrivalAt, '2027-01-02T21:30');
  assert.equal(s[1].departureAt, '2027-01-03T02:30');
});

test('s3 (1): the first missing or wrong field is named with its element id', () => {
  assert.deepEqual(f.tripFormProblem({ ...kemal, code: ' ' }).field, 'trip-code');
  assert.equal(f.tripFormProblem({ ...kemal, stops: [kemal.stops[0], { ...kemal.stops[1], arrivalAt: '2027-01-03' }] }).field, 'trip-arr-1');
  assert.equal(f.tripFormProblem({ ...kemal, stops: [kemal.stops[0], { ...kemal.stops[1], arrivalAt: '2027-01-02T20:00' }] }).field, 'trip-arr-1');
  assert.equal(f.tripFormProblem({ ...kemal, stops: [kemal.stops[0], { ...kemal.stops[1], terminalId: 'ist' }] }).field, 'trip-stop-1');
  assert.equal(f.tripFormProblem({ ...kemal, now: '2027-01-03T00:00:00' }).field, 'trip-dep-0');
  assert.equal(f.tripFormProblem({ ...kemal, fullPrice: '' }).field, 'trip-price-full');
});

test('form gate: first failing check, with or without a field', () => {
  assert.equal(g.firstProblem([[true, 'a'], [false, 'b', 'x'], [false, 'c']]).field, 'x');
  assert.deepEqual(g.firstProblem([['', 'Kodu yazın.']]), { message: 'Kodu yazın.' });
  assert.equal(g.firstProblem([[1, 'a']]), null);
});

test('s3 (3): closed seats are named apart', () => {
  assert.equal(b.closedSeatsText([4, 5]), 'Kapatılmış koltuklar (yolcu değil): 4, 5');
  assert.equal(b.closedSeatsText([]), '');
});
