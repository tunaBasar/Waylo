import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// z6 01.01.2027 (Ece): what is open shows before "Hesabı Sil", "Verilerimi iste" is prefilled, a resend says so
const load = async (url) => {
  const source = await readFile(new URL(url, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
};
const web = await load('../src/lib/account-closing.ts');
const app = await load('../../mobile/src/features/account/closing.ts');
const read = (p) => readFile(new URL(p, import.meta.url), 'utf8');

const trip = { orderId: 'x', code: '840162df', status: 'CONFIRMED', totalAmount: 3100, currency: 'TRY', startsAt: '2027-01-19T21:00:00Z',
  items: ['Kaleiçi Yat Limanı Pansiyon'], freeCancelUntil: '2027-01-17T21:00:00Z' };
const empty = { blocking: false, paidFuture: [], unpaid: [], splits: [], refunds: [] };

for (const [name, m] of [['web', web], ['app', app]]) {
  test(`${name}: headline, free cancel line and the empty answer`, () => {
    assert.equal(m.paidTripsHeadline({ paidFuture: [trip] }), 'İleride 1 ödenmiş seyahatiniz var.');
    assert.equal(m.paidTripsHeadline({ paidFuture: [] }), null);
    // 18.01 00:00 Istanbul is the end of 17.01
    assert.equal(m.freeCancelLine(trip.freeCancelUntil), '17.01.2027 gün sonuna kadar ücretsiz iptal');
    assert.equal(m.freeCancelLine('2027-01-18T09:30:00Z'), '18.01.2027 12:30 saatine kadar ücretsiz iptal');
    assert.equal(m.freeCancelLine(null), null);
    assert.equal(m.nothingAhead(empty), true);
    assert.equal(m.nothingAhead({ ...empty, refunds: [{ orderId: 'y', code: 'aa', amount: 10, currency: 'TRY', refundedAt: '2027-01-01T00:00:00Z' }] }), false);
    assert.equal(m.NOTHING_AHEAD_TEXT, 'Açık seyahatiniz ve bekleyen iadeniz yok.');
    assert.match(m.PERSONAL_DATA_MESSAGE, /KVKK madde 11/);
  });
}

test('the settings show the overview at once, with links, and the data request next to the closing (web and app)', async () => {
  const page = await read('../src/app/(customer)/settings/page.tsx');
  assert.match(page, /api\.get<OpenBusiness>\(CLOSING_PATH\)\.then\(r => \{ if \(alive\) setAhead/);
  assert.match(page, /\{ahead && <div className="mb-3"><ClosingOverview business=\{ahead\}/);
  assert.match(page, /PERSONAL_DATA_BEFORE_CLOSING/);
  const mob = await read('../../mobile/src/app/settings.tsx');
  assert.match(mob, /\{ahead \? <ClosingOverview business=\{ahead\} points=\{0\} \/> : null\}/);
  for (const p of ['../src/components/account/ClosingOverview.tsx', '../../mobile/src/features/account/ClosingOverview.tsx']) {
    const c = await read(p);
    assert.match(c, /paidTripsHeadline\(business, t\)/);
    assert.match(c, /freeCancelLine\(o\.freeCancelUntil, t\)/);
    assert.match(c, /business\.refunds \?\? \[\]\)\.map/);
    assert.match(c, /NOTHING_AHEAD_TEXT/);
  }
});

test('"Verilerimi iste" opens the support form written for the customer (web and app)', async () => {
  assert.match(await read('../src/components/SupportNewCase.tsx'), /dataRequest \? t\(PERSONAL_DATA_MESSAGE\)/);
  assert.match(await read('../../mobile/src/app/support/new.tsx'), /initialTopic === 'PERSONAL_DATA' \? t\(PERSONAL_DATA_MESSAGE\)/);
});

test('a resend says "Yeni kod gönderildi." and the reset screens clear the old error (web and app)', async () => {
  assert.match(await read('../src/components/ResendCodeButton.tsx'), /\{sent && <p role="status"[^>]*>\{t\('Yeni kod gönderildi\.'\)\}/);
  assert.match(await read('../../mobile/src/features/auth/CodeUi.tsx'), /\{sent \? <Text[^>]*>\{t\('Yeni kod gönderildi\.'\)\}/);
  assert.match(await read('../src/app/reset-password/page.tsx'), /onSent=\{\(\) => setError\(''\)\}/);
  assert.match(await read('../../mobile/src/app/reset-password.tsx'), /onSent=\{\(\) => setError\(null\)\}/);
});
