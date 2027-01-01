import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(path) {
  const src = await readFile(new URL(path, import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
}

const t = await load('../src/lib/istanbul-time.ts');

test('an upload at 02:27 Turkish time on 01.01.2027 shows that day and time, not the UTC day before', () => {
  assert.equal(t.istanbulDateTime('2026-12-31T23:27:00Z'), '01.01.2027 02:27');
  assert.equal(t.istanbulDateTime('2026-12-31T23:27:00.123456Z'), '01.01.2027 02:27');
  assert.equal(t.istanbulDateTime('2027-01-01T02:27:00+03:00'), '01.01.2027 02:27');
  assert.equal(t.istanbulDateTime(null), '');
  assert.equal(t.istanbulDateTime('nonsense'), '');
});

test('today in Turkey switches at 00:00 Turkish time (21:00 UTC)', () => {
  assert.equal(t.todayInIstanbul(new Date('2026-12-31T20:59:59Z')), '2026-12-31');
  assert.equal(t.todayInIstanbul(new Date('2026-12-31T21:00:00Z')), '2027-01-01');
});

test('no admin or partner page takes the UTC day as today or cuts the upload day from the timestamp', async () => {
  const files = ['app/admin/tours/page.tsx', 'app/admin/flight-schedules/page.tsx', 'app/partner/PartnerShell.tsx',
    'app/partner/bus/documents/page.tsx', 'app/partner/bus/trips/ScheduleSection.tsx'];
  for (const f of files) {
    const src = await readFile(new URL(`../src/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /new Date\(\)\.toISOString\(\)\.slice\(0, 10\)/, f);
  }
  const tours = await readFile(new URL('../src/app/admin/tours/page.tsx', import.meta.url), 'utf8');
  assert.match(tours, /header: 'Yüklendi', cell: d => istanbulDateTime\(d\.createdAt\)/);
});
