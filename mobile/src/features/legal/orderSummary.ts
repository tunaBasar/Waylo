/**
 * Texts of the order summary above the acceptance box (foreign tourists i7, 01.01). Only what the order says: no new
 * promise. Import-free twins: frontend/src/lib/order-summary.ts and mobile/src/features/legal/orderSummary.ts.
 */

/** i2: same rule as lib/party-text partyText (babies under 2 apart); kept here because this file is import-free. */
const partyLine = (adults: number, ages: number[], tt: (text: string, values?: Record<string, string | number>) => string): string => {
  const kids = ages.filter((a) => !(a >= 0 && a <= 1));
  const babies = ages.length - kids.length;
  return [tt('{count} yetişkin', { count: adults }),
    kids.length ? tt('{count} çocuk ({ages} yaş)', { count: kids.length, ages: kids.join(', ') }) : '',
    babies ? tt('{count} bebek', { count: babies }) : ''].filter(Boolean).join(', ');
};

export const ORDER_SUMMARY_TEXTS = {
  title: 'Kısaca',
  seller: 'Satıcı: {name}',
  /** o3: a bus item names the carrier in the same sentence as the purchase page (bus.ts BUS_CARRIER_SENTENCE). */
  busCarrier: 'Taşıyıcı: {name}. Bileti Waylo aracılığıyla satın alıyorsunuz.',
  total: 'Toplam: {amount}',
  refund: 'İptal ederseniz iade, ödemeyi yaptığınız karta yapılır.',
  /** o3: nothing was paid, so no refund sentence (summary and cancel dialog). */
  unpaid: 'Ödeme yapılmadı. Siparişi ücretsiz kapatabilirsiniz, yeriniz bırakılır.',
  /** o3: a paid order with a non refundable item says that nothing comes back for it. */
  nonRefundable: '{name}: iade edilmez, iptal etseniz de bu tutar geri ödenmez.',
  contact: 'Sorularınız için siparişin destek bölümünden bize yazın.',
  binding: 'Bağlayıcı olan Türkçe metindir.',
} as const;

export const ORDER_SUMMARY_KIND: Record<string, string> = { HOTEL: 'Otel', FLIGHT: 'Uçuş', BUS: 'Otobüs', CAR: 'Araç kiralama', TOUR: 'Paket tur' };

// ---- one short line per fact of an item (customer feedback 01.01: car, several items, hotel, bus/flight, tour) ----

type SummaryT = (text: string, values?: Readonly<Record<string, string | number>>) => string;

/** The order item fields the summary reads; all optional, old orders lack most of them. */
export interface SummaryLineItem {
  vertical: string;
  checkIn?: string | null; checkOut?: string | null;
  adults?: number | null; childrenCount?: number | null;
  guestFirstName?: string | null; guestLastName?: string | null;
  /** who sleeps in which room; `names` once the hotel form asks for a name per room */
  roomGuests?: { adults: number; childrenAges?: number[] | null; names?: string[] | null }[] | null;
  pickupAt?: string | null; returnAt?: string | null;
  tourTravellers?: { name: string; type?: string | null }[] | null;
  tourDeparture?: { state: string; minPeople?: number | null; sold?: number | null; decisionDate?: string | null } | null;
  flight?: {
    departureAt?: string | null; passengerFirstName?: string | null; passengerLastName?: string | null;
    departureLocal?: string | null;
    segments?: { departureAirport: string; arrivalAirport: string; departureTime: string; departureLocal?: string | null; arrivalLocal?: string | null }[] | null;
    passengers?: { index: number; firstName: string; lastName: string; bags?: { kind: string; maxWeightKg?: number | null; quantity: number }[] | null }[] | null;
  } | null;
}

/** What the caller read elsewhere (branches, rental, bus ticket); null when unknown. */
export interface SummaryLineFacts {
  pickupBranch?: string | null; returnBranch?: string | null;
  /** rental: deposit as shown money text, km per day (null = no limit known), licence sentence of the rental */
  deposit?: string | null; kmLimitPerDay?: number | null; kmUnlimited?: boolean; licence?: string | null;
  bus?: { from?: string | null; to?: string | null; at?: string | null; passengers?: string[] | null } | null;
  /** y4: names typed for this room of a split order (special request guestNames), used instead of the account holder */
  roomNames?: string[] | null;
  /** #e15fcad9: the room's number in its split order (one item per room); otherwise the list position */
  roomNumber?: number | null;
}

