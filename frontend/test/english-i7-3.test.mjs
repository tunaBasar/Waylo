import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(file) {
  const source = await readFile(new URL(`../src/lib/${file}`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const en = JSON.parse(await readFile(new URL('../src/locales/en.json', import.meta.url), 'utf8'));
const tEn = (s, v) => (en[s] ?? s.split('||')[0]).replace(/\{(\w+)\}/g, (all, k) => (v && k in v ? String(v[k]) : all));
const tTr = (s, v) => s.split('||')[0].replace(/\{(\w+)\}/g, (all, k) => (v && k in v ? String(v[k]) : all));

test('i7-3 birth date: year first turns into the page pattern, English uses slashes', async () => {
  const b = await load('birth-typing.ts');
  assert.equal(b.dotBirthText('1985-03-12'), '12.03.1985');
  assert.equal(b.dotBirthText('1985-03-1'), '1985-03-1');
  assert.equal(b.birthSeparator(tEn), '/');
  assert.equal(b.birthSeparator(tTr), '.');
  assert.equal(b.dotBirthText('12031985', '/'), '12/03/1985');
  assert.equal(b.dotBirthText('1985-03-12', '/'), '12/03/1985');
  assert.equal(b.birthTextToIso('12/03/1985'), '1985-03-12');
  assert.equal(b.isoToBirthText('1985-03-12', '/'), '12/03/1985');
  assert.equal(b.isoToBirthText('1985-03-12'), '12.03.1985');
});

test('i7-3 bus stations: names stay, English says "bus stations" once, Turkish unchanged', async () => {
  const r = await load('bus-route.ts');
  const o = { fromTerminalName: 'AŞTİ Otogarı', toTerminalName: 'Esenler Otogarı' };
  assert.equal(r.terminalsLine(o), 'AŞTİ Otogarı → Esenler Otogarı');
  assert.equal(r.terminalsLine(o, tTr), 'AŞTİ Otogarı → Esenler Otogarı');
  assert.equal(r.terminalsLine(o, tEn), 'AŞTİ Otogarı → Esenler Otogarı (bus stations)');
});

test('i7-3 hotel desk: QR or short code, identity document, check-in time set by the hotel; English', async () => {
  const d = await load('hotel-desk.ts');
  assert.equal(d.hotelDeskLines(true).length, 4); assert.match(d.hotelDeskLines(true)[2], /isteyebilir/);
  assert.match(d.hotelDeskLines(true)[0], /kısa kodu/);
  assert.doesNotMatch(d.hotelDeskLines(false)[0], /kısa kod/);
  assert.equal(tEn(d.HOTEL_DESK_TITLE), 'At the hotel desk');
  for (const l of d.hotelDeskLines(true, tEn)) assert.doesNotMatch(l.replace('Türkiye', ''), /[ğışçöü]/i, l);
});

test('i7-3 seller box labels follow the language, the contract stays Turkish', async () => {
  const src = await readFile(new URL('../src/lib/legal-texts.ts', import.meta.url), 'utf8');
  assert.match(src, /tr\('Hizmeti sağlayan \(\{role\}\)'/);
  assert.equal(en['Hizmeti sağlayan ({role})'], 'Service provider ({role})');
  assert.equal(en['Otel'], 'Hotel');
  assert.equal(en['{place} (işletmeci: {operator})'], '{place} (operated by {operator})');
  assert.equal(en['Standart oda'], 'Standard room');
});
