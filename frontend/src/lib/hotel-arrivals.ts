/**
 * D133 (HOTEL-ARRIVALS-CONTRACT): "Gelenler" of one hotel and day. Waylo stays (package-booking /hotel-arrivals) and the
 * hotel's own sales in one list, no amounts: the reception needs "paid", not the price.
 */
import { OWN_SALE_SOURCE_LABEL, type OwnSale } from './own-sales';

export type ArrivalKind = 'ARRIVING' | 'DEPARTING' | 'IN_HOUSE';
export const ARRIVAL_KIND_LABEL: Record<ArrivalKind, string> = { ARRIVING: 'Gelenler', DEPARTING: 'Çıkanlar', IN_HOUSE: 'İçeride' };

export interface WayloArrival {
  orderItemId: string; orderId: string; description: string; checkIn: string; checkOut: string;
  guestFirstName: string | null; guestLastName: string | null; adults: number | null; childrenCount: number | null;
  roomGuests: { adults: number; childrenAges?: number[] }[] | null; voucherStatus: string | null; redeemedAt: string | null;
  /** y6: the customer's display name ("Barış K.") when the order holds no guest name; older servers send none. */
  bookerName?: string | null;
}

/** goat's special requests (order_item_special_requests), read when present. */
export interface SpecialRequestLike { orderItemId: string; text: string | null; guestNames: string[][] | null }

export interface ArrivalRow {
  key: string; source: 'WAYLO' | 'OWN'; names: string[]; roomType: string; rooms: number; persons: number | null;
  nights: number; checkIn: string; checkOut: string; paidText: string; phone: string | null; scannedAt: string | null;
  noShow: boolean; request: string | null; note: string | null; orderCode: string | null;
}

const nightsOf = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Is the own sale on this list for this day (same rule as the server for Waylo stays). */
export function ownSaleOnList(s: Pick<OwnSale, 'checkIn' | 'checkOut' | 'cancelledAt'>, kind: ArrivalKind, day: string): boolean {
  if (s.cancelledAt) return false;
  if (kind === 'ARRIVING') return s.checkIn === day;
  if (kind === 'DEPARTING') return s.checkOut === day;
  return s.checkIn <= day && s.checkOut > day;
}

export function wayloRow(a: WayloArrival, special: SpecialRequestLike | undefined): ArrivalRow {
  const lead = [a.guestFirstName, a.guestLastName].filter(Boolean).join(' ').trim();
  const perRoom = (special?.guestNames ?? []).flat().map(n => n?.trim()).filter(Boolean) as string[];
  // y6: the lead guest first, then the further guests per room (V50); without any, who booked; never an empty row
  const guests = [...(lead ? [lead] : []), ...perRoom.filter(n => n !== lead)];
  const booker = a.bookerName?.trim();
  const names = guests.length ? guests : booker ? [`${booker} (rezervasyonu yapan)`] : [];
  const rooms = a.roomGuests?.length || 1;
  const persons = a.roomGuests?.length
    ? a.roomGuests.reduce((s, r) => s + (r.adults ?? 0) + (r.childrenAges?.length ?? 0), 0)
    : (a.adults ?? 0) + (a.childrenCount ?? 0) || null;
  return {
    key: `w:${a.orderItemId}`, source: 'WAYLO', names, roomType: a.description, rooms, persons, nights: nightsOf(a.checkIn, a.checkOut),
    checkIn: a.checkIn, checkOut: a.checkOut, paidText: "Waylo'dan ödendi", phone: null,
    scannedAt: a.voucherStatus === 'REDEEMED' ? a.redeemedAt : null, noShow: a.voucherStatus === 'NO_SHOW',
    request: special?.text ?? null, note: null, orderCode: `#${a.orderId.slice(0, 8)}`,
  };
}

export function ownRow(s: OwnSale, roomTypeName: string): ArrivalRow {
  return {
    key: `o:${s.id}`, source: 'OWN', names: s.guestName ? [s.guestName] : [], roomType: roomTypeName, rooms: s.rooms,
    persons: s.persons ?? null, nights: nightsOf(s.checkIn, s.checkOut), checkIn: s.checkIn, checkOut: s.checkOut,
    paidText: `Kendi satışınız${s.source ? ` (${OWN_SALE_SOURCE_LABEL[s.source]})` : ''}`, phone: s.guestPhone ?? null,
    scannedAt: null, noShow: false, request: null, note: s.note, orderCode: null,
  };
}

