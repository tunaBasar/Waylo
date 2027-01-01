import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/bus-buy-gate.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

const ok = { passengers: [{ seatNo: 3, nameOk: true, identityError: null, identityType: 'TCKN', genderConflict: false }],
  duplicateSeatNo: null, guardian: null, phoneError: null, emailError: null, consent: true };

test('o3: an empty T.C. number is named and focused', () => {
  const miss = m.busBuyMissing({ ...ok, passengers: [{ ...ok.passengers[0], identityError: 'Geçerli bir T.C. kimlik numarası girin.' }] });
  assert.equal(miss.text, 'Koltuk 3: Geçerli bir T.C. kimlik numarası girin.');
  assert.equal(miss.focus, '[aria-label="Koltuk 3 T.C. Kimlik No"]');
});
test('o3: screen order, null when ready', () => {
  assert.equal(m.busBuyMissing(ok), null);
  assert.equal(m.busBuyMissing({ ...ok, passengers: [] }).text, 'Önce haritadan koltuk seçin.');
  assert.equal(m.busBuyMissing({ ...ok, consent: false, phoneError: 'Geçerli bir telefon numarası girin.' }).focus, '[aria-label="İletişim telefonu"]');
  assert.equal(m.busBuyMissing({ ...ok, consent: false }).focus, '#bus-kvkk');
});
