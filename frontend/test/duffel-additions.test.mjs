import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/flight-duffel.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const h = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const splitSource = (await readFile(new URL('../src/lib/split.ts', import.meta.url), 'utf8')).replace("import { api } from './api';", 'const api = {};');
const split = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(splitSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString('base64')}`);

test('DUFFEL flights read the FLIGHT_DUFFEL rule, INTERNAL flights and other verticals keep theirs', () => {
  assert.equal(h.policyKey('FLIGHT', { offerId: 'DFL.abc' }), 'FLIGHT_DUFFEL');
  assert.equal(h.policyKey('FLIGHT', { supplier: 'DUFFEL' }), 'FLIGHT_DUFFEL');
  assert.equal(h.policyKey('FLIGHT', { offerId: 'INT-1' }), 'FLIGHT');
  assert.equal(h.policyKey('FLIGHT', {}), 'FLIGHT');
  assert.equal(h.policyKey('CAR', { offerId: 'DFL.abc' }), 'CAR');
  assert.equal(h.policyKey('BUS', {}), 'BUS');
});

test('TICKETING_PENDING item shows the ticketing note', () => {
  assert.equal(h.isTicketingPending({ ticketingStatus: 'PENDING' }), true);
  assert.equal(h.isTicketingPending({ ticketingStatus: 'TICKETED' }), false);
  assert.equal(h.isTicketingPending({ ticketingStatus: 'FAILED' }), false);
  assert.equal(h.isTicketingPending({}), false);
  assert.equal(h.TICKETING_PENDING_TEXT, 'Biletiniz kesiliyor. Birkaç dakika içinde e-postayla bildireceğiz.');
  assert.equal(h.ticketingFailedText({ ticketingStatus: 'FAILED', ticketingMessage: 'Havayolu bileti düzenlemedi.' }), 'Havayolu bileti düzenlemedi. Ücretiniz iade edildi.');
  assert.equal(h.ticketingFailedText({ ticketingStatus: 'FAILED' }), 'Ücretiniz iade edildi.');
  assert.equal(h.ticketingFailedText({ ticketingStatus: 'PENDING', ticketingMessage: 'x' }), null);
});

test('SPLIT_NOT_AVAILABLE has its own text', () => {
  assert.equal(split.splitErrorText({ code: 'SPLIT_NOT_AVAILABLE' }), 'Bu siparişte bölüşerek ödeme şu an kullanılamıyor.');
});
