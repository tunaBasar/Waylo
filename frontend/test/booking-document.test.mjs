import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/booking-document.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
});
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const NOW = new Date('2026-12-14T10:52:00Z');
const qr = (payload) => `<svg data-qr="${m.escapeHtml(payload)}"></svg>`;

const order = {
  id: 'ab12cd34-0000-4000-8000-000000000001',
  status: 'CONFIRMED',
  currency: 'TRY',
  totalAmount: 12650.5,
  createdAt: '2026-12-01T09:15:00Z',
  items: [
    { id: 'h1', vertical: 'HOTEL', description: '2026-12-20-2026-12-23 Deniz <Otel> & Spa, Standart oda', subtotal: 6000, currency: 'TRY', grossAmount: 6500, discountAmount: 500 },
    {
      id: 'f1', vertical: 'FLIGHT', description: 'IST-AYT', subtotal: 3150.5, currency: 'TRY', serviceFeeAmount: 150,
      flight: {
        airline: 'Pegasus', flightNumber: 'PC2010', departureAt: '2026-12-20T05:30:00Z', arrivalAt: '2026-12-20T06:45:00Z',
        passengerFirstName: 'Ayşe', passengerLastName: 'Yılmaz', pnr: 'QX7P2L', ticketNumbers: ['6241234567890'],
        passengers: [
          { index: 1, firstName: 'Can', lastName: 'Yılmaz', type: 'CHILD', seats: ['12B'], bags: [] },
          { index: 0, firstName: 'Ayşe', lastName: 'Yılmaz', type: 'ADULT', seats: ['12A'], bags: [{ kind: 'CHECKED', maxWeightKg: 23, quantity: 1 }] },
        ],
      },
    },
    { id: 'b1', vertical: 'BUS', description: 'İstanbul - Ankara', subtotal: 900, currency: 'TRY', pickupAt: '2026-12-24T22:00:00', returnAt: '2026-12-25T05:30:00', cancelOutcome: 'REFUND' },
    { id: 'c1', vertical: 'CAR', description: 'Antalya Havalimanı · Fiat Egea', subtotal: 2600, currency: 'TRY', pickupAt: '2026-12-20T10:00:00', returnAt: '2026-12-23T10:00:00' },
  ],
};
const vouchers = [
  { orderItemId: 'h1', payload: 'WAYLO1:hotel-code', status: 'ACTIVE' },
  { orderItemId: 'b1', payload: 'WAYLO1:bus-code', status: 'VOID' },
  { orderItemId: 'c1', payload: 'WAYLO1:car-code', status: 'ACTIVE' },
];
const html = m.bookingDocumentHtml(order, vouchers, NOW, qr);

test('full A4 page with title, order number, order date and notes', () => {
  assert.ok(html.startsWith('<!DOCTYPE html><html lang="tr">'));
  assert.ok(html.includes('<meta charset="utf-8">'));
  assert.ok(html.includes('@page{size:A4'));
  assert.ok(html.includes('<h1>Rezervasyon belgesi</h1>'));
  assert.ok(html.includes('#ab12cd34-0000-4000-8000-000000000001'));
  assert.ok(html.includes('01.12.2026 12:15'));
  assert.ok(html.includes('Bu belge bilgilendirme amaçlıdır, fatura yerine geçmez.'));
  assert.ok(html.includes('Oluşturulma: 14.12.2026 13:52'));
});

