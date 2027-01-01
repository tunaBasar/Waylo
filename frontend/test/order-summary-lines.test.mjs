import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// 01.01 feedback on the order summary: one short line per fact, web and app twins.
const src = await readFile(new URL('../src/lib/order-summary.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const t = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k) => (k in v ? String(v[k]) : all)) : s);
const fmt = { day: iso => iso.slice(0, 10), dateTime: v => `[${v}]` };

test('summary: web and app files are the same', async () => {
  assert.equal(await readFile(new URL('../../mobile/src/features/legal/orderSummary.ts', import.meta.url), 'utf8'), src);
});

test('summary: car lines with hours, branches, deposit holder, km and licence', () => {
  const lines = m.summaryItemLines({ vertical: 'CAR', pickupAt: '2027-02-01T10:00', returnAt: '2027-02-04T10:00' },
    { pickupBranch: 'Antalya Havalimanı', returnBranch: 'Antalya Havalimanı', deposit: '₺5.000', kmLimitPerDay: 300, licence: 'Ehliyet onayı bekleniyor.' }, t, fmt);
  assert.deepEqual(lines, [
    'Alış: [2027-02-01T10:00], Antalya Havalimanı',
    'Dönüş: [2027-02-04T10:00], Antalya Havalimanı',
    '₺5.000 depozitoyu kiralama firması teslimde alır.',
    'Günde 300 km sınırı',
    'Ehliyet onayı bekleniyor.',
  ]);
  assert.ok(m.summaryItemLines({ vertical: 'CAR' }, { kmUnlimited: true }, t, fmt).includes('Kilometre sınırı yok'));
  assert.deepEqual(m.summaryItemLines({ vertical: 'CAR' }, {}, t, fmt), []); // nothing known, nothing said
});

test('summary: hotel dates, nights and rooms with names once they exist', () => {
  const lines = m.summaryItemLines({ vertical: 'HOTEL', checkIn: '2027-03-01', checkOut: '2027-03-04',
    roomGuests: [{ adults: 2, childrenAges: [5] }, { adults: 1, names: ['Can Demir'] }], guestFirstName: 'Ayşe', guestLastName: 'Demir' }, {}, t, fmt);
  assert.deepEqual(lines, ['Giriş 2027-03-01, çıkış 2027-03-04, 3 gece', '1. oda: 2 yetişkin, 1 çocuk (5 yaş)', '2. oda: 1 yetişkin (Can Demir)']);
  assert.ok(m.summaryItemLines({ vertical: 'HOTEL', guestFirstName: 'Ayşe', guestLastName: 'Demir' }, {}, t, fmt).includes('Misafir: Ayşe Demir'));
});

test('summary: flight, bus and tour', () => {
  const flight = m.summaryItemLines({ vertical: 'FLIGHT', flight: {
    segments: [{ departureAirport: 'IST', arrivalAirport: 'AYT', departureTime: '2027-02-01T08:00' }],
    passengers: [{ index: 2, firstName: 'Can', lastName: 'Demir', bags: [] }, { index: 1, firstName: 'Ayşe', lastName: 'Demir', bags: [{ kind: 'checked', quantity: 1 }] }] } }, {}, t, fmt);
  assert.deepEqual(flight, ['[2027-02-01T08:00], IST → AYT', 'Yolcular: Ayşe Demir, Can Demir', 'Bagaj: var']);
  const cgn = m.summaryItemLines({ vertical: 'FLIGHT', flight: { segments: [{ departureAirport: 'CGN', arrivalAirport: 'AYT', departureTime: '2027-02-05T14:15:00Z',
    departureLocal: '2027-02-05T15:15:00', arrivalLocal: '2027-02-06T01:20:00' }] } }, {}, t, fmt);
  assert.equal(cgn[0], '[2027-02-05T15:15:00] - 01:20+1, CGN → AYT', 'hog 01.01: the airports\' own hours, +1 on the next day');
  const bus = m.summaryItemLines({ vertical: 'BUS' }, { bus: { from: 'Ankara', to: 'İzmir', at: '2027-02-01T21:00', passengers: ['Ayşe D.'] } }, t, fmt);
  assert.deepEqual(bus, ['[2027-02-01T21:00], Ankara → İzmir', 'Yolcular: Ayşe D.']);
  const tour = m.summaryItemLines({ vertical: 'TOUR', pickupAt: '2027-04-10T07:00', tourDeparture: { state: 'OPEN', minPeople: 10, decisionDate: '2027-03-21' },
    tourTravellers: [{ name: 'Ayşe Demir' }] }, {}, t, fmt);
  assert.deepEqual(tour, ['Kalkış: [2027-04-10T07:00]', 'En az 10 kişiyle kesinleşir.', 'Karar günü: 2027-03-21', 'Katılımcılar: Ayşe Demir']);
});

test('summary: order lines say the company invoice title and until when to pay', () => {
  assert.deepEqual(m.summaryOrderLines({ invoiceTitle: ' Kuzey Ege Ltd ', payUntil: '2027-01-02T10:00:00Z' }, t, fmt),
    ['Fatura: Kuzey Ege Ltd', 'Ödeme son: [2027-01-02T10:00:00Z]']);
  assert.deepEqual(m.summaryOrderLines({}, t, fmt), []);
});

test('o3: an unpaid order has no refund sentence, a paid one names its non refundable item', () => {
  const items = [{ description: 'Otel Deniz', cancellationPolicy: 'NON_REFUNDABLE' }, { description: 'Uçuş', cancellationPolicy: 'FREE' }];
  assert.deepEqual(m.summaryRefundLines({ status: 'PENDING', items }, t), ['Ödeme yapılmadı. Siparişi ücretsiz kapatabilirsiniz, yeriniz bırakılır.']);
  assert.deepEqual(m.summaryRefundLines({ status: 'CONFIRMED', items }, t), [
    'İptal ederseniz iade, ödemeyi yaptığınız karta yapılır.', 'Otel Deniz: iade edilmez, iptal etseniz de bu tutar geri ödenmez.']);
  assert.equal(m.summaryRefundLines({ status: 'CONFIRMED', items: [{ ...items[0], cancelOutcome: 'REFUND' }] }, t).length, 1);
});

test('#e15fcad9: a room of a split order says its own number and names its lead guest and the further guests', () => {
  const items = [
    { id: 'a', vertical: 'HOTEL', hotelId: 'h', checkIn: '2027-02-01', checkOut: '2027-02-03' },
    { id: 'b', vertical: 'HOTEL', hotelId: 'h', checkIn: '2027-02-01', checkOut: '2027-02-03' },
    { id: 'c', vertical: 'CAR' },
  ];
  assert.deepEqual(m.splitRoomNumbers(items), { a: 1, b: 2 });
  assert.deepEqual(m.splitRoomNumbers([items[0], items[2]]), {});
  const room2 = { vertical: 'HOTEL', checkIn: '2027-02-01', checkOut: '2027-02-03', guestFirstName: 'Mert', guestLastName: 'Yalçın',
    roomGuests: [{ adults: 2, childrenAges: [] }] };
  const lines = m.summaryItemLines(room2, { roomNames: ['Selin Yalçın'], roomNumber: 2 }, t, fmt);
  assert.ok(lines.includes('2. oda: 2 yetişkin'), lines.join(' | '));
  assert.ok(lines.includes('Misafirler: Mert Yalçın, Selin Yalçın'), lines.join(' | '));
  const room1 = { ...room2, guestFirstName: 'Hesap', guestLastName: 'Sahibi' };
  assert.ok(m.summaryItemLines(room1, { roomNames: ['Ayten Kaplan'], roomNumber: 1 }, t, fmt).includes('Misafirler: Hesap Sahibi, Ayten Kaplan'));
});