/** One list: by name, own sales without a name last. */
export function mergeArrivals(waylo: ArrivalRow[], own: ArrivalRow[], q: string): ArrivalRow[] {
  const needle = q.trim().toLocaleLowerCase('tr');
  const ownHit = needle ? own.filter(r => r.names.some(n => n.toLocaleLowerCase('tr').includes(needle)) || (r.phone ?? '').includes(needle)) : own;
  return groupByOrder([...waylo, ...ownHit].sort((a, b) => (a.names[0] ?? '\uffff').localeCompare(b.names[0] ?? '\uffff', 'tr')));
}

/**
 * D146: rooms booked one by one in the same order ("Odaları ayrı ayrı iptal edebileyim") come as several rows with the
 * same order code. "Aynı siparişte 3 oda (1/3)" on each, null for an order with one row.
 */
export function sameOrderText(rows: Pick<ArrivalRow, 'key' | 'orderCode'>[], r: Pick<ArrivalRow, 'key' | 'orderCode'>): string | null {
  if (!r.orderCode) return null;
  const same = rows.filter(x => x.orderCode === r.orderCode);
  if (same.length < 2) return null;
  return `Aynı siparişte ${same.length} oda (${same.findIndex(x => x.key === r.key) + 1}/${same.length})`;
}

/** One list, rooms of one order next to each other (the first room's place). */
export function groupByOrder<R extends Pick<ArrivalRow, 'orderCode'>>(rows: R[]): R[] {
  const out: R[] = [];
  const done = new Set<string>();
  for (const r of rows) {
    if (!r.orderCode) { out.push(r); continue; }
    if (done.has(r.orderCode)) continue;
    done.add(r.orderCode);
    out.push(...rows.filter(x => x.orderCode === r.orderCode));
  }
  return out;
}

/** The heading of a row: the names, else the order or "Telefon rezervasyonu", never empty. */
export function rowTitle(r: Pick<ArrivalRow, 'names' | 'orderCode' | 'source'>): string {
  if (r.names.length) return r.names.join(', ');
  return r.source === 'WAYLO' ? `Sipariş ${r.orderCode ?? ''}, misafir adı girilmedi` : 'Telefon rezervasyonu, misafir adı girilmedi';
}

/** "Giriş yaptı, 14:20" (Istanbul) or null. */
export function scannedText(at: string | null): string | null {
  if (!at) return null;
  const d = new Date(Date.parse(at) + 3 * 3_600_000);
  return `Giriş yaptı, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

/**
 * y6 item 6, one sentence on the row: what the reception can do and what happens by itself (VoucherService window:
 * check-in day 00:00 until check-out day 12:00, Istanbul; NoShowService closes it). No money words: that is the owner's.
 */
export function rowHintText(r: Pick<ArrivalRow, 'source' | 'scannedAt' | 'noShow' | 'checkIn' | 'checkOut'>): string | null {
  if (r.source !== 'WAYLO' || r.scannedAt) return null;
  const dm = (iso: string) => iso.slice(8, 10) + '.' + iso.slice(5, 7);
  if (r.noShow) return 'Kod süresinde okutulmadığı için kayıt kendiliğinden "Gelmedi" oldu.';
  return `Kodu giriş günü (${dm(r.checkIn)}) 00:00'dan çıkış günü (${dm(r.checkOut)}) 12:00'ye kadar okutun; okutulmazsa kayıt kendiliğinden "Gelmedi" olur, daha erken gelen misafirin ek gecesini telefon rezervasyonu olarak ekleyin.`;
}

/**
 * D133 item 4, what the code does (package-booking NoShowService, VoucherService): a Waylo code not scanned by 12:00 of
 * the check-out day makes the stay "Gelmedi"; the money goes to the hotel whatever the cancellation rule, no refund.
 */
export const NO_SHOW_TEXT = "Kod çıkış günü 12:00'ye kadar okutulmazsa rezervasyon \"Gelmedi\" olur ve ödenen tutar iptal koşulundan bağımsız olarak size aktarılır; müşteriye iade yapılmaz.";
