import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/car-form.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const SLOTS = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

test('slots are limited to the branch window, closing time included', async () => {
  const { hoursWindow, slotsWithin } = await load();
  const w = hoursWindow([{ openTime: '09:00:00', closeTime: '18:00:00' }]);
  assert.deepEqual(w, { open: '09:00', close: '18:00' });
  const s = slotsWithin(SLOTS, w);
  assert.equal(s[0], '09:00');
  assert.equal(s.at(-1), '18:00');
  assert.equal(s.length, 19);
  assert.equal(slotsWithin(SLOTS, null).length, 48);
});

test('a city search spans the widest window of its branches', async () => {
  const { hoursWindow } = await load();
  assert.deepEqual(hoursWindow([{ openTime: '08:00:00', closeTime: '17:00:00' }, { openTime: '09:30:00', closeTime: '22:00:00' }]), { open: '08:00', close: '22:00' });
  assert.equal(hoursWindow([]), null);
  assert.equal(hoursWindow([{ openTime: 'x', closeTime: 'y' }]), null);
});

test('a time outside the window moves to the nearest valid slot, inside stays', async () => {
  const { clampToWindow } = await load();
  const w = { open: '09:00', close: '18:00' };
  assert.deepEqual(clampToWindow('07:00', w), { time: '09:00', changed: true });
  assert.deepEqual(clampToWindow('21:30', w), { time: '18:00', changed: true });
  assert.deepEqual(clampToWindow('12:00', w), { time: '12:00', changed: false });
  assert.deepEqual(clampToWindow('09:00', w), { time: '09:00', changed: false });
  assert.deepEqual(clampToWindow('18:00', w), { time: '18:00', changed: false });
  // an odd opening time rounds to the next half hour, closing to the previous one
  assert.deepEqual(clampToWindow('06:00', { open: '09:15', close: '17:45' }), { time: '09:30', changed: true });
  assert.deepEqual(clampToWindow('23:00', { open: '09:15', close: '17:45' }), { time: '17:30', changed: true });
  assert.deepEqual(clampToWindow('06:00', null), { time: '06:00', changed: false });
});

test('the notes use the contract wording', async () => {
  const { hoursNote, closedReasonText } = await load();
  assert.equal(hoursNote({ open: '09:00', close: '18:00' }, '09:00'), 'Şube 09:00–18:00 arası açık, saat 09:00 olarak ayarlandı.');
  assert.equal(closedReasonText({ open: '09:00', close: '18:00' }), 'Seçtiğiniz saat şube çalışma saatleri (09:00–18:00) dışında.');
});

test('the promo code goes only to the opened offer', async () => {
  const { promoForOffer } = await load();
  assert.equal(promoForOffer(' YAZ25 ', 'a', 'a'), 'YAZ25');
  assert.equal(promoForOffer('YAZ25', 'a', 'b'), undefined);
  assert.equal(promoForOffer('YAZ25', null, 'a'), undefined);
  assert.equal(promoForOffer('  ', 'a', 'a'), undefined);
});
