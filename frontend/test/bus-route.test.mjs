import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/bus-route.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const r = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const stops = [
  { seq: 3, city: 'İzmir', terminalName: 'İzmir Otogarı', arrivalAt: '2026-12-09T06:30:00', departureAt: null },
  { seq: 1, city: 'İstanbul', terminalName: 'Esenler Otogarı', arrivalAt: null, departureAt: '2026-12-08T22:00:00' },
  { seq: 2, city: 'Bursa', terminalName: 'Bursa Terminali', arrivalAt: '2026-12-09T00:30:00', departureAt: '2026-12-09T00:45:00' },
];

test('terminals line', () => {
  assert.equal(r.terminalsLine({ fromTerminalName: 'Esenler Otogarı', toTerminalName: 'AŞTİ Otogarı' }), 'Esenler Otogarı → AŞTİ Otogarı');
  assert.equal(r.terminalsLine({ fromTerminalName: 'Esenler Otogarı' }), '');
});

test('toggle only with more than two stops', () => {
  assert.equal(r.showRouteToggle(stops), true);
  assert.equal(r.showRouteToggle(stops.slice(0, 2)), false);
  assert.equal(r.showRouteToggle(undefined), false);
});

test('full trip: order, marks, times, nothing muted', () => {
  const rows = r.routeRows(stops, 1, 3);
  assert.deepEqual(rows.map(x => x.city), ['İstanbul', 'Bursa', 'İzmir']);
  assert.deepEqual(rows.map(x => x.mark), ['Biniş', null, 'İniş']);
  assert.deepEqual(rows.map(x => x.time), ['2026-12-08T22:00:00', '2026-12-09T00:45:00', '2026-12-09T06:30:00']);
  assert.ok(rows.every(x => !x.muted));
});

test('boarding at the middle stop mutes the stops before it', () => {
  const rows = r.routeRows(stops, 2, 3);
  assert.deepEqual(rows.map(x => x.muted), [true, false, false]);
  assert.deepEqual(rows.map(x => x.mark), [null, 'Biniş', 'İniş']);
  assert.equal(rows[1].time, '2026-12-09T00:45:00');
});

test('alighting at the middle stop shows its arrival and mutes the rest', () => {
  const rows = r.routeRows(stops, 1, 2);
  assert.equal(rows[1].time, '2026-12-09T00:30:00');
  assert.deepEqual(rows.map(x => x.muted), [false, false, true]);
});
