/**
 * Children and infants on flights (FLIGHT-CHILDREN-CONTRACT.md, D115). Pure helpers, unit tested.
 * Copy of mobile/src/features/flights/party.ts, keep both in sync. No imports on purpose.
 * DECISIONS-3112-CONTRACT 9.3: text functions take `t` last; the inline default keeps the Turkish output.
 */

type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export type PassengerType = 'ADULT' | 'CHILD' | 'INFANT';

/** A search party. An age is null while the customer has not picked it yet. */
export interface Party { adults: number; childAges: (number | null)[]; infantAges: (number | null)[] }

export const MAX_SEATED = 9;
/** PERSONA-FIXES-CONTRACT 7.6: shown when the party reaches 9 seats or a link asks for more; no value is lowered silently. */
export const MAX_PASSENGERS_TEXT = 'Tek seferde en fazla 9 yolcu için bilet alınabilir.';
/** True when a count from a link or a field is more than 9 seated passengers (the search keeps 9 and says so). */
export function overPassengerLimit(raw: unknown): boolean {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\s*\d+\s*$/.test(raw) ? Number(raw) : NaN;
  return Number.isFinite(n) && n > MAX_SEATED;
}
export const MAX_CHILDREN = 8;
export const ADULT_MIN_AGE = 12;
export const CHILD_MIN_AGE = 2;
export const CHILD_MAX_AGE = 17;
export const INFANT_MAX_AGE = 1;

export const CHILD_AGE_OPTIONS: number[] = Array.from({ length: CHILD_MAX_AGE - CHILD_MIN_AGE + 1 }, (_, i) => CHILD_MIN_AGE + i);
export const INFANT_AGE_OPTIONS: number[] = [0, 1];

export const ADULT_STEPPER_LABEL = 'Yetişkin (18 yaş ve üzeri)';
export const CHILD_STEPPER_LABEL = 'Çocuk (2-17 yaş)';
export const INFANT_STEPPER_LABEL = 'Bebek (0-1 yaş, kucakta)';
export const LAP_ADULT_LABEL = 'Kucağında seyahat edeceği yetişkin';

export const INVALID_PASSENGERS_TEXT = 'Yolcu sayısı veya yaşları geçersiz.';
export const PASSENGER_AGE_MISMATCH_TEXT = 'Yolcunun yaşı seçtiğiniz yolcu türüne uymuyor.';
export const SEAT_NOT_FOR_INFANT_TEXT = 'Kucaktaki bebek için koltuk seçilmez.';

/** Turkish texts of the D115 error codes. */
export const PARTY_ERROR_MESSAGES: Record<string, string> = {
  INVALID_PASSENGERS: INVALID_PASSENGERS_TEXT,
  PASSENGER_AGE_MISMATCH: PASSENGER_AGE_MISMATCH_TEXT,
  SEAT_NOT_FOR_INFANT: SEAT_NOT_FOR_INFANT_TEXT,
};

export const adultParty = (adults: number): Party => ({ adults, childAges: [], infantAges: [] });

const whole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);

/** Contract 1: 1..9 adults, 0..8 children aged 2..17 (D119), infants aged 0..1 at most one per adult, adults + children <= 9. */
export function partyValid(p: Party): boolean {
  if (!whole(p.adults) || p.adults < 1 || p.adults > MAX_SEATED) return false;
  if (p.childAges.length > MAX_CHILDREN || p.adults + p.childAges.length > MAX_SEATED) return false;
  if (p.infantAges.length > p.adults) return false;
  if (!p.childAges.every((a) => whole(a) && a >= CHILD_MIN_AGE && a <= CHILD_MAX_AGE)) return false;
  return p.infantAges.every((a) => whole(a) && a >= 0 && a <= INFANT_MAX_AGE);
}

export const partyError = (p: Party, t: TFn = trT): string | null => (partyValid(p) ? null : t(INVALID_PASSENGERS_TEXT));

/** Stepper bounds: min 1 adult and never fewer adults than infants; adults + children <= 9; infants <= adults. */
export function partyLimits(p: Party): { adults: [number, number]; children: [number, number]; infants: [number, number] } {
  const c = p.childAges.length;
  return {
    adults: [Math.max(1, p.infantAges.length), MAX_SEATED - c],
    children: [0, Math.min(MAX_CHILDREN, MAX_SEATED - p.adults)],
    infants: [0, p.adults],
  };
}

const resize = (list: (number | null)[], n: number): (number | null)[] => Array.from({ length: Math.max(0, n) }, (_, i) => (i < list.length ? list[i] : null));
const clamp = (n: number, [lo, hi]: [number, number]): number => Math.min(hi, Math.max(lo, Math.trunc(n)));

/** New party with a changed count, kept within the stepper bounds; new children and infants have no age yet. */
export function setPartyCount(p: Party, kind: PassengerType, n: number): Party {
  const lim = partyLimits(p);
  if (kind === 'ADULT') return { ...p, adults: clamp(n, lim.adults) };
  if (kind === 'CHILD') return { ...p, childAges: resize(p.childAges, clamp(n, lim.children)) };
  return { ...p, infantAges: resize(p.infantAges, clamp(n, lim.infants)) };
}

