import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// licence.ts imports the api client for its endpoints: strip that import, only the pure helpers are tested.
const source = (await readFile(new URL('../src/lib/licence.ts', import.meta.url), 'utf8')).replace(/^import .*$/m, 'const api = {};')
  .replace(/^import \{ trT, type TFn \} from '@\/lib\/i18n';$/m, 'const trT = (s, v) => s.replace(/\\{(\\w+)\\}/g, (a, k) => (v && k in v ? String(v[k]) : a));');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const L = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const TODAY = new Date(2026, 10, 29);
const ok = { fullName: 'Ayse Yilmaz', licenceClass: 'B', birthDate: '1990-05-10', issueDate: '2015-06-01', expiryDate: '2035-06-01' };

test('validateLicenceForm accepts a valid form and mirrors the backend rules', () => {
  assert.equal(L.validateLicenceForm(ok, TODAY), null);
  assert.match(L.validateLicenceForm({ ...ok, fullName: 'A' }, TODAY), /Ad soyad/);
  assert.match(L.validateLicenceForm({ ...ok, licenceClass: 'C' }, TODAY), /B veya BE/);
  assert.match(L.validateLicenceForm({ ...ok, birthDate: '' }, TODAY), /tarih/);
  assert.match(L.validateLicenceForm({ ...ok, birthDate: '2008-11-30', issueDate: '2026-01-01' }, TODAY), /18 yaşında/);
  assert.equal(L.validateLicenceForm({ ...ok, birthDate: '2008-11-29', issueDate: '2026-11-29' }, TODAY), null);
  assert.match(L.validateLicenceForm({ ...ok, issueDate: '2026-11-30' }, TODAY), /gelecekte/);
  assert.match(L.validateLicenceForm({ ...ok, issueDate: '2008-05-09' }, TODAY), /18. doğum/);
  assert.match(L.validateLicenceForm({ ...ok, expiryDate: '2026-11-29' }, TODAY), /bugünden sonra/);
  assert.match(L.validateLicenceForm({ ...ok, issueDate: '2026-11-29', expiryDate: '2026-11-29' }, TODAY), /bugünden sonra/);
});

test('validateLicenceFiles needs both JPEG/PNG images', () => {
  const jpg = { name: 'a.jpg', type: 'image/jpeg' };
  assert.match(L.validateLicenceFiles(null, jpg), /ön yüz/);
  assert.match(L.validateLicenceFiles(jpg, null), /arka yüz/);
  assert.match(L.validateLicenceFiles(jpg, { name: 'b.pdf', type: 'application/pdf' }), /JPEG veya PNG/);
  assert.equal(L.validateLicenceFiles(jpg, { name: 'b.PNG', type: '' }), null);
});

test('licenceErrorMessage maps every code to the contract text', () => {
  assert.equal(L.licenceErrorMessage('DRIVER_LICENCE_REQUIRED'), 'Araç kiralamak için onaylı ehliyet gerekir. Ehliyetinizi yükleyin.');
  assert.match(L.licenceErrorMessage('DRIVER_LICENCE_PENDING', 'Araç alışına 24 saatten az kaldı. Ehliyetiniz onaylanmadan bu araç ayrılamaz.'), /24 saatten az/);
  // persona i6: pickup 30 days ahead, licence in review: never the 24 h sentence
  assert.match(L.licenceErrorMessage('DRIVER_LICENCE_PENDING', 'The driving licence is waiting for approval'), /onay bekliyor/);
  assert.equal(L.licenceErrorMessage('DRIVER_LICENCE_REJECTED', 'Ehliyetiniz onaylanmadı: Bulanık. Yeniden yükleyin.'), 'Ehliyetiniz onaylanmadı: Bulanık. Yeniden yükleyin.');
  assert.equal(L.licenceErrorMessage('DRIVER_LICENCE_REJECTED', 'x'), 'Ehliyetiniz onaylanmadı. Yeniden yükleyin.');
  assert.match(L.licenceErrorMessage('DRIVER_LICENCE_EXPIRED'), /dönüş tarihinden önce/);
  assert.equal(L.licenceErrorMessage('DRIVER_LICENCE_CLASS'), 'Bu araç için B sınıfı ehliyet gerekir.');
  assert.equal(L.licenceErrorMessage('DRIVER_LICENCE_TOO_NEW', 'en az 3 yıllık ehliyet'), 'Bu araç sınıfı için ehliyetiniz en az 3 yıllık olmalı.');
  assert.equal(L.licenceErrorMessage('DRIVER_TOO_YOUNG', 'Sofor en az 21'), 'Sofor en az 21');
  assert.equal(L.licenceErrorMessage('OTHER', 'x'), null);
  assert.equal(L.isLicenceCode('DRIVER_LICENCE_CLASS'), true);
  assert.equal(L.isLicenceCode('NO_VEHICLE_AVAILABLE'), false);
});

test('sortLicencesForAdmin: pending first, newest first, input untouched', () => {
  const list = [
    { id: 'a', status: 'APPROVED', createdAt: '2026-11-29T10:00:00' },
    { id: 'b', status: 'PENDING', createdAt: '2026-11-28T10:00:00' },
    { id: 'c', status: 'PENDING', createdAt: '2026-11-29T09:00:00' },
  ];
  const copy = JSON.stringify(list);
  assert.deepEqual(L.sortLicencesForAdmin(list).map(x => x.id), ['c', 'b', 'a']);
  assert.equal(JSON.stringify(list), copy);
});
test('licenceFormProblem gives a code and the fields to mark, never read from the sentence', () => {
  assert.equal(L.licenceFormProblem(ok, TODAY), null);
  assert.deepEqual(L.licenceFormProblem({ ...ok, fullName: 'A' }, TODAY), { code: 'NAME_SHORT', fields: ['fullName'] });
  assert.deepEqual(L.licenceFormProblem({ ...ok, birthDate: '2015-01-01' }, TODAY), { code: 'UNDER_18', fields: ['birthDate'] });
  assert.deepEqual(L.licenceFormProblem({ ...ok, expiryDate: '2020-01-01' }, TODAY).fields, ['expiryDate']);
  assert.deepEqual(L.licenceFormProblem({ ...ok, issueDate: '' }, TODAY), { code: 'DATES_MISSING', fields: ['issueDate'] });
  for (const c of Object.keys(L.LICENCE_PROBLEM_TEXT)) assert.ok(L.LICENCE_PROBLEM_TEXT[c].length > 5, c);
});
