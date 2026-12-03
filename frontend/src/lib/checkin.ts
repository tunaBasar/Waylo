/** Online check-in window (CHECKIN-CONTRACT.md): departure-24h .. departure-1h, both inclusive. Pure, no imports. */
export const CHECKIN_OPENS_HOURS = 24;
export const CHECKIN_CLOSES_HOURS = 1;

export interface CheckinWindow { open: boolean; reason: string | null }

export function checkinWindow(departureAt: string, now: number, supplier?: string | null, itemCancelled = false, boarded = false): CheckinWindow {
  if (supplier && supplier !== 'INTERNAL') return { open: false, reason: 'Bu uçuşun check-in işlemi havayolunda yapılır' };
  if (itemCancelled) return { open: false, reason: 'İptal edilen bilet için check-in yapılamaz' };
  if (boarded) return { open: false, reason: 'Uçuşa binildi' };
  const dep = Date.parse(departureAt);
  if (Number.isNaN(dep)) return { open: false, reason: 'Kalkış saati bilinmiyor' };
  const opens = dep - CHECKIN_OPENS_HOURS * 3600_000;
  const closes = dep - CHECKIN_CLOSES_HOURS * 3600_000;
  if (now < opens) return { open: false, reason: `Online check-in kalkıştan ${CHECKIN_OPENS_HOURS} saat önce açılır` };
  if (now > closes) return { open: false, reason: `Online check-in kalkıştan ${CHECKIN_CLOSES_HOURS} saat önce kapanır` };
  return { open: true, reason: null };
}

export function checkinDoneText(seat: string | null | undefined): string {
  return seat ? `Check-in yapıldı, koltuk ${seat}` : 'Check-in yapıldı';
}