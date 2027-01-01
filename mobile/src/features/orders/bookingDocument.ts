/**
 * D116 "Rezervasyon belgesi" (BOOKING-DOCUMENT-CONTRACT): one A4 HTML document per paid order.
 * Import-free on purpose: the same file lives in mobile/src/features/orders/bookingDocument.ts and
 * frontend/src/lib/booking-document.ts and is unit tested by jest and node --test. Keep both copies identical.
 * Only facts the order detail already shows; missing fields are left out, never filled with sample values.
 */


/** i2: same rule as lib/party-text partyText (babies under 2 apart); kept here because this file is import-free. */
const partyLine = (adults: number, ages: number[], tt: (text: string, values?: Record<string, string | number>) => string): string => {
  const kids = ages.filter((a) => !(a >= 0 && a <= 1));
  const babies = ages.length - kids.length;
  return [tt('{count} yetişkin', { count: adults }),
    kids.length ? tt('{count} çocuk ({ages} yaş)', { count: kids.length, ages: kids.join(', ') }) : '',
    babies ? tt('{count} bebek', { count: babies }) : ''].filter(Boolean).join(', ');
};

export interface DocPassenger {
  index: number; firstName: string; lastName: string; seats?: string[] | null; type?: string | null;
  bags?: { kind: string; maxWeightKg?: number | null; quantity: number }[] | null;
}
/** departureLocal/arrivalLocal (i6): the hours at each airport, no zone; preferred over the instants. */
export interface DocSegment { flightNumber: string; carrierName?: string | null; departureAirport: string; arrivalAirport: string; departureTime: string; arrivalTime: string; departureLocal?: string | null; arrivalLocal?: string | null }
export interface DocRoomGuest { adults: number; childrenAges?: number[] | null; names?: string[] | null }
export interface DocTourSale {
  insurance?: { insurer: string; policyNumber: string; validFrom: string; validUntil: string } | null;
  priceLines?: { kind: string; quantity: number; unit: number; amount: number }[] | null;
  singleRoomGuests?: string[] | null; hotel?: string | null; vehicle?: string | null;
  meals?: { breakfast: number; lunch: number; dinner: number } | null;
}
export interface DocItem {
  id: string; vertical: string; description: string; subtotal: number; currency: string;
  grossAmount?: number | null; discountAmount?: number | null; serviceFeeAmount?: number | null;
  cancelOutcome?: string | null; pickupAt?: string | null; returnAt?: string | null;
  /** PERSONA-FIXES 12.15: what went back for a cancelled item (order API refundAmount, with cancelOutcome REFUND). */
  refundAmount?: number | null;
  /** D120: structured hotel and car facts from the order API (null on old orders). */
  checkIn?: string | null; checkOut?: string | null; adults?: number | null; childrenCount?: number | null;
  /** DECISIONS-3112 8.3: tour items. */
  agencyName?: string | null; tursabNumber?: string | null; tourMeetingPoint?: string | null;
  tourTravellers?: { name: string; type: 'ADULT' | 'CHILD' }[] | null;
  /** DECISIONS-3112 8.2/8.4: the live departure (order answer items[].tourDeparture). */
  tourDeparture?: { minPeople?: number | null; sold?: number | null; state?: string | null; decisionDate?: string | null } | null;
  /** TOUR-TRUST-CONTRACT 1, 3: what the buyer was shown at the sale (order answer items[].tourSale), fields may be absent. */
  tourSale?: DocTourSale | null;
  guestFirstName?: string | null; guestLastName?: string | null;
  /** i3-3: the further guests typed for this item (special request names), so the guest line lists everyone */
  otherGuests?: string[] | null;
  /** D121: who slept in which room, as the hotel split the group at the hold (order API); null on old orders. */
  roomGuests?: DocRoomGuest[] | null;
  hotelId?: string | null; pickupBranchId?: string | null; returnBranchId?: string | null;
  /** D120: resolved by the caller from GET /api/hotels/{hotelId}; a failed fetch leaves it out. */
  hotel?: { name?: string | null; address?: string | null; city?: string | null; /** D142: stated by the hotel */ phone?: string | null; arrivalLines?: string[] | null } | null;
  /** D142: end of free cancellation (order API) */
  freeCancellationUntil?: string | null;
  /** o3: NON_REFUNDABLE, FREE_CANCELLATION, ... (order API) */
  cancellationPolicy?: string | null;
  /** D120: resolved by the caller from GET /api/car-branches/{id}. */
  pickupBranch?: { name?: string | null; address?: string | null } | null;
  returnBranch?: { name?: string | null; address?: string | null } | null;
  /** D125: the rental's price lines (GET /api/rentals/{fulfillmentRef}), resolved by the caller; shown only with more than one price. */
  carPrice?: { dailyRate: number; priceLines?: { days: number; dailyRate: number }[] | null; /** i6: no QR while pending */ licencePending?: boolean } | null;
  /** Bus booking id (fulfillmentRef) and, resolved by the caller from its e-ticket (`busDocOf`), every passenger with seat (PERSONA-FIXES 9.3). */
  fulfillmentRef?: string | null;
  bus?: { pnr?: string | null; passengers?: DocPassenger[] | null; /** DECISIONS-3112 3.1: "Koltuk 5: Ayşe Yılmaz" per minor */ guardians?: string[] | null; /** y10-3: from 24 h before the departure, read at display time */ plate?: string | null } | null;
  flight?: {
    airline?: string | null; flightNumber?: string | null; departureAt?: string | null; arrivalAt?: string | null;
    /** i6: the hours at the departure and arrival airport (order answer), no zone */
    departureLocal?: string | null; arrivalLocal?: string | null;
    passengerFirstName?: string | null; passengerLastName?: string | null; pnr?: string | null;
    ticketNumber?: string | null; ticketNumbers?: string[] | null; segments?: DocSegment[] | null; passengers?: DocPassenger[] | null;
  } | null;
}
export interface DocOrder {
  id: string; status: string; currency: string; totalAmount: number; createdAt: string; items?: DocItem[] | null;
  /** Shown only when the API returns them; never guessed. */
  customerName?: string | null; customerEmail?: string | null; paidAt?: string | null;
  /** D118: title of the Hazır paket the order came from; the caller resolves it, never guessed. */
  packageTitle?: string | null;
}
export interface DocVoucher { orderItemId?: string | null; payload: string | null; status: string; shortCode?: string | null }
/** QR matrix as the qrcode package returns it from QRCode.create(text).modules. */
export interface QrModules { size: number; get: (row: number, col: number) => number | boolean }
export type QrSvg = (payload: string) => string | null;