export function setPartyAge(p: Party, kind: 'CHILD' | 'INFANT', index: number, age: number): Party {
  const key = kind === 'CHILD' ? 'childAges' : 'infantAges';
  return { ...p, [key]: p[key].map((a, i) => (i === index ? age : a)) };
}

export const seatedCount = (p: Pick<Party, 'adults' | 'childAges'>): number => p.adults + p.childAges.length;
export const isMixedParty = (p: Party): boolean => p.childAges.length + p.infantAges.length > 0;

/** "2 yetişkin, 1 çocuk, 1 bebek"; zero counts are left out. */
export function partyText(p: { adults: number; children: number; infants: number } | Party, t: TFn = trT): string {
  const c = 'childAges' in p ? p.childAges.length : p.children;
  const i = 'infantAges' in p ? p.infantAges.length : p.infants;
  return [t('{count} yetişkin', { count: p.adults }), c > 0 ? t('{count} çocuk', { count: c }) : null, i > 0 ? t('{count} bebek', { count: i }) : null].filter(Boolean).join(', ');
}

/** Results line under the group total of a mixed party: "2 yetişkin, 1 çocuk, 1 bebek için". */
export const partyForText = (p: Party, t: TFn = trT): string => t('{party} için', { party: partyText(p, t) });

/** Passenger types in the order the API wants them: adults, children, infants. */
export function passengerTypes(p: { adults: number; children: number; infants: number } | Party): PassengerType[] {
  const c = 'childAges' in p ? p.childAges.length : p.children;
  const i = 'infantAges' in p ? p.infantAges.length : p.infants;
  return [...Array<PassengerType>(Math.max(0, p.adults)).fill('ADULT'), ...Array<PassengerType>(c).fill('CHILD'), ...Array<PassengerType>(i).fill('INFANT')];
}

/** Query fields of a search: `adults` always, `childAges` and `infantAges` ("8,4") only when there are any. */
export function partyQuery(p: Party): Record<string, string> {
  const out: Record<string, string> = { adults: String(p.adults) };
  if (p.childAges.length > 0) out.childAges = p.childAges.join(',');
  if (p.infantAges.length > 0) out.infantAges = p.infantAges.join(',');
  return out;
}

/** Ages of a route or URL param ("8,4"); junk entries are dropped, at most 9. */
export function parseAges(value: unknown): number[] {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== 'string' || raw.trim() === '') return [];
  return raw.split(',').map((x) => x.trim()).filter((x) => /^\d{1,2}$/.test(x)).map(Number).slice(0, MAX_SEATED);
}

/** Party of route params; an invalid mix falls back to the adults alone. */
export function partyFromParams(adults: number, childAges: unknown, infantAges: unknown): Party {
  const p: Party = { adults, childAges: parseAges(childAges), infantAges: parseAges(infantAges) };
  return partyValid(p) ? p : adultParty(adults);
}

/** Whole years on `day` (yyyy-mm-dd) for a birth date (yyyy-mm-dd), NaN for bad input. */
export function yearsOn(birth: string, day: string): number {
  const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth), d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!b || !d) return NaN;
  let age = Number(d[1]) - Number(b[1]);
  if (Number(d[2]) < Number(b[2]) || (Number(d[2]) === Number(b[2]) && Number(d[3]) < Number(b[3]))) age -= 1;
  return age;
}

/** Type of a birth date on the travel day (D119): under 2 infant, 2..17 child, 18+ adult; null for bad or future dates. */
export function ageToType(birth: string, day: string): PassengerType | null {
  const age = yearsOn(birth, day);
  if (!Number.isFinite(age) || age < 0 || age > 120) return null;
  if (age <= INFANT_MAX_AGE) return 'INFANT';
  return age <= CHILD_MAX_AGE ? 'CHILD' : 'ADULT';
}

/** Whether an age fits a passenger type (D119): infant under 2, child 2..17, adult 12+ (12-17 fit both child and adult). */
export function ageFitsType(age: number, type: PassengerType): boolean {
  if (!Number.isInteger(age) || age < 0) return false;
  if (type === 'INFANT') return age <= INFANT_MAX_AGE;
  if (type === 'CHILD') return age >= CHILD_MIN_AGE && age <= CHILD_MAX_AGE;
  return age >= ADULT_MIN_AGE;
}

/** PERSONA-FIXES-CONTRACT 7.5: "3. yolcu: doğum tarihi aramada yazdığınız yaşla (9) uyuşmuyor." */
export const searchAgeMismatchText = (index: number, age: number, t: TFn = trT): string =>
  t('{number}. yolcu: doğum tarihi aramada yazdığınız yaşla ({age}) uyuşmuyor.', { number: index + 1, age });

/**
 * Error of a typed passenger's birth date on the travel day, or null. With `search` (the passenger's index and the age
 * typed in the search, 7.5) a birth date that gives another age on the travel day names the passenger and the age.
 */
