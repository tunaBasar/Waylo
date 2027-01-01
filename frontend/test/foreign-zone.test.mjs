// hog 01.01: a customer in New York, Köln or London reads the same day and hour as one in Istanbul. Node re-reads the
// zone when process.env.TZ changes, so the helpers below run as on a device far from Türkiye.
process.env.TZ = 'America/New_York';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function loadSrc(source) {
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const read = (f) => readFile(new URL(`../src/lib/${f}`, import.meta.url), 'utf8');

test('foreign zone: the device really is in New York', () => {
  assert.equal(new Date('2027-01-20T21:30:00Z').getHours(), 16);
});

test('foreign zone: a bus at 21.30 on 20 January stays 20 January (date-change label)', async () => {
  const help = await read('company-cancel-help.ts');
  const flow = (await read('date-change-flow.ts')).replace(/import \{[^}]*\} from '@\/lib\/company-cancel-help';\n/, help);
  const m = await loadSrc(flow);
  assert.equal(m.dateChangeLabel({ id: 'b', vertical: 'BUS', description: 'Ankara - İzmir, 20.01.2027 21:30', pickupAt: '2027-01-20T21:30:00', returnAt: '2027-01-21T06:30:00' }), 'Ankara - İzmir, 20-21 Ocak');
});

test('foreign zone: support reply time and holidays follow Istanbul', async () => {
  const h = await loadSrc(await read('support-hours.ts'));
  assert.equal(h.isWorkingNow(new Date('2027-01-04T10:00:00+03:00')), true);
  assert.equal(h.isWorkingNow(new Date('2027-01-01T11:00:00+03:00')), false);
});

test('foreign zone: flight times are the airport time the offer writes', async () => {
  const a = await loadSrc((await read('a11y-names.ts')).replace(/^import .*$/gm, ''));
  assert.match(a.selectFlightName('PC1', '2027-01-20T08:10:00+01:00', '2027-01-20T12:25:00+03:00', 100, 'TRY'), /08:10 - 12:25/);
});
