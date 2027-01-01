import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// DECISIONS-3112 section 2: pure helpers of lib/licence-wait.ts (twin of mobile/src/features/licence/wait.ts).
const source = await readFile(new URL('../src/lib/licence-wait.ts', import.meta.url), 'utf8');
const i18nJs = ts.transpileModule(await readFile(new URL('../src/lib/i18n.ts', import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const i18nUrl = `data:text/javascript;base64,${Buffer.from(i18nJs).toString('base64')}`;
const I = await import(i18nUrl);
const { outputText } = ts.transpileModule(source.replace("from './i18n'", `from '${i18nUrl}'`), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const W = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const mobile = await readFile(new URL('../../mobile/src/features/licence/wait.ts', import.meta.url), 'utf8');
const NOW = Date.UTC(2027, 1, 1, 9, 0); // 01.02.2027 12:00 Istanbul

test('the twin in the app is the same code', () => {
  const body = s => s.split('\n').slice(3).join('\n');
  assert.equal(body(mobile), body(source));
});

test('pending licence: allowed more than 24 h before pickup, with the deadline in Istanbul time', () => {
  const n = W.licenceOrderNote({ status: 'PENDING' }, '2027-02-10T10:00', NOW);
  assert.equal(n.blocked, false);
  assert.equal(n.text, 'Ehliyetiniz inceleniyor. Siparişi şimdi verebilirsiniz. 09.02.2027 10:00 tarihine kadar onaylanmazsa araç ücretsiz iptal edilir ve tutar iade edilir.');
  // exactly 24 h and less: refused like the server
  assert.deepEqual(W.licenceOrderNote({ status: 'PENDING' }, '2027-02-02T12:00', NOW), { text: 'Alışı 02.02.2027 12:00 olan araca 24 saatten az kaldı. Ehliyetiniz onaylanmadan bu araç ayrılamaz.', blocked: true });
  // 30 hours ahead (persona 01.01.2027, 02:50 for 02.01. 09:00): ordering is allowed, no "less than 24 hours"
  assert.equal(W.licenceOrderNote({ status: 'PENDING' }, '2027-01-02T09:00', Date.UTC(2026, 11, 31, 23, 50)).blocked, false);
  assert.equal(W.licenceOrderNote({ status: 'PENDING' }, '2027-02-02T12:01', NOW).blocked, false);
});

test('no licence, rejected, approved, unknown', () => {
  assert.deepEqual(W.licenceOrderNote(null, '2027-02-10T10:00', NOW), { text: W.LICENCE_REQUIRED_TEXT, blocked: true });
  assert.match(W.licenceOrderNote({ status: 'REJECTED', rejectReason: 'Bulanık.' }, '2027-02-10T10:00', NOW).text, /onaylanmadı: Bulanık\. Yeniden/);
  assert.equal(W.licenceOrderNote({ status: 'APPROVED' }, '2027-02-10T10:00', NOW), null);
  assert.equal(W.licenceOrderNote(undefined, '2027-02-10T10:00', NOW), null);
});

test('delete warning only while a rental waits', () => {
  assert.equal(W.deleteLicenceWarning({ status: 'PENDING', waitingRentals: 0 }), null);
  assert.match(W.deleteLicenceWarning({ status: 'PENDING', waitingRentals: 1, nearestDeadline: '2027-02-09T07:00:00Z' }),
    /bekleyen 1 araç kiralamanız var\. Ehliyetinizi silerseniz ve 09\.02\.2027 10:00 tarihine kadar/);
});

test('English through the dictionary, Turkish unchanged without it', async () => {
  const dict = JSON.parse(await readFile(new URL('../src/locales/en.json', import.meta.url), 'utf8'));
  const en = (text, values) => I.translate(dict, 'en', text, values);
  assert.match(W.licenceOrderNote({ status: 'PENDING' }, '2027-02-10T10:00', NOW, en).text, /^Your driving licence is being reviewed/);
  assert.match(W.deleteLicenceWarning({ status: 'PENDING', waitingRentals: 1, nearestDeadline: '2027-02-09T07:00:00Z' }, en), /^You have 1 car rental/);
  assert.match(W.deleteLicenceWarning({ status: 'PENDING', waitingRentals: 2, nearestDeadline: '2027-02-09T07:00:00Z' }, en), /^You have 2 car rentals/);
  assert.equal(W.countryName('DE', en), 'Germany');
  assert.equal(W.licenceClassLabel('OTHER', en), 'Other');
  assert.equal(W.timeLeftText('2027-02-01T14:10:00Z', NOW, en), '5 h 10 min');
  assert.equal(W.rentalLicenceText({ licencePending: true }, en), 'Driving licence approval pending.');
});

test('rental line: waiting, cancelled by Waylo, nothing', () => {
  assert.match(W.rentalLicenceText({ licencePending: true, licenceDeadlineAt: '2027-02-09T07:00:00Z' }), /^Ehliyet onayı bekleniyor\. 09\.02\.2027 10:00/);
  assert.match(W.rentalLicenceText({ cancelReason: 'LICENCE_DEADLINE' }), /Waylo tarafından ücretsiz iptal edildi/);
  assert.equal(W.rentalLicenceText({ licencePending: false }), null);
});

test('foreign licence: classes, country names, official source', () => {
  assert.deepEqual(W.licenceClassesFor('TR'), ['B', 'BE']);
  assert.deepEqual(W.licenceClassesFor('DE'), ['B', 'BE', 'OTHER']);
  assert.equal(W.licenceClassLabel('OTHER'), 'Diğer');
  assert.equal(W.countryName('DE'), 'Almanya');
  assert.equal(W.countryName(null), 'Türkiye');
  assert.match(W.FOREIGN_LICENCE_SOURCE_URL, /^https:\/\/www\.nvi\.gov\.tr\//);
});

test('time left for the operations queue', () => {
  assert.equal(W.timeLeftText('2027-02-03T13:30:00Z', NOW), '2 gün 4 saat');
  assert.equal(W.timeLeftText('2027-02-01T14:10:00Z', NOW), '5 saat 10 dk');
  assert.equal(W.timeLeftText('2027-02-01T08:00:00Z', NOW), 'Süre doldu');
});

test('i6: no QR while the licence is pending; the first sentence is the scanner text', () => {
  assert.equal(W.carQrBlockedText({ licencePending: false }), null);
  assert.equal(W.carQrBlockedText(null), null);
  const text = W.carQrBlockedText({ licencePending: true, licenceDeadlineAt: '2027-01-30T07:00:00Z' });
  assert.ok(text.startsWith(W.LICENCE_NOT_APPROVED_SCAN_TEXT));
  assert.match(text, /Eksik: ehliyet onayı, en geç 30/);
});
