/**
 * Pure helpers of D112 (DUFFEL-PASSENGERS-BAGS-CONTRACT.md): cabin choice, extra bags and the Duffel passenger list.
 * Copy of frontend/src/lib/flight-extras.ts, keep both in sync. No imports on purpose.
 */

import { trT, type TFn } from '@/i18n/i18n';

const t: TFn = trT;

/** Cabins of the search form; Premium Ekonomi and First only show when Duffel returns them. */
export type SearchCabin = 'ECONOMY' | 'BUSINESS';
export const SEARCH_CABINS: readonly { key: SearchCabin; label: string }[] = [
  { key: 'ECONOMY', label: t('Ekonomi') },
  { key: 'BUSINESS', label: t('Business') },
];

/** Any input to a search cabin; junk and missing mean ECONOMY. */
export function searchCabin(value: unknown): SearchCabin {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === 'BUSINESS' ? 'BUSINESS' : 'ECONOMY';
}

/** "Ekonomi", "Premium Ekonomi", "Business", "First" (as SEAT_TYPE_LABEL); unknown codes as sent. */
export function cabinText(c: string | null | undefined, t: TFn = trT): string {
  switch (c) {
    case 'ECONOMY': return t('Ekonomi');
    case 'PREMIUM_ECONOMY': return t('Premium Ekonomi');
    case 'BUSINESS': return t('Business');
    case 'FIRST': return t('First');
    default: return c ?? '';
  }
}

// ── Extra bags (contract 2) ──

export type BagKind = 'CHECKED' | 'CARRY_ON';

export interface OfferBag {
  id: string;
  passengerIndex: number;
  segmentIndexes: number[];
  kind: BagKind | string;
  maxWeightKg?: number | null;
  maxQuantity: number;
  price: number;
}

export interface OfferExtras { currency: string; bags: OfferBag[] }

/** A chosen bag, kept in the cart for display; the request carries only id and quantity. */
export interface ChosenBag { id: string; passengerIndex: number; quantity: number; price: number }

/** "₺1.250" (whole lira, tr-TR grouping). */
function shortTry(v: number, locale = 'tr-TR'): string {
  return `₺${String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, locale.startsWith('tr') ? '.' : ',')}`;
}

/** "23 kg valiz · ₺1.250"; carry-on "8 kg kabin bagajı · ₺400"; without a weight "Valiz · ₺1.250". */
export function bagOptionText(b: Pick<OfferBag, 'kind' | 'maxWeightKg' | 'price'>, t: TFn = trT, locale = 'tr-TR'): string {
  const carry = b.kind === 'CARRY_ON';
  const weight = b.maxWeightKg != null && b.maxWeightKg > 0 ? b.maxWeightKg : null;
  const head = weight != null
    ? (carry ? t('{weight} kg kabin bagajı', { weight }) : t('{weight} kg valiz', { weight }))
    : (carry ? t('Kabin bagajı') : t('Valiz'));
  return `${head} · ${shortTry(b.price, locale)}`;
}

/** Bags of one passenger, in the server's order. */
export const bagsOfPassenger = (bags: OfferBag[], passengerIndex: number): OfferBag[] => bags.filter((b) => b.passengerIndex === passengerIndex);

/** Chosen quantity of a bag option (0 when not chosen). */
export const bagQuantity = (chosen: ChosenBag[], id: string): number => chosen.find((c) => c.id === id)?.quantity ?? 0;

/** New choice after a stepper change: quantity clamped to 0..maxQuantity, 0 removes the bag. Order follows the first pick. */
export function setBagQuantity(chosen: ChosenBag[], bag: OfferBag, quantity: number): ChosenBag[] {
  const max = Math.max(0, Math.trunc(bag.maxQuantity));
  const q = Math.min(max, Math.max(0, Math.trunc(Number.isFinite(quantity) ? quantity : 0)));
  const at = chosen.findIndex((c) => c.id === bag.id);
  if (q === 0) return at < 0 ? chosen : chosen.filter((c) => c.id !== bag.id);
  const next: ChosenBag = { id: bag.id, passengerIndex: bag.passengerIndex, quantity: q, price: bag.price };
  if (at < 0) return [...chosen, next];
  return chosen.map((c, i) => (i === at ? next : c));
}

/** Sum of the chosen bags: price per piece times quantity, rounded to kuruş. */
export const bagsTotal = (chosen: ChosenBag[]): number => Math.round(chosen.reduce((t, c) => t + c.price * c.quantity, 0) * 100) / 100;

/** Order request field `bags`: [{id, quantity}] for quantities above 0. */
export function bagsRequest(chosen: ChosenBag[]): { id: string; quantity: number }[] {
  return chosen.filter((c) => c.quantity > 0).map((c) => ({ id: c.id, quantity: c.quantity }));
}

/** "Ek bagaj ₺2.500"; null without bags. */
export function bagsLineText(chosen: ChosenBag[], fmt: (v: number) => string, t: TFn = trT): string | null {
  return chosen.some((c) => c.quantity > 0) ? t('Ek bagaj {amount}', { amount: fmt(bagsTotal(chosen)) }) : null;
}

