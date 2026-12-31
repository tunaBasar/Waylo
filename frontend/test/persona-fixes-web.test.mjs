import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { connStub } from './_conn.mjs';

// PERSONA-FIXES section 9 (lane web-musteri): pure helpers. Each module is loaded alone; api imports are stubbed.
let n = 0;
async function load(path, strip = s => s) {
  const source = strip(await readFile(new URL(`../src/lib/${path}`, import.meta.url), 'utf8'));
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}#${n++}`);
}
const hotelStrip = async () => { const c = await connStub(); return s => c + '\n' + s.replace(/^import .*$/gm, ''); };
const noApi = s => s.replace(/^import .*$/gm, '').replace(/^/, 'const api = {};\n');

test('9.1 hotel prefill carries the children and infants of the trip, hotel ages split back', async () => {
  const t = await load('trip-context.ts');
  const ctx = { city: 'Antalya', adults: 2, childAges: [14], infantAges: [1], source: 'HOTEL', at: 1 };
  assert.deepEqual(t.hotelPrefill(ctx, '2026-12-31').childrenAges, [14, 1]);
  assert.equal(t.hotelPrefill({ ...ctx, childAges: undefined, infantAges: undefined }, '2026-12-31').childrenAges, undefined);
  assert.deepEqual(t.tripAgesOfHotel([14, 1, 0, 2]), { childAges: [14, 2], infantAges: [1, 0] });
});

test('9.1 /hotels without dates keeps the party of the URL', async () => {
  const h = await load('hotel-url-search.ts');
  const p = new URLSearchParams('city=Antalya&adults=2&childrenAges=14&childrenAges=1');
  const t = h.urlSearchTarget('Antalya', null, { checkIn: '2027-01-01', checkOut: '2027-01-02', ...h.urlParty(p) });
  assert.deepEqual(t.query, { checkIn: '2027-01-01', checkOut: '2027-01-02', rooms: 1, adults: 2, childrenAges: [14, 1] });
});

