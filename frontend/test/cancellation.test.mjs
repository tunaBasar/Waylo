import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { rewireI18n } from './_i18n.mjs';

async function load() {
  const source = await readFile(new URL('../src/lib/cancellation.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(await rewireI18n(outputText)).toString('base64')}`);
}

test('policy text per policy', async () => {
  const { orderPolicyText } = await load();
  assert.equal(orderPolicyText('NON_REFUNDABLE', null, null), 'İade edilmez');
  assert.equal(orderPolicyText('FREE_CANCELLATION', null, null), 'Hizmet başlangıcına kadar ücretsiz iptal');
  assert.match(orderPolicyText('FREE_UNTIL', 48, null), /48 saat/);
  assert.equal(orderPolicyText(undefined, undefined, undefined), 'Hizmet başlangıcına kadar ücretsiz iptal');
});

test('refund text shows amount or no refund', async () => {
  const { refundText } = await load();
  assert.match(refundText(1000, 'TRY'), /iade edilecek$/);
  assert.match(refundText(1000, 'TRY'), /1\.000/);
  // persona i7: the English page writes the symbol like every other amount, not "TRY 13,800.00"
  const en = (s, v) => (s === 'Ocak' ? 'January' : s === '{amount} iade edilecek' ? `${v.amount} will be refunded` : s);
  assert.equal(refundText(13800, 'TRY', en), '₺13,800.00 will be refunded');
  assert.equal(refundText(0, 'TRY'), 'İade yapılmayacak');
});

const NOW = new Date(2026, 10, 26, 10, 0, 0); // local 26.11.2026

test('offer text: future deadline, same-day check-in, past, non refundable', async () => {
  const { offerPolicyText } = await load();
  assert.equal(offerPolicyText('FREE_CANCELLATION', 2, '2026-12-05', NOW), 'Girişten 2 gün öncesine, 02.12.2026 gün sonuna kadar ücretsiz iptal');
  assert.equal(offerPolicyText('FREE_CANCELLATION', 2, '2026-11-26', NOW), 'İade edilmez (ücretsiz iptal süresi geçti)');
  assert.equal(offerPolicyText('FREE_CANCELLATION', 2, '2026-11-27', NOW), 'İade edilmez (ücretsiz iptal süresi geçti)');
  assert.equal(offerPolicyText('NON_REFUNDABLE', null, '2026-12-05', NOW), 'İade edilmez');
});

test('order text', async () => {
  const { orderPolicyText } = await load();
  const now = new Date('2026-11-26T07:00:00Z');
  assert.equal(orderPolicyText('FREE_UNTIL', 48, '2026-11-29T21:00:00Z', now), '29.11.2026 gün sonuna kadar ücretsiz iptal');
  assert.equal(orderPolicyText('FREE_UNTIL', 48, '2026-11-24T21:00:00Z', now), 'İade edilmez (ücretsiz iptal süresi geçti)');
  assert.equal(orderPolicyText('FREE_CANCELLATION', null, '2026-11-25T21:00:00Z', now), 'İade edilmez (ücretsiz iptal süresi geçti)');
  assert.equal(orderPolicyText('FREE_UNTIL', 24, '2026-11-27T10:30:00Z', now), 'Başlangıçtan 24 saat öncesine, 27.11.2026 13:30 saatine kadar ücretsiz iptal');
});
test('platform rule before booking: generic, dated, past, override', async () => {
  const { platformPolicyText } = await load();
  const f = { policy: 'FREE_UNTIL', freeHoursBefore: 24 };
  const now = new Date('2026-11-20T00:00:00Z');
  assert.equal(platformPolicyText('FLIGHT', f), 'Kalkıştan 24 saat öncesine kadar ücretsiz iptal');
  assert.equal(platformPolicyText('CAR', f), 'Araç alışından 24 saat öncesine kadar ücretsiz iptal');
  assert.equal(platformPolicyText('BUS', { policy: 'FREE_UNTIL', freeHoursBefore: 12 }),
    'Kalkıştan 12 saat öncesine kadar tam iade. Sonrasında kalkışa kadar iptalde 6 ay geçerli açık bilet verilir, kalkıştan sonra iptal yapılamaz.');
  assert.equal(platformPolicyText('FLIGHT', f, '2026-11-28T08:45:00Z', now), 'Kalkıştan 24 saat öncesine, 27.11.2026 11:45 saatine kadar ücretsiz iptal');
  assert.equal(platformPolicyText('FLIGHT', f, '2026-11-20T10:00:00Z', now), 'İade edilmez (ücretsiz iptal süresi geçti)');
  assert.equal(platformPolicyText('FLIGHT', null), null);
  assert.equal(platformPolicyText('CAR', { policy: 'NON_REFUNDABLE', freeHoursBefore: null }), 'İade edilmez');
});
test('bus rule (BUS-COMPLIANCE 5.1-5.3): refund until the deadline, then open ticket, nothing after departure', async () => {
  const { busPolicyText } = await load();
  const r = { policy: 'FREE_UNTIL', freeHoursBefore: 12 };
  const dep = '2027-03-10T17:00:00Z'; // 20:00 Istanbul, deadline 08:00
  assert.match(busPolicyText(r, dep, new Date('2027-03-10T04:59:00Z')), /^Kalkıştan 12 saat öncesine, 10\.03\.2027 08:00 saatine kadar tam iade\. Sonrasında .*6 ay geçerli açık bilet/);
  assert.equal(busPolicyText(r, dep, new Date('2027-03-10T05:00:00Z')), 'Tam iade süresi geçti: kalkışa kadar iptalde 6 ay geçerli açık bilet verilir');
  assert.equal(busPolicyText(r, dep, new Date('2027-03-10T17:00:00Z')), 'Kalkış gerçekleşti, iptal yapılamaz');
  assert.equal(busPolicyText({ policy: 'FREE_CANCELLATION', freeHoursBefore: null }), 'Kalkışa kadar tam iade');
});
test('cancel dialog: open ticket amount, departed reason, item outcome with code', async () => {
  const { cancelPreviewText, cancelBlockedText, itemOutcomeText } = await load();
  const t = cancelPreviewText(0, 'TRY', [{ outcome: 'OPEN_TICKET', chargedAmount: 850 }]);
  assert.match(t, /^Tam iade süresi geçtiği için para iadesi yapılmaz\. .*850.*6 ay geçerli .*açık bilet verilecek\.$/);
  assert.match(cancelPreviewText(100, 'TRY', [{ outcome: 'REFUND', chargedAmount: 100 }]), /iade edilecek$/);
  assert.equal(cancelBlockedText('DEPARTED'), 'Otobüs kalkış yaptı, bilet iptal edilemez.');
  assert.equal(itemOutcomeText('OPEN_TICKET', '0 TL', 'ACIK-ABC'), 'Açık bilet verildi: ACIK-ABC (6 ay geçerli)');
  assert.equal(itemOutcomeText('REFUND', '₺5.800,00'), '₺5.800,00 iade edildi. Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir.');
});

test('English: whole sentences with a date, a time and singular or plural hours (DECISIONS-3112-CONTRACT 9)', async () => {
  const { offerPolicyText, orderPolicyText, platformPolicyText } = await load();
  const { translate } = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(
    await readFile(new URL('../src/lib/i18n.ts', import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString('base64')}`);
  const en = JSON.parse(await readFile(new URL('../src/locales/en.json', import.meta.url), 'utf8'));
  const t = (s, v) => translate(en, 'en', s, v);
  const NOW = new Date('2026-11-25T12:00:00');
  assert.equal(offerPolicyText('FREE_CANCELLATION', 2, '2026-12-05', NOW, t), 'Free cancellation up to 2 days before check-in, until the end of 02/12/2026');
  assert.equal(orderPolicyText('FREE_UNTIL', 1, null, NOW, t), 'Free cancellation up to 1 hour before the start');
  assert.equal(orderPolicyText('FREE_UNTIL', 24, null, NOW, t), 'Free cancellation up to 24 hours before the start');
  assert.equal(platformPolicyText('FLIGHT', { policy: 'FREE_UNTIL', freeHoursBefore: 24 }, null, NOW, t), 'Free cancellation up to 24 hours before departure');
  assert.equal(platformPolicyText('CAR', { policy: 'FREE_UNTIL', freeHoursBefore: 1 }, null, NOW, t), 'Free cancellation up to 1 hour before pick-up');
  assert.equal(platformPolicyText('CAR', { policy: 'NON_REFUNDABLE', freeHoursBefore: null }, null, NOW, t), 'Non-refundable');
  // Turkish stays exactly as before.
  assert.equal(platformPolicyText('CAR', { policy: 'FREE_UNTIL', freeHoursBefore: 24 }, null, NOW), 'Araç alışından 24 saat öncesine kadar ücretsiz iptal');
});
