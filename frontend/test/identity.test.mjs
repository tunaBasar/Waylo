import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/identity.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

/** Valid TCKN from nine digits with the official algorithm. */
function tckn(nine) {
  const d = nine.split('').map(Number);
  d.push((((d[0] + d[2] + d[4] + d[6] + d[8]) * 7 - (d[1] + d[3] + d[5] + d[7])) % 10 + 10) % 10);
  d.push(d.reduce((a, b) => a + b, 0) % 10);
  return d.join('');
}

test('generated TCKNs are valid, off-by-one check digits are not', () => {
  for (const nine of ['123456789', '987654321', '100000000', '246813579']) {
    const ok = tckn(nine);
    assert.equal(m.isValidTckn(ok), true, ok);
    for (const pos of [9, 10]) {
      const bad = ok.slice(0, pos) + ((Number(ok[pos]) + 1) % 10) + ok.slice(pos + 1);
      assert.equal(m.isValidTckn(bad), false, bad);
    }
  }
});

test('TCKN: first digit 0, wrong length and non digits are invalid', () => {
  assert.equal(m.isValidTckn(tckn('023456789')), false);
  assert.equal(m.isValidTckn(tckn('123456789') + '0'), false);
  assert.equal(m.isValidTckn(tckn('123456789').slice(1)), false);
  assert.equal(m.isValidTckn('1234567890a'), false);
  assert.equal(m.identityError({ identityType: 'TCKN', identityNumber: '123' }), 'Geçerli bir T.C. kimlik numarası girin.');
  assert.equal(m.identityError({ identityType: 'TCKN', identityNumber: tckn('123456789') }), null);
});

test('passport: 5-20 alphanumerics, ISO nationality, never TR', () => {
  const ok = { identityType: 'PASSPORT', identityNumber: 'ab 12345', nationality: 'de' };
  assert.equal(m.identityError(ok), null);
  assert.deepEqual(m.identityPayload(ok), { identityType: 'PASSPORT', identityNumber: 'AB12345', nationality: 'DE' });
  assert.notEqual(m.identityError({ ...ok, identityNumber: 'AB1' }), null);
  assert.notEqual(m.identityError({ ...ok, identityNumber: 'AB-12345' }), null);
  assert.equal(m.identityError({ ...ok, nationality: 'TR' }), 'Uyruk seçin.');
  assert.equal(m.identityError({ ...ok, nationality: '' }), 'Uyruk seçin.');
  assert.equal(m.NATIONALITIES.some(n => n.code === 'TR'), false);
});

test('duplicate identity in one booking is detected', () => {
  const a = { identityType: 'TCKN', identityNumber: tckn('123456789') };
  const b = { identityType: 'TCKN', identityNumber: tckn('987654321') };
  assert.equal(m.duplicateIdentityIndex([a, b]), -1);
  assert.equal(m.duplicateIdentityIndex([a, b, { ...a }]), 2);
});

test('nationality filter ignores case and matches code', () => {
  assert.ok(m.filterNationalities('alm').some(n => n.code === 'DE'));
  assert.ok(m.filterNationalities('de').some(n => n.code === 'DE'));
  assert.equal(m.filterNationalities('').length, m.NATIONALITIES.length);
});

test('manifest CSV: header, seat order, quoting and formula guard', () => {
  const csv = m.manifestCsv([
    { seatNo: 2, passengerName: '=cmd', identityType: 'PASSPORT', identityNumber: 'AB12345', nationality: 'DE', gender: 'MALE', price: 850 },
    { seatNo: 1, passengerName: 'Veli, Ali', identityType: 'TCKN', identityNumber: '12345678950', nationality: null, gender: 'FEMALE', price: 850.5 },
  ]);
  const lines = csv.replace('\uFEFF', '').trim().split('\r\n');
  assert.equal(lines[0], 'Koltuk,Ad Soyad,Kimlik Tipi,Kimlik No,Uyruk,Cinsiyet,Ücret,Engelli,Telefon,E-posta,Biniş,İniş,Bilet zamanı,Durum,Yaş,Veli,Veli telefonu');
  assert.equal(lines[1], '1,"Veli, Ali",TCKN,12345678950,,FEMALE,850.50,Hayır,,,,,,,,,');
  assert.equal(lines[2], "2,'=cmd,PASSPORT,AB12345,DE,MALE,850.00,Hayır,,,,,,,,,");
});

test('manifestCsv: age and guardian (3.1), company sale rows (3.3)', () => {
  const csv = m.manifestCsv([
    { seatNo: 3, passengerName: 'Can Yılmaz', identityType: 'TCKN', identityNumber: '10000000146', nationality: null, gender: 'MALE', price: 500,
      age: 12, guardianName: 'Ayşe Yılmaz', guardianPhone: '0532 111 22 33' },
    { seatNo: 5, passengerName: null, identityType: null, identityNumber: null, nationality: null, gender: null, price: null, companySale: true, status: 'CONFIRMED' },
  ]);
  const lines = csv.replace('\uFEFF', '').trim().split('\r\n');
  assert.ok(lines[1].endsWith(',12,Ayşe Yılmaz,0532 111 22 33'));
  assert.equal(lines[2], '5,,,,,,,Hayır,,,,,,Firma satışı,,,');
});

test('manifestCsv: section 7 columns (disability, contact, stops, booking time, status)', () => {
  const csv = m.manifestCsv([{
    seatNo: 4, passengerName: 'Ayşe Yılmaz', identityType: 'TCKN', identityNumber: '10000000146', nationality: 'TR',
    gender: 'FEMALE', price: 500, disabled: true, contactPhone: '0532 000 00 00', contactEmail: 'a@b.co',
    boardingStop: 'Ankara - AŞTİ', alightingStop: 'İstanbul - Esenler', bookedAt: '2027-02-01T10:00:00Z', status: 'CANCELLED',
  }]);
  const line = csv.replace('\uFEFF', '').trim().split('\r\n')[1];
  assert.equal(line, '4,Ayşe Yılmaz,TCKN,10000000146,TR,FEMALE,500.00,Evet,0532 000 00 00,a@b.co,Ankara - AŞTİ,İstanbul - Esenler,2027-02-01T10:00:00Z,İptal edildi,,,');
});

test('duplicateIdentityIndex ignores blank numbers, still flags typed repeats', () => {
  const t = tckn('123456789');
  const blank = { identityType: 'TCKN', identityNumber: '   ', nationality: '' };
  const typed = { identityType: 'TCKN', identityNumber: t, nationality: '' };
  assert.equal(m.duplicateIdentityIndex([blank, { ...blank, identityNumber: '' }]), -1);
  assert.equal(m.duplicateIdentityIndex([blank, typed]), -1);
  assert.equal(m.duplicateIdentityIndex([typed, blank, { ...typed }]), 2);
  assert.equal(m.duplicateIdentityIndex([typed, { identityType: 'PASSPORT', identityNumber: t, nationality: 'DE' }]), -1);
});