/**
 * D116 "Rezervasyon belgesi" (BOOKING-DOCUMENT-CONTRACT): one A4 HTML document per paid order.
 * Import-free on purpose: the same file lives in mobile/src/features/orders/bookingDocument.ts and
 * frontend/src/lib/booking-document.ts and is unit tested by jest and node --test. Keep both copies identical.
 * Only facts the order detail already shows; missing fields are left out, never filled with sample values.
 */

export interface DocPassenger {
  index: number; firstName: string; lastName: string; seats?: string[] | null; type?: string | null;
  bags?: { kind: string; maxWeightKg?: number | null; quantity: number }[] | null;
}
export interface DocSegment { flightNumber: string; carrierName?: string | null; departureAirport: string; arrivalAirport: string; departureTime: string; arrivalTime: string }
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
  guestFirstName?: string | null; guestLastName?: string | null;
  hotelId?: string | null; pickupBranchId?: string | null; returnBranchId?: string | null;
  /** D120: resolved by the caller from GET /api/hotels/{hotelId}; a failed fetch leaves it out. */
  hotel?: { name?: string | null; address?: string | null; city?: string | null } | null;
  /** D120: resolved by the caller from GET /api/car-branches/{id}. */
  pickupBranch?: { name?: string | null; address?: string | null } | null;
  returnBranch?: { name?: string | null; address?: string | null } | null;
  /** Bus booking id (fulfillmentRef) and, resolved by the caller from its e-ticket (`busDocOf`), every passenger with seat (PERSONA-FIXES 9.3). */
  fulfillmentRef?: string | null;
  bus?: { pnr?: string | null; passengers?: DocPassenger[] | null; /** DECISIONS-3112 3.1: "Koltuk 5: Ayşe Yılmaz" per minor */ guardians?: string[] | null } | null;
  flight?: {
    airline?: string | null; flightNumber?: string | null; departureAt?: string | null; arrivalAt?: string | null;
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
export interface DocVoucher { orderItemId?: string | null; payload: string | null; status: string }
/** QR matrix as the qrcode package returns it from QRCode.create(text).modules. */
export interface QrModules { size: number; get: (row: number, col: number) => number | boolean }
export type QrSvg = (payload: string) => string | null;

export const BOOKING_DOC_TITLE = 'Rezervasyon belgesi';
export const BOOKING_DOC_NOTE = 'Bu belge bilgilendirme amaçlıdır, fatura yerine geçmez.';
export const BOOKING_DOC_ERROR = 'Belge oluşturulamadı. Lütfen tekrar deneyin.';
export const BOOKING_DOC_BUSY = 'Hazırlanıyor...';
export const BOOKING_DOC_SHARE_TITLE = 'Rezervasyon belgesini paylaşın';
export const BOOKING_DOC_PRINT = 'Yazdır veya PDF olarak kaydedin';

const KIND_TR: Record<string, string> = { HOTEL: 'Otel', FLIGHT: 'Uçuş', BUS: 'Otobüs', CAR: 'Araç kiralama' };

/** Only paid orders get the document (CONFIRMED, also with some items cancelled). */
export function canShowBookingDocument(order: { status: string } | null | undefined): boolean {
  return order?.status === 'CONFIRMED';
}

export function escapeHtml(v: unknown): string {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function docMoney(v: number, currency: string): string {
  try { return new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(v); }
  catch { return `${v.toFixed(2)} ${currency}`; }
}

const p2 = (n: number) => String(n).padStart(2, '0');
const istanbulText = (t: number) => {
  const d = new Date(t + 3 * 3_600_000);
  return `${p2(d.getUTCDate())}.${p2(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
};

/** "dd.MM.yyyy HH:mm" in Europe/Istanbul for instants; offsetless local times (car, bus) as they are. Same rule as the order detail. */
export function docDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/);
  if (!m) return iso;
  if (!m[6]) return `${m[3]}.${m[2]}.${m[1]} ${m[4]}:${m[5]}`;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? iso : istanbulText(t);
}

/** "2026-06-01-2026-06-04 ..." in a description becomes "01.06.2026-04.06.2026 ..." as on the order detail. */
export function docItemText(text: string | null | undefined): string {
  if (!text) return '';
  return text.replace(/^(\d{4})-(\d{2})-(\d{2})-(\d{4})-(\d{2})-(\d{2})(?=\D|$)/, '$3.$2.$1-$6.$5.$4');
}

/** "1. yolcu: Ayşe Yılmaz · Çocuk · Koltuk 2A · 1 x 23 kg valiz" (D112, D115). */
export function docPassengerLines(passengers: DocPassenger[] | null | undefined): string[] {
  if (!passengers || passengers.length === 0) return [];
  return [...passengers].sort((a, b) => a.index - b.index).map((p) => {
    const parts = [`${p.index + 1}. yolcu: ${[p.firstName, p.lastName].filter(Boolean).join(' ')}`];
    if (p.type === 'CHILD') parts.push('Çocuk');
    else if (p.type === 'INFANT') parts.push('Bebek, kucakta');
    const seats = (p.seats ?? []).filter(Boolean);
    if (seats.length > 0) parts.push(`Koltuk ${seats.join(', ')}`);
    for (const b of p.bags ?? []) {
      if (b.quantity <= 0) continue;
      const noun = b.kind === 'CARRY_ON' ? 'kabin bagajı' : 'valiz';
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
      .map((x) => `Koltuk ${x.seatNo}: ${(x.guardianName ?? '').trim()}`),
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
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges" role="img" aria-label="QR kod"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

const row = (label: string, value: string | null | undefined) =>
  value ? `<tr><th scope="row">${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>` : '';

const joinNonEmpty = (parts: (string | null | undefined)[], sep: string) => parts.filter((x) => !!x && x.trim()).join(sep);
const dateOnly = (d: string | null | undefined) => {
  const m = d?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
};
const guestCounts = (adults: number | null | undefined, children: number | null | undefined) =>
  joinNonEmpty([adults != null && adults > 0 ? `${adults} yetişkin` : '', children != null && children > 0 ? `${children} çocuk` : ''], ', ');

/**
 * PERSONA-FIXES 13.1 (D121): the group spread the way hotel-service RoomGroupSplit does it, adults evenly (the first rooms
 * take one more), then each child to the room with the fewest people (the first on a tie). The room count is the "N oda" the
 * server writes into the description; "1. oda: 2 yetişkin, 2. oda: 1 yetişkin, 1 çocuk". Null for one room or missing data.
 */
export function docRoomsText(description: string | null | undefined, adults: number | null | undefined, children: number | null | undefined): string | null {
  const m = String(description ?? '').match(/(\d+) oda\b/);
  const rooms = m ? Number(m[1]) : 0;
  if (rooms < 2 || adults == null || adults < rooms) return null;
  const g = Array.from({ length: rooms }, (_, k) => ({ adults: Math.floor(adults / rooms) + (k < adults % rooms ? 1 : 0), children: 0 }));
  for (let c = 0; c < (children ?? 0); c++) {
    let best = 0;
    g.forEach((r, k) => { if (r.adults + r.children < g[best].adults + g[best].children) best = k; });
    g[best].children++;
  }
  const text = (r: { adults: number; children: number }) => `${r.adults} yetişkin${r.children > 0 ? `, ${r.children} çocuk` : ''}`;
  return g.map((r, k) => `${k + 1}. oda: ${text(r)}`).join(', ');
}

function itemRows(i: DocItem): string {
  const out: string[] = [];
  const text = docItemText(i.description);
  if (i.vertical === 'FLIGHT') {
    const f = i.flight;
    out.push(row('Uçuş', text));
    if (f) {
      out.push(row('Havayolu ve uçuş', [f.airline, f.flightNumber].filter(Boolean).join(' ')));
      if (f.departureAt) out.push(row('Kalkış', docDateTime(f.departureAt)));
      if (f.arrivalAt) out.push(row('Varış', docDateTime(f.arrivalAt)));
      for (const g of f.segments ?? []) {
        out.push(row('Segment', `${g.carrierName ? `${g.carrierName} ` : ''}${g.flightNumber}: ${g.departureAirport} ${docDateTime(g.departureTime)} - ${g.arrivalAirport} ${docDateTime(g.arrivalTime)}`));
      }
      out.push(row('PNR', f.pnr));
      // live run 31.12: only real e-ticket numbers (13 digits); a Duffel test order's "1", "2" are not shown
      const tickets = (f.ticketNumbers && f.ticketNumbers.length > 0 ? f.ticketNumbers : f.ticketNumber ? [f.ticketNumber] : [])
        .map((n) => String(n ?? '').replace(/[\s-]/g, '')).filter((n) => /^\d{13}$/.test(n));
      if (tickets.length > 0) out.push(row('E-bilet', tickets.join(', ')));
      const lines = docPassengerLines(f.passengers);
      if (lines.length > 0) lines.forEach((l) => out.push(row('Yolcu', l)));
      else out.push(row('Yolcu', [f.passengerFirstName, f.passengerLastName].filter(Boolean).join(' ')));
    }
  } else if (i.vertical === 'CAR') {
    out.push(row('Araç', text));
    out.push(row('Alış yeri', joinNonEmpty([i.pickupBranch?.name, i.pickupBranch?.address], ', ')));
    out.push(row('Alış', docDateTime(i.pickupAt)));
    out.push(row('Teslim yeri', joinNonEmpty([i.returnBranch?.name, i.returnBranch?.address], ', ')));
    out.push(row('Teslim', docDateTime(i.returnAt)));
  } else if (i.vertical === 'BUS') {
    out.push(row('Sefer', text));
    out.push(row('Kalkış', docDateTime(i.pickupAt)));
    out.push(row('Varış', docDateTime(i.returnAt)));
    out.push(row('PNR', i.bus?.pnr));
    docPassengerLines(i.bus?.passengers).forEach((l) => out.push(row('Yolcu', l)));
    (i.bus?.guardians ?? []).forEach((l) => out.push(row('Veli', l)));
  } else if (i.vertical === 'TOUR') {
    out.push(row('Tur', text));
    out.push(row('Düzenleyen acente', i.agencyName));
    out.push(row('TÜRSAB belge no', i.tursabNumber));
    out.push(row('Kalkış', docDateTime(i.pickupAt)));
    out.push(row('Dönüş', docDateTime(i.returnAt)));
    out.push(row('Buluşma noktası', i.tourMeetingPoint));
    (i.tourTravellers ?? []).forEach((x) => out.push(row('Katılımcı', x?.name ? `${x.name} (${x.type === 'CHILD' ? 'çocuk' : 'yetişkin'})` : null)));
    if (!i.tourTravellers?.length) out.push(row('Katılımcılar', guestCounts(i.adults, i.childrenCount)));
  } else if (i.vertical === 'HOTEL') {
    out.push(row('Otel', i.hotel?.name));
    out.push(row('Adres', joinNonEmpty([i.hotel?.address, i.hotel?.city], ', ')));
    out.push(row('Konaklama', text));
    out.push(row('Giriş', dateOnly(i.checkIn)));
    out.push(row('Çıkış', dateOnly(i.checkOut)));
    out.push(row('Misafirler', guestCounts(i.adults, i.childrenCount)));
    out.push(row('Odalar', docRoomsText(i.description, i.adults, i.childrenCount)));
    out.push(row('Misafir adı', joinNonEmpty([i.guestFirstName, i.guestLastName], ' ')));
  } else {
    out.push(row('Hizmet', text));
  }
  if (i.discountAmount != null && i.discountAmount > 0 && i.grossAmount != null) {
    out.push(row('Fiyat', docMoney(i.grossAmount, i.currency)));
    out.push(row('İndirim', `-${docMoney(i.discountAmount, i.currency)}`));
  }
  if (i.serviceFeeAmount != null && i.serviceFeeAmount > 0) out.push(row('Hizmet bedeli', docMoney(i.serviceFeeAmount, i.currency)));
  out.push(row('Tutar', docMoney(i.subtotal, i.currency)));
  return out.join('');
}

function itemSection(i: DocItem, vouchers: DocVoucher[], qr: QrSvg | undefined): string {
  const cancelled = !!i.cancelOutcome;
  const v = vouchers.find((x) => x.orderItemId === i.id && x.payload && x.status !== 'VOID');
  let code = '';
  if (!cancelled && v?.payload) {
    const svg = qr ? qr(v.payload) : null;
    code = `<div class="qr">${svg ?? ''}<div class="code">${escapeHtml(v.payload)}</div></div>`;
  }
  return `<section class="item"><h2>${escapeHtml(KIND_TR[i.vertical] ?? i.vertical)}</h2>`
    + `${cancelled ? '<p class="cancelled">İptal edildi</p>' : ''}`
    + `<div class="body"><table>${itemRows(i)}</table>${code}</div></section>`;
}

export const BOOKING_DOC_CSS = `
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
export function bookingDocumentBody(order: DocOrder, vouchers: DocVoucher[], now: Date, qr?: QrSvg): string {
  const items = order.items ?? [];
  const cur = order.currency;
  const itemsTotal = items.reduce((s, i) => s + (i.discountAmount != null && i.discountAmount > 0 && i.grossAmount != null ? i.grossAmount : i.subtotal), 0);
  const discounts = items.reduce((s, i) => s + (i.discountAmount != null && i.discountAmount > 0 && i.grossAmount != null ? i.discountAmount : 0), 0);
  const fees = items.reduce((s, i) => s + (i.serviceFeeAmount != null && i.serviceFeeAmount > 0 ? i.serviceFeeAmount : 0), 0);
  const refunded = items.reduce((s, i) => s + (i.cancelOutcome === 'REFUND' && i.refundAmount != null && i.refundAmount > 0 ? i.refundAmount : 0), 0);
  const head = [
    row('Sipariş numarası', `#${order.id}`),
    row('Sipariş tarihi', docDateTime(order.createdAt)),
    row('Hazır paket', order.packageTitle),
    row('Ad soyad', order.customerName),
    row('E-posta', order.customerEmail),
  ].join('');
  const totals = [
    items.length > 0 ? row('Kalemler', docMoney(itemsTotal, cur)) : '',
    discounts > 0 ? row('İndirimler', `-${docMoney(discounts, cur)}`) : '',
    fees > 0 ? row('Hizmet bedelleri', docMoney(fees, cur)) : '',
  ].join('');
  const paid = `<tr class="paid"><th scope="row">Ödenen toplam</th><td>${escapeHtml(docMoney(order.totalAmount, cur))}</td></tr>`;
  return `<article class="wd" lang="tr"><header><p class="brand">Waylo</p><h1>${BOOKING_DOC_TITLE}</h1><table>${head}</table></header>`
    + items.map((i) => itemSection(i, vouchers, qr)).join('')
    + `<section class="totals"><h2>Ödeme</h2><table>${totals}${paid}${refunded > 0 ? row('İade edilen', docMoney(refunded, cur)) : ''}${row('Ödeme tarihi', docDateTime(order.paidAt))}</table></section>`
    + `<footer><p>${BOOKING_DOC_NOTE}</p><p>Oluşturulma: ${istanbulText(now.getTime())}</p></footer></article>`;
}

/** Full HTML page: inline CSS, A4 print rules, system fonts with Turkish letters, every user text escaped. */
export function bookingDocumentHtml(order: DocOrder, vouchers: DocVoucher[], now: Date, qr?: QrSvg): string {
  return '<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">'
    + `<title>${BOOKING_DOC_TITLE} #${escapeHtml(order.id)}</title>`
    + `<style>@page{size:A4;margin:16mm 15mm}html,body{margin:0;background:#fff}${BOOKING_DOC_CSS}</style></head><body>`
    + bookingDocumentBody(order, vouchers, now, qr)
    + '</body></html>';
}
