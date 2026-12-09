import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/duffel-tickets.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const d = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('formatIstanbul shows dd.MM.yyyy HH:mm in UTC+3', () => {
  assert.equal(d.formatIstanbul('2026-12-29T18:40:00Z'), '29.12.2026 21:40');
  assert.equal(d.formatIstanbul('2026-12-31T22:30:00Z'), '01.01.2027 01:30');
  assert.equal(d.formatIstanbul(null), '-');
  assert.equal(d.formatIstanbul('nope'), '-');
});

test('status labels', () => {
  assert.equal(d.statusText('TICKETING_UNKNOWN'), 'Bilet gecikiyor');
  assert.equal(d.statusText('TICKETING_REVIEW'), "Duffel'de elle kontrol gerekli");
  assert.equal(d.statusText('X', 'Etiket'), 'Etiket');
});

test('flight text and empty state text', () => {
  assert.equal(d.flightText({ flightNumber: 'ZZ6075', airline: 'Duffel Airways' }), 'ZZ6075, Duffel Airways');
  assert.equal(d.flightText({ flightNumber: null, airline: null }), '-');
  assert.equal(d.EMPTY_TEXT, 'Geciken bilet yok.');
});

test('cancel confirmation names refund, mail and the manual review fallback', () => {
  assert.match(d.CANCEL_CONFIRM_TEXT, /hizmet bedeli dahil tam iade/);
  assert.match(d.CANCEL_CONFIRM_TEXT, /Biletiniz kesilemedi/);
  assert.match(d.CANCEL_CONFIRM_TEXT, /elle inceleme listesinde kalır/);
});

test('cancel outcome: FAILED drops the row, REVIEW keeps it with a warning', () => {
  assert.equal(d.cancelOutcome('FAILED').kind, 'removed');
  assert.equal(d.cancelOutcome('TICKETING_REVIEW').kind, 'review');
});

test('409 CANCEL_NOT_AVAILABLE gives a Turkish error', () => {
  assert.match(d.cancelErrorMessage(409, 'CANCEL_NOT_AVAILABLE'), /iptal edilemez/);
  assert.match(d.cancelErrorMessage(500, null), /yeniden deneyin/);
});
