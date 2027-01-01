import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// lib/tour-minimum (DECISIONS-3112 8.2, 8.4): the minimum of a departure is part of the offer.
async function load() {
  const source = await readFile(new URL('../src/lib/tour-minimum.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const t = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => String(v?.[k] ?? ''));
const day = d => d.split('-').reverse().join('.');

test('open departure: minimum with the count, the decision day only when given, the refund', async () => {
  const { departureMinimumLines } = await load();
  assert.deepEqual(departureMinimumLines({ state: 'OPEN', minPeople: 20, sold: 12 }, t, day), [
    'En az 20 kişiyle kesinleşir, şu an 12 kişi.',
    'Yeterli katılım olmazsa tur iptal edilir ve ödediğiniz tutarın tamamı iade edilir.',
  ]);
  assert.equal(departureMinimumLines({ state: 'OPEN', minPeople: 20, sold: 12, decisionDate: '2027-02-10' }, t, day)[1],
    'Kalkışın kesinleşip kesinleşmediği en geç 10.02.2027 tarihinde belli olur.');
  assert.equal(departureMinimumLines({ state: 'OPEN', minPeople: 20 }, t, day)[0], 'En az 20 kişiyle kesinleşir.');
});

test('D135: no "şu an 0 kişi", and one calm sentence when free cancellation ends before the decision day', async () => {
  const { departureMinimumLines } = await load();
  assert.deepEqual(departureMinimumLines({ state: 'OPEN', minPeople: 20, sold: 0, decisionDate: '2027-02-06', freeCancelUntil: '2027-01-27' }, t, day), [
    'En az 20 kişiyle kesinleşir.',
    'Kalkışın kesinleşip kesinleşmediği en geç 06.02.2027 tarihinde belli olur.',
    '27.01.2027 gün sonuna kadar siz ücretsiz iptal edebilirsiniz. Tur yeterli katılım olmadığı için yapılmazsa, bu tarihten sonra da ödediğinizin tamamı geri gelir.',
  ]);
  assert.equal(departureMinimumLines({ state: 'OPEN', minPeople: 20, sold: 3, decisionDate: '2027-02-06', freeCancelUntil: '2027-02-10' }, t, day)[2],
    'Yeterli katılım olmazsa tur iptal edilir ve ödediğiniz tutarın tamamı iade edilir.');
});

test('guaranteed says so, no minimum or closed says nothing; the cart snapshot names the minimum', async () => {
  const { departureMinimumLines, minimumSnapshotText } = await load();
  assert.deepEqual(departureMinimumLines({ state: 'GUARANTEED', minPeople: 20, sold: 25 }, t, day), ['Kesin hareket']);
  assert.deepEqual(departureMinimumLines({ state: 'OPEN', minPeople: null, sold: 3 }, t, day), []);
  assert.deepEqual(departureMinimumLines({ state: 'CLOSED', minPeople: 20, sold: 3 }, t, day), []);
  assert.equal(minimumSnapshotText(20, t), 'En az 20 kişiyle kesinleşir. Olmazsa ödediğiniz tutarın tamamı iade edilir.');
  assert.equal(minimumSnapshotText(null, t), null);
});

test('the app twin is the same file apart from its header line', async () => {
  const body = s => s.split('\n').filter(l => !l.includes('twin of')).join('\n');
  const web = await readFile(new URL('../src/lib/tour-minimum.ts', import.meta.url), 'utf8');
  const app = await readFile(new URL('../../mobile/src/features/tours/tourMinimum.ts', import.meta.url), 'utf8');
  assert.equal(body(app), body(web));
});

test('s4: an instant at 00:00 Istanbul is the day before (21.01, not 22.01)', async () => {
  const src = (await import('node:fs/promises')).readFile;
  const s = await src(new URL('../src/lib/tour-minimum.ts', import.meta.url), 'utf8');
  const ts = (await import('typescript')).default;
  const mm = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(s, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString('base64')}`);
  assert.equal(mm.lastFreeDay('2027-01-21T21:00:00Z'), '2027-01-21');
  assert.equal(mm.lastFreeDay('2027-01-21T12:00:00Z'), '2027-01-21');
  assert.equal(mm.lastFreeDay('2027-01-21'), '2027-01-21');
});
