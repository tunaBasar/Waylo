/**
 * Texts and rules of the "Sepete ekle" action outside the planner (TRIP-FLOW-CONTRACT section 3).
 * Pure and import-free so node tests can load it.
 */

const LABEL_MAX = 60;

/** The product name inside the toast: long labels (route, dates, seats) are cut with an ellipsis. */
export function shortCartLabel(label: string): string {
  const t = (label ?? '').trim().replace(/\s+/g, ' ');
  return t.length > LABEL_MAX ? `${t.slice(0, LABEL_MAX - 1).trimEnd()}…` : t;
}

/** Toast after a successful add: "<ürün> sepete eklendi". */
export function addedMessage(label: string): string {
  const name = shortCartLabel(label);
  return name ? `${name} sepete eklendi` : 'Ürün sepete eklendi';
}

/** Why an add did nothing: the cart is full, otherwise the same product is already in it. */
export function notAddedMessage(itemCount: number, max: number): string {
  return itemCount >= max
    ? `Sepetiniz dolu (en fazla ${max} ürün). Sepetten bir ürünü çıkarıp tekrar deneyin.`
    : 'Bu ürün zaten sepetinizde.';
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
  if (inbound === 0 || inbound === 1) return '/plan/transport'; // outbound: pick the return leg next
  const back = dayNumber(trip.departureDay) - dayNumber(plan.checkOut);
  if (back === 0 || back === 1) return '/plan/car'; // return leg: on to the car
  return '/cart';
}
