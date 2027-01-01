import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/waiting-on-you.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const w = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const label = t => ({ TAX_CERTIFICATE: 'Vergi levhası', TURSAB_CERTIFICATE: 'TÜRSAB belgesi' })[t];

test('a rejected tax certificate waits for the agency with its reason and a link', () => {
  const items = w.rejectedDocuments([
    { id: '2', type: 'TAX_CERTIFICATE', status: 'REJECTED', rejectReason: 'Numara 10 haneli değil', createdAt: '2027-01-01T02:31:00Z' },
    { id: '1', type: 'TURSAB_CERTIFICATE', status: 'APPROVED', rejectReason: null, createdAt: '2027-01-01T02:00:00Z' },
  ], label, '/partner/tour/documents');
  assert.equal(items.length, 1);
  assert.equal(items[0].text, 'Vergi levhası reddedildi. Düzeltip yeniden yükleyin.');
  assert.equal(items[0].reason, 'Numara 10 haneli değil');
  assert.equal(items[0].href, '/partner/tour/documents');
});

test('a new upload after the rejection clears the item, per vehicle separately', () => {
  assert.deepEqual(w.rejectedDocuments([
    { id: '3', type: 'TAX_CERTIFICATE', status: 'PENDING', rejectReason: null, createdAt: '2027-01-01T03:00:00Z' },
    { id: '2', type: 'TAX_CERTIFICATE', status: 'REJECTED', rejectReason: 'x', createdAt: '2027-01-01T02:31:00Z' },
  ], label, '/d'), []);
  const perCar = w.rejectedDocuments([
    { id: 'a', type: 'TAX_CERTIFICATE', status: 'PENDING', rejectReason: null, vehicleId: 'v1' },
    { id: 'b', type: 'TAX_CERTIFICATE', status: 'REJECTED', rejectReason: 'y', vehicleId: 'v2' },
  ], label, '/d');
  assert.deepEqual(perCar.map(i => i.key), ['doc:b']);
});

test('a tour sent back, a refused hotel request and bank account are items too', () => {
  const t = w.rejectedTours([{ id: 't1', title: 'Kapadokya', status: 'REJECTED', rejectionReason: 'Program eksik' },
    { id: 't2', title: 'Efes', status: 'PENDING_REVIEW', rejectionReason: null }]);
  assert.deepEqual(t.map(i => [i.href, i.reason]), [['/partner/tour/t1', 'Program eksik']]);
  const p = w.rejectedPublication({ id: 'h', name: 'Mavi Konak' }, [
    { id: 'r2', status: 'REJECTED', submittedAt: '2027-01-01T02:00:00Z', decision: { reason: 'Fotoğraf yok' } },
    { id: 'r1', status: 'APPROVED', submittedAt: '2026-12-01T02:00:00Z', decision: null }]);
  assert.equal(p.reason, 'Fotoğraf yok');
  assert.equal(w.rejectedPublication({ id: 'h', name: 'x' }, [{ id: 'r3', status: 'SUBMITTED', submittedAt: '2027-01-02', decision: null },
    { id: 'r2', status: 'REJECTED', submittedAt: '2027-01-01', decision: null }]), null);
  assert.equal(w.rejectedBankAccount({ status: 'REJECTED', rejectReason: 'Ad uyuşmuyor' }).reason, 'Ad uyuşmuyor');
  assert.equal(w.rejectedBankAccount({ status: 'VERIFIED', rejectReason: null }), null);
});

test('the pill says "Sizden bekleniyor" only while something waits', () => {
  assert.equal(w.organizationStatusText('PENDING', 'Onay bekliyor', 1), 'Sizden bekleniyor');
  assert.equal(w.organizationStatusText('PENDING', 'Onay bekliyor', 0), 'Onay bekliyor');
  assert.equal(w.organizationStatusText('ACTIVE', 'Aktif', 2), 'Aktif');
});

test('every partner page band says "sizden bekleniyor" while an item waits, and reloads after an upload', async () => {
  const src = await readFile(new URL('../src/lib/org-application.ts', import.meta.url), 'utf8');
  assert.match(src, /if \(waiting > 0\) return \{ tone: 'warning', text: 'Başvurunuz için sizden bekleniyor/);
  const shell = await readFile(new URL('../src/app/partner/PartnerShell.tsx', import.meta.url), 'utf8');
  assert.match(shell, /<PendingApplicationNotice \/>/);
  const tile = await readFile(new URL('../src/components/partner/DocumentUploadTile.tsx', import.meta.url), 'utf8');
  assert.match(tile, /notifyDocumentsChanged\(\);/);
});

test('a bank account or payout details in review say what happens next, nowhere a promised time', async () => {
  assert.equal(w.bankReviewNote({ status: 'PENDING_VERIFICATION' }), w.BANK_REVIEW_NOTE);
  assert.equal(w.bankReviewNote({ status: 'VERIFIED' }, { status: 'SUBMITTED' }), w.BANK_REVIEW_NOTE);
  assert.equal(w.bankReviewNote({ status: 'VERIFIED' }, { status: 'ACTIVE' }), null);
  assert.match(w.BANK_REVIEW_NOTE, /e-postayla bildiririz/);
  assert.match(w.BANK_REVIEW_NOTE, /kazancınız sizin kalır/);
  assert.doesNotMatch(w.BANK_REVIEW_NOTE, /\d/);
  for (const p of ['app/partner/page.tsx', 'app/partner/earnings/page.tsx', 'components/partner/PayoutProfileSection.tsx']) {
    assert.match(await readFile(new URL(`../src/${p}`, import.meta.url), 'utf8'), /BankReviewNote|BANK_REVIEW_NOTE/, p);
  }
});