export const BOOKING_DOC_TITLE = 'Rezervasyon belgesi';
export const BOOKING_DOC_NOTE = 'Bu belge bilgilendirme amaçlıdır, fatura yerine geçmez.';
export const BOOKING_DOC_ERROR = 'Belge oluşturulamadı. Lütfen tekrar deneyin.';
export const BOOKING_DOC_BUSY = 'Hazırlanıyor...';
export const BOOKING_DOC_SHARE_TITLE = 'Rezervasyon belgesini paylaşın';
export const BOOKING_DOC_PRINT = 'Yazdır veya PDF olarak kaydedin';

const KIND_TR: Record<string, string> = { HOTEL: 'Otel', FLIGHT: 'Uçuş', BUS: 'Otobüs', CAR: 'Araç kiralama', TOUR: 'Tur' };

/** Translator of the page language (useT); the default keeps the Turkish document. Set only while a document is built. */
export type DocT = (text: string, values?: Readonly<Record<string, string | number>>) => string;
export interface DocI18n { t: DocT; locale: string; lang: string }
// Strips a context note ("Misafir adı||ad ve soyad"), as interpolate in i18n.ts does.
const fillDoc: DocT = (raw, v) => { const s = raw.split('||')[0]; return v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s; };
let T: DocT = fillDoc;
let LOC = 'tr-TR';
let LANG = 'tr';
function withI18n<R>(i18n: DocI18n | undefined, build: () => R): R {
  const before = { T, LOC, LANG };
  if (i18n) { T = i18n.t; LOC = i18n.locale; LANG = i18n.lang; }
  try { return build(); } finally { ({ T, LOC, LANG } = before); }
}

/** Only paid orders get the document (CONFIRMED, also with some items cancelled). */
export function canShowBookingDocument(order: { status: string } | null | undefined): boolean {
  return order?.status === 'CONFIRMED';
}

