import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// DECISIONS-3112 section 2: pure helpers of lib/licence-wait.ts (twin of mobile/src/features/licence/wait.ts).
const source = await readFile(new URL('../src/lib/licence-wait.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const W = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const mobile = await readFile(new URL('../../mobile/src/features/licence/wait.ts', import.meta.url), 'utf8');
const NOW = Date.UTC(2027, 1, 1, 9, 0); // 01.02.2027 12:00 Istanbul

test('the twin in the app is the same code', () => {
  const body = s => s.split('\n').slice(2).join('\n');
  assert.equal(body(mobile), body(source));
});

test('pending licence: allowed more than 24 h before pickup, with the deadline in Istanbul time', () => {
  const n = W.licenceOrderNote({ status: 'PENDING' }, '2027-02-10T10:00', NOW);
  assert.equal(n.blocked, false);
  assert.equal(n.text, 'Ehliyetiniz inceleniyor. Siparişi şimdi verebilirsiniz. 09.02.2027 10:00 tarihine kadar onaylanmazsa araç ücretsiz iptal edilir ve tutar iade edilir.');
  // exactly 24 h and less: refused like the server
  assert.deepEqual(W.licenceOrderNote({ status: 'PENDING' }, '2027-02-02T12:00', NOW), { text: W.LICENCE_PENDING_LATE_TEXT, blocked: true });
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
    /bir araç kiralamanız var\. Ehliyetinizi silerseniz ve 09\.02\.2027 10:00 tarihine kadar/);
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
