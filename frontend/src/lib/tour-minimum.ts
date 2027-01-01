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
}
type T = (text: string, values?: Record<string, string | number>) => string;

export const MINIMUM_REFUND_TEXT = 'Yeterli katılım olmazsa tur iptal edilir ve ödediğiniz tutarın tamamı iade edilir.';

export function departureMinimumLines(d: MinimumDeparture, t: T, fmtDay: (iso: string) => string): string[] {
  if (d.state === 'GUARANTEED') return [t('Kesin hareket')];
  if (d.state !== 'OPEN' || !d.minPeople || d.minPeople < 2) return [];
  const out = [typeof d.sold === 'number'
    ? t('En az {min} kişiyle kesinleşir, şu an {count} kişi.', { min: d.minPeople, count: d.sold })
    : t('En az {min} kişiyle kesinleşir.', { min: d.minPeople })];
  if (d.decisionDate && /^\d{4}-\d{2}-\d{2}/.test(d.decisionDate)) {
    out.push(t('Kalkışın kesinleşip kesinleşmediği en geç {date} tarihinde belli olur.', { date: fmtDay(d.decisionDate) }));
  }
  out.push(t(MINIMUM_REFUND_TEXT));
  return out;
}

/** Cart and order: the snapshot has no live count, only the minimum. */
export function minimumSnapshotText(minPeople: number | null | undefined, t: T): string | null {
  return minPeople && minPeople >= 2
    ? t('En az {min} kişiyle kesinleşir. Olmazsa ödediğiniz tutarın tamamı iade edilir.', { min: minPeople }) : null;
}
