/**
 * Saved travellers "Yolcularım" (SAVED-TRAVELLERS-CONTRACT.md). Pure helpers shared by /profile/travellers, the
 * "Kayıtlı yolcular" chip row and the passenger cards (bus now, flight cards later). Same code as the app
 * (mobile/src/features/travellers/helpers.ts). No imports: the node:test file transpiles this module on its own.
 * Identity numbers are personal data: component state and memory only, never persisted or logged; the UI masks them.
 */

type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);
// Customer texts are Turkish source keys: constants are translated where shown, functions take `t` last.
const t: TFn = trT;

export type TravellerGender = 'MALE' | 'FEMALE';
export type TravellerIdentityType = 'TCKN' | 'PASSPORT';
export type PassengerType = 'ADULT' | 'CHILD' | 'INFANT';

/** One saved traveller as crm-service returns it (the owner gets the full identity number). */
export interface Traveller {
  id: string;
  firstName: string;
  lastName: string;
  gender: TravellerGender | null;
  birthDate: string | null;
  nationality: string;
  identityType: TravellerIdentityType | null;
  identityNumber: string | null;
  maskedIdentity: string | null;
  passportCountry: string | null;
  passportExpiry: string | null;
  lastUsedAt: string | null;
  createdAt?: string;
  updatedAt?: string;
}

/** Create / update body. */
export interface TravellerInput {
  firstName: string;
  lastName: string;
  gender?: TravellerGender | null;
  birthDate?: string | null;
  nationality?: string | null;
  identityType?: TravellerIdentityType | null;
  identityNumber?: string | null;
  passportCountry?: string | null;
  passportExpiry?: string | null;
}

/**
 * The fields a passenger card may have. A card is any object with some of these keys; a chip fills only the keys the
 * card has (bus: names and identity; flight INTERNAL: plus birth date; Duffel: passport fields).
 */
export interface CardFields {
  firstName?: string;
  lastName?: string;
  gender?: string;
  birthDate?: string;
  identityType?: string;
  identityNumber?: string;
  nationality?: string;
  passportNumber?: string;
  passportCountry?: string;
  passportExpiry?: string;
}

export const CARD_KEYS: (keyof CardFields)[] = [
  'firstName', 'lastName', 'gender', 'birthDate', 'identityType', 'identityNumber', 'nationality', 'passportNumber', 'passportCountry', 'passportExpiry',
];

export const TRAVELLERS_TITLE = t('Yolcularım');
export const CHIPS_TITLE = t('Kayıtlı yolcular');
export const ADD_TRAVELLER_TEXT = t('Yolcu ekle');
export const SAVE_TRAVELLER_TEXT = t('Yolcularıma kaydet');
export const UPDATE_TRAVELLER_TEXT = t('Kayıtlı yolcuyu güncelle');
export const DELETE_CONFIRM_TEXT = t('Yolcu silinsin mi?');
export const SAVE_FAILED_TEXT = t('Yolcu kaydedilemedi.');
export const LIMIT_TEXT = t('En fazla 20 yolcu kaydedebilirsiniz.');
export const EXISTS_TEXT = t('Bu yolcu zaten kayıtlı.');
export const EMPTY_TEXT = t('Kayıtlı yolcunuz yok. Sık seyahat ettiğiniz kişileri ekleyin, yolcu bilgilerini tek dokunuşla doldurun.');
export const MAX_TRAVELLERS = 20;

export const TYPE_LABEL: Record<PassengerType, string> = { ADULT: t('Yetişkin'), CHILD: t('Çocuk'), INFANT: t('Bebek') };

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parts(iso: string | null | undefined): [number, number, number] | null {
  const m = ISO_DATE.exec((iso ?? '').slice(0, 10));
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return [y, mo, d];
}

