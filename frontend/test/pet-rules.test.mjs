import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = (await readFile(new URL('../src/lib/pet-rules.ts', import.meta.url), 'utf8')).replace(/^import .*$/m, 'const api = {};');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const faq = await readFile(new URL('../src/lib/faq.ts', import.meta.url), 'utf8');
const mobile = await readFile(new URL('../../mobile/src/features/pets/petRules.ts', import.meta.url), 'utf8');

test('stated facts become lines, the fee is paid at the hotel', () => {
  assert.deepEqual(m.hotelPetLines({ maxKg: 5, kinds: 'Köpek, kedi', feePerNight: 250, rooms: 'Bahçe katı' }), [
    'Kabul edilen: Köpek, kedi', 'En fazla 5 kg', 'Gecelik ₺250, otelde ödenir, fiyatımıza dahil değildir.', 'Odalar: Bahçe katı']);
  assert.equal(m.petRuleIncomplete({ maxKg: 5, kinds: 'Köpek', feePerNight: 0, rooms: null }), false);
  assert.equal(m.petRuleIncomplete({ maxKg: null, kinds: 'Köpek', feePerNight: 0, rooms: null }), true);
  assert.equal(m.hotelPetLines({ maxKg: null, kinds: null, feePerNight: 0, rooms: null })[0], 'Evcil hayvan için ücret alınmaz.');
  assert.deepEqual(m.hotelPetLines({ maxKg: null, kinds: 'Yok', feePerNight: null, rooms: null }), ['Evcil hayvan kabul edilmez.']);
  assert.equal(m.petRuleIncomplete({ maxKg: null, kinds: 'Yok', feePerNight: null, rooms: null }), false);
});

test('the special request gets the pet sentence once; companies show only what they stated', () => {
  assert.equal(m.withPetSentence(''), 'Evcil hayvanla geliyorum: tür, kilo.');
  assert.equal(m.withPetSentence('Sessiz oda.'), 'Sessiz oda. Evcil hayvanla geliyorum: tür, kilo.');
  assert.equal(m.withPetSentence(m.withPetSentence('')), 'Evcil hayvanla geliyorum: tür, kilo.');
  assert.equal(m.companyPetLine('  '), null);
  assert.equal(m.companyPetLine('Kafeste'), 'Evcil hayvan kuralı: Kafeste');
});

test('help finds it with köpek, kedi and evcil; the app twin has the same helpers', () => {
  for (const w of ['köpek', 'kedi', 'evcil']) assert.ok(faq.includes(w), w);
  for (const name of ['hotelPetLines', 'petRuleIncomplete', 'withPetSentence', 'companyPetLine', 'PET_REQUEST_SENTENCE']) assert.ok(mobile.includes(name), name);
});
