/**
 * BUS-BOARDING-CONTRACT.md (D126): pure rules of the conductor's boarding list. Import-free, test/bus-boarding.test.mjs
 * loads it alone.
 */

export interface BoardingRow {
  ticketId: string; bookingId: string; seatNo: number; passengerName: string; boardingStop: string | null;
  alightingStop: string | null; boardingAt: string | null; boardedAt: string | null; open: boolean;
  /** V14: "Gelmedi" mark, and a seat the company sold itself (ticketId is then the seat block id, bookingId null). */
  noShowAt?: string | null; companySale?: boolean;
}
export interface BoardingList {
  tripId: string; code: string; departureAt: string; tripStatus: string; passengers: number; boarded: number; rows: BoardingRow[];
  /** s3-otobus-firmasi-3 (3): seats the company closed without a passenger; no passengers, shown apart. */
  closedSeats?: number[];
}
export interface BoardingTrip { tripId: string; code: string; departureAt: string; route: string; passengers: number; boarded: number }

/** A tick on its way to the server or failed there: the wanted state stays on the row until the server confirms it. */
export type Pending = Record<string, { boarded: boolean; failed: boolean; noShow?: boolean }>;

/** V14: the three states a conductor sets on a row. */
export type BoardingState = 'BOARDED' | 'NO_SHOW' | 'NONE';

export const INFO_ONLY_TEXT = 'Bindi ve Gelmedi yalnız bilgi içindir: ödemeyi, iadeyi ve hak edişi etkilemez.';
export const NOT_SAVED_TEXT = 'Kaydedilmedi, yeniden deneyin.';
/** s3-otobus-firmasi-3 (2): why a row cannot be tapped (the server closes it 30 minutes after the boarding stop's departure). */
export const BOARDING_CLOSED_TEXT = 'Biniş işareti, yolcunun bindiği duraktan kalkıştan 30 dakika sonra kapanır. Bu satır artık değiştirilemez.';

/** "Kapatılmış koltuklar (yolcu değil): 4, 5, 6, 7"; empty without closed seats. */
export function closedSeatsText(seats: number[] | null | undefined): string {
  return seats && seats.length ? `Kapatılmış ${seats.length === 1 ? 'koltuk' : 'koltuklar'} (yolcu değil): ${seats.join(', ')}` : '';
}

/** Possessive suffix after a number read aloud: 9'u, 1'i, 2'si, 6'sı, 40'ı, 100'ü. */
export function possessiveSuffix(n: number): string {
  if (n === 0) return 'ı';
  if (n % 1000 === 0) return 'i';
  if (n % 100 === 0) return 'ü';
  const ones = n % 10;
  if (ones === 0) {
    return ({ 1: 'u', 2: 'si', 3: 'u', 4: 'ı', 5: 'si', 6: 'ı', 7: 'i', 8: 'i', 9: 'ı' } as Record<number, string>)[Math.floor(n / 10) % 10];
  }
  return ({ 1: 'i', 2: 'si', 3: 'ü', 4: 'ü', 5: 'i', 6: 'sı', 7: 'si', 8: 'i', 9: 'u' } as Record<number, string>)[ones];
}

/** "12 yolcunun 9'u bindi"; "12 yolcudan henüz kimse binmedi"; "Yolcu yok". */
export function boardedText(boarded: number, passengers: number): string {
  if (passengers === 0) return 'Bu seferde yolcu yok.';
  if (boarded === 0) return `${passengers} yolcudan henüz kimse binmedi`;
  if (boarded === passengers) return `${passengers} yolcunun hepsi bindi`;
  return `${passengers} yolcunun ${boarded}'${possessiveSuffix(boarded)} bindi`;
}

/** What a row shows: the pending wish wins over the server state until the server answers. */
export function rowState(row: BoardingRow, pending: Pending): {
  boarded: boolean; saving: boolean; failed: boolean; label: 'Bindi' | 'Binmedi' | 'Bekliyor' | 'Gelmedi'; canTap: boolean;
  noShow: boolean;
} {
  const p = pending[row.ticketId];
  const boarded = p ? p.boarded : row.boardedAt != null;
  const noShow = !boarded && (p ? !!p.noShow : row.noShowAt != null);
  const saving = !!p && !p.failed;
  const failed = !!p && p.failed;
  const label = boarded ? 'Bindi' : noShow ? 'Gelmedi' : row.open ? 'Bekliyor' : 'Binmedi';
  return { boarded, saving, failed, label, canTap: row.open, noShow };
}

/** The count on top, with the pending ticks (a cancelled ticket is never a row, the server leaves it out). */
export function countWithPending(list: BoardingList, pending: Pending, bookingId?: string | null): { boarded: number; passengers: number } {
  const rows = bookingId ? list.rows.filter(r => r.bookingId === bookingId) : list.rows;
  return { passengers: rows.length, boarded: rows.filter(r => rowState(r, pending).boarded).length };
}

/** After the server answered: its rows replace the old ones, their pending entries end. */
export function applySaved(list: BoardingList, saved: BoardingRow[], pending: Pending): { list: BoardingList; pending: Pending } {
  const byId = new Map(saved.map(r => [r.ticketId, r]));
  const rows = list.rows.map(r => byId.get(r.ticketId) ?? r);
  const next = { ...pending };
  for (const r of saved) delete next[r.ticketId];
  return { list: { ...list, rows, boarded: rows.filter(r => r.boardedAt != null).length }, pending: next };
}

/** The redeem answer of a BUS scan (RedeemResponse.BusBoarding). */
export interface BusScan { bookingId: string; tripId: string | null; passengers: number; boarded: number; recorded: boolean }

/** One passenger: ticked at the scan. Several: the booking's passengers open with "Hepsi bindi". */
export function busScanText(b: BusScan): { text: string; link: string | null; warn: boolean } {
  if (!b.recorded) return { text: 'Biniş kaydedilmedi, listeden işaretleyin.', link: b.tripId ? 'Biniş listesini aç' : null, warn: true };
  if (b.passengers === 1) {
    return b.boarded === 1 ? { text: 'Yolcu bindi olarak işaretlendi.', link: null, warn: false }
      : { text: 'Biniş bu yolcu için kapandı, işaretlenmedi.', link: null, warn: true };
  }
  return { text: `Bu bilette ${b.passengers} yolcu var. Binenleri işaretleyin.`, link: 'Yolcuları işaretle', warn: false };
}

/** A save failed: the wish stays, marked failed, so nothing is lost silently. */
export function markFailed(pending: Pending, ticketIds: string[], boarded: boolean, noShow = false): Pending {
  const next = { ...pending };
  for (const id of ticketIds) next[id] = { boarded, failed: true, noShow };
  return next;
}