/** Full years between the birth date and the given day (both ISO yyyy-mm-dd), or null when either is missing or invalid. */
export function ageOn(birthDate: string | null | undefined, onDate: string): number | null {
  const b = parts(birthDate), o = parts(onDate);
  if (!b || !o) return null;
  let age = o[0] - b[0];
  if (o[1] < b[1] || (o[1] === b[1] && o[2] < b[2])) age -= 1;
  return age < 0 ? null : age;
}

/** Passenger type of an age (FLIGHT-CHILDREN-CONTRACT: infant under 2, child 2-17, adult 18+; D119). */
export function typeOfAge(age: number): PassengerType {
  if (age < 2) return 'INFANT';
  if (age < 18) return 'CHILD';
  return 'ADULT';
}

/**
 * Whether a traveller may be offered on a card of this type on the travel date. Adult (and bus) cards offer everyone;
 * child and infant cards only travellers whose age on the travel date fits (unknown birth date: not offered).
 */
export function fitsType(t: Pick<Traveller, 'birthDate'>, type: PassengerType, travelDate: string): boolean {
  if (type === 'ADULT') return true;
  const age = ageOn(t.birthDate, travelDate);
  return age !== null && typeOfAge(age) === type;
}

/** List line: "Yetişkin · 34 yaş" from the birth date today; null without a birth date. */
export function ageLine(tv: Pick<Traveller, 'birthDate'>, today: string, t: TFn = trT): string | null {
  const age = ageOn(tv.birthDate, today);
  return age === null ? null : t('{type} · {count} yaş', { type: t(TYPE_LABEL[typeOfAge(age)]), count: age });
}

/** Customer-facing mask, same as the backends: TCKN "*******1234", passport "****5678". */
export function maskIdentity(type: string | null | undefined, number: string | null | undefined): string | null {
  if (!number) return null;
  const last = number.length <= 4 ? number : number.slice(-4);
  return (type === 'PASSPORT' ? '****' : '*******') + last;
}

