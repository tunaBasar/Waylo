/** Car times that follow the trip's flights/buses (planner car step). Pure, unit tested. */

import { trT, type TFn } from '@/i18n/i18n';

const t: TFn = trT;
import type { Branch, CartItem } from '@/api';
import { fold } from '@/features/places/fold';

type When = NonNullable<CartItem['when']>;
const pad = (n: number) => String(n).padStart(2, '0');

/** "yyyy-MM-ddTHH:mm" (local) → Date, null when malformed. */
export function parseLocal(s: string | null | undefined): Date | null {
  const m = s ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s) : null;
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null;
}
const STEP = 30 * 60_000;
const roundUp = (d: Date) => new Date(Math.ceil(d.getTime() / STEP) * STEP);
const roundDown = (d: Date) => new Date(Math.floor(d.getTime() / STEP) * STEP);

export const PICKUP_AFTER_ARRIVAL_MIN = 45;
/** Return the car this long before the return departure: 2 h at the airport, 1 h at the bus station. */
export const returnBefore = (v: CartItem['vertical']): number => (v === 'BUS' ? 60 : 120);

export interface TripCarTimes { pickupAt: Date; returnAt: Date; mode: 'FLIGHT' | 'BUS'; arrivalPlace: string }

/**
 * Outbound = the earliest flight/bus of the stay window that has times, return = the latest one departing after it.
 * Pickup = outbound arrival + 45 min (rounded up to 30 min), return = return departure - 2 h / 1 h (rounded down).
 * Null without both legs or when the result is not a valid rental.
 */
export function tripCarTimes(items: CartItem[], stay: { checkIn: string; checkOut: string }): TripCarTimes | null {
  const legs = items
    .filter((i): i is CartItem & { when: When } => (i.vertical === 'FLIGHT' || i.vertical === 'BUS') && !!i.when && !!parseLocal(i.when.departAt))
    .filter((i) => i.when.departAt.slice(0, 10) >= addDaysIso(stay.checkIn, -1) && i.when.departAt.slice(0, 10) <= addDaysIso(stay.checkOut, 1))
    .sort((a, b) => a.when.departAt.localeCompare(b.when.departAt));
  if (legs.length < 2) return null;
  const out = legs[0];
  const back = legs[legs.length - 1];
  const arrive = parseLocal(out.when.arriveAt) ?? parseLocal(out.when.departAt);
  const depart = parseLocal(back.when.departAt);
  if (!arrive || !depart) return null;
  const pickupAt = roundUp(new Date(arrive.getTime() + PICKUP_AFTER_ARRIVAL_MIN * 60_000));
  const returnAt = roundDown(new Date(depart.getTime() - returnBefore(back.vertical) * 60_000));
  if (returnAt.getTime() <= pickupAt.getTime()) return null;
  return { pickupAt, returnAt, mode: out.vertical === 'BUS' ? 'BUS' : 'FLIGHT', arrivalPlace: out.when.to };
}

function addDaysIso(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const x = new Date(y, m - 1, d + n);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}

/** True when the cart has a flight/bus without times (added before D100): the car step then shows that its times are defaults. */
export const hasUntimedLeg = (items: CartItem[]): boolean =>
  items.some((i) => (i.vertical === 'FLIGHT' || i.vertical === 'BUS') && !parseLocal(i.when?.departAt));

export const DEFAULT_TIMES_NOTE = t('Saatler varsayılan değerlerdir, uçuş veya otobüs saatinize göre değiştirebilirsiniz.');

/** "16.12 08:45" */
const short = (d: Date) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** "Uçuşlarınıza göre ayarlandı: alış 16.12 08:45, teslim 18.12 07:50" */
export const tripTimesNote = (tm: { pickupAt: Date; returnAt: Date; mode: 'FLIGHT' | 'BUS' }, t: TFn = trT): string => {
  const values = { pickup: short(tm.pickupAt), return: short(tm.returnAt) };
  return tm.mode === 'BUS' ? t('Otobüs seferlerinize göre ayarlandı: alış {pickup}, teslim {return}', values) : t('Uçuşlarınıza göre ayarlandı: alış {pickup}, teslim {return}', values);
};

/** Branch at the arrival point: an airport branch (name says Havalimanı/Havaalanı or the IATA code) or a bus-station branch. */
export function arrivalBranch(branches: Branch[], mode: 'FLIGHT' | 'BUS', place: string): Branch | null {
  const keys = mode === 'FLIGHT' ? ['havalimani', 'havaalani', 'airport'] : ['otogar', 'terminal'];
  const code = fold(place);
  return branches.find((b) => { const n = fold(b.name); return keys.some((k) => n.includes(k)) || (mode === 'FLIGHT' && code.length === 3 && n.split(/\W+/).includes(code)); }) ?? null;
}

/** Branches with the arrival branch first. */
export const arrivalFirst = (branches: Branch[], first: Branch | null): Branch[] =>
  first ? [first, ...branches.filter((b) => b.id !== first.id)] : branches;
