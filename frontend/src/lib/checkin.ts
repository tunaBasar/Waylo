/** Online check-in window (CHECKIN-CONTRACT.md): departure-24h .. departure-1h, both inclusive. Pure, no imports. */
export const CHECKIN_OPENS_HOURS = 24;
export const CHECKIN_CLOSES_HOURS = 1;


type FillT = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fillT: FillT = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export interface CheckinWindow { open: boolean; reason: string | null }

export function checkinWindow(departureAt: string, now: number, supplier?: string | null, itemCancelled = false, boarded = false, t: FillT = fillT): CheckinWindow {
  if (supplier && supplier !== 'INTERNAL') return { open: false, reason: t('Bu uçuşun check-in işlemi havayolunda yapılır') };
  if (itemCancelled) return { open: false, reason: t('İptal edilen bilet için check-in yapılamaz') };
  if (boarded) return { open: false, reason: t('Uçuşa binildi') };
  const dep = Date.parse(departureAt);
  if (Number.isNaN(dep)) return { open: false, reason: t('Kalkış saati bilinmiyor') };
  const opens = dep - CHECKIN_OPENS_HOURS * 3600_000;
  const closes = dep - CHECKIN_CLOSES_HOURS * 3600_000;
  if (now < opens) return { open: false, reason: t('Online check-in kalkıştan {hours} saat önce açılır', { hours: CHECKIN_OPENS_HOURS }) };
  if (now > closes) return { open: false, reason: t('Online check-in kalkıştan {hours} saat önce kapanır', { hours: CHECKIN_CLOSES_HOURS }) };
  return { open: true, reason: null };
}

export function checkinDoneText(seat: string | null | undefined, t: FillT = fillT): string {
  return seat ? t('Check-in yapıldı, koltuk {seat}', { seat }) : t('Check-in yapıldı');
}

/** D67-D71: a paid order with a checked-in flight cannot be cancelled. */
export const CHECKED_IN_NO_CANCEL_TEXT = 'Check-in yapıldı, bu uçuş artık iptal edilemez.';

const CHECKIN_DONE = ['CHECKED_IN', 'BOARDING_PASS_ISSUED', 'BOARDED'];

/** True when any FLIGHT item has a completed check-in. checkins is null when the list could not be loaded (then false: the server still refuses with 409). */
export function hasCheckedInFlight(
  items: ReadonlyArray<{ id: string; vertical: string }>,
  checkins: ReadonlyArray<{ orderItemId: string; status: string }> | null | undefined,
): boolean {
  if (!checkins) return false;
  return items.some(i => i.vertical === 'FLIGHT' && checkins.some(c => c.orderItemId === i.id && CHECKIN_DONE.includes(c.status)));
}