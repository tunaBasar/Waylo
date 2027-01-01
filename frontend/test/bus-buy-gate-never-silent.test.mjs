import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/bus-buy-gate.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

// every field of the bus form, good and bad (hog 01.01: a gate may never be silent)
const variants = {
  nameOk: [true, false], identityError: [null, 'Geçerli bir T.C. kimlik numarası girin.'], genderConflict: [false, true],
  birthError: [null, 'Doğum tarihini girin.'], duplicate: [false, true], guardian: [null, { seatNo: 3, text: 'Veli seçin.' }],
  phoneError: [null, 'Geçerli bir telefon numarası girin.'], emailError: [null, 'Geçerli bir e-posta adresi girin.'], consent: [true, false],
};
function* combos(keys, at = 0, acc = {}) {
  if (at === keys.length) { yield { ...acc }; return; }
  for (const v of variants[keys[at]]) { acc[keys[at]] = v; yield* combos(keys, at + 1, acc); }
}

test('hog 01.01: not ready always names something, even without the ready flag; ready says nothing', () => {
  let checked = 0;
  for (const c of combos(Object.keys(variants))) {
    const input = {
      passengers: [{ seatNo: 3, nameOk: c.nameOk, identityError: c.identityError, identityType: 'TCKN', genderConflict: c.genderConflict, birthError: c.birthError }],
      duplicateSeatNo: c.duplicate ? 3 : null, guardian: c.guardian, phoneError: c.phoneError, emailError: c.emailError, consent: c.consent,
    };
    const ready = c.nameOk && !c.identityError && !c.genderConflict && !c.birthError && !c.duplicate && !c.guardian && !c.phoneError && !c.emailError && c.consent;
    const miss = m.busBuyMissing(input);
    if (ready) assert.equal(miss, null);
    else assert.ok(miss && miss.text, JSON.stringify(c));
    checked++;
  }
  assert.equal(checked, 512);
});

test('hog 01.01: the birth date is named with its field; an unknown reason still speaks', () => {
  const p = { seatNo: 3, nameOk: true, identityError: null, identityType: 'TCKN', genderConflict: false, birthError: 'Doğum tarihini girin.' };
  const miss = m.busBuyMissing({ passengers: [p], duplicateSeatNo: null, guardian: null, phoneError: null, emailError: null, consent: true });
  assert.equal(miss.text, 'Koltuk 3: Doğum tarihini gg.aa.yyyy olarak yazın.');
  assert.equal(miss.focus, '#bus-g-3-birth');
  const fine = { ...p, birthError: null };
  assert.equal(m.busBuyMissing({ passengers: [fine], duplicateSeatNo: null, guardian: null, phoneError: null, emailError: null, consent: true, ready: false }).text,
    'Eksik ya da hatalı bilgi var, kırmızı alanlara bakın.');
});
