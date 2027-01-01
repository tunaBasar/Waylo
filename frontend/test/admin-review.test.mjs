import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/admin-review.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const R = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('VKN and T.C. kimlik checksums (contract 5.3)', () => {
  assert.equal(R.validVkn('1234567890'), true);
  assert.equal(R.validVkn('1234567891'), false);
  assert.equal(R.validVkn('123456789'), false);
  assert.equal(R.validTckn('10000000146'), true);
  assert.equal(R.validTckn('10000000147'), false);
  assert.equal(R.validTckn('01234567890'), false);
  assert.equal(R.validTaxNumber(' 1234567890 '), true);
  assert.equal(R.validTaxNumber('VKN-1'), false);
});

test('number usage warning names the other organizations once, never the own one', () => {
  const rows = [
    { organizationId: 'own', organizationName: 'Kaya Otel' },
    { organizationId: 'a', organizationName: 'Deniz Turizm' },
    { organizationId: 'a', organizationName: 'Deniz Turizm' },
    { organizationId: 'b', organizationName: null },
  ];
  const others = R.otherOrganizations(rows, 'own');
  assert.deepEqual(others, ['Deniz Turizm', 'adı bilinmeyen işletme']);
  assert.equal(R.numberUsageWarning(others), 'Bu numara 2 işletmede daha var: Deniz Turizm, adı bilinmeyen işletme');
  assert.equal(R.numberUsageWarning(R.otherOrganizations([rows[0]], 'own')), null);
});

test('waiting counts: a failing source gives null and "yüklenemedi", the others still load', async () => {
  const out = await R.loadWaiting([
    { key: 'a', label: 'A', href: '/a', load: async () => R.summarize(['2026-12-30T10:00:00Z', '2026-12-29T10:00:00Z']) },
    { key: 'b', label: 'B', href: '/b', load: async () => { throw new Error('503'); } },
    { key: 'c', label: 'C', href: '/c', load: async () => R.summarize([]) },
  ]);
  assert.deepEqual(out.map(o => o.count), [2, null, 0]);
  assert.equal(out[0].oldestAt, '2026-12-29T10:00:00Z');
  assert.equal(R.countText(out[1].count), 'yüklenemedi');
  assert.equal(R.countText(out[2].count), '0');
  assert.equal(R.menuLabel('Araç Belgeleri', [{ count: 3 }]), 'Araç Belgeleri (3)');
  assert.equal(R.menuLabel('Ödemeler', [{ count: null }, { count: 2 }]), 'Ödemeler (2)');
  assert.equal(R.menuLabel('Destek', [{ count: null }]), 'Destek');
  assert.equal(R.menuLabel('Destek', [{ count: 0 }]), 'Destek');
});

test('waiting age in Turkish', () => {
  const now = Date.parse('2026-12-31T12:00:00Z');
  assert.equal(R.waitingAge('2026-12-31T11:59:40Z', now), 'az önce');
  assert.equal(R.waitingAge('2026-12-31T11:48:00Z', now), '12 dakikadır');
  assert.equal(R.waitingAge('2026-12-31T07:00:00Z', now), '5 saattir');
  assert.equal(R.waitingAge('2026-12-28T12:00:00Z', now), '3 gündür');
  assert.equal(R.waitingAge(null, now), null);
});

test('search: every word must match a field, Turkish case folding, plates without spaces', () => {
  assert.equal(R.matchesQuery('', 'x'), true);
  assert.equal(R.matchesQuery('ayşe', 'AYŞE YILMAZ', 'a@b.c'), true);
  assert.equal(R.matchesQuery('İSTANBUL', 'istanbul'), true);
  assert.equal(R.matchesQuery('ayşe kaya', 'Ayşe Yılmaz', null), false);
  assert.equal(R.matchesQuery('34abc123', '34 ABC 123', 'Renault'), true);
  assert.equal(R.matchesQuery('renault clio', '34 ABC 123', 'Renault', 'Clio'), true);
  assert.equal(R.matchesQuery('ornek.com', 'Ali Veli', 'ali@ornek.com'), true);
});

test('decision line names the person and never an id', () => {
  const line = R.decisionLine('APPROVED', '2026-12-31T02:10:00Z', 'Ayşe Yılmaz');
  assert.match(line, /^Onaylayan: Ayşe Yılmaz, /);
  assert.match(R.decisionLine('REJECTED', '2026-12-31T02:10:00Z', null), /^Reddeden: bir yönetici, /);
  assert.match(R.decisionLine('REJECTED', '2026-12-31T02:10:00Z', 'Can', '2026-12-31T02:10:00Z'), /^Onayı geri alan: Can, /);
  assert.equal(R.decisionLine('PENDING', '2026-12-31T02:10:00Z', 'Can'), null);
  assert.equal(R.decisionLine('APPROVED', null, 'Can'), null);
});

test('reason length and preview kinds', () => {
  assert.equal(R.reasonValid('abcd'), false);
  assert.equal(R.reasonValid('  abcde  '), true);
  assert.equal(R.REJECT_REASON_MIN, 5);
  assert.equal(R.reasonValid('x', 1), true);
  assert.equal(R.reasonValid('x'.repeat(501)), false);
  assert.equal(R.previewKind('application/pdf'), 'pdf');
  assert.equal(R.previewKind('', 'belge.PDF'), 'pdf');
  assert.equal(R.previewKind('image/jpeg'), 'image');
  assert.equal(R.previewKind('application/zip', 'x.zip'), 'other');
});

test('newest tax number per organization over all services', () => {
  const rows = [
    { organizationId: 'o1', type: 'TAX_CERTIFICATE', documentNumber: '1111111111', createdAt: '2026-01-01T00:00:00Z' },
    { organizationId: 'o1', type: 'TAX_CERTIFICATE', documentNumber: '1234567890', createdAt: '2026-06-01T00:00:00Z' },
    { organizationId: 'o1', type: 'TOURISM_CERTIFICATE', documentNumber: 'T-1', createdAt: '2026-12-01T00:00:00Z' },
    { organizationId: 'o2', type: 'TAX_CERTIFICATE', documentNumber: '10000000146', createdAt: null },
  ];
  assert.deepEqual(R.newestTaxNumbers(rows), { o1: '1234567890', o2: '10000000146' });
});

test('order search box: order number, customer or nothing', () => {
  assert.deepEqual(R.orderSearchMode('#3F2A9C01'), { kind: 'code', code: '3f2a9c01' });
  assert.deepEqual(R.orderSearchMode(' Ayşe '), { kind: 'customer', text: 'Ayşe' });
  assert.deepEqual(R.orderSearchMode('a'), { kind: 'none' });
});

test('support case without an order shows its topic, never null', () => {
  assert.equal(R.supportCaseOrigin({ orderId: '3f2a9c01-0000-4000-8000-000000000000' }), 'Sipariş #3f2a9c01');
  assert.equal(R.supportCaseOrigin({ orderId: null, topic: 'ACCESSIBILITY' }), 'Siparişsiz talep · Erişilebilirlik ve özel ihtiyaç');
  assert.equal(R.supportCaseOrigin({ orderId: null, topic: null }), 'Siparişsiz talep');
  assert.equal(R.supportCaseOrigin({}), 'Siparişsiz talep');
});