export function escapeHtml(v: unknown): string {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function docMoney(v: number, currency: string): string {
  try { return new Intl.NumberFormat(LOC, { style: 'currency', currency, ...(LOC === 'tr-TR' ? {} : { currencyDisplay: 'narrowSymbol' as const }) }).format(v); }
  catch { return `${v.toFixed(2)} ${currency}`; }
}

const p2 = (n: number) => String(n).padStart(2, '0');
/** Day separator of the document language: 31.12.2026 in Turkish, 31/12/2026 in English. */
const dsep = () => (LANG === 'tr' ? '.' : '/');
const istanbulText = (t: number) => {
  const d = new Date(t + 3 * 3_600_000);
  return `${p2(d.getUTCDate())}${dsep()}${p2(d.getUTCMonth() + 1)}${dsep()}${d.getUTCFullYear()} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
};

/** "dd.MM.yyyy HH:mm" in Europe/Istanbul for instants; offsetless local times (car, bus) as they are. Same rule as the order detail. */
export function docDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/);
  if (!m) return iso;
  if (!m[6]) return `${m[3]}${dsep()}${m[2]}${dsep()}${m[1]} ${m[4]}:${m[5]}`;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? iso : istanbulText(t);
}

/**
 * z5: the free-cancellation deadline is an instant; at 00:00 Istanbul the last day is the day before, so it reads
 * "26.01.2027 gün sonuna kadar" (same rule as lib/cancellation.ts orderPolicyText), else "dd.MM.yyyy HH:mm saatine kadar".
 */
export function freeCancelUntilText(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const stamp = istanbulText(ms);
  if (stamp.endsWith(' 00:00')) return T('{date} gün sonuna kadar', { date: istanbulText(ms - 60000).slice(0, 10) });
  return T('{time} saatine kadar', { time: stamp });
}

/** "2026-06-01-2026-06-04 ..." in a description becomes "01.06.2026-04.06.2026 ..." as on the order detail. */
export function docItemText(text: string | null | undefined): string {
  if (!text) return '';
  const d = dsep();
  const counted = text.replace(/^(\d{4})-(\d{2})-(\d{2})-(\d{4})-(\d{2})-(\d{2})(?=\D|$)/, `$3${d}$2${d}$1-$6${d}$5${d}$4`)
    // the counted words of the stored line follow the document language (Turkish default keeps the text as stored)
    .replace(/(\d+) (gece|oda|yetişkin|çocuk|bebek|koltuk|kişi|yolcu|gün)(?![\p{L}])/gu, (m, n: string, w: string) => (LANG === 'tr' ? m : T(`{count} ${w}`, { count: Number(n) })));
  if (LANG === 'tr') return counted;
  // dates the line carries as stored ("07.01.2027 21:00") follow the document language too
  const slashed = counted.replace(/(\d{2})\.(\d{2})\.(\d{4})(?!\d)/g, '$1/$2/$3');
  // bus and flight lines: ", biniş <stop>" and ", koltuk 1, 2" / ", koltuk 12A" at the end (same frames as displayItemText)
  return slashed
    .replace(/, biniş (.+?)(?=, koltuk |$)/u, (_m, stop: string) => `, ${T('biniş {stop}', { stop })}`)
    .replace(/, koltuk ([0-9A-Z]+(?:, [0-9A-Z]+)*)$/u, (_m, seats: string) => `, ${T('koltuk {seats}', { seats, count: seats.split(', ').length })}`);
}

/** "1. yolcu: Ayşe Yılmaz · Çocuk · Koltuk 2A · 1 x 23 kg valiz" (D112, D115). */
export function docPassengerLines(passengers: DocPassenger[] | null | undefined): string[] {
  if (!passengers || passengers.length === 0) return [];
  return [...passengers].sort((a, b) => a.index - b.index).map((p) => {
    const parts = [`${T('{number}. yolcu', { number: p.index + 1 })}: ${[p.firstName, p.lastName].filter(Boolean).join(' ')}`];
    if (p.type === 'CHILD') parts.push(T('Çocuk'));
    else if (p.type === 'INFANT') parts.push(T('Bebek, kucakta'));
    const seats = (p.seats ?? []).filter(Boolean);
    if (seats.length > 0) parts.push(T('Koltuk {m}', { m: seats.join(', ') }));
    for (const b of p.bags ?? []) {
      if (b.quantity <= 0) continue;
      const noun = b.kind === 'CARRY_ON' ? T('kabin bagajı') : T('valiz');
      parts.push(`${b.quantity} x ${b.maxWeightKg != null && b.maxWeightKg > 0 ? `${b.maxWeightKg} kg ` : ''}${noun}`);
    }
    return parts.join(' · ');
  });
}

/** The bus part of a document from the e-ticket: booking code and every not cancelled ticket as a passenger with seat. */
export function busDocOf(t: { pnr?: string | null; booking?: { tickets?: { seatNo: number; passengerName: string; status?: string | null; guardianName?: string | null }[] | null } | null } | null | undefined): DocItem['bus'] {
  if (!t) return null;
  const tickets = (t.booking?.tickets ?? []).filter((x) => x.status !== 'CANCELLED' && x.status !== 'EXPIRED');
  return {
    pnr: t.pnr ?? null,
    passengers: [...tickets].sort((a, b) => a.seatNo - b.seatNo)
      .map((x, index) => ({ index, firstName: x.passengerName, lastName: '', seats: [String(x.seatNo)] })),
    guardians: [...tickets].sort((a, b) => a.seatNo - b.seatNo).filter((x) => (x.guardianName ?? '').trim())
      .map((x) => `${T('Koltuk {m}', { m: x.seatNo })}: ${(x.guardianName ?? '').trim()}`),
  };
}

/** Square-module SVG from a QR matrix; black on white, quiet zone of 4 modules. */
export function qrSvgFromModules(m: QrModules, sizePx = 132): string {
  const q = 4;
  const n = m.size + q * 2;
  let d = '';
  for (let r = 0; r < m.size; r++) {
    for (let c = 0; c < m.size; c++) if (m.get(r, c)) d += `M${c + q} ${r + q}h1v1h-1z`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges" role="img" aria-label="${T('QR kod')}"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

const row = (label: string, value: string | null | undefined) =>
  value ? `<tr><th scope="row">${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>` : '';

const joinNonEmpty = (parts: (string | null | undefined)[], sep: string) => parts.filter((x) => !!x && x.trim()).join(sep);
const dateOnly = (d: string | null | undefined) => {
  const m = d?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}${dsep()}${m[2]}${dsep()}${m[1]}` : '';
};
const guestCounts = (adults: number | null | undefined, children: number | null | undefined) =>
  joinNonEmpty([adults != null && adults > 0 ? T('{count} yetişkin', { count: adults }) : '', children != null && children > 0 ? T('{count} çocuk', { count: children }) : ''], ', ');

/**
 * D121: "1. oda: 2 yetişkin, 2. oda: 1 yetişkin, 2 çocuk (3, 12 yaş)" from the split the order stored; null for one room
 * or an order without it (nothing is computed here).
 */
/** One line per room with who sleeps there ("3. oda: 2 yetişkin · Ali Kaya, Ayşe Kaya"); null unless a room has names. */
export function docRoomListHtml(rooms: DocRoomGuest[] | null | undefined): string | null {
  if (!Array.isArray(rooms) || !rooms.some((r) => (r.names ?? []).some((n) => n && n.trim()))) return null;
  const li = rooms.map((r, k) => {
    const names = (r.names ?? []).map((n) => n.trim()).filter(Boolean);
    const who = partyLine(r.adults, (r.childrenAges ?? []).filter((n) => Number.isFinite(n)), T);
    return `<li>${escapeHtml(`${T('{number}. oda', { number: k + 1 })}: ${who}${names.length ? ` · ${names.join(', ')}` : ''}`)}</li>`;
  });
  return `<ul class="rooms">${li.join('')}</ul>`;
}

export function docRoomsText(rooms: DocRoomGuest[] | null | undefined): string | null {
  if (!Array.isArray(rooms) || rooms.length < 2) return null;
  const one = (r: DocRoomGuest) => {
    const ages = (r.childrenAges ?? []).filter((n) => Number.isFinite(n));
    return partyLine(r.adults, ages, T); // i2: babies (under 2) apart, like every screen
  };
  return rooms.map((r, k) => `${T('{number}. oda', { number: k + 1 })}: ${one(r)}`).join(', ');
}

function itemRows(i: DocItem): string {
  const out: string[] = [];
  const text = docItemText(i.description);
  if (i.vertical === 'FLIGHT') {
    const f = i.flight;
    out.push(row(T('Uçuş'), text));
    if (f) {
      out.push(row(T('Havayolu ve uçuş'), [f.airline, f.flightNumber].filter(Boolean).join(' ')));
      // i6 live 01.01: the airport's own hour (Köln 03:05), not the Turkish one (05:05)
      if (f.departureAt || f.departureLocal) out.push(row(T('Kalkış'), docDateTime(f.departureLocal || f.departureAt)));
      if (f.arrivalAt || f.arrivalLocal) out.push(row(T('Varış'), docDateTime(f.arrivalLocal || f.arrivalAt)));
      for (const g of f.segments ?? []) {
        out.push(row(T('Segment'), `${g.carrierName ? `${g.carrierName} ` : ''}${g.flightNumber}: ${g.departureAirport} ${docDateTime(g.departureLocal || g.departureTime)} - ${g.arrivalAirport} ${docDateTime(g.arrivalLocal || g.arrivalTime)}`));
      }
      out.push(row(T('PNR'), f.pnr));
      // live run 31.12: only real e-ticket numbers (13 digits); a Duffel test order's "1", "2" are not shown
      const tickets = (f.ticketNumbers && f.ticketNumbers.length > 0 ? f.ticketNumbers : f.ticketNumber ? [f.ticketNumber] : [])
        .map((n) => String(n ?? '').replace(/[\s-]/g, '')).filter((n) => /^\d{13}$/.test(n));
      if (tickets.length > 0) out.push(row(T('E-bilet'), tickets.join(', ')));
      const lines = docPassengerLines(f.passengers);
      if (lines.length > 0) lines.forEach((l) => out.push(row(T('Yolcu'), l)));
      else out.push(row(T('Yolcu'), [f.passengerFirstName, f.passengerLastName].filter(Boolean).join(' ')));
    }
  } else if (i.vertical === 'CAR') {
    out.push(row(T('Araç'), text));
    out.push(row(T('Alış yeri'), joinNonEmpty([i.pickupBranch?.name, i.pickupBranch?.address], ', ')));
    out.push(row(T('Alış'), docDateTime(i.pickupAt)));
    out.push(row(T('Teslim yeri'), joinNonEmpty([i.returnBranch?.name, i.returnBranch?.address], ', ')));
    out.push(row(T('Teslim'), docDateTime(i.returnAt)));
    const lines = i.carPrice?.priceLines;
    if (i.carPrice && lines && lines.length > 1) {
      out.push(row(T('Günlük ortalama'), docMoney(Number(i.carPrice.dailyRate), i.currency)));
      out.push(row(T('Günlük fiyatlar'), lines.map((l) => T('{count} gün {price}', { count: l.days, price: docMoney(Number(l.dailyRate), i.currency) })).join(', ')));
    }
  } else if (i.vertical === 'BUS') {
    out.push(row(T('Sefer'), text));
    out.push(row(T('Kalkış'), docDateTime(i.pickupAt)));
    out.push(row(T('Varış'), docDateTime(i.returnAt)));
    out.push(row(T('PNR'), i.bus?.pnr));
    if (i.bus?.plate) out.push(row(T('Plaka'), T('{plate} (değişebilir)', { plate: i.bus.plate })));
    docPassengerLines(i.bus?.passengers).forEach((l) => out.push(row(T('Yolcu'), l)));
    (i.bus?.guardians ?? []).forEach((l) => out.push(row(T('Veli'), l)));
  } else if (i.vertical === 'TOUR') {
    out.push(row(T('Tur'), text));
    out.push(row(T('Düzenleyen acente'), i.agencyName));
    out.push(row(T('TÜRSAB belge no'), i.tursabNumber));
    out.push(row(T('Kalkış'), docDateTime(i.pickupAt)));
    out.push(row(T('Dönüş'), dateOnly(i.returnAt))); // the last day of the program, not a time (stored as 23:59)
    out.push(row(T('Buluşma noktası'), i.tourMeetingPoint));
    (i.tourTravellers ?? []).forEach((x) => out.push(row(T('Katılımcı'), x?.name ? (x.type === 'CHILD' ? T('{name} (çocuk)', { name: x.name }) : T('{name} (yetişkin)', { name: x.name })) : null)));
    if (!i.tourTravellers?.length) out.push(row(T('Katılımcılar'), guestCounts(i.adults, i.childrenCount)));
    const ins = i.tourSale?.insurance;
    const sale = i.tourSale;
    (sale?.priceLines ?? []).forEach((l) => out.push(row(T(({ ADULT: 'Yetişkin', CHILD: 'Çocuk', SINGLE_ROOM: 'Tek kişilik oda' } as Record<string, string>)[l.kind] ?? l.kind),
      T('{quantity} x {unit} = {amount}', { quantity: l.quantity, unit: docMoney(Number(l.unit), i.currency), amount: docMoney(Number(l.amount), i.currency) }))));
    if (sale?.singleRoomGuests?.length) out.push(row(T('Tek kişilik odada'), sale.singleRoomGuests.join(', ')));
    out.push(row(T('Konaklama'), sale?.hotel));
    if (sale?.meals) out.push(row(T('Yemekler'), T('kahvaltı {b}, öğle yemeği {l}, akşam yemeği {d}', { b: sale.meals.breakfast, l: sale.meals.lunch, d: sale.meals.dinner })));
    out.push(row(T('Araç'), sale?.vehicle));
    if (ins?.insurer && ins.policyNumber) {
      out.push(row(T('Zorunlu paket tur sigortası'), T('{insurer}, poliçe no {number}, {from}-{until}', {
        insurer: ins.insurer, number: ins.policyNumber, from: dateOnly(ins.validFrom) ?? '', until: dateOnly(ins.validUntil) ?? '' })));
    }
    const dep = i.tourDeparture;
    if (dep?.state === 'GUARANTEED') out.push(row(T('Kalkış durumu'), T('Kesin kalkış')));
    else if (dep?.state === 'OPEN' && dep.minPeople && dep.minPeople >= 2) {
      out.push(row(T('Kalkış durumu'), typeof dep.sold === 'number' && dep.sold > 0
        ? T('En az {min} kişiyle kesinleşir, şu an {count} kişi.', { min: dep.minPeople, count: dep.sold }) : T('En az {min} kişiyle kesinleşir.', { min: dep.minPeople })));
      out.push(row(T('Karar günü'), dateOnly(dep.decisionDate)));
      out.push(row(T('Kalkış olmazsa'), T('Yeterli katılım olmazsa tur iptal edilir ve ödediğiniz tutarın tamamı iade edilir.')));
    }
  } else if (i.vertical === 'HOTEL') {
    out.push(row(T('Otel'), i.hotel?.name));
    out.push(row(T('Adres'), joinNonEmpty([i.hotel?.address, i.hotel?.city], ', ')));
    out.push(row(T('Konaklama'), text));
    out.push(row(T('Giriş'), dateOnly(i.checkIn)));
    out.push(row(T('Çıkış'), dateOnly(i.checkOut)));
    out.push(row(T('Misafirler'), guestCounts(i.adults, i.childrenCount)));
    // hog 01.01 (school and company groups): with names the rooms print as a list, one room per line, no price
    const roomList = docRoomListHtml(i.roomGuests);
    out.push(roomList ? `<tr><th scope="row">${escapeHtml(T('Oda listesi'))}</th><td>${roomList}</td></tr>` : row(T('Odalar'), docRoomsText(i.roomGuests)));
    // i3-3: everyone by name, and for the guests without a name "1 kişi daha (adı girilmedi)" instead of silence
    const lead = joinNonEmpty([i.guestFirstName, i.guestLastName], ' ');
    const others = (i.otherGuests ?? []).map((n) => n.trim()).filter(Boolean);
    const party = (i.adults ?? 0) + (i.childrenCount ?? 0);
    const inRooms = (i.roomGuests ?? []).flatMap((r) => r.names ?? []).map((n) => n.trim()).filter((n) => n && n !== lead && !others.includes(n)).length;
    const unnamed = party - (lead ? 1 : 0) - others.length - inRooms;
    out.push(row(T('Misafir adı||ad ve soyad'), joinNonEmpty([joinNonEmpty([lead, ...others], ', '),
      lead && unnamed > 0 ? T('{count} kişi daha (adı girilmedi)', { count: unnamed }) : ''], ', ')));
    // D142: only what the hotel stated and the order knows
    out.push(row(T('Giriş ve çıkış saati'), (i.hotel?.arrivalLines ?? []).join(' · ') || null));
    out.push(row(T('Otel telefonu'), i.hotel?.phone));
    if (i.freeCancellationUntil && !i.cancelOutcome) out.push(row(T('Ücretsiz iptal'), freeCancelUntilText(i.freeCancellationUntil)));
    out.push(row(T('Yanınızda'), T('Yanınızda kimlik olsun: otel her misafirin kimliğini veya pasaportunu ister.')));
  } else {
    out.push(row(T('Hizmet'), text));
  }
  if (i.discountAmount != null && i.discountAmount > 0 && i.grossAmount != null) {
    out.push(row(T('Fiyat'), docMoney(i.grossAmount, i.currency)));
    out.push(row(T('İndirim'), `-${docMoney(i.discountAmount, i.currency)}`));
  }
  if (i.serviceFeeAmount != null && i.serviceFeeAmount > 0) out.push(row(T('Hizmet bedeli'), docMoney(i.serviceFeeAmount, i.currency)));
  out.push(row(T('Tutar'), docMoney(i.subtotal, i.currency)));
  return out.join('');
}

function itemSection(i: DocItem, vouchers: DocVoucher[], qr: QrSvg | undefined): string {
  const cancelled = !!i.cancelOutcome;
  const v = vouchers.find((x) => x.orderItemId === i.id && x.payload && x.status !== 'VOID');
  let code = '';
  if (!cancelled && v?.payload && i.vertical === 'CAR' && i.carPrice?.licencePending) {
    // i6: no code while the licence is under review, the scanner would refuse it too
    code = `<div class="qr"><p>${escapeHtml(`${T('Ehliyet henüz onaylanmadı. Araç teslim edilemez.')} ${T('Karekod ehliyetiniz onaylanınca burada görünür. Eksik: ehliyet onayı.')}`)}</p></div>`;
  } else if (!cancelled && v?.payload) {
    const svg = qr ? qr(v.payload) : null;
    // i3: one code for the whole bus party, scanned once at boarding (the company ticks each passenger)
    const seats = i.vertical === 'BUS' ? (i.bus?.passengers?.length || (/, koltuk ([0-9A-Za-z]+(?:, [0-9A-Za-z]+)*)$/u.exec(i.description ?? '')?.[1].split(', ').length ?? 0)) : 0;
    const party = seats > 1 ? `<div class="party">${escapeHtml(T('Bu kod {count} yolcunun tamamı içindir, binişte bir kez okutulur.', { count: seats }))}</div>` : '';
    // D140: the short code for typing by hand, under the QR (people print this page)
    const short = v.shortCode && /^[2-9A-HJKMNP-Z]{8}$/.test(v.shortCode)
      ? `<div class="short">${escapeHtml(T('Kısa kod: {code}', { code: `${v.shortCode.slice(0, 4)}-${v.shortCode.slice(4)}` }))}<br>${escapeHtml(T('QR okunmazsa görevliye bu kodu söyleyin.'))}</div>` : '';
    code = `<div class="qr">${svg ?? ''}<div class="code">${escapeHtml(v.payload)}</div>${short}${party}</div>`;
  }
  return `<section class="item"><h2>${escapeHtml(KIND_TR[i.vertical] ? T(KIND_TR[i.vertical]) : i.vertical)}</h2>`
    + `${cancelled ? `<p class="cancelled">${escapeHtml(T('İptal edildi'))}</p>` : ''}`
    + `<div class="body"><table>${itemRows(i)}</table>${code}</div></section>`;
}

export const BOOKING_DOC_CSS = `
  ul.rooms { margin: 0; padding: 0; list-style: none; } ul.rooms li { break-inside: avoid; margin: 0 0 3px; }
.wd{color:#000;background:#fff;font-family:"Noto Sans","DejaVu Sans","Segoe UI",Roboto,Arial,sans-serif;font-size:11pt;line-height:1.45;max-width:180mm;margin:0 auto}
.wd header{border-bottom:1.5pt solid #000;padding-bottom:8pt;margin-bottom:12pt}
.wd .brand{font-weight:700;font-size:12pt;letter-spacing:.02em;margin:0}
.wd h1{font-size:20pt;margin:4pt 0 6pt;font-weight:700}
.wd h2{font-size:13pt;margin:0 0 6pt;font-weight:700}
.wd table{border-collapse:collapse;width:100%}
.wd th,.wd td{text-align:left;vertical-align:top;padding:2pt 8pt 2pt 0;font-size:10.5pt}
.wd th{font-weight:600;width:34%;white-space:nowrap}
.wd td{overflow-wrap:anywhere}
.wd .item{border-top:.75pt solid #000;padding:10pt 0;break-inside:avoid;page-break-inside:avoid}
.wd header+.item,.wd header+*>.item:first-child{border-top:0}
.wd .body{display:flex;gap:12pt;align-items:flex-start}
.wd .body table{flex:1}
.wd .qr{text-align:center;width:40mm;flex:none}
.wd .qr svg{display:block;margin:0 auto}
.wd .code{font-family:"DejaVu Sans Mono",Menlo,Consolas,monospace;font-size:8pt;overflow-wrap:anywhere;margin-top:4pt}
.wd .cancelled{font-weight:700;margin:0 0 6pt}
.wd .totals{border-top:1.5pt solid #000;padding-top:10pt;break-inside:avoid}
.wd .totals .paid th,.wd .totals .paid td{font-weight:700;font-size:12pt}
.wd footer{margin-top:16pt;font-size:9.5pt}
.wd footer p{margin:2pt 0}
`;

/** The document body (inside a `.wd` root) so the web print page can render it without a second <html>. */
export function bookingDocumentBody(order: DocOrder, vouchers: DocVoucher[], now: Date, qr?: QrSvg, i18n?: DocI18n): string {
  return withI18n(i18n, () => documentBody(order, vouchers, now, qr));
}

function documentBody(order: DocOrder, vouchers: DocVoucher[], now: Date, qr?: QrSvg): string {
  const items = order.items ?? [];
  const cur = order.currency;
  const itemsTotal = items.reduce((s, i) => s + (i.discountAmount != null && i.discountAmount > 0 && i.grossAmount != null ? i.grossAmount : i.subtotal), 0);
  const discounts = items.reduce((s, i) => s + (i.discountAmount != null && i.discountAmount > 0 && i.grossAmount != null ? i.discountAmount : 0), 0);
  const fees = items.reduce((s, i) => s + (i.serviceFeeAmount != null && i.serviceFeeAmount > 0 ? i.serviceFeeAmount : 0), 0);
  const refunded = items.reduce((s, i) => s + (i.cancelOutcome === 'REFUND' && i.refundAmount != null && i.refundAmount > 0 ? i.refundAmount : 0), 0);
  const head = [
    row(T('Sipariş numarası'), `#${order.id}`),
    row(T('Sipariş tarihi'), docDateTime(order.createdAt)),
    row(T('Hazır paket'), order.packageTitle),
    row(T('Ad soyad'), order.customerName),
    row(T('E-posta'), order.customerEmail),
  ].join('');
  const totals = [
    items.length > 0 ? row(T('Kalemler'), docMoney(itemsTotal, cur)) : '',
    discounts > 0 ? row(T('İndirimler'), `-${docMoney(discounts, cur)}`) : '',
    fees > 0 ? row(T('Hizmet bedelleri'), docMoney(fees, cur)) : '',
  ].join('');
  const paid = `<tr class="paid"><th scope="row">${escapeHtml(T('Ödenen toplam'))}</th><td>${escapeHtml(docMoney(order.totalAmount, cur))}</td></tr>`;
  return `<article class="wd" lang="${LANG}"><header><p class="brand">Waylo</p><h1>${escapeHtml(T(BOOKING_DOC_TITLE))}</h1><table>${head}</table></header>`
    + items.map((i) => itemSection(i, vouchers, qr)).join('')
    + `<section class="totals"><h2>${escapeHtml(T('Ödeme'))}</h2><table>${totals}${paid}${refunded > 0 ? row(T('İade edilen'), docMoney(refunded, cur)) + row(T('Kalan'), docMoney(Math.max(0, Math.round(order.totalAmount * 100) - Math.round(refunded * 100)) / 100, cur)) : ''}${row(T('Ödeme tarihi'), docDateTime(order.paidAt))}</table></section>`
    + `<footer><p>${escapeHtml(T(BOOKING_DOC_NOTE))}</p><p>${escapeHtml(T('Oluşturulma'))}: ${istanbulText(now.getTime())}</p></footer></article>`;
}

/** Full HTML page: inline CSS, A4 print rules, system fonts with Turkish letters, every user text escaped. */
export function bookingDocumentHtml(order: DocOrder, vouchers: DocVoucher[], now: Date, qr?: QrSvg, i18n?: DocI18n): string {
  return withI18n(i18n, () => `<!DOCTYPE html><html lang="${LANG}"><head><meta charset="utf-8">`
    + '<meta name="viewport" content="width=device-width, initial-scale=1">'
    + `<title>${escapeHtml(T(BOOKING_DOC_TITLE))} #${escapeHtml(order.id)}</title>`
    + `<style>@page{size:A4;margin:16mm 15mm}html,body{margin:0;background:#fff}${BOOKING_DOC_CSS}</style></head><body>`
    + documentBody(order, vouchers, now, qr)
    + '</body></html>');
}
