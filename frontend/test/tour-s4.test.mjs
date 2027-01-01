import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// s4 01.01.2027: meeting hour against day 1, card price with the next departure, departure summary with the child price
const stub = "class ApiError extends Error {}\nconst api = {};\n";
const source = (await readFile(new URL('../src/lib/tours.ts', import.meta.url), 'utf8')).replace(/import \{[^}]+\} from '\.\/api';\n?/, '');
const { outputText } = ts.transpileModule(stub + source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const editor = await readFile(new URL('../src/components/tours/TourEditor.tsx', import.meta.url), 'utf8');

test('the editor warns when day 1 names another hour than the meeting point', () => {
  const w = m.meetingHourWarning('İzmir Otogarı, 3 numaralı peron, 05:30', "İzmir'den hareket Sabah 06:00 İzmir otogar buluşma");
  assert.match(w, /05:30/);
  assert.match(w, /06:00/);
  assert.equal(m.meetingHourWarning('Otogar, 05:30', 'Sabah 05.30 buluşma, 08:00 hareket'), null);
  assert.equal(m.meetingHourWarning('Kadıköy iskele önü', 'Sabah 06:00 hareket'), null);
  assert.equal(m.meetingHourWarning('Otogar 5:30', 'Sabah hareket'), null);
  assert.deepEqual(m.hoursIn('5:30 ve 21.15, oda 1.250 TL değil'), ['05:30', '21:15']);
  assert.match(editor, /meetingHourWarning\(form\.meetingPoint/);
});

test('the card names both prices when the next departure costs more', () => {
  const t = (k, p) => k.replace(/\{(\w+)\}/g, (_, x) => p[x]);
  const money = n => `${n.toLocaleString('tr-TR')} TL`;
  assert.equal(m.cardPriceText(t, { priceFrom: 6900, nextDeparturePrice: 7200 }, money), "Kişi başı 6.900 TL'den, en yakın kalkış 7.200 TL");
  assert.equal(m.cardPriceText(t, { priceFrom: 6900, nextDeparturePrice: 6900 }, money), "Kişi başı 6.900 TL'den başlayan");
  assert.equal(m.cardPriceText(t, { priceFrom: 6900 }, money), "Kişi başı 6.900 TL'den başlayan");
});

test('the departure summary names the child price', () => {
  assert.match(editor, /d\.priceChild != null \? `, çocuk \$\{formatTry\(d\.priceChild\)\}`/);
});
