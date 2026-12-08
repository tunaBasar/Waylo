import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/checkin.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const dep = '2026-11-10T12:00:00Z';
const t = Date.parse(dep);
const H = 3600_000;

test('window edges are inclusive', () => {
  assert.equal(m.checkinWindow(dep, t - 24 * H).open, true);
  assert.equal(m.checkinWindow(dep, t - 24 * H - 1).open, false);
  assert.equal(m.checkinWindow(dep, t - H).open, true);
  assert.equal(m.checkinWindow(dep, t - H + 1).open, false);
});

test('closed states carry a reason', () => {
  assert.match(m.checkinWindow(dep, t - 48 * H).reason, /açılır/);
  assert.match(m.checkinWindow(dep, t).reason, /kapanır/);
  assert.match(m.checkinWindow(dep, t - 5 * H, 'DUFFEL').reason, /havayolu/);
  assert.match(m.checkinWindow(dep, t - 5 * H, 'INTERNAL', true).reason, /İptal/);
});

test('done text', () => {
  assert.equal(m.checkinDoneText('3A'), 'Check-in yapıldı, koltuk 3A');
});

test('hasCheckedInFlight hides the cancel button only for a completed flight check-in', () => {
  const items = [{ id: 'h1', vertical: 'HOTEL' }, { id: 'f1', vertical: 'FLIGHT' }];
  assert.equal(m.hasCheckedInFlight(items, [{ orderItemId: 'f1', status: 'CHECKED_IN' }]), true);
  assert.equal(m.hasCheckedInFlight(items, [{ orderItemId: 'f1', status: 'BOARDED' }]), true);
  assert.equal(m.hasCheckedInFlight(items, [{ orderItemId: 'f1', status: 'CANCELLED' }]), false);
  assert.equal(m.hasCheckedInFlight(items, [{ orderItemId: 'h1', status: 'CHECKED_IN' }]), false);
  assert.equal(m.hasCheckedInFlight(items, [{ orderItemId: 'other', status: 'CHECKED_IN' }]), false);
  assert.equal(m.hasCheckedInFlight(items, []), false);
  assert.equal(m.hasCheckedInFlight(items, null), false);
  assert.equal(m.CHECKED_IN_NO_CANCEL_TEXT, 'Check-in yapıldı, bu uçuş artık iptal edilemez.');
});