export interface SummaryFormat {
  /** yyyy-MM-dd to the page's date */
  day: (iso: string) => string;
  /** local "yyyy-MM-ddTHH:mm" or an instant to the page's date and hour */
  dateTime: (value: string) => string;
  money?: (amount: number, currency: string) => string;
}

const nightsBetween = (a: string, b: string): number | null => {
  const from = Date.parse(`${a.slice(0, 10)}T00:00:00Z`);
  const to = Date.parse(`${b.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(from) && Number.isFinite(to) && to > from ? Math.round((to - from) / 86400000) : null;
};

const fullName = (a?: string | null, b?: string | null) => [a, b].map(x => (x ?? '').trim()).filter(Boolean).join(' ');

/** The lines under an item's title: dates and hours, places, the people, and what the customer must know. Nothing invented. */
export function summaryItemLines(i: SummaryLineItem, f: SummaryLineFacts, t: SummaryT, fmt: SummaryFormat): string[] {
  const out: string[] = [];
  if (i.vertical === 'HOTEL') {
    if (i.checkIn && i.checkOut) {
      const nights = nightsBetween(i.checkIn, i.checkOut);
      out.push(t('Giriş {from}, çıkış {to}', { from: fmt.day(i.checkIn), to: fmt.day(i.checkOut) })
        + (nights ? `, ${t('{count} gece', { count: nights })}` : ''));
    }
    const rooms = Array.isArray(i.roomGuests) ? i.roomGuests : [];
    rooms.forEach((r, k) => {
      const ages = (r.childrenAges ?? []).filter(n => Number.isFinite(n));
      const who = partyLine(r.adults, ages, t); // i2: babies (under 2) apart, like every screen
      const names = (r.names ?? []).map(n => n.trim()).filter(Boolean);
      const number = rooms.length === 1 && f.roomNumber ? f.roomNumber : k + 1;
      out.push(`${t('{number}. oda', { number })}: ${who}${names.length ? ` (${names.join(', ')})` : ''}`);
    });
    // y4: a room of a split order (one item per room) names the guests typed for that room, not the account holder again
    const typed = (f.roomNames ?? []).map(n => n.trim()).filter(Boolean);
    // #e15fcad9: the room's lead guest first, then its further names (room 1 lost its lead guest before)
    const lead = fullName(i.guestFirstName, i.guestLastName);
    const people = [...(lead ? [lead] : []), ...typed.filter(n => n !== lead)];
    if (people.length && !rooms.some(r => (r.names ?? []).length > 0)) out.push(t(people.length > 1 ? 'Misafirler: {name}' : 'Misafir: {name}', { name: people.join(', ') }));
  } else if (i.vertical === 'CAR') {
    if (i.pickupAt) out.push(t('Alış: {when}', { when: fmt.dateTime(i.pickupAt) }) + (f.pickupBranch ? `, ${f.pickupBranch}` : ''));
    if (i.returnAt) out.push(t('Dönüş: {when}', { when: fmt.dateTime(i.returnAt) }) + (f.returnBranch ? `, ${f.returnBranch}` : ''));
    if (f.deposit) out.push(t('{amount} depozitoyu kiralama firması teslimde alır.', { amount: f.deposit }));
    if (f.kmLimitPerDay) out.push(t('Günde {km} km sınırı', { km: f.kmLimitPerDay }));
    else if (f.kmUnlimited) out.push(t('Kilometre sınırı yok'));
    if (f.licence) out.push(f.licence);
  } else if (i.vertical === 'FLIGHT') {
    const segs = i.flight?.segments ?? [];
    if (segs.length > 0) {
      // hog 01.01: with the airports' own hours the line also says the arrival hour, +1 on the next day
      for (const s of segs) {
        const arr = s.departureLocal && s.arrivalLocal && s.arrivalLocal.length >= 16
          ? ` - ${s.arrivalLocal.slice(11, 16)}${s.arrivalLocal.slice(0, 10) > s.departureLocal.slice(0, 10) ? '+1' : ''}` : '';
        out.push(`${fmt.dateTime(s.departureLocal || s.departureTime)}${arr}, ${s.departureAirport} → ${s.arrivalAirport}`);
      }
    } else if (i.flight?.departureAt) {
      out.push(fmt.dateTime(i.flight.departureLocal || i.flight.departureAt));
    }
    const ps = [...(i.flight?.passengers ?? [])].sort((a, b) => a.index - b.index);
    const names = ps.length ? ps.map(p => fullName(p.firstName, p.lastName)) : [fullName(i.flight?.passengerFirstName, i.flight?.passengerLastName)];
    if (names.filter(Boolean).length) out.push(t('Yolcular: {names}', { names: names.filter(Boolean).join(', ') }));
    const bags = ps.flatMap(p => p.bags ?? []).filter(b => b.quantity > 0);
    if (ps.length > 0 && ps.some(p => p.bags != null)) {
      out.push(bags.length ? t('Bagaj: var') : t('Bagaj: yok'));
    }
  } else if (i.vertical === 'BUS') {
    const b = f.bus;
    if (b?.at || b?.from || b?.to) {
      out.push([b.at ? fmt.dateTime(b.at) : '', b.from && b.to ? `${b.from} → ${b.to}` : ''].filter(Boolean).join(', '));
    } else if (i.pickupAt) {
      out.push(fmt.dateTime(i.pickupAt));
    }
    const names = (b?.passengers ?? []).map(n => n.trim()).filter(Boolean);
    if (names.length) out.push(t('Yolcular: {names}', { names: names.join(', ') }));
  } else if (i.vertical === 'TOUR') {
    if (i.pickupAt) out.push(t('Kalkış: {when}', { when: fmt.dateTime(i.pickupAt) }));
    const d = i.tourDeparture;
    if (d?.state === 'GUARANTEED') out.push(t('Kesin hareket'));
    else if (d && d.minPeople && d.minPeople >= 2) {
      out.push(t('En az {min} kişiyle kesinleşir.', { min: d.minPeople }));
      if (d.decisionDate && /^\d{4}-\d{2}-\d{2}/.test(d.decisionDate)) {
        out.push(t('Karar günü: {date}', { date: fmt.day(d.decisionDate) }));
      }
    }
    const names = (i.tourTravellers ?? []).map(x => x.name.trim()).filter(Boolean);
    if (names.length) out.push(t('Katılımcılar: {names}', { names: names.join(', ') }));
  }
  return out.filter(Boolean);
}

/** Order level lines: company invoice title and the payment deadline of an unpaid order. */
export function summaryOrderLines(o: { invoiceTitle?: string | null; payUntil?: string | null }, t: SummaryT, fmt: SummaryFormat): string[] {
  const out: string[] = [];
  if (o.invoiceTitle && o.invoiceTitle.trim()) out.push(t('Fatura: {title}', { title: o.invoiceTitle.trim() }));
  if (o.payUntil) out.push(t('Ödeme son: {when}', { when: fmt.dateTime(o.payUntil) }));
  return out;
}

/**
 * o3: the refund lines of an order. Unpaid (PENDING): only the unpaid sentence. Paid: the card sentence, and one line per
 * non refundable item that is not cancelled yet.
 */
export function summaryRefundLines(order: { status?: string | null; items?: { description: string; cancellationPolicy?: string | null; cancelOutcome?: string | null }[] | null },
  t: (text: string, values?: Readonly<Record<string, string | number>>) => string, itemName: (description: string) => string = (d) => d): string[] {
  if (order.status === 'PENDING') return [t(ORDER_SUMMARY_TEXTS.unpaid)];
  const out = [t(ORDER_SUMMARY_TEXTS.refund)];
  for (const i of order.items ?? []) {
    if (i.cancellationPolicy === 'NON_REFUNDABLE' && !i.cancelOutcome) out.push(t(ORDER_SUMMARY_TEXTS.nonRefundable, { name: itemName(i.description) }));
  }
  return out;
}

/**
 * #e15fcad9: the room number of each item of a split hotel order (same hotel and days, one item per room, in order).
 * Items that are not part of such a group are not in the map.
 */
export function splitRoomNumbers(items: readonly { id: string; vertical: string; hotelId?: string | null; checkIn?: string | null; checkOut?: string | null }[]): Record<string, number> {
  const groups = new Map<string, string[]>();
  for (const i of items) {
    if (i.vertical !== 'HOTEL' || !i.checkIn || !i.checkOut) continue;
    const key = `${i.hotelId ?? ''}|${i.checkIn}|${i.checkOut}`;
    groups.set(key, [...(groups.get(key) ?? []), i.id]);
  }
  const out: Record<string, number> = {};
  for (const ids of groups.values()) if (ids.length > 1) ids.forEach((id, k) => { out[id] = k + 1; });
  return out;
}
