/**
 * D137 (s6 chain view, item 3 empty days): the coming days per hotel from GET .../hotel-reports/outlook. Pure helpers and
 * the call; every number comes from the answer.
 */
import { api } from './api';

export interface OutlookMoney { currency: string; amount: number | string }
export interface ClosedRange { from: string; to: string; nights: number; reason: 'NO_PRICE' | 'NO_ROOMS' }
export interface HotelOutlook {
  hotelId: string; name: string; availableNights: number; wayloNights: number; ownNights: number;
  occupancyPercent: number | string; revenue: OutlookMoney[]; closed: ClosedRange[];
}
export interface Outlook { from: string; to: string; days: number; hotels: HotelOutlook[] }

export const outlookApi = {
  get: (orgId: string, days: number) =>
    api.get<Outlook>(`/api/partner/organizations/${encodeURIComponent(orgId)}/hotel-reports/outlook?days=${days}`),
};

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const dm = (iso: string) => ({ d: Number(iso.slice(8, 10)), m: Number(iso.slice(5, 7)) });

/** "15-20 Şubat", "30 Ocak - 2 Şubat", "15 Şubat". */
export function rangeText(from: string, to: string): string {
  const a = dm(from), b = dm(to);
  if (from === to) return `${a.d} ${MONTHS[a.m - 1]}`;
  return a.m === b.m ? `${a.d}-${b.d} ${MONTHS[a.m - 1]}` : `${a.d} ${MONTHS[a.m - 1]} - ${b.d} ${MONTHS[b.m - 1]}`;
}

export const CLOSED_REASON_TEXT: Record<ClosedRange['reason'], string> = {
  NO_PRICE: 'fiyat yok',
  NO_ROOMS: 'satışa açık oda yok',
};

/** "15-20 Şubat satışa kapalı: fiyat yok" */
export function closedRangeText(r: ClosedRange): string {
  return `${rangeText(r.from, r.to)} satışa kapalı: ${CLOSED_REASON_TEXT[r.reason]}`;
}

/** Warnings of the start page, hotel name first when there is more than one hotel; at most `limit` lines. */
export function emptyDayLines(o: Outlook | null, limit = 6): { key: string; text: string; hotelId: string }[] {
  if (!o) return [];
  const many = o.hotels.length > 1;
  const out: { key: string; text: string; hotelId: string }[] = [];
  for (const h of o.hotels) {
    for (const r of h.closed) out.push({ key: `${h.hotelId}:${r.from}`, hotelId: h.hotelId, text: `${many ? `${h.name}: ` : ''}${closedRangeText(r)}` });
  }
  return out.slice(0, limit);
}

/** "%62,5" */
export function occupancyText(v: number | string): string {
  return `%${String(Math.round(Number(v) * 10) / 10).replace('.', ',')}`;
}