test('8.3 trip summary shows the whole party', async () => {
  const src = await readFile(new URL('../src/lib/trip-timeline.ts', import.meta.url), 'utf8');
  const m = /const trT: TFn = .*\n/.exec(src)[0] + /export const summaryLine[\s\S]*?;\n/.exec(src)[0];
  const { outputText } = ts.transpileModule(m, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  const { summaryLine } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
  assert.equal(summaryLine({ dateRange: '5-7 Ocak', partySize: 2, dayCount: 3, partyText: '2 yetişkin, 1 çocuk, 1 bebek' }), '5-7 Ocak · 2 yetişkin, 1 çocuk, 1 bebek · 3 gün');
  assert.equal(summaryLine({ dateRange: null, partySize: 2, dayCount: 0 }), '2 kişi');
});

test('9.2 hotel errors are Turkish, limits in one sentence, group reason says why, no check-out asks', async () => {
  const e = await load('hotel-errors.ts', await hotelStrip());
  assert.equal(e.hotelErrorText({ code: null, message: 'rooms must be between 1 and 10' }), 'En fazla 10 oda ve 20 yetişkin seçebilirsiniz.');
  assert.equal(e.hotelErrorText({ code: 'STAY_RANGE_INVALID', message: 'checkOut must be after checkIn' }), 'Çıkış tarihi giriş tarihinden sonra olmalıdır.');
  assert.doesNotMatch(e.hotelErrorText({ code: 'X', message: 'Something English' }), /English/);
  const s = await load('hotel-stay.ts', noApi);
  const q = { checkIn: '2027-01-10', checkOut: '2027-01-12', rooms: 15, adults: 30, childrenAges: [] };
  assert.equal(s.validateStay(q, '2026-12-31'), 'En fazla 10 oda ve 20 yetişkin seçebilirsiniz.');
  assert.equal(s.validateStay({ ...q, rooms: 1, adults: 2, checkOut: '' }, '2026-12-31'), 'Çıkış tarihini seçin.');
  assert.equal(s.emptyReasonText({ code: 'NO_ROOM_TYPE_FOR_GROUP', date: null, largestRoomGuests: 4, freeRooms: 3 }),
    'Bu grup için uygun oda tipi yok. En büyük oda 4 kişilik, bu tarihlerde 3 oda boş.');
});

test('9.3 bus document lists every passenger with seat and booking code', async () => {
  const d = await load('booking-document.ts');
  const bus = d.busDocOf({ pnr: 'AB12', booking: { tickets: [
    { seatNo: 12, passengerName: 'Ayşe Kaya', status: 'CONFIRMED' }, { seatNo: 11, passengerName: 'Mehmet Kaya', status: 'CONFIRMED' },
    { seatNo: 13, passengerName: 'İptal Kişi', status: 'CANCELLED' }] } });
  assert.deepEqual(d.docPassengerLines(bus.passengers), ['1. yolcu: Mehmet Kaya · Koltuk 11', '2. yolcu: Ayşe Kaya · Koltuk 12']);
  const html = d.bookingDocumentBody({ id: 'o1', status: 'CONFIRMED', currency: 'TRY', totalAmount: 100, createdAt: '2027-01-01T10:00:00Z',
    items: [{ id: 'i1', vertical: 'BUS', description: 'İstanbul - Ankara', subtotal: 100, currency: 'TRY', bus }] }, [], new Date());
  assert.match(html, /Mehmet Kaya/); assert.match(html, /Ayşe Kaya/); assert.match(html, /AB12/);
});

test('9.3 no e-ticket or QR after a cancellation', async () => {
  const o = await load('order-actions.ts');
  assert.equal(o.canShowTicket('CONFIRMED', {}), true);
  assert.equal(o.canShowTicket('CONFIRMED', { cancelOutcome: 'REFUND' }), false);
  assert.equal(o.canShowTicket('CANCELLED', {}), false);
  const order = { status: 'CONFIRMED', items: [{ id: 'a', cancelOutcome: 'REFUND' }, { id: 'b' }] };
  assert.equal(o.voucherShowsCode({ orderItemId: 'a', status: 'ACTIVE', payload: 'X' }, order), false);
  assert.equal(o.voucherShowsCode({ orderItemId: 'b', status: 'VOID', payload: 'X' }, order), false);
  assert.equal(o.voucherShowsCode({ orderItemId: 'b', status: 'ACTIVE', payload: 'X' }, order), true);
});

test('8.5 and 9.5 licence: no dates means no sending, gate texts', async () => {
  const l = await load('licence.ts', s => noApi(s).replace(/^/, 'const trT = (s, v) => s.replace(/\\{(\\w+)\\}/g, (a, k) => (v && k in v ? String(v[k]) : a));\n'));
  const f = { fullName: 'Ayşe Yılmaz', licenceClass: 'B', birthDate: '', issueDate: '', expiryDate: '' };
  assert.equal(l.licenceDatesChosen(f), false);
  assert.equal(l.validateLicenceForm(f, new Date(2026, 11, 31)), 'Doğum, veriliş ve geçerlilik tarihini seçin.');
  assert.equal(l.needsLicence(undefined), false);
  assert.equal(l.needsLicence(null), true);
  // DECISIONS-3112 2.1 (user's answer 2b): a licence under review may order, the 24 hour rule is checked per pickup
  assert.equal(l.needsLicence({ status: 'PENDING' }), false);
  assert.equal(l.needsLicence({ status: 'REJECTED' }), true);
  assert.equal(l.needsLicence({ status: 'APPROVED' }), false);
  assert.match(l.licenceGateText(null), /onaylı ehliyet gerekir/);
  assert.equal(l.licenceGateText({ status: 'PENDING' }), l.LICENCE_PENDING_TEXT);
});

test('9.6 district rows show where they lead and match what people type', async () => {
  const p = await load('places.ts', s => s.replace(/import \{[^}]+\} from '\.\/api';\n?/, 'const api = {};\n'));
  const kas = p.hotelCityOption({ city: 'Antalya', label: 'Kaş (Antalya)' });
  assert.deepEqual({ label: kas.label, value: kas.value }, { label: 'Kaş (Antalya)', value: 'Antalya' });
  const opts = p.distinctPlaces([p.cityOption('Antalya'), kas, p.hotelCityOption({ city: 'Antalya', label: 'Side (Antalya)' })]);
  assert.equal(opts.length, 3);
  assert.equal(p.pickExact('kas', opts), kas);
});

