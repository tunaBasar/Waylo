import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/tour-departure-edit.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const f = { date: '2027-02-01', time: '08:00', capacity: '20', minPeople: '', priceAdult: '4500', priceChild: '' };

test('capacity never below the taken places, prices positive', () => {
  assert.deepEqual(m.departureEditErrors(f, 5), {});
  assert.match(m.departureEditErrors({ ...f, capacity: '4' }, 5).capacity, /5 yerin altına inemez/);
  assert.ok(m.departureEditErrors({ ...f, priceAdult: '0' }, 0).priceAdult);
  assert.equal(m.takenPlaces({ capacity: 20, free: 14 }), 6);
});

test('date and time are sent only while no place is taken (server blocks them otherwise)', () => {
  assert.deepEqual(m.departureEditBody(f, 3), { capacity: 20, minPeople: null, priceAdult: 4500, priceChild: null });
  assert.equal(m.departureEditBody(f, 0).time, '08:00');
  assert.match(m.DEPARTURE_EDIT_NOTE, /mevcut rezervasyonlar ödedikleri fiyatla kalır/);
});

test('the departure row offers the edit', async () => {
  const src = await readFile(new URL('../src/components/tours/TourEditor.tsx', import.meta.url), 'utf8');
  assert.match(src, /Fiyat ve kapasiteyi değiştir/);
  assert.match(src, /<DepartureEdit orgId=/);
});
