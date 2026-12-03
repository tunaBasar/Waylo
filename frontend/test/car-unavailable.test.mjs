import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(name) {
  const source = (await readFile(new URL(`../src/lib/${name}.ts`, import.meta.url), 'utf8')).replace(/^import .*\.\/api.*$/m, 'const api = {};');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const car = await load('car');

test('unavailable note names the free stretch as dd.MM', () => {
  const booked = { reason: 'FULLY_BOOKED', minDriverAge: null, freeFrom: '2026-12-05T10:00:00', freeUntil: '2026-12-08T10:00:00' };
  assert.equal(car.unavailableNote(booked), 'Bu tarihlerde dolu. 05.12 - 08.12 arası müsait.');
  assert.equal(car.unavailableNote({ ...booked, freeFrom: null, freeUntil: null }), 'Bu tarihlerde dolu.');
});

test('too young driver note carries the minimum age', () => {
  assert.equal(car.unavailableNote({ reason: 'DRIVER_TOO_YOUNG', minDriverAge: 25, freeFrom: null, freeUntil: null }), 'Sürücü yaşı en az 25 olmalı.');
});

test('free window becomes form values, none gives null', () => {
  assert.deepEqual(car.freeWindowTimes({ freeFrom: '2026-12-05T10:00:00', freeUntil: '2026-12-08T09:30:00' }),
    { pickupDate: '2026-12-05', pickupTime: '10:00', returnDate: '2026-12-08', returnTime: '09:30' });
  assert.equal(car.freeWindowTimes({ freeFrom: null, freeUntil: null }), null);
});

test('date helpers format dd.MM and dd.MM.yyyy', () => {
  assert.equal(car.dayMonth('2026-12-05T10:00:00'), '05.12');
  assert.equal(car.dayMonthYear('2026-12-05T00:00'), '05.12.2026');
  assert.equal(car.dayMonth('x'), '');
});
