/**
 * DECISIONS-3112 8.2 and 8.4: the minimum number of people of a tour departure is part of the offer. What the customer reads
 * per departure: certain already ("Kesin hareket"), or the minimum with the current count, the decision day when the server
 * gives it (field decisionDate, optional), and the full refund when the minimum is not reached.
 * Import-free twin of mobile/src/features/tours/tourMinimum.ts.
 */
export interface MinimumDeparture {
  state: string;
  minPeople?: number | null;
  sold?: number | null;
  /** yyyy-MM-dd, the day the agency decides; absent on servers without it */
  decisionDate?: string | null;
  /** yyyy-MM-dd, the last day of the customer's free cancellation (TOUR-TRUST-CONTRACT 4) */
  freeCancelUntil?: string | null;
}
type T = (text: string, values?: Record<string, string | number>) => string;

export const MINIMUM_REFUND_TEXT = 'Yeterli katılım olmazsa tur iptal edilir ve ödediğiniz tutarın tamamı iade edilir.';

/**
 * TOUR-TRUST-CONTRACT 4: when the free cancellation ends before the decision day, one calm sentence says both. True in the
 * code: an agency cancellation (also for too few people) refunds every paid place in full (TourDepartureCancelService).
 */
export const CALM_DATES_TEXT = '{date} gün sonuna kadar siz ücretsiz iptal edebilirsiniz. Tur yeterli katılım olmadığı için yapılmazsa, bu tarihten sonra da ödediğinizin tamamı geri gelir.';

const ISO = /^\d{4}-\d{2}-\d{2}/;

/** z5/s4: the last free day in Istanbul; an instant at 00:00 belongs to the day before ("21.01" not "22.01"). */
export function lastFreeDay(iso: string): string {
  if (!/T/.test(iso)) return iso.slice(0, 10);
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso.slice(0, 10);
  const d = new Date(ms + 3 * 3_600_000 - 60000);
  return d.toISOString().slice(0, 10);
}

export function departureMinimumLines(d: MinimumDeparture, t: T, fmtDay: (iso: string) => string): string[] {
  if (d.state === 'GUARANTEED') return [t('Kesin hareket')];
  if (d.state !== 'OPEN' || !d.minPeople || d.minPeople < 2) return [];
  // "şu an 0 kişi" frightens and says nothing: the count is shown from the first sold place (TOUR-TRUST-CONTRACT 4)
  const out = [typeof d.sold === 'number' && d.sold > 0
    ? t('En az {min} kişiyle kesinleşir, şu an {count} kişi.', { min: d.minPeople, count: d.sold })
    : t('En az {min} kişiyle kesinleşir.', { min: d.minPeople })];
  if (d.decisionDate && ISO.test(d.decisionDate)) {
    out.push(t('Kalkışın kesinleşip kesinleşmediği en geç {date} tarihinde belli olur.', { date: fmtDay(d.decisionDate) }));
  }
  const calm = !!d.freeCancelUntil && ISO.test(d.freeCancelUntil) && !!d.decisionDate && lastFreeDay(d.freeCancelUntil) < d.decisionDate.slice(0, 10);
  out.push(calm ? t(CALM_DATES_TEXT, { date: fmtDay(lastFreeDay(d.freeCancelUntil!)) }) : t(MINIMUM_REFUND_TEXT));
  return out;
}

/** Cart and order: the snapshot has no live count, only the minimum. */
export function minimumSnapshotText(minPeople: number | null | undefined, t: T): string | null {
  return minPeople && minPeople >= 2
    ? t('En az {min} kişiyle kesinleşir. Olmazsa ödediğiniz tutarın tamamı iade edilir.', { min: minPeople }) : null;
}
