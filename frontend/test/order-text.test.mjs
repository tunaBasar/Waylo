import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/order-text.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { displayItemText, payUntilText } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('old ISO hotel range is rewritten', () => {
  assert.equal(displayItemText('2026-11-27-2026-11-29, 2 gece, 1 oda'), '27.11.2026-29.11.2026, 2 gece, 1 oda');
});

test('new descriptions and other text stay unchanged', () => {
  const nu = 'Waylo Boutique Antalya · Standart oda · 27.11.2026-29.11.2026, 2 gece, 1 oda';
  assert.equal(displayItemText(nu), nu);
  assert.equal(displayItemText('Fiat Egea (Ekonomi), 3 gun'), 'Fiat Egea (Ekonomi), 3 gun');
  assert.equal(displayItemText('2026-11-27'), '2026-11-27');
  assert.equal(displayItemText(null), '');
});

test('payUntilText: "saatine kadar", not "saate kadar"', () => {
  assert.equal(payUntilText('31.12.2026 09:28'), '(31.12.2026 09:28 saatine kadar ödeme yapın)');
});

test('bus and flight lines of package-booking (busDescription, flightDescription) in English, Turkish unchanged', async () => {
  const en = JSON.parse(await readFile(new URL('../src/locales/en.json', import.meta.url), 'utf8'));
  const i18nSrc = await readFile(new URL('../src/lib/i18n.ts', import.meta.url), 'utf8');
  const i18n = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(i18nSrc, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString('base64')}`);
  const t = (s, v) => i18n.translate(en, 'en', s, v);
  const bus = 'İstanbul - Ankara, 20.01.2027 09:00, biniş Esenler Otogarı, koltuk 1, 2';
  const flight = 'PC2036 IST-AYT, 20.01.2027 11:45, koltuk 12A';
  assert.equal(displayItemText(bus, t), 'İstanbul - Ankara, 20/01/2027 09:00, boarding at Esenler Otogarı, seats 1, 2');
  assert.equal(displayItemText('İstanbul - Ankara, 20.01.2027 09:00, koltuk 7', t), 'İstanbul - Ankara, 20/01/2027 09:00, seat 7');
  assert.equal(displayItemText(flight, t), 'PC2036 IST-AYT, 20/01/2027 11:45, seat 12A');
  assert.equal(displayItemText(bus), bus);
  assert.equal(displayItemText(bus, i18n.trT), bus);
});

test('displayItemText: slashes in English, dots in Turkish', () => {
  const dict = { 'biniş {stop}': 'boarding at {stop}', 'koltuk {seats}': 'seats {seats}' };
  const fill = (s, v) => s.replace(/\{(\w+)\}/g, (a, n) => (v && n in v ? String(v[n]) : a));
  const en = (k, v) => fill(dict[k] ?? k, v);
  const tr = (k, v) => fill(k, v);
  const line = 'İstanbul - İzmir, 07.01.2027 21:00, biniş Esenler Otogarı, koltuk 1, 2';
  assert.equal(displayItemText(line, en), 'İstanbul - İzmir, 07/01/2027 21:00, boarding at Esenler Otogarı, seats 1, 2');
  assert.equal(displayItemText(line, tr), line);
});

test('order text: the car line follows the page language, the model stays', () => {
  const en = { 'biniş {stop}': 'boarding {stop}', '{model} veya benzeri ({carClass}, {gearbox})': '{model} or similar ({carClass}, {gearbox})', Ekonomi: 'Economy', Manuel: 'Manual' };
  const t = (s, v) => (en[s] ?? s).replace(/\{(\w+)\}/g, (all, k) => (v && k in v ? String(v[k]) : all));
  assert.equal(displayItemText('Renault Clio veya benzeri (Ekonomi, Manuel)', t), 'Renault Clio or similar (Economy, Manual)');
  const tr = (s, v) => s.replace(/\{(\w+)\}/g, (all, k) => (v && k in v ? String(v[k]) : all));
  assert.equal(displayItemText('Renault Clio veya benzeri (Ekonomi, Manuel)', tr), 'Renault Clio veya benzeri (Ekonomi, Manuel)');
});
