import {
  bookingDocumentHtml, docRoomsText, canShowBookingDocument, escapeHtml, qrSvgFromModules, BOOKING_DOC_NOTE,
} from '@/features/orders/bookingDocument';

const NOW = new Date('2026-12-14T10:52:00Z');
const qr = (payload: string) => `<svg data-qr="${escapeHtml(payload)}"></svg>`;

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

describe('bookingDocumentHtml (D116)', () => {
  const html = bookingDocumentHtml(order, vouchers, NOW, qr);

  it('is a full A4 page with title, order number, order date and notes', () => {
    expect(html.startsWith('<!DOCTYPE html><html lang="tr">')).toBe(true);
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('@page{size:A4');
    expect(html).toContain('<h1>Rezervasyon belgesi</h1>');
    expect(html).toContain('Waylo');
    expect(html).toContain('#ab12cd34-0000-4000-8000-000000000001');
    expect(html).toContain('01.12.2026 12:15');
    expect(html).toContain(BOOKING_DOC_NOTE);
    expect(html).toContain('Oluşturulma: 14.12.2026 13:52');
  });

  it('escapes every user text', () => {
    expect(html).toContain('Deniz &lt;Otel&gt; &amp; Spa');
    expect(html).not.toContain('<Otel>');
    expect(escapeHtml(`<a href="x">'&`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
  });

  it('shows the hotel with Turkish dates and its QR', () => {
    expect(html).toContain('<h2>Otel</h2>');
    expect(html).toContain('20.12.2026-23.12.2026 Deniz');
    expect(html).toContain('data-qr="WAYLO1:hotel-code"');
    expect(html).toContain('<div class="code">WAYLO1:hotel-code</div>');
  });

  it('shows the flight with PNR, tickets, times and passengers with type, seats and bags', () => {
    expect(html).toContain('<h2>Uçuş</h2>');
    expect(html).toContain('Pegasus PC2010');
    expect(html).toContain('20.12.2026 08:30');
    expect(html).toContain('20.12.2026 09:45');
    expect(html).toContain('QX7P2L');
    expect(html).toContain('6241234567890');
    expect(html.indexOf('1. yolcu: Ayşe Yılmaz · Koltuk 12A · 1 x 23 kg valiz')).toBeGreaterThan(-1);
    expect(html.indexOf('2. yolcu: Can Yılmaz · Çocuk · Koltuk 12B')).toBeGreaterThan(html.indexOf('1. yolcu'));
  });

  it('shows the bus and the car with local times as they are', () => {
    expect(html).toContain('<h2>Otobüs</h2>');
    expect(html).toContain('24.12.2026 22:00');
    expect(html).toContain('<h2>Araç kiralama</h2>');
    expect(html).toContain('20.12.2026 10:00');
    expect(html).toContain('data-qr="WAYLO1:car-code"');
  });

  it('marks a cancelled item and shows no QR for it', () => {
    const bus = html.slice(html.indexOf('<h2>Otobüs</h2>'), html.indexOf('<h2>Araç kiralama</h2>'));
    expect(bus).toContain('İptal edildi');
    expect(bus).not.toContain('bus-code');
    expect(html).not.toContain('bus-code');
  });

  it('shows totals and money in Turkish format', () => {
    expect(html).toContain('₺6.500,00');
    expect(html).toContain('-₺500,00');
    expect(html).toContain('Hizmet bedelleri');
    expect(html).toContain('₺150,00');
    expect(html).toContain('Ödenen toplam</th><td>₺12.650,50');
  });

  it('leaves missing fields out, never placeholders', () => {
    expect(html).not.toContain('Ad soyad');
    expect(html).not.toContain('E-posta');
    expect(html).not.toContain('Ödeme tarihi');
    expect(html).not.toContain('undefined');
    expect(html).not.toContain('null');
    const named = bookingDocumentHtml({ ...order, customerName: 'Ayşe <Y>', customerEmail: 'a@b.co', paidAt: '2026-12-01T09:20:00Z' }, [], NOW);
    expect(named).toContain('Ayşe &lt;Y&gt;');
    expect(named).toContain('a@b.co');
    expect(named).toContain('01.12.2026 12:20');
  });

  it('offers the document only for paid orders', () => {
    expect(canShowBookingDocument({ status: 'CONFIRMED' })).toBe(true);
    for (const s of ['PENDING', 'CANCELLED', 'EXPIRED']) expect(canShowBookingDocument({ status: s })).toBe(false);
    expect(canShowBookingDocument(null)).toBe(false);
  });

  it('D120 hotel rows: name, address, stay, dates, guests and lead guest', () => {
    const h = bookingDocumentHtml({ ...order, items: [{
      id: 'h9', vertical: 'HOTEL', description: '2026-12-20-2026-12-23 Standart oda', subtotal: 6000, currency: 'TRY',
      checkIn: '2026-12-20', checkOut: '2026-12-23', adults: 2, childrenCount: 1, guestFirstName: 'Ayşe', guestLastName: 'Yılmaz',
      hotelId: 'hid', hotel: { name: 'Deniz <Otel> & Spa', address: 'Sahil Cd. 5', city: 'Antalya' },
    }] }, [], NOW, qr);
    expect(h).toContain('<th scope="row">Otel</th><td>Deniz &lt;Otel&gt; &amp; Spa</td>');
    expect(h).toContain('<th scope="row">Adres</th><td>Sahil Cd. 5, Antalya</td>');
    expect(h).toContain('<th scope="row">Giriş</th><td>20.12.2026</td>');
    expect(h).toContain('<th scope="row">Çıkış</th><td>23.12.2026</td>');
    expect(h).toContain('<td>2 yetişkin, 1 çocuk</td>');
    expect(h).toContain('<th scope="row">Misafir adı</th><td>Ayşe Yılmaz</td>');
  });

  it('D120 leaves rows out when data is missing or a fetch failed', () => {
    const h = bookingDocumentHtml({ ...order, items: [
      { id: 'h8', vertical: 'HOTEL', description: 'Oda', subtotal: 1, currency: 'TRY', hotelId: 'hid', hotel: null, adults: 2 },
      { id: 'c9', vertical: 'CAR', description: 'Fiat Egea', subtotal: 1, currency: 'TRY', pickupAt: '2026-12-20T10:00:00', returnAt: '2026-12-23T10:00:00',
        pickupBranch: { name: 'Havalimanı <A>', address: 'Terminal 1' }, returnBranch: null },
    ] }, [], NOW, qr);
    for (const l of ['Adres', 'Giriş', 'Çıkış', 'Misafir adı', 'Teslim yeri']) expect(h).not.toContain(l);
    expect(h).toContain('<td>2 yetişkin</td>');
    expect(h).toContain('<th scope="row">Alış yeri</th><td>Havalimanı &lt;A&gt;, Terminal 1</td>');
    expect(h).toContain('<th scope="row">Teslim</th><td>23.12.2026 10:00</td>');
    expect(h).not.toContain('undefined');
  });

  it('D120 an old order without the ids keeps the description row only', () => {
    const h = bookingDocumentHtml({ ...order, items: [{ id: 'h7', vertical: 'HOTEL', description: 'Eski oda', subtotal: 1, currency: 'TRY' }] }, [], NOW, qr);
    expect(h).toContain('<th scope="row">Konaklama</th><td>Eski oda</td>');
    for (const l of ['Adres', 'Giriş', 'Misafir']) expect(h).not.toContain(l);
  });

  it('draws a QR SVG from a module matrix', () => {
    const svg = qrSvgFromModules({ size: 2, get: (r, c) => r === c });
    expect(svg).toContain('viewBox="0 0 10 10"');
    expect(svg).toContain('M4 4h1v1h-1zM5 5h1v1h-1z');
  });

  it('12.15: a refunded item adds the row "İade edilen", nothing refunded adds none', () => {
    const refunded = { ...order, items: order.items.map((i) => (i.id === 'b1' ? { ...i, refundAmount: 900 } : i)) };
    expect(bookingDocumentHtml(refunded, [], NOW, qr)).toContain('<tr><th scope="row">İade edilen</th><td>₺900,00</td></tr>');
    expect(bookingDocumentHtml(refunded, [], NOW, qr)).toMatch(/<th scope="row">Kalan<\/th><td>₺/);
    expect(bookingDocumentHtml(order, [], NOW, qr)).not.toContain('İade edilen');
  });
});

test('B5 / D121: rooms only as the order stored them, same text as web', () => {
  expect(docRoomsText([{ adults: 2, childrenAges: [7] }, { adults: 1, childrenAges: [3, 12] }]))
    .toBe('1. oda: 2 yetişkin, 1 çocuk (7 yaş), 2. oda: 1 yetişkin, 2 çocuk (3, 12 yaş)');
  expect(docRoomsText(null)).toBeNull();
});

describe('English document (boarding frames, slash dates)', () => {
  const dict: Record<string, string> = { 'biniş {stop}': 'boarding at {stop}', 'koltuk {seats}': 'seats {seats}' };
  const t = (k: string, v?: Record<string, string | number>) => (dict[k] ?? k).replace(/\{(\w+)\}/g, (a, n) => (v && n in v ? String(v[n]) : a));
  const bus = { id: 'b9', vertical: 'BUS', description: 'İstanbul - İzmir, 07.01.2027 21:00, biniş Esenler Otogarı, koltuk 1, 2', subtotal: 2200, currency: 'TRY', pickupAt: '2027-01-07T21:00:00', returnAt: '2027-01-08T05:30:00' };
  it('uses the frames and slash dates in English, dots in Turkish', () => {
    const en = bookingDocumentHtml({ ...order, items: [bus] } as never, [], NOW, qr, { t, locale: 'en-GB', lang: 'en' });
    expect(en).toContain('boarding at Esenler Otogarı, seats 1, 2');
    expect(en).toContain('07/01/2027 21:00');
    expect(en).not.toMatch(/\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}/);
    const tr = bookingDocumentHtml({ ...order, items: [bus] } as never, [], NOW, qr);
    expect(tr).toContain('biniş Esenler Otogarı, koltuk 1, 2');
  });
});
