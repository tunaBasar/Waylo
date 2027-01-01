/** Trip-first flow helpers (TRIP-FLOW-CONTRACT.md sections 1-3). Pure, unit tested, no I/O. */

import { quotePartyAges } from '@/features/plan/planParty';
import { trT, type TFn } from '@/i18n/i18n';

const t: TFn = trT;
import type { CartItem, Quote } from '@/api';
import type { PlanHotel } from '@/features/plan/PlanContext';
import { hotelInCart } from '@/features/plan/plan';
import { stayDetail } from '@/features/cart/display';

export type PlanStepKey = 'HOTEL' | 'TRANSPORT' | 'CAR' | 'CART';
export const PLAN_STEPS: { key: PlanStepKey; label: string }[] = [
  { key: 'HOTEL', label: t('Otel') },
  { key: 'TRANSPORT', label: t('Ulaşım') },
  { key: 'CAR', label: t('Araç') },
  { key: 'CART', label: t('Sepet') },
];
export type StepState = 'done' | 'current' | 'todo';

/** Steps before the current one are done, the current one is current, the rest are still to come. */
export function stepStates(current: PlanStepKey): { key: PlanStepKey; label: string; state: StepState }[] {
  const at = PLAN_STEPS.findIndex((s) => s.key === current);
  return PLAN_STEPS.map((s, i) => ({ ...s, state: i < at ? 'done' : i === at ? 'current' : 'todo' }));
}

/** Screen reader text: "Adım 2 / 4: Ulaşım. Tamamlanan: Otel." */
export function stepsA11yText(current: PlanStepKey, t: TFn = trT): string {
  const all = stepStates(current);
  const i = all.findIndex((s) => s.state === 'current');
  const done = all.filter((s) => s.state === 'done').map((s) => t(s.label));
  const base = { number: i + 1, total: all.length, label: t(all[i].label) };
  return done.length ? t('Adım {number} / {total}: {label}. Tamamlanan: {done}.', { ...base, done: done.join(', ') }) : t('Adım {number} / {total}: {label}.', base);
}

/** Cart item of a hotel offer: "Otel adı · Oda", Turkish stay line, the stay for planner matching. */
export function hotelCartItem(q: Pick<Quote, 'quoteId' | 'roomTypeName' | 'checkIn' | 'checkOut' | 'totalAmount' | 'currency'> & Partial<Pick<Quote, 'cancellationPolicy' | 'freeCancellationDaysBefore' | 'adults' | 'childrenAges'>>, hotelName: string): Omit<CartItem, 'id'> {
  return {
    vertical: 'HOTEL', label: `${hotelName} · ${q.roomTypeName}`, detail: stayDetail(q.checkIn, q.checkOut), stay: { checkIn: q.checkIn, checkOut: q.checkOut },
    ...(q.cancellationPolicy ? { hotelPolicy: { policy: q.cancellationPolicy, daysBefore: q.freeCancellationDaysBefore ?? null } } : {}),
    amount: q.totalAmount, currency: q.currency, request: { quoteId: q.quoteId },
    // i1-3: guests, for the price per person in the cart
    ...(q.adults ? { people: q.adults + (q.childrenAges?.length ?? 0) } : {}),
  };
}

/** The same offer (quote id) or the same stay is already in the cart. */
export const quoteInCart = (items: CartItem[], q: Pick<Quote, 'quoteId' | 'checkIn' | 'checkOut'>): boolean =>
  items.some((i) => i.vertical === 'HOTEL' && i.request.quoteId === q.quoteId) || hotelInCart(items, q);

/**
 * "Ulaşımı seçin": adds the hotel unless it is already there. The same offer (quote id) changes nothing; the same
 * stay dates with a NEW offer replace the old hotel item in place (one stay per trip; an old offer expires and fails
 * checkout).
 * ok=false only when the cart refused a new item (cart full), so the caller shows the reason and stays on the screen.
 */
