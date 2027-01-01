/**
 * Texts and rules of the "Sepete ekle" action outside the planner (TRIP-FLOW-CONTRACT section 3).
 * Pure and import-free so node tests can load it.
 */

const LABEL_MAX = 60;

/** The translator (useT().t); the default fills the placeholders and keeps the Turkish text. */
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fill: TFn = (text, values) => text.replace(/\{(\w+)\}/g, (m, k: string) => (values && k in values ? String(values[k]) : m));

/** The product name inside the toast: long labels (route, dates, seats) are cut with an ellipsis. */
export function shortCartLabel(label: string): string {
  const t = (label ?? '').trim().replace(/\s+/g, ' ');
  return t.length > LABEL_MAX ? `${t.slice(0, LABEL_MAX - 1).trimEnd()}…` : t;
}

/** Toast after a successful add: "<ürün> sepete eklendi". */
export function addedMessage(label: string, t: TFn = fill): string {
  const name = shortCartLabel(label);
  return name ? t('{name} sepete eklendi', { name }) : t('Ürün sepete eklendi');
}

/** Why an add did nothing: the cart is full, otherwise the same product is already in it. */
export function notAddedMessage(itemCount: number, max: number, t: TFn = fill): string {
  return itemCount >= max
    ? t('Sepetiniz dolu (en fazla {count} ürün). Sepetten bir ürünü çıkarıp tekrar deneyin.', { count: max })
    : t('Bu ürün zaten sepetinizde.');
}

/** A second press while the first add runs is ignored. */
export function canStartAdd(running: boolean, disabled?: boolean): boolean {
  return !running && !disabled;
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})/;

function dayNumber(iso: string | undefined): number {
  const m = DAY.exec(iso ?? '');
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000 : NaN;
}

/** Where an add made outside the planner goes next (TRIP-FLOW-CONTRACT section 2, two legs). */
export function nextAfterAdd(
  plan: { hotel?: unknown; checkIn?: string; checkOut?: string; transport?: string } | null | undefined,
  transport: 'FLIGHT' | 'BUS',
  trip: { departureDay?: string; arrivalDay?: string },
): string {
  if (!plan?.hotel || plan.transport !== transport) return '/cart';
  const inbound = dayNumber(plan.checkIn) - dayNumber(trip.arrivalDay);
  // z4: an overnight bus leaves before the check-in day and arrives after it: still the outbound leg
  if (inbound === 0 || inbound === 1 || (inbound === -1 && !!trip.departureDay && dayNumber(trip.departureDay) <= dayNumber(plan.checkIn))) return '/plan/transport'; // outbound: pick the return leg next
  const back = dayNumber(trip.departureDay) - dayNumber(plan.checkOut);
  if (back === 0 || back === 1) return '/plan/car'; // return leg: on to the car
  return '/cart';
}

interface QuoteCartItem {
  vertical: string;
  label: string;
  stay?: { checkIn: string; checkOut: string };
  request: Record<string, unknown>;
}

/**
 * Hotel quote add from the quote page: the same quoteId changes nothing, the same hotel and stay with another
 * quoteId replaces the old (expired price lock) item in place, otherwise the item is appended as usual.
 */
export function upsertHotelQuote<T extends QuoteCartItem>(items: T[], item: T, hotelName: string): { items: T[]; result: 'same' | 'replaced' | 'add' } {
  const quoteId = item.request.quoteId;
  if (items.some(i => i.vertical === 'HOTEL' && i.request.quoteId === quoteId)) return { items, result: 'same' };
  const prefix = `${hotelName} - `;
  const idx = items.findIndex(i => i.vertical === 'HOTEL' && !!i.stay && !!item.stay && i.label.startsWith(prefix)
    && i.stay.checkIn === item.stay.checkIn && i.stay.checkOut === item.stay.checkOut);
  if (idx < 0) return { items, result: 'add' };
  const next = items.slice();
  next[idx] = { ...item, id: (items[idx] as unknown as { id?: string }).id } as T;
  return { items: next, result: 'replaced' };
}

export const updatedMessage = (hotelName: string, t: TFn = fill): string =>
  t('{name} sepette güncellendi', { name: hotelName.trim() || t('Otel') });