/** Keeps only choices the current extras still offer (quantity clamped); used after the extras reload. */
export function keepOfferedBags(chosen: ChosenBag[], bags: OfferBag[]): ChosenBag[] {
  let out: ChosenBag[] = [];
  for (const c of chosen) {
    const b = bags.find((x) => x.id === c.id);
    if (b) out = setBagQuantity(out, b, c.quantity);
  }
  return out;
}

// ── Duffel passengers (contract 3) ──

export type Gender = 'MALE' | 'FEMALE';

export interface DuffelTraveller {
  firstName: string;
  lastName: string;
  gender: Gender | '';
  birthDate: string;
  passportNumber: string;
  passportCountry: string;
  passportExpiry: string;
}

export const emptyTraveller = (): DuffelTraveller =>
  ({ firstName: '', lastName: '', gender: '', birthDate: '', passportNumber: '', passportCountry: '', passportExpiry: '' });

/** Travellers resized to `count`, kept entries unchanged. */
export function travellersFor(count: number, cur: DuffelTraveller[]): DuffelTraveller[] {
  return Array.from({ length: Math.max(0, count) }, (_, i) => cur[i] ?? emptyTraveller());
}

/** Title the airline gets: MR for Bay, MS for Bayan. */
export const titleOf = (g: Gender | ''): string => (g === 'MALE' ? 'MR' : g === 'FEMALE' ? 'MS' : '');

/**
 * Order request `flightPassengers` of a Duffel offer, one per adult in order. Passport fields only when the offer asks
 * for them; e-mail and phone once, on the lead passenger (index 0).
 */
export function duffelPassengersPayload(
  list: DuffelTraveller[], lead: { email: string; phone: string }, passport: boolean,
): Record<string, string>[] {
  return list.map((p, i) => {
    const out: Record<string, string> = {
      firstName: p.firstName.trim(), lastName: p.lastName.trim(), title: titleOf(p.gender), gender: p.gender, birthDate: p.birthDate,
    };
    if (passport) {
      out.passportNumber = p.passportNumber.trim();
      out.passportCountry = p.passportCountry.trim().toUpperCase();
      out.passportExpiry = p.passportExpiry;
    }
    if (i === 0) { out.email = lead.email.trim(); out.phone = lead.phone; }
    return out;
  });
}

/** "1. yolcu", "2. yolcu". */
export const passengerTitle = (index: number, t: TFn = trT): string => t('{number}. yolcu', { number: index + 1 });

/** Cart line of a group flight item: "Yolcular: Ayşe Yılmaz, Mehmet Yılmaz"; null for one passenger or no list. */
export function passengerNamesText(request: Record<string, unknown>, t: TFn = trT): string | null {
  const list = request.flightPassengers;
  if (!Array.isArray(list) || list.length < 2) return null;
  const names = list.map((p) => {
    const r = (p ?? {}) as Record<string, unknown>;
    return [r.firstName, r.lastName].filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.trim()).join(' ');
  }).filter(Boolean);
  return names.length > 0 ? t('Yolcular: {names}', { names: names.join(', ') }) : null;
}

/** Cart line of the chosen seats: "Koltuklar: 14C, 14D" (segment then passenger order); null without seats. */
export function seatNumbersText(seats: { designator: string }[] | null | undefined, t: TFn = trT): string | null {
  if (!seats || seats.length === 0) return null;
  const list = seats.map((s) => s.designator).join(', ');
  return seats.length > 1 ? t('Koltuklar: {seats}', { seats: list }) : t('Koltuk: {seats}', { seats: list });
}


/** One passenger of a Duffel order item (order response `item.flight.passengers`). */
export interface OrderPassenger {
  index: number; firstName: string; lastName: string; seats?: string[] | null;
  bags?: { kind: string; maxWeightKg?: number | null; quantity: number; price?: number | null }[] | null;
  /** D115: ADULT | CHILD | INFANT; old items lack it. */
  type?: string | null;
}

/** Order detail lines: "1. yolcu: Ayşe Yılmaz · Koltuk 2A · 1 x 23 kg valiz", "3. yolcu: Can Yılmaz · Bebek, kucakta"; [] without a list. */
export function orderPassengerLines(passengers: OrderPassenger[] | null | undefined, t: TFn = trT): string[] {
  if (!passengers || passengers.length === 0) return [];
  return [...passengers].sort((a, b) => a.index - b.index).map((p) => {
    const parts = [t('{number}. yolcu: {name}', { number: p.index + 1, name: [p.firstName, p.lastName].filter(Boolean).join(' ') })];
    if (p.type === 'CHILD') parts.push(t('Çocuk'));
    else if (p.type === 'INFANT') parts.push(t('Bebek, kucakta'));
    const seats = (p.seats ?? []).filter(Boolean);
    if (seats.length > 0) parts.push(t('Koltuk {seats}', { seats: seats.join(', ') }));
    for (const b of p.bags ?? []) {
      if (b.quantity <= 0) continue;
      const carry = b.kind === 'CARRY_ON';
      const weight = b.maxWeightKg != null && b.maxWeightKg > 0 ? b.maxWeightKg : null;
      const count = b.quantity;
      if (weight != null) parts.push(carry ? t('{count} x {weight} kg kabin bagajı', { count, weight }) : t('{count} x {weight} kg valiz', { count, weight }));
      else parts.push(carry ? t('{count} x kabin bagajı', { count }) : t('{count} x valiz', { count }));
    }
    return parts.join(' · ');
  });
}