export function addHotelOnce(
  items: CartItem[], q: Quote, hotelName: string, add: (item: Omit<CartItem, 'id'>) => boolean,
  replace?: (id: string, item: Omit<CartItem, 'id'>) => void,
): { ok: boolean; added: boolean; replaced?: boolean; removedHotel?: string } {
  if (items.some((i) => i.vertical === 'HOTEL' && i.request.quoteId === q.quoteId)) return { ok: true, added: false };
  // One stay per trip: a hotel item with the same dates is swapped in place for the new offer (same or other hotel).
  const same = items.find((i) => i.vertical === 'HOTEL' && ((i.stay?.checkIn === q.checkIn && i.stay?.checkOut === q.checkOut) || i.label.endsWith(`${q.checkIn} - ${q.checkOut}`)));
  if (same && replace) {
    replace(same.id, hotelCartItem(q, hotelName));
    const oldHotel = same.label.split(' · ')[0];
    return oldHotel && oldHotel !== hotelName ? { ok: true, added: false, replaced: true, removedHotel: oldHotel } : { ok: true, added: false, replaced: true };
  }
  if (quoteInCart(items, q)) return { ok: true, added: false };
  const ok = add(hotelCartItem(q, hotelName));
  return { ok, added: ok };
}

export const updatedToast = (product: string, t: TFn = trT): string => t('{product} sepette güncellendi', { product });
export const swappedToast = (added: string, removed: string, t: TFn = trT): string => t('{added} sepete eklendi, {removed} çıkarıldı', { added, removed });

/** Plan state written from an offer (section 1): hotel, stay, adults and (persona y9) the children with their ages. */
export const stayFromQuote = (q: Pick<Quote, 'checkIn' | 'checkOut' | 'adults'> & { rooms?: number; childrenAges?: number[] | null }, hotel: PlanHotel) =>
  ({ hotel, checkIn: q.checkIn, checkOut: q.checkOut, adults: q.adults >= 1 ? q.adults : undefined, ...(q.rooms && q.rooms > 1 ? { rooms: q.rooms } : {}),
    ...(q.childrenAges ? quotePartyAges(q.childrenAges) : {}) });

export const addedToast = (product: string, t: TFn = trT): string => t('{product} sepete eklendi', { product });
export const ADD_FAILED_TEXT = t('Bu ürün zaten sepetinizde veya sepetiniz dolu.');
export const HOTEL_CART_FULL_TEXT = t('Otel sepete eklenemedi: sepetiniz dolu.');

/**
 * After a flight or bus was added (two-leg flow): outside a plan the cart opens; in a plan the outbound leg goes
 * back to the transport step with the return choice open, the return leg moves on to the car step.
 */
export function afterTransportAdd(inPlan: boolean, leg: 'OUT' | 'RETURN' | undefined): { route: '/cart' | '/plan/transport' | '/plan/car'; nextLeg: 'RETURN' | null } {
  if (!inPlan) return { route: '/cart', nextLeg: null };
  return leg === 'RETURN' ? { route: '/plan/car', nextLeg: null } : { route: '/plan/transport', nextLeg: 'RETURN' };
}
export const RETURN_TITLE = t('Dönüş seferinizi seçin');
export const RETURN_LATER_TEXT = t('Dönüşü sonra seçerim');

/** Sticky bar action of the planner hotel page: before offers load it picks the dates, after it jumps to the rooms. */
export const stayBarAction = (offersShown: boolean, t: TFn = trT): string => (offersShown ? t('Odaları göster') : t('Bu tarihleri seçin'));

/** "Ankara - İzmir · 16.12.2026 09:00 - 15:30 · koltuk 3" of the latest bus item on this route, null when none. */
export function busLegInCart(items: CartItem[], from: string, to: string): string | null {
  const route = `${from} - ${to}`;
  // 8.6: the planner's place and the ticket's city may differ in case ("ANKARA" / "Ankara"); the outbound still counts.
  const same = (a: string | undefined, b: string) => !!a && a.trim().toLocaleLowerCase('tr') === b.trim().toLocaleLowerCase('tr');
  const hit = [...items].reverse().find((i) => i.vertical === 'BUS'
    && (i.label.endsWith(route) || (same(i.when?.from, from) && same(i.when?.to, to))));
  return hit ? (hit.detail ? `${route} · ${hit.detail}` : route) : null;
}

/** Collapsed outbound row once the outbound is in the cart and the return is being chosen: "Gidiş: WD123 06:30 Ekonomi". */
export function outboundSummary(inCartText: string | null | undefined, returning: boolean, t: TFn = trT): string | null {
  if (!returning || !inCartText) return null;
  return t('Gidiş: {summary}', { summary: inCartText.replace(/^(Sepette|In the cart):\s*/, '') });
}