export function typedBirthDateError(type: PassengerType, birth: string, day: string, search?: { index: number; age: number | null } | null, t: TFn = trT): string | null {
  if (!birth) return t('Doğum tarihini girin.');
  const kind = ageToType(birth, day);
  if (kind === null) return t('Doğum tarihi geçersiz.');
  if (search && search.age != null && type !== 'ADULT' && yearsOn(birth, day) !== search.age) return searchAgeMismatchText(search.index, search.age, t);
  return ageFitsType(yearsOn(birth, day), type) ? null : t(PASSENGER_AGE_MISMATCH_TEXT);
}

/** Age typed in the search per passenger in passengerTypes order: null for adults, the child and infant ages. */
export function partyAges(p: Party): (number | null)[] {
  return [...Array<number | null>(Math.max(0, p.adults)).fill(null), ...p.childAges, ...p.infantAges];
}

/** Prefixes an error with the passenger ("3. yolcu: ") unless it already names them. */
export function withPassenger(who: string, index: number, err: string, t: TFn = trT): string {
  if (!who || err.startsWith(t('{number}. yolcu: {rule}', { number: index + 1, rule: '' }).trimEnd())) return err;
  return t('{number}. yolcu: {rule}', { number: index + 1, rule: err });
}

/**
 * Adult index of every infant (contract 2): a valid, untaken choice is kept, else the first adult without an infant.
 * `chosen[k]` is the choice of the k-th infant (null = none yet). Returns one adult index per infant.
 */
export function defaultInfantOf(types: PassengerType[], chosen: (number | null)[]): number[] {
  const adults = types.map((t, i) => (t === 'ADULT' ? i : -1)).filter((i) => i >= 0);
  const infants = types.filter((t) => t === 'INFANT').length;
  const taken = new Set<number>();
  const out: (number | null)[] = Array.from({ length: infants }, (_, k) => {
    const c = chosen[k];
    if (c != null && adults.includes(c) && !taken.has(c)) { taken.add(c); return c; }
    return null;
  });
  return out.map((c) => {
    if (c !== null) return c;
    const free = adults.find((a) => !taken.has(a)) ?? adults[0] ?? 0;
    taken.add(free);
    return free;
  });
}

/** Adults the k-th infant may sit with: those without an infant, plus its own adult. */
export function lapAdultChoices(types: PassengerType[], infantOf: number[], k: number): number[] {
  const others = new Set(infantOf.filter((_, j) => j !== k));
  return types.map((t, i) => (t === 'ADULT' && !others.has(i) ? i : -1)).filter((i) => i >= 0);
}

export const TYPE_LABEL: Record<PassengerType, string> = { ADULT: 'Yetişkin', CHILD: 'Çocuk', INFANT: 'Bebek' };

/** Age note of a card title (7.5): "9 yaş", an infant under one "1 yaşından küçük". */
const ageNote = (age: number, t: TFn): string => (age < 1 ? t('1 yaşından küçük') : t('{count} yaş', { count: age }));

/** Card title: "1. yolcu · Yetişkin", "3. yolcu · Çocuk (9 yaş)" with the age of the search (PERSONA-FIXES-CONTRACT 7.5). */
export const typedPassengerTitle = (index: number, type: PassengerType, age?: number | null, t: TFn = trT): string =>
  type !== 'ADULT' && age != null
    ? t('{number}. yolcu · {type} ({age})', { number: index + 1, type: t(TYPE_LABEL[type]), age: ageNote(age, t) })
    : t('{number}. yolcu · {type}', { number: index + 1, type: t(TYPE_LABEL[type]) });

/** Order detail type note: "Çocuk", "Bebek, kucakta"; null for adults and old items without a type. */
export function orderTypeText(type: string | null | undefined, t: TFn = trT): string | null {
  if (type === 'CHILD') return t('Çocuk');
  if (type === 'INFANT') return t('Bebek, kucakta');
  return null;
}

/** Passengers that get a seat (adults and children); with the API order these are the first `seatedCount` indices. */
export const seatedIndices = (types: PassengerType[]): number[] => types.map((t, i) => (t === 'INFANT' ? -1 : i)).filter((i) => i >= 0);

/**
 * Order request passengers with `type` and, on infants, `infantOf` (the adult's index), in the order adults, children,
 * infants. `list[i]` belongs to `types[i]` and `infantOf` holds indices into `list`; they are mapped to the new order.
 */
export function typedPassengersPayload<T extends Record<string, unknown>>(list: T[], types: PassengerType[], infantOf: number[]): (T & { type: PassengerType; infantOf?: number })[] {
  const rank: Record<PassengerType, number> = { ADULT: 0, CHILD: 1, INFANT: 2 };
  const order = list.map((_, i) => i).sort((a, b) => rank[types[a] ?? 'ADULT'] - rank[types[b] ?? 'ADULT'] || a - b);
  let k = 0;
  return order.map((i) => {
    const type = types[i] ?? 'ADULT';
    const out: T & { type: PassengerType; infantOf?: number } = { ...list[i], type };
    if (type === 'INFANT') out.infantOf = Math.max(0, order.indexOf(infantOf[k++] ?? 0));
    return out;
  });
}