/** Folds case, spaces and Turkish dotted / dotless i so "İPEK" and "ipek" match. */
function fold(s: string | null | undefined): string {
  return (s ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr-TR');
}

/** Same first name, last name and birth date: the backend's TRAVELLER_EXISTS key. */
export function duplicateKey(p: { firstName?: string | null; lastName?: string | null; birthDate?: string | null }): string {
  return `${fold(p.firstName)}|${fold(p.lastName)}|${(p.birthDate ?? '').slice(0, 10)}`;
}

export const fullName = (t: { firstName: string; lastName: string }) => `${t.firstName.trim()} ${t.lastName.trim()}`.trim();

/** Sort like the backend: last use (most recent first, never used last), then last and first name. */
export function sortTravellers(list: Traveller[]): Traveller[] {
  return [...list].sort((a, b) => {
    if (a.lastUsedAt !== b.lastUsedAt) {
      if (!a.lastUsedAt) return 1;
      if (!b.lastUsedAt) return -1;
      return a.lastUsedAt < b.lastUsedAt ? 1 : -1;
    }
    return a.lastName.localeCompare(b.lastName, 'tr') || a.firstName.localeCompare(b.firstName, 'tr');
  });
}

/** Every card field a traveller can give (nothing for the keys it does not know). */
export function travellerToCardFields(t: Traveller): CardFields {
  const passport = t.identityType === 'PASSPORT';
  const out: CardFields = { firstName: t.firstName, lastName: t.lastName };
  if (t.gender) out.gender = t.gender;
  if (t.birthDate) out.birthDate = t.birthDate.slice(0, 10);
  if (t.identityType && t.identityNumber) {
    out.identityType = t.identityType;
    out.identityNumber = t.identityNumber;
    out.nationality = passport ? (t.nationality || '') : '';
  }
  if (passport && t.identityNumber) {
    out.passportNumber = t.identityNumber;
    if (t.passportCountry) out.passportCountry = t.passportCountry;
    if (t.passportExpiry) out.passportExpiry = t.passportExpiry.slice(0, 10);
  }
  return out;
}

/**
 * The patch a chip applies to a card: every field the card has (its own keys) that the traveller knows, minus `skip`
 * (e.g. the bus seat gender, which is locked to the seat).
 */
export function fillCard<C extends object>(card: C, t: Traveller, skip: (keyof CardFields)[] = []): Partial<C> {
  const fields = travellerToCardFields(t);
  const patch: Record<string, unknown> = {};
  for (const k of CARD_KEYS) {
    if (skip.includes(k) || !(k in card)) continue;
    const v = fields[k];
    if (v !== undefined) patch[k] = v;
  }
  return patch as Partial<C>;
}

const norm = (v: unknown) => (typeof v === 'string' ? v.trim() : v ?? '');

/** True when the card no longer shows what the chip filled in (the customer changed a field afterwards). */
export function cardChanged<C extends object>(card: C, t: Traveller, skip: (keyof CardFields)[] = []): boolean {
  const patch = fillCard(card, t, skip) as Record<string, unknown>;
  const c = card as Record<string, unknown>;
  return Object.keys(patch).some((k) => norm(c[k]) !== norm(patch[k]));
}

/**
 * Create / update body from a card. `base` (the saved traveller) keeps what the card does not show (a bus card has
 * no birth date). A passport without the issuing country and expiry is not a complete saved passport: the identity
 * is then left out (or kept from `base`) rather than rejected.
 */
export function cardToTravellerInput(card: CardFields, base?: Traveller | null): TravellerInput {
  const s = (v: string | undefined) => (v ?? '').trim();
  const out: TravellerInput = {
    firstName: s(card.firstName) || base?.firstName || '',
    lastName: s(card.lastName) || base?.lastName || '',
    gender: card.gender === 'MALE' || card.gender === 'FEMALE' ? card.gender : base?.gender ?? null,
    birthDate: s(card.birthDate) || base?.birthDate || null,
    nationality: base?.nationality ?? 'TR',
    identityType: base?.identityType ?? null,
    identityNumber: base?.identityNumber ?? null,
    passportCountry: base?.passportCountry ?? null,
    passportExpiry: base?.passportExpiry ?? null,
  };
  const type = card.identityType === 'PASSPORT' || (!card.identityType && s(card.passportNumber)) ? 'PASSPORT'
    : card.identityType === 'TCKN' ? 'TCKN' : null;
  if (type === 'TCKN' && s(card.identityNumber)) {
    Object.assign(out, { identityType: 'TCKN', identityNumber: s(card.identityNumber), nationality: 'TR', passportCountry: null, passportExpiry: null });
  } else if (type === 'PASSPORT') {
    const number = (s(card.passportNumber) || s(card.identityNumber)).replace(/\s+/g, '').toUpperCase();
    const nat = s(card.nationality).toUpperCase();
    if (nat) out.nationality = nat;
    const country = s(card.passportCountry).toUpperCase() || (base?.identityType === 'PASSPORT' ? base.passportCountry ?? '' : '') || nat;
    const expiry = s(card.passportExpiry) || (base?.identityType === 'PASSPORT' ? base.passportExpiry ?? '' : '');
    if (number && country && expiry) {
      Object.assign(out, { identityType: 'PASSPORT', identityNumber: number, passportCountry: country, passportExpiry: expiry });
    }
  }
  return out;
}

/**
 * Travellers a flight card may offer (D115 cards): adult cards everyone; child and infant cards only travellers whose
 * birth date gives that type on the travel day. `typeOf` is the D115 rule (lib/flight-party.ts ageToType).
 */
export function travellersForCard(list: Traveller[] | null, type: PassengerType, day: string,
  typeOf: (birth: string, day: string) => PassengerType | null): Traveller[] | null {
  if (!list || type === 'ADULT') return list;
  return list.filter((t) => !!t.birthDate && typeOf(t.birthDate.slice(0, 10), day) === type);
}

/** Chip state on one card: travellers already used on another card of the same order are disabled. */
export function usedElsewhere(assigned: (string | null | undefined)[], cardIndex: number): Set<string> {
  const out = new Set<string>();
  assigned.forEach((id, i) => { if (id && i !== cardIndex) out.add(id); });
  return out;
}

/** What to do with a card after the order (201): save a new traveller, update the chip's traveller, mark it used, or nothing. */
export type AfterOrder =
  | { kind: 'save'; input: TravellerInput }
  | { kind: 'update'; id: string; input: TravellerInput }
  | { kind: 'used'; id: string }
  | { kind: 'none' };

/**
 * Card state -> after-order action. `chip`: the traveller whose chip filled the card; `ticked`: the "Yolcularıma kaydet"
 * or "Kayıtlı yolcuyu güncelle" box. A chip-filled card is always marked used (and updated when ticked and changed).
 */
export function afterOrderAction<C extends CardFields>(card: C, chip: Traveller | null, ticked: boolean, skip: (keyof CardFields)[] = []): AfterOrder {
  if (chip) {
    if (ticked && cardChanged(card, chip, skip)) return { kind: 'update', id: chip.id, input: cardToTravellerInput(card, chip) };
    return { kind: 'used', id: chip.id };
  }
  if (ticked) return { kind: 'save', input: cardToTravellerInput(card) };
  return { kind: 'none' };
}

/** Removes save actions for people already saved (same duplicate key) or repeated within the order. */
export function dedupeActions(actions: AfterOrder[], saved: Traveller[]): AfterOrder[] {
  const seen = new Set(saved.map(duplicateKey));
  return actions.filter((a) => {
    if (a.kind !== 'save') return a.kind !== 'none';
    const key = duplicateKey(a.input);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Form validation of the travellers page (mirrors crm-service), Turkish text per field; empty object when valid. */
export function travellerFormErrors(i: TravellerInput, today: string, t: TFn = trT): Partial<Record<keyof TravellerInput, string>> {
  const out: Partial<Record<keyof TravellerInput, string>> = {};
  const name = /^[\p{L} '\-]+$/u;
  const f = (i.firstName ?? '').trim(), l = (i.lastName ?? '').trim();
  if (!f) out.firstName = t('Ad zorunludur.');
  else if (f.length > 80 || !name.test(f)) out.firstName = t('Ad yalnızca harf içerebilir (en fazla 80 karakter).');
  if (!l) out.lastName = t('Soyad zorunludur.');
  else if (l.length > 80 || !name.test(l)) out.lastName = t('Soyad yalnızca harf içerebilir (en fazla 80 karakter).');
  if (i.birthDate) {
    if (!parts(i.birthDate)) out.birthDate = t('Doğum tarihini GG.AA.YYYY biçiminde girin.');
    else if (i.birthDate.slice(0, 10) >= today) out.birthDate = t('Doğum tarihi geçmişte olmalıdır.');
  }
  if (i.identityType === 'TCKN' && !isValidTckn((i.identityNumber ?? '').trim())) out.identityNumber = t('Geçerli bir T.C. kimlik numarası girin.');
  if (i.identityType === 'PASSPORT') {
    if (!/^[A-Z0-9]{5,30}$/.test((i.identityNumber ?? '').replace(/\s+/g, '').toUpperCase())) out.identityNumber = t('Geçerli bir pasaport numarası girin (5-30 harf veya rakam).');
    if (!/^[A-Za-z]{2}$/.test((i.passportCountry ?? '').trim())) out.passportCountry = t('Pasaportu veren ülkeyi seçin.');
    if (!parts(i.passportExpiry)) out.passportExpiry = t('Pasaport geçerlilik tarihini GG.AA.YYYY biçiminde girin.');
  }
  return out;
}

/** 11 digits, first digit not 0, both check digits correct (same as PassengerIdentity). */
export function isValidTckn(value: string): boolean {
  if (!/^[1-9][0-9]{10}$/.test(value)) return false;
  const d = value.split('').map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  if ((((odd * 7 - even) % 10) + 10) % 10 !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}

/** "GG.AA.YYYY" typed text -> ISO date, or null. */
export function trDateToIso(text: string): string | null {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const p = parts(iso);
  if (!p) return null;
  const dt = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  return dt.getUTCMonth() === p[1] - 1 ? iso : null;
}

/** ISO date -> "GG.AA.YYYY" (empty for null). */
export function isoToTrDate(iso: string | null | undefined): string {
  const p = parts(iso);
  return p ? `${String(p[2]).padStart(2, '0')}.${String(p[1]).padStart(2, '0')}.${p[0]}` : '';
}

/** Turkish error text of a failed save (contract codes), the field-level message, or a generic line. */
export function travellerErrorText(e: { status?: number; code?: string | null; message?: string } | null | undefined, t: TFn = trT, lang: 'tr' | 'en' = 'tr'): string {
  if (e?.code === 'TRAVELLER_LIMIT') return t(LIMIT_TEXT);
  if (e?.code === 'TRAVELLER_EXISTS') return t(EXISTS_TEXT);
  // the server's own sentence is Turkish: shown as is in Turkish, a short text of ours in English
  if (e?.code === 'TRAVELLER_INVALID') return lang === 'tr' && e.message ? e.message : t('Yolcu bilgileri geçersiz. Alanları kontrol edin.');
  return t(SAVE_FAILED_TEXT);
}

// ---- after-order actions of cart items (memory only) ----------------------------------------------------------------

/**
 * After-order actions of passenger cards whose order is placed later (bus seats added to the cart). Memory only: they
 * carry identity numbers and are never persisted; a page reload drops them (nothing is saved then).
 */
const pending = new Map<string, AfterOrder>();

/** One bus passenger in the cart: trip, segment and seat. */
export const busPassengerKey = (r: { tripId?: unknown; fromSeq?: unknown; toSeq?: unknown }, seatNo: unknown) =>
  `BUS|${String(r.tripId)}|${String(r.fromSeq)}|${String(r.toSeq)}|${String(seatNo)}`;

export function setPending(key: string, action: AfterOrder): void {
  if (action.kind === 'none') pending.delete(key);
  else pending.set(key, action);
}

/** One flight passenger in the cart: offer and passenger index (order of the passenger cards). */
export const flightPassengerKey = (offerId: unknown, index: number) => `FLIGHT|${String(offerId)}|${index}`;

/** One tour traveller in the cart: departure and traveller index (DECISIONS-3112 8.3). */
export const tourTravellerKey = (departureId: unknown, index: number) => `TOUR|${String(departureId)}|${index}`;

/** The actions of the bought cart items (removed from the store). */
export function takePending(items: { vertical: string; request?: Record<string, unknown> | null }[]): AfterOrder[] {
  const out: AfterOrder[] = [];
  const take = (key: string) => { const a = pending.get(key); if (a) { out.push(a); pending.delete(key); } };
  for (const item of items) {
    const req = item.request ?? {};
    if (item.vertical === 'BUS' && Array.isArray(req.passengers)) {
      for (const p of req.passengers as { seatNo?: unknown }[]) take(busPassengerKey(req, p?.seatNo));
    } else if (item.vertical === 'FLIGHT' && Array.isArray(req.flightPassengers)) {
      (req.flightPassengers as unknown[]).forEach((_, i) => take(flightPassengerKey(req.offerId, i)));
    } else if (item.vertical === 'TOUR' && Array.isArray(req.travellers)) {
      (req.travellers as unknown[]).forEach((_, i) => take(tourTravellerKey(req.departureId, i)));
    }
  }
  return out;
}

export function clearPending(): void { pending.clear(); }
