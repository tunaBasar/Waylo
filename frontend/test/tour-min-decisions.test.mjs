import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(path) {
  const src = await readFile(new URL(path, import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
}
const M = await load('../src/lib/tour-min-decisions.ts');
const read = p => readFile(new URL(`../src/${p}`, import.meta.url), 'utf8');

const row = o => ({ tourId: 't', tourTitle: 'Kapadokya', organizationId: 'o', agencyName: 'Ege Tur', departureId: 'd', date: '2027-02-10',
  time: '08:00:00', minPeople: 12, sold: 7, decisionDate: '2027-01-27', overdue: false, ...o });

test('overdue decisions first, then the earliest decision day', () => {
  const s = M.sortDecisions([row({ departureId: 'a', decisionDate: '2027-01-05' }), row({ departureId: 'b', decisionDate: '2027-01-20', overdue: true }),
    row({ departureId: 'c', decisionDate: '2027-01-02' })]);
  assert.deepEqual(s.map(r => r.departureId), ['b', 'c', 'a']);
});

test('row texts: departure, sold of minimum, decision day and overdue, agency contact', () => {
  assert.deepEqual(M.decisionLine(row({})), { when: '10.02.2027 08:00', sold: '7 / en az 12', decision: 'Karar günü 27.01.2027' });
  assert.equal(M.decisionLine(row({ overdue: true })).decision, 'Karar günü 27.01.2027 geçti');
  assert.equal(M.contactLine({ contactName: 'Ayşe Kaya', contactPhone: '0532 000 00 00', ownerEmail: 'a@ege.com' }), 'Ayşe Kaya · 0532 000 00 00 · a@ege.com');
  assert.equal(M.contactLine(undefined), '-');
});

test('Bekleyen işler has the row from the same endpoint as the list, the tours page shows it', async () => {
  const ww = await read('components/admin/WaitingWork.tsx');
  assert.match(ww, /key: 'tour-min-decisions', label: 'Tur kalkış kararları', href: '\/admin\/tours'[^]*minDecisionApi\.list\(\)/);
  assert.match(await read('components/admin/TourMinDecisions.tsx'), /minDecisionApi\.list\(\)/);
  assert.match(await read('lib/tour-min-decisions-api.ts'), /'\/api\/admin\/tours\/departures\/min-decisions'/);
  assert.match(await read('app/admin/tours/page.tsx'), /<TourMinDecisions \/>/);
});

test('undo of approved payout details: both lists and the refusal text', async () => {
  const c = await read('components/admin/ApprovedPayoutDetails.tsx');
  assert.match(c, /adminApi\.bankAccounts\('VERIFIED'\)/);
  assert.match(c, /adminProfileApi\.list\('ACTIVE'\)/);
  assert.match(c, /BANK_ACCOUNT_IN_USE: 'Bu hesaba açık veya yolda bir ödeme var\./);
  assert.match(await read('app/admin/payouts/page.tsx'), /<ApprovedPayoutDetails orgName=\{orgName\} query=\{query\} \/>/);
});
