import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = (await readFile(new URL('../src/lib/special-requests.ts', import.meta.url), 'utf8')).replace(/^import .*$/m, 'const api = {};');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('quick choices of the contract, late arrival gets the hour', () => {
  assert.deepEqual(m.QUICK_CHOICES.HOTEL.map(c => c.label), ['Bebek yatağı', 'Geç giriş', 'Yan yana odalar', 'Sessiz oda',
    'Tekerlekli sandalyeye uygun oda', 'Rehber köpekle geliyorum', 'Evcil hayvanla geliyorum']);
  assert.equal(m.QUICK_CHOICES.CAR.length, 4);
  assert.equal(m.QUICK_CHOICES.BUS.length, 4);
  assert.deepEqual(m.QUICK_CHOICES.TOUR.map(c => c.key), ['vegetarian', 'walking', 'wheelchair', 'guide-dog']);
  assert.deepEqual(m.specialTargets([{ vertical: 'FLIGHT' }, { vertical: 'TOUR', special: { text: 'Vejetaryen' } }], [{ id: 'f', vertical: 'FLIGHT' }, { id: 't', vertical: 'TOUR' }]).map(x => x.itemId), ['t']);
  const late = m.QUICK_CHOICES.HOTEL.find(c => c.key === 'late');
  assert.equal(m.choiceSentence(late, '23:00'), 'Geç giriş yapacağız, tahmini saat 23:00.');
});

test('appendSentence adds once and never over 500', () => {
  const a = m.appendSentence('', 'Bebek yatağı rica ediyoruz.');
  assert.equal(a, 'Bebek yatağı rica ediyoruz.');
  assert.equal(m.appendSentence(a, 'Bebek yatağı rica ediyoruz.'), a);
  assert.equal(m.appendSentence(a, 'Sessiz bir oda rica ediyoruz.'), 'Bebek yatağı rica ediyoruz. Sessiz bir oda rica ediyoruz.');
  const long = 'x'.repeat(495);
  assert.equal(m.appendSentence(long, 'Rehber köpekle geliyorum.'), long);
});

test('text rules mirror the server', () => {
  assert.equal(m.specialTextProblem('Saat 23.30 gibi geliriz'), null);
  assert.match(m.specialTextProblem('<b>x</b>'), /< ve >/);
  assert.match(m.specialTextProblem('bakınız ornek.com'), /bağlantı/);
  assert.match(m.specialTextProblem('www.x'), /bağlantı/);
  assert.match(m.specialTextProblem('a'.repeat(501)), /500/);
  assert.equal(m.guestNameProblem("Ayşe O'Neil"), null);
  assert.ok(m.guestNameProblem('A1'));
});

test('guest slots and clean drafts', () => {
  assert.equal(m.otherGuestSlots(2, 0), 1);
  assert.equal(m.otherGuestSlots(2, 2), 3);
  assert.equal(m.otherGuestSlots(1, 0), 0);
  assert.equal(m.cleanDraft({ text: '  ', guestNames: [['', ' ']] }), null);
  assert.deepEqual(m.cleanDraft({ text: ' Sessiz oda ', guestNames: [[' Ayşe  Yılmaz ']], slots: 1 }), { text: 'Sessiz oda', guestNames: [['Ayşe Yılmaz']] });
});

test('specialTargets zips HOTEL/CAR/BUS lines with the response items, skipping flights', () => {
  const lines = [
    { vertical: 'FLIGHT' },
    { vertical: 'HOTEL', special: { text: 'Bebek yatağı rica ediyoruz.' } },
    { vertical: 'CAR' },
    { vertical: 'BUS', special: { text: 'Ön sıralarda yer rica ediyorum.' } },
  ];
  const items = [{ id: 'f1', vertical: 'FLIGHT' }, { id: 'f2', vertical: 'FLIGHT' }, { id: 'h', vertical: 'HOTEL' }, { id: 'c', vertical: 'CAR' }, { id: 'b', vertical: 'BUS' }];
  assert.deepEqual(m.specialTargets(lines, items).map(x => x.itemId), ['h', 'b']);
  assert.deepEqual(m.specialTargets(lines, []), []);
});

test('per-room slots, names line and the name-change window', () => {
  assert.deepEqual(m.roomSlots([{ adults: 1 }, { adults: 1 }, { adults: 2, childrenAges: [5] }], 4, 1), [0, 1, 3]);
  assert.deepEqual(m.roomSlots(null, 2, 0), [1]);
  assert.equal(m.roomNamesLine('Ayşe Yılmaz', [[], ['Ali Veli'], ['Ece Su']]), '1. oda: Ayşe Yılmaz; 2. oda: Ali Veli; 3. oda: Ece Su');
  assert.equal(m.roomNamesLine('Ayşe Yılmaz', [['Can Yılmaz']]), 'Ayşe Yılmaz, Can Yılmaz');
  assert.deepEqual(m.cleanDraft({ text: '', guestNames: [[], ['Ali Veli']] }), { text: '', guestNames: [[], ['Ali Veli']] });
  const item = { vertical: 'HOTEL', checkIn: '2027-02-01' };
  assert.equal(m.canChangeGuestNames({ status: 'CONFIRMED' }, item, '2027-02-01'), true);
  assert.equal(m.canChangeGuestNames({ status: 'CONFIRMED' }, item, '2027-02-02'), false);
  assert.equal(m.canChangeGuestNames({ status: 'PENDING' }, item, '2027-01-01'), false);
});

test('document section escapes the customer text and adds the airline note for flights', () => {
  assert.equal(m.busAssistanceLine([{ seatNo: 5, disabled: true }, { seatNo: 6 }, { seatNo: 7, disabled: true }]), 'Engelli yolcu: koltuk 5, 7');
  assert.equal(m.busAssistanceLine([{ seatNo: 5 }]), null);
  const html = m.specialRequestsDocHtml([{ orderItemId: 'h', orderId: 'o', vertical: 'HOTEL', text: 'a & b', guestNames: [['Ayşe Yılmaz']],
    status: 'ACCEPTED', answerNote: 'Tamam', answeredAt: null }], [{ id: 'h', vertical: 'HOTEL', description: 'Otel' }, { id: 'f', vertical: 'FLIGHT', description: 'Uçuş' }]);
  assert.match(html, /a &amp; b/);
  assert.match(html, /Diğer misafirler: Ayşe Yılmaz/);
  assert.match(html, /Kabul edildi · Tamam/);
  assert.match(html, /48 saat/);
  assert.equal(m.specialRequestsDocHtml([], [{ id: 'h', vertical: 'HOTEL', description: 'Otel' }]), '');
});

test('i2: the facts for the airline call, one line per flight, no phone we do not have', async () => {
  assert.deepEqual(m.flightNeedFacts([
    { vertical: 'FLIGHT', flight: { airline: 'Pegasus', flightNumber: 'PC2013', pnr: 'ABC123' } },
    { vertical: 'FLIGHT', flight: { airline: 'Pegasus', flightNumber: 'PC2007', pnr: null } },
    { vertical: 'FLIGHT', cancelOutcome: 'REFUNDED', flight: { airline: 'X', flightNumber: 'X1', pnr: 'Z' } },
    { vertical: 'HOTEL' }]), ['Pegasus, PC2013: rezervasyon kodu (PNR) ABC123', 'Pegasus, PC2007: rezervasyon kodu bilet kesilince burada görünür']);
});
