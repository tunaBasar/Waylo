/**
 * i1 (01.01.2027): next to a group total for two or more travellers the page says "kişi başı yaklaşık 4.125 TL" (never
 * instead of the total). Rounded to whole lira: it is an orientation, the total is what is charged. Twin of
 * mobile/src/features/perPerson.ts (same file).
 */
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;

export function perPersonAmount(total: number | null | undefined, people: number | null | undefined): number | null {
  if (total == null || !Number.isFinite(total) || !people || people < 2) return null;
  return Math.round(total / people);
}

export function perPersonText(total: number | null | undefined, people: number | null | undefined, currency: string | null | undefined,
                              t: TFn = (x, v) => x.replace(/\{(\w+)\}/g, (m, k: string) => (v && k in v ? String(v[k]) : m)), locale = 'tr-TR'): string | null {
  const each = perPersonAmount(total, people);
  if (each == null) return null;
  const amount = new Intl.NumberFormat(locale, { style: 'currency', currency: currency || 'TRY', maximumFractionDigits: 0, minimumFractionDigits: 0 }).format(each);
  return t('kişi başı yaklaşık {amount}', { amount });
}

/** Travellers of an order item: tour travellers, flight passengers, hotel guests (adults + children), bus seats. */
export function itemPeople(item: { vertical: string; quantity?: number | null; adults?: number | null; childrenCount?: number | null;
  tourTravellers?: unknown[] | null; flight?: { passengers?: unknown[] | null } | null; hotelId?: string | null; checkIn?: string | null }): number | null {
  if (item.tourTravellers?.length) return item.tourTravellers.length;
  if (item.flight?.passengers?.length) return item.flight.passengers.length;
  if (item.vertical === 'HOTEL' && (item.adults ?? 0) > 0) return (item.adults ?? 0) + (item.childrenCount ?? 0);
  if (item.vertical === 'BUS' && (item.quantity ?? 0) > 0) return item.quantity ?? null;
  return null;
}

/** Travellers of a whole order: the same count on every item that has one, else none (a mixed order gets no line). */
export function orderPeople(items: Parameters<typeof itemPeople>[0][]): number | null {
  // y4 (D146): split rooms are one HOTEL item per room, each with its own guests: the rooms add up (3 rooms of 3 = 9)
  // (same hotel and check-in day); two hotels one after the other are the same people and stay separate counts
  const stays = new Map<string, number | null>();
  for (const i of items) {
    if (i.vertical !== 'HOTEL') continue;
    const key = `${i.hotelId ?? ''}|${i.checkIn ?? ''}`;
    const n = itemPeople(i);
    const had = stays.has(key) ? stays.get(key) ?? null : 0;
    stays.set(key, had == null || n == null ? null : had + n);
  }
  const others = items.filter(i => i.vertical !== 'HOTEL').map(itemPeople);
  const counts = [...new Set([...stays.values(), ...others].filter((n): n is number => n != null))];
  return counts.length === 1 ? counts[0] : null;
}

/** Travellers of a cart item: flight party or passenger count, bus passengers, tour travellers, hotel guests (i1-3). Cars: none. */
export function cartItemPeople(item: { vertical: string; request?: Record<string, unknown>; trip?: { passengers?: number; party?: { adults: number; children: number; infants: number } } | null;
  tour?: { travellers?: number } | null; people?: number | null }): number | null {
  if (item.vertical === 'TOUR' && item.tour?.travellers) return item.tour.travellers;
  if (item.vertical === 'FLIGHT') {
    const p = item.trip?.party;
    return p ? p.adults + p.children + p.infants : item.trip?.passengers ?? null;
  }
  if (item.vertical === 'BUS' && Array.isArray(item.request?.passengers)) return (item.request?.passengers as unknown[]).length;
  if (item.vertical === 'HOTEL' && typeof item.people === 'number' && item.people > 0) return item.people;
  return null;
}
