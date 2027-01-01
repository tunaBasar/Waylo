/**
 * DECISIONS-3112 3.2 and 3.3: the partner "Koltuk planı" of one trip. The company marks seats it sold itself; Waylo
 * tickets and holds cannot be touched here. The server decides (same trip lock as a customer hold).
 */
import { api } from './api';
import { neighborSeat, type Gender, type SeatLayout } from './bus';

export type SeatPlanState = 'FREE' | 'WAYLO_SOLD' | 'HELD' | 'COMPANY_SOLD';
export interface SeatPlanSeat { seatNo: number; state: SeatPlanState; gender: Gender | null; blockId: string | null; neighbourFree: boolean }
export interface SeatPlanStop { seq: number; city: string | null; terminalName: string | null; departureAt: string | null }
export interface SeatBlock { id: string; seatNo: number; fromSeq: number; toSeq: number; gender: Gender | null; name: string | null; note: string | null; createdAt: string | null }
export interface SeatPlan {
  tripId: string; code: string; tripStatus: 'PUBLISHED' | 'CANCELLED'; departureAt: string; layout: SeatLayout; rowCount: number;
  fromSeq: number; toSeq: number; stops: SeatPlanStop[]; seats: SeatPlanSeat[]; blocks: SeatBlock[];
}
export interface SeatBlockRequest {
  fromSeq: number; toSeq: number; seats: { seatNo: number; gender: Gender | null }[]; name?: string; note?: string;
}

const enc = encodeURIComponent;
const T = (orgId: string, tripId: string) => `/api/bus-partner/organizations/${enc(orgId)}/trips/${enc(tripId)}`;

export const seatPlanApi = {
  plan: (orgId: string, tripId: string, fromSeq?: number, toSeq?: number) =>
    api.get<SeatPlan>(`${T(orgId, tripId)}/seat-plan${fromSeq !== undefined && toSeq !== undefined ? `?fromSeq=${fromSeq}&toSeq=${toSeq}` : ''}`),
  block: (orgId: string, tripId: string, body: SeatBlockRequest) => api.post<SeatBlock[]>(`${T(orgId, tripId)}/seat-blocks`, body),
  release: (orgId: string, tripId: string, blockId: string) => api.del(`${T(orgId, tripId)}/seat-blocks/${enc(blockId)}`),
};

export const SEAT_PLAN_TITLE = 'Koltuk planı';
export const SEAT_STATE_LABEL: Record<SeatPlanState, string> = {
  FREE: 'Boş', WAYLO_SOLD: 'Waylo satışı', HELD: 'Ödeme bekleniyor', COMPANY_SOLD: 'Sizin satışınız',
};
export const MARK_SOLD_TEXT = 'Satıldı olarak işaretle';
export const RELEASE_TEXT = 'Geri al';
export const BLOCK_GENDER_TEXT = 'Yan koltuk boş: yolcunun cinsiyetini seçin. Waylo yan koltuğu yalnız aynı cinsiyetten yolculara satar.';
export const SEAT_PLAN_HINT = 'Kendi sattığınız koltukları işaretleyin. Bu koltuklar Waylo müşterilerine dolu görünür. Waylo biletleri burada değiştirilemez.';
export const COMPANY_SALE_LABEL = 'Firma satışı';

/** Only free seats can be marked. */
export const selectable = (s: SeatPlanSeat) => s.state === 'FREE';

/**
 * Mirrors bus-service SeatBlockRules: the gender is required when the neighbour is free on the segment and not
 * marked in the same request.
 */
export function blockGenderRequired(layout: SeatLayout, seats: SeatPlanSeat[], seatNo: number, selected: number[]): boolean {
  const n = neighborSeat(layout, seatNo);
  if (n === null || selected.includes(n)) return false;
  const other = seats.find(s => s.seatNo === n);
  return !other || other.state === 'FREE';
}

/** Seats of the request missing a required gender. */
export function missingGenders(layout: SeatLayout, seats: SeatPlanSeat[], picked: { seatNo: number; gender: Gender | null }[]): number[] {
  const nos = picked.map(p => p.seatNo);
  return picked.filter(p => p.gender === null && blockGenderRequired(layout, seats, p.seatNo, nos)).map(p => p.seatNo);
}

/** "Ankara AŞTİ - İstanbul Esenler" for the segment chooser. */
export function segmentLabel(stops: SeatPlanStop[], fromSeq: number, toSeq: number): string {
  const name = (s?: SeatPlanStop) => (s ? [s.city, s.terminalName].filter(Boolean).join(' ') : '?');
  return `${name(stops.find(s => s.seq === fromSeq))} - ${name(stops.find(s => s.seq === toSeq))}`;
}

const ERROR_TEXT: Record<string, string> = {
  SEAT_TAKEN: 'Seçtiğiniz koltuklardan biri az önce satıldı. Planı yenileyip tekrar seçin.',
  SEAT_BLOCK_GENDER_REQUIRED: BLOCK_GENDER_TEXT,
  TRIP_DEPARTED: 'Otobüs bu duraktan kalktı, koltuk işaretlenemez.',
  TRIP_NOT_AVAILABLE: 'Sefer iptal edildi, koltuk işaretlenemez.',
  INVALID_SEGMENT: 'Biniş durağı iniş durağından önce olmalı.',
  INVALID_SEAT: 'Geçersiz koltuk.',
};

export function seatPlanErrorText(code: string | null | undefined): string | null {
  return code ? ERROR_TEXT[code] ?? null : null;
}

const GENDER_WORD: Record<Gender, string> = { FEMALE: 'kadın', MALE: 'erkek' };

/**
 * Feedback s3 (item 25): a woman and a man side by side in the company's own sale. Waylo never sells such a seat to a
 * stranger; the company may know they travel together, so it is a warning, not a block. One line per picked seat whose
 * neighbour (picked now or already sold) has the other gender.
 */
export function mixedNeighbourWarnings(layout: SeatLayout, seats: SeatPlanSeat[], picked: { seatNo: number; gender: Gender | null }[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of picked) {
    if (!p.gender) continue;
    const n = neighborSeat(layout, p.seatNo);
    if (n === null) continue;
    const other = picked.find(x => x.seatNo === n)?.gender ?? seats.find(s => s.seatNo === n && s.state !== 'FREE')?.gender ?? null;
    if (!other || other === p.gender) continue;
    const pair = [p.seatNo, n].sort((a, b) => a - b).join('-');
    if (seen.has(pair)) continue;
    seen.add(pair);
    out.push(`Koltuk ${p.seatNo}: yan koltukta ${GENDER_WORD[other]} yolcu var. Birlikte yolculuk ediyorlarsa devam edin.`);
  }
  return out;
}

/** "Hepsi kadın" / "Hepsi erkek": one gender for every picked seat. */
export function setAllGenders<T extends { gender: Gender | null }>(picked: T[], gender: Gender): T[] {
  return picked.map(p => ({ ...p, gender }));
}