test('escapes every user text', () => {
  assert.ok(html.includes('Deniz &lt;Otel&gt; &amp; Spa'));
  assert.ok(!html.includes('<Otel>'));
  assert.equal(m.escapeHtml(`<a href="x">'&`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
});

test('hotel with Turkish dates and its QR', () => {
  assert.ok(html.includes('<h2>Otel</h2>'));
  assert.ok(html.includes('20.12.2026-23.12.2026 Deniz'));
  assert.ok(html.includes('data-qr="WAYLO1:hotel-code"'));
  assert.ok(html.includes('<div class="code">WAYLO1:hotel-code</div>'));
});

test('flight with PNR, tickets, times and passengers with type, seats and bags', () => {
  assert.ok(html.includes('<h2>Uçuş</h2>'));
  assert.ok(html.includes('Pegasus PC2010'));
  assert.ok(html.includes('20.12.2026 08:30'));
  assert.ok(html.includes('20.12.2026 09:45'));
  assert.ok(html.includes('QX7P2L'));
  assert.ok(html.includes('6241234567890'));
  const first = html.indexOf('1. yolcu: Ayşe Yılmaz · Koltuk 12A · 1 x 23 kg valiz');
  assert.ok(first > -1);
  assert.ok(html.indexOf('2. yolcu: Can Yılmaz · Çocuk · Koltuk 12B') > first);
});

test('bus and car with local times as they are', () => {
  assert.ok(html.includes('<h2>Otobüs</h2>'));
  assert.ok(html.includes('24.12.2026 22:00'));
  assert.ok(html.includes('<h2>Araç kiralama</h2>'));
  assert.ok(html.includes('20.12.2026 10:00'));
  assert.ok(html.includes('data-qr="WAYLO1:car-code"'));
});

test('cancelled item says İptal edildi and shows no QR', () => {
  const bus = html.slice(html.indexOf('<h2>Otobüs</h2>'), html.indexOf('<h2>Araç kiralama</h2>'));
  assert.ok(bus.includes('İptal edildi'));
  assert.ok(!html.includes('bus-code'));
});

test('totals and money in Turkish format', () => {
  assert.ok(html.includes('₺6.500,00'));
  assert.ok(html.includes('-₺500,00'));
  assert.ok(html.includes('Hizmet bedelleri'));
  assert.ok(html.includes('₺150,00'));
  assert.ok(html.includes('Ödenen toplam</th><td>₺12.650,50'));
});

test('missing fields are left out, never placeholders', () => {
  for (const s of ['Ad soyad', 'E-posta', 'Ödeme tarihi', 'undefined', 'null']) assert.ok(!html.includes(s), s);
  const named = m.bookingDocumentHtml({ ...order, customerName: 'Ayşe <Y>', customerEmail: 'a@b.co', paidAt: '2026-12-01T09:20:00Z' }, [], NOW);
  assert.ok(named.includes('Ayşe &lt;Y&gt;'));
  assert.ok(named.includes('a@b.co'));
  assert.ok(named.includes('01.12.2026 12:20'));
});

test('only paid orders get the document', () => {
  assert.equal(m.canShowBookingDocument({ status: 'CONFIRMED' }), true);
  for (const s of ['PENDING', 'CANCELLED', 'EXPIRED']) assert.equal(m.canShowBookingDocument({ status: s }), false);
  assert.equal(m.canShowBookingDocument(null), false);
});

test('QR SVG from a module matrix', () => {
  const svg = m.qrSvgFromModules({ size: 2, get: (r, c) => r === c });
  assert.ok(svg.includes('viewBox="0 0 10 10"'));
  assert.ok(svg.includes('M4 4h1v1h-1zM5 5h1v1h-1z'));
});

test('package title row only when resolved (D118)', () => {
  const withPkg = m.bookingDocumentBody({ ...order, packageTitle: 'Kapadokya <3 gece>' }, [], NOW, qr);
  assert.ok(withPkg.includes('<th scope="row">Hazır paket</th><td>Kapadokya &lt;3 gece&gt;</td>'));
  assert.ok(!m.bookingDocumentBody(order, [], NOW, qr).includes('Hazır paket'));
  assert.ok(!m.bookingDocumentBody({ ...order, packageTitle: null }, [], NOW, qr).includes('Hazır paket'));
});

const d120 = (items) => m.bookingDocumentHtml({ ...order, items }, [], NOW, qr);
const hotelItem = {
  id: 'h9', vertical: 'HOTEL', description: '2026-12-20-2026-12-23 Standart oda, 3 gece', subtotal: 6000, currency: 'TRY',
  checkIn: '2026-12-20', checkOut: '2026-12-23', adults: 2, childrenCount: 1, guestFirstName: 'Ayşe', guestLastName: 'Yılmaz',
  hotelId: 'hid', hotel: { name: 'Deniz <Otel> & Spa', address: 'Sahil Cd. 5', city: 'Antalya' },
};

test('D120 hotel rows: name, address, stay, dates, guests and lead guest', () => {
  const h = d120([hotelItem]);
  assert.ok(h.includes('<th scope="row">Otel</th><td>Deniz &lt;Otel&gt; &amp; Spa</td>'));
  assert.ok(h.includes('<th scope="row">Adres</th><td>Sahil Cd. 5, Antalya</td>'));
  assert.ok(h.includes('<th scope="row">Konaklama</th>'));
  assert.ok(h.includes('<th scope="row">Giriş</th><td>20.12.2026</td>'));
  assert.ok(h.includes('<th scope="row">Çıkış</th><td>23.12.2026</td>'));
  assert.ok(h.includes('<td>2 yetişkin, 1 çocuk</td>'));
  assert.ok(h.includes('<th scope="row">Misafir adı</th><td>Ayşe Yılmaz'));
});

test('D120 hotel rows are left out when data is missing or the fetch failed', () => {
  const h = d120([{ id: 'h8', vertical: 'HOTEL', description: 'Oda', subtotal: 1, currency: 'TRY', hotelId: 'hid', hotel: null, adults: 2 }]);
  for (const l of ['Otel</th>', 'Adres', 'Giriş', 'Çıkış', 'Misafir adı']) assert.ok(!h.includes(l), l);
  assert.ok(h.includes('<td>2 yetişkin</td>'));
  assert.ok(!h.includes('undefined'));
});

test('D120 an old order without the ids keeps the description row only', () => {
  const h = d120([{ id: 'h7', vertical: 'HOTEL', description: 'Eski oda', subtotal: 1, currency: 'TRY' }]);
  assert.ok(h.includes('<th scope="row">Konaklama</th><td>Eski oda</td>'));
  for (const l of ['Otel</th>', 'Adres', 'Giriş', 'Misafir']) assert.ok(!h.includes(l), l);
});

test('D120 car rows: branches with address and times; a failed branch only drops its row', () => {
  const car = { id: 'c9', vertical: 'CAR', description: 'Fiat Egea', subtotal: 1, currency: 'TRY', pickupAt: '2026-12-20T10:00:00', returnAt: '2026-12-23T10:00:00',
    pickupBranch: { name: 'Havalimanı <A>', address: 'Terminal 1' }, returnBranch: null };
  const h = d120([car]);
  assert.ok(h.includes('<th scope="row">Alış yeri</th><td>Havalimanı &lt;A&gt;, Terminal 1</td>'));
  assert.ok(h.includes('<th scope="row">Alış</th><td>20.12.2026 10:00</td>'));
  assert.ok(!h.includes('Teslim yeri'));
  assert.ok(h.includes('<th scope="row">Teslim</th><td>23.12.2026 10:00</td>'));
});

test('12.15: a refunded item adds the row "İade edilen", nothing refunded adds none', () => {
  const refunded = { ...order, items: order.items.map((i) => (i.id === 'b1' ? { ...i, refundAmount: 900 } : i)) };
  assert.ok(m.bookingDocumentBody(refunded, vouchers, NOW, qr).includes('<tr><th scope="row">İade edilen</th><td>₺900,00</td></tr>'));
  assert.match(m.bookingDocumentBody(refunded, vouchers, NOW, qr), /<th scope="row">Kalan<\/th><td>₺/);
  const kept = { ...order, items: order.items.map((i) => (i.id === 'b1' ? { ...i, cancelOutcome: 'NO_REFUND', refundAmount: 0 } : i)) };
  assert.ok(!m.bookingDocumentBody(kept, vouchers, NOW, qr).includes('İade edilen'));
  assert.ok(!m.bookingDocumentBody(order, vouchers, NOW, qr).includes('İade edilen'));
});

test('both client copies of the builder are identical', async () => {
  const app = await readFile(new URL('../../mobile/src/features/orders/bookingDocument.ts', import.meta.url), 'utf8');
  assert.equal(app, source);
});

test('B5 / D121: the document lists the rooms only as the order stored them', () => {
  const rooms = [{ adults: 2, childrenAges: [7] }, { adults: 1, childrenAges: [3, 12] }];
  assert.equal(m.docRoomsText(rooms), '1. oda: 2 yetişkin, 1 çocuk (7 yaş), 2. oda: 1 yetişkin, 2 çocuk (3, 12 yaş)');
  assert.equal(m.docRoomsText([{ adults: 2 }]), null);
  assert.equal(m.docRoomsText(null), null);
  const base = { id: 'h', vertical: 'HOTEL', description: 'X, 2 gece, 2 oda', subtotal: 1, currency: 'TRY', adults: 3, childrenCount: 3 };
  const order = { id: 'o', status: 'CONFIRMED', currency: 'TRY', totalAmount: 1, createdAt: '2026-12-31T10:00:00Z' };
  assert.match(m.bookingDocumentHtml({ ...order, items: [{ ...base, roomGuests: rooms }] }, [], new Date('2026-12-31T12:00:00Z'), () => ''), /Odalar/);
  assert.doesNotMatch(m.bookingDocumentHtml({ ...order, items: [base] }, [], new Date('2026-12-31T12:00:00Z'), () => ''), /Odalar/);
});

test('English document: slash dates and the bus line frames (boarding at, seats)', () => {
  const dict = { 'biniş {stop}': 'boarding at {stop}', 'koltuk {seats}': 'seats {seats}' };
  const t = (k, v) => (dict[k] ?? k).replace(/\{(\w+)\}/g, (a, n) => (v && n in v ? String(v[n]) : a));
  const bus = { id: 'b9', vertical: 'BUS', description: 'İstanbul - İzmir, 07.01.2027 21:00, biniş Esenler Otogarı, koltuk 1, 2', subtotal: 2200, currency: 'TRY', pickupAt: '2027-01-07T21:00:00', returnAt: '2027-01-08T05:30:00' };
  const en = m.bookingDocumentHtml({ ...order, items: [bus] }, [], NOW, qr, { t, locale: 'en-GB', lang: 'en' });
  assert.match(en, /boarding at Esenler Otogarı, seats 1, 2/);
  assert.match(en, /07\/01\/2027 21:00/);
  assert.match(en, /14\/12\/2026/);
  assert.doesNotMatch(en, /\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}/);
  const tr = m.bookingDocumentHtml({ ...order, items: [bus] }, [], NOW, qr);
  assert.match(tr, /biniş Esenler Otogarı, koltuk 1, 2/);
  assert.match(tr, /14\.12\.2026/);
});

test('i3-3: the guest line lists the other guests and says who has no name', () => {
  const base = { id: 'h', vertical: 'HOTEL', description: 'Otel', subtotal: 100, currency: 'TRY', adults: 3, guestFirstName: 'Hüseyin', guestLastName: 'Yılmaz' };
  const order = (it) => ({ id: 'o', status: 'CONFIRMED', createdAt: '2027-01-01T10:00:00Z', totalAmount: 100, currency: 'TRY', items: [it] });
  assert.ok(m.bookingDocumentBody(order({ ...base, otherGuests: ['Fatma Yılmaz'] }), [], new Date()).includes('Hüseyin Yılmaz, Fatma Yılmaz, 1 kişi daha (adı girilmedi)'));
  assert.ok(m.bookingDocumentBody(order({ ...base, adults: 2, otherGuests: ['Fatma Yılmaz'] }), [], new Date()).includes('<td>Hüseyin Yılmaz, Fatma Yılmaz</td>'));
});

test('groups: rooms with names print as a list, one room per line, no price in it', () => {
  const rooms = [{ adults: 2, names: ['Ali Kaya', 'Ayşe Kaya'] }, { adults: 3, childrenAges: [10], names: ['Öğretmen Nur'] }, { adults: 2 }];
  const h = m.docRoomListHtml(rooms);
  assert.equal(h, '<ul class="rooms"><li>1. oda: 2 yetişkin · Ali Kaya, Ayşe Kaya</li><li>2. oda: 3 yetişkin, 1 çocuk (10 yaş) · Öğretmen Nur</li><li>3. oda: 2 yetişkin</li></ul>');
  assert.doesNotMatch(h, /₺|TRY/);
  assert.equal(m.docRoomListHtml([{ adults: 2 }, { adults: 1 }]), null);
});

test('z5: the document says the last free day at a 00:00 deadline, the time otherwise', () => {
  assert.equal(m.freeCancelUntilText('2027-01-26T21:00:00Z'), '26.01.2027 gün sonuna kadar');
  assert.equal(m.freeCancelUntilText('2027-01-26T15:30:00Z'), '26.01.2027 18:30 saatine kadar');
  assert.equal(m.freeCancelUntilText(null), null);
});

test('a foreign flight shows the hours of its airports (i6 live 01.01: Köln 03:05 was 05:05)', () => {
  const o = { ...order, items: [{
    id: 'f2', vertical: 'FLIGHT', description: 'ZZ1421 CGN-AYT', subtotal: 5874.31, currency: 'TRY',
    flight: {
      airline: 'Duffel Airways', flightNumber: 'ZZ1421', departureAt: '2027-02-05T02:05:00Z', arrivalAt: '2027-02-05T05:54:00Z',
      departureLocal: '2027-02-05T03:05:00', arrivalLocal: '2027-02-05T08:54:00', pnr: '2SMVZK',
      segments: [{ flightNumber: 'ZZ1421', carrierName: 'Duffel Airways', departureAirport: 'CGN', arrivalAirport: 'AYT',
        departureTime: '2027-02-05T02:05:00Z', arrivalTime: '2027-02-05T05:54:00Z', departureLocal: '2027-02-05T03:05:00', arrivalLocal: '2027-02-05T08:54:00' }],
    },
  }] };
  const h = m.bookingDocumentHtml(o, [], NOW, qr);
  assert.ok(h.includes('05.02.2027 03:05'), 'departure at Köln');
  assert.ok(h.includes('CGN 05.02.2027 03:05 - AYT 05.02.2027 08:54'), 'segment line');
  assert.ok(!h.includes('05:05'), 'never the Turkish hour of the Köln departure');
});

test('y10-3: the bus plate stands under the PNR with "değişebilir", nothing when it is not known', () => {
  const order = { id: 'o', status: 'CONFIRMED', createdAt: '2027-01-01T10:00:00Z', totalAmount: 800, currency: 'TRY' };
  const bus = { id: 'b', vertical: 'BUS', description: 'Ankara - İstanbul', subtotal: 800, currency: 'TRY', pickupAt: '2027-01-02T08:00:00', returnAt: '2027-01-02T14:00:00' };
  assert.ok(m.bookingDocumentBody({ ...order, items: [{ ...bus, bus: { pnr: 'A3FB5433', plate: '34 KYT 102' } }] }, [], new Date()).includes('34 KYT 102 (değişebilir)'));
  assert.ok(!m.bookingDocumentBody({ ...order, items: [{ ...bus, bus: { pnr: 'A3FB5433' } }] }, [], new Date()).includes('Plaka'));
});