test('9.6 the district picked comes first, an empty district says so honestly', async () => {
  const a = await load('hotel-area.ts');
  assert.equal(a.areaOf({ value: 'Antalya', alias: 'Kaş' }), 'Kaş');
  assert.equal(a.areaOf({ value: 'Kapadokya', alias: 'Kapadokya' }), null);
  assert.equal(a.areaOf({ value: 'Antalya' }), null);
  const hotels = [
    { id: '1', name: 'Lara Otel', address: 'Lara Cd. 5, Muratpaşa' },
    { id: '2', name: 'Mavi Koy', address: 'Andifli Mah., KAŞ / Antalya' },
    { id: '3', name: 'Kas Pansiyon', address: 'Merkez' },
    { id: '4', name: 'Kaşlıca Otel', address: 'Kepez' },
  ];
  const s = a.splitByArea(hotels, 'Kaş');
  assert.deepEqual(s.inside.map(h => h.id), ['2', '3']);
  assert.deepEqual(s.others.map(h => h.id), ['1', '4']);
  assert.equal(a.areaHeading('Kaş', 2), 'Kaş (2 otel)');
  assert.equal(a.splitByArea(hotels, 'Side').inside.length, 0);
  assert.equal(a.areaEmptyText('Side', 'Antalya'), 'Side bölgesinde aramanıza uygun otel bulunamadı, Antalya içindeki otelleri gösteriyoruz.');
  assert.equal(a.splitByArea(hotels, null), null);
});

test('9.7 shared hotel link carries dates and party', async () => {
  const s = await load('share.ts');
  assert.equal(s.hotelShareUrl('https://w.example.com', 'h1', { checkIn: '2027-01-05', checkOut: '2027-01-07', rooms: 1, adults: 2, childrenAges: [14] }),
    'https://w.example.com/hotels/h1?checkIn=2027-01-05&checkOut=2027-01-07&rooms=1&adults=2&childrenAges=14');
  assert.equal(s.hotelShareUrl('https://w.example.com', 'h1'), 'https://w.example.com/hotels/h1');
});

test('8.8 car days: a started day counts, the note names the day before', async () => {
  const r = await load('rental-days.ts');
  assert.equal(r.rentalDays(new Date(2027, 0, 25, 9, 30), new Date(2027, 0, 31, 10, 0)), 7);
  assert.equal(r.extraDayNote(new Date(2027, 0, 25, 9, 30), new Date(2027, 0, 30, 10, 0)), '6 gün ücretlenir. 30.01 saat 09:30 veya öncesinde bırakırsanız 5 gün ödersiniz.');
  assert.equal(r.extraDayNote(new Date(2027, 0, 25, 9, 0), new Date(2027, 0, 27, 9, 0)), null);
});

test('13.7 ROOMS_EXCEED_ADULTS gets its Turkish text', async () => {
  const e = await load('hotel-errors.ts', await hotelStrip());
  assert.equal(e.hotelErrorText({ code: 'ROOMS_EXCEED_ADULTS', message: 'rooms exceed adults' }), 'Her odada en az bir yetişkin olmalı.');
});

test('14.2 hotelErrorText: a connection problem reads the sentence of api.ts, hotel codes stay', async () => {
  const e = await load('hotel-errors.ts', await hotelStrip());
  assert.equal(e.hotelErrorText({ status: 0, code: 'NETWORK', message: 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.' }), 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.');
  assert.equal(e.hotelErrorText({ status: 0, code: 'TIMEOUT', message: 'Servis şu an yanıt vermiyor. Biraz sonra yeniden deneyin.' }, 'Yedek.'), 'Servis şu an yanıt vermiyor. Biraz sonra yeniden deneyin.');
  assert.match(e.hotelErrorText({ status: 503, code: 'SERVICE_UNAVAILABLE', message: 'Servis şu an yanıt vermiyor (yeniden başlıyor olabilir). Biraz sonra tekrar deneyin.' }), /Servis şu an yanıt vermiyor/);
  assert.equal(e.hotelErrorText({ status: 409, code: 'INVENTORY_UNAVAILABLE', message: 'x' }), 'Bu tarihlerde bu odadan yeterli sayıda boş oda kalmadı.');
});
