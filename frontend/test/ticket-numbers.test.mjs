import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// Live run 31.12: "E-bilet: 1, 2" of a Duffel test order is gone; only real 13 digit numbers, else TEST in test mode.
const source = await readFile(new URL('../src/lib/ticket-numbers.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const T = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const docSrc = await readFile(new URL('../src/lib/booking-document.ts', import.meta.url), 'utf8');
const D = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(docSrc, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString('base64')}`);

test('web and app keep one identical ticket module', async () => {
  assert.equal(await readFile(new URL('../../mobile/src/features/orders/ticketNumbers.ts', import.meta.url), 'utf8'), source);
});

test('only 13 digit numbers are tickets', () => {
  assert.deepEqual(T.realTicketNumbers({ ticketNumbers: ['1', '2'] }), []);
  assert.deepEqual(T.realTicketNumbers({ ticketNumbers: ['624-1234567890', '6241234567891', '6241234567891'] }), ['6241234567890', '6241234567891']);
  assert.deepEqual(T.realTicketNumbers({ ticketNumber: '6241234567890' }), ['6241234567890']);
  assert.deepEqual(T.realTicketNumbers(null), []);
});

test('the order line: real numbers, TEST in test mode, nothing otherwise', () => {
  assert.equal(T.eTicketText({ ticketNumbers: ['1', '2'] }, true), 'E-bilet: TEST');
  assert.equal(T.eTicketText({ ticketNumbers: ['1', '2'] }, false), null);
  assert.equal(T.eTicketText({ ticketNumbers: ['6241234567890'] }, true), 'E-bilet: 6241234567890');
});

test('the booking document drops fake numbers and keeps the PNR', () => {
  const order = { id: 'ab12cd34-0000-4000-8000-000000000001', status: 'CONFIRMED', currency: 'TRY', totalAmount: 100, createdAt: '2026-12-01T09:15:00Z',
    items: [{ id: 'f1', vertical: 'FLIGHT', description: 'IST-AYT', subtotal: 100, currency: 'TRY',
      flight: { airline: 'Duffel Airways', flightNumber: 'ZZ1', pnr: 'TSTPNR', ticketNumbers: ['1', '2'] } }] };
  const html = D.bookingDocumentHtml(order, [], new Date('2026-12-14T10:52:00Z'), () => '<svg></svg>');
  assert.match(html, /TSTPNR/);
  assert.doesNotMatch(html, /E-bilet/);
});
