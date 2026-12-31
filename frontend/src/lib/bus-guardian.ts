/**
 * DECISIONS-3112 3.1: birth date per bus passenger, guardian for a passenger under 18 on the departure day.
 * Mirrors bus-service GuardianRule / PassengerGuardian for early feedback only (the server decides).
 * Twin of mobile/src/features/bus/guardian.ts: same names, same behaviour.
 * Dates are ISO days ("yyyy-MM-dd"). The departure day is the local Europe/Istanbul day of the boarding stop,
 * which is the first 10 characters of the offer's departureAt (offsetless local time).
 */

export const ADULT_AGE = 18;
export const MAX_AGE = 120;

function parseDay(iso: string | null | undefined): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso ?? '').trim());
  if (!m) return null;
  const y = Number(m[1]); const mo = Number(m[2]); const d = Number(m[3]);
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return [y, mo, d];
}

/**
 * Full years on `day` (Java Period semantics: a 29 February birthday counts on 1 March in other years).
 * null when a date is not a real ISO day.
 */
export function ageOnDay(birthDate: string | null | undefined, day: string | null | undefined): number | null {
  const b = parseDay(birthDate); const d = parseDay(day);
  if (!b || !d) return null;
  let age = d[0] - b[0];
  if (d[1] < b[1] || (d[1] === b[1] && d[2] < b[2])) age -= 1;
  return age;
}

/** The departure day ("yyyy-MM-dd") from an offsetless Istanbul local time such as the offer's departureAt. */
export function departureDay(localIso: string | null | undefined): string {
  return (localIso ?? '').slice(0, 10);
}

/** True when the passenger is under 18 on the departure day. Unknown dates count as not yet known: false. */
export function needsGuardian(birthDate: string | null | undefined, day: string | null | undefined): boolean {
  const age = ageOnDay(birthDate, day);
  return age !== null && age >= 0 && age < ADULT_AGE;
}

export const BIRTH_DATE_REQUIRED_TEXT = 'Doğum tarihini girin.';
export const BIRTH_DATE_INVALID_TEXT = 'Geçerli bir doğum tarihi girin.';
export const GUARDIAN_NOTE = '18 yaşından küçük yolcu veli bilgisiyle seyahat eder.';
export const GUARDIAN_NAME_TEXT = 'Velinin adını ve soyadını girin.';
export const GUARDIAN_PHONE_TEXT = 'Velinin telefon numarasını girin.';
export const GUARDIAN_PICK_TEXT = 'Veli olarak bu biletlemedeki yetişkin bir yolcuyu seçin veya veli bilgisi girin.';

/** Turkish error for the birth date field, null when valid. */
export function birthDateError(birthDate: string | null | undefined, day: string | null | undefined): string | null {
  if (!(birthDate ?? '').trim()) return BIRTH_DATE_REQUIRED_TEXT;
  const age = ageOnDay(birthDate, day);
  if (age === null || age < 0 || age > MAX_AGE) return BIRTH_DATE_INVALID_TEXT;
  // a birth date after the departure day gives age 0 or -1: check the order of the days too
  if ((birthDate ?? '') > (day ?? '')) return BIRTH_DATE_INVALID_TEXT;
  return null;
}

/** Guardian fields of one passenger form. guardianSeatNo: an adult of the same purchase, then only the phone. */
export interface GuardianFields {
  seatNo: number; birthDate: string; guardianSeatNo: number | null; guardianName: string; guardianPhone: string;
}

function phoneValid(phone: string): boolean {
  const p = phone.trim();
  const digits = p.replace(/[\s()+-]/g, '');
  return /^[0-9+()\s-]{7,30}$/.test(p) && /^[0-9]{7,15}$/.test(digits);
}

/** Seats of the passengers that can be chosen as guardian: adults on the departure day, never the passenger itself. */
export function guardianCandidates<T extends GuardianFields>(all: T[], self: number, day: string): T[] {
  return all.filter(p => p.seatNo !== self && birthDateError(p.birthDate, day) === null && !needsGuardian(p.birthDate, day));
}

/** Per field errors for one passenger; empty object when valid or adult. */
export function guardianErrors<T extends GuardianFields>(p: T, all: T[], day: string):
  { birthDate?: string; guardianName?: string; guardianPhone?: string; guardianSeatNo?: string } {
  const out: { birthDate?: string; guardianName?: string; guardianPhone?: string; guardianSeatNo?: string } = {};
  const bErr = birthDateError(p.birthDate, day);
  if (bErr) { out.birthDate = bErr; return out; }
  if (!needsGuardian(p.birthDate, day)) return out;
  if (p.guardianSeatNo !== null) {
    if (!guardianCandidates(all, p.seatNo, day).some(c => c.seatNo === p.guardianSeatNo)) out.guardianSeatNo = GUARDIAN_PICK_TEXT;
  } else {
    const n = p.guardianName.trim();
    if (n.length < 2 || n.length > 150) out.guardianName = GUARDIAN_NAME_TEXT;
  }
  if (!phoneValid(p.guardianPhone)) out.guardianPhone = GUARDIAN_PHONE_TEXT;
  return out;
}

/** Request fields for the bus hold; guardian fields only for a minor. */
export function guardianPayload(p: GuardianFields, day: string):
  { birthDate: string; guardianName?: string; guardianPhone?: string; guardianSeatNo?: number } {
  const base = { birthDate: p.birthDate.trim() };
  if (!needsGuardian(p.birthDate, day)) return base;
  return p.guardianSeatNo !== null
    ? { ...base, guardianSeatNo: p.guardianSeatNo, guardianPhone: p.guardianPhone.trim() }
    : { ...base, guardianName: p.guardianName.trim(), guardianPhone: p.guardianPhone.trim() };
}

/** "Passenger 2 (seat 5): ..." of GUARDIAN_REQUIRED / INVALID_BIRTH_DATE to the seat number, null when absent. */
export function seatFromPassengerError(message: string | null | undefined): number | null {
  const m = /\(seat (\d+)\)/.exec(message ?? '');
  return m ? Number(m[1]) : null;
}

/** "Veli: Ayşe Yılmaz" for e-ticket and booking document; null for adults and old tickets. */
export function guardianLine(guardianName: string | null | undefined,
  tr: (text: string, values: { name: string }) => string = (text, v) => text.replace('{name}', v.name)): string | null {
  const name = (guardianName ?? '').trim();
  return name ? tr('Veli: {name}', { name }) : null;
}

/** Manifest age cell: "17" or "Bilinmiyor" for old tickets without a birth date. */
export function manifestAgeText(age: number | null | undefined): string {
  return typeof age === 'number' ? String(age) : 'Bilinmiyor';
}

/** Gender must be chosen before a seat: nobody is preselected (3.1). */
export const GENDER_FIRST_TEXT = 'Koltuk seçmeden önce yolcunun cinsiyetini seçin.';

/**
 * CANLI-KONTROL-51 3.1: the first minor whose guardian is still missing, so the page can say why it cannot buy
 * ("Koltuk 7: Velinin adını ve soyadını girin.") instead of only greying the buttons. Only after the birth date is set.
 */
export function guardianMissing<T extends GuardianFields>(all: T[], day: string): { seatNo: number; text: string } | null {
  for (const p of all) {
    if (!p.birthDate || !needsGuardian(p.birthDate, day)) continue;
    const e = guardianErrors(p, all, day);
    const text = e.guardianSeatNo ?? e.guardianName ?? e.guardianPhone;
    if (text) return { seatNo: p.seatNo, text };
  }
  return null;
}
