/**
 * Twin of the web's lib/guest-arrival.ts (app api returns the data itself).
 * D142: hotel facts for the booking document and its guest version: name, address, the hotel's phone and its stated
 * arrival lines. Arrival facts are lane D149's (ox): GET /api/hotels/{id}/arrival-facts. The lines below are a shim with
 * the same meaning until lib/hotel-arrival.ts (arrivalLines, arrivalMissingText) lands; then this file calls those.
 */
import { api } from '@/api';

type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fill: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export interface ArrivalFactsLite { checkInFrom?: string | null; checkInUntil?: string | null; checkOutUntil?: string | null; phone?: string | null }

const dot = (h: string) => h.replace(':', '.');

/** Stated lines only; [] when the hotel said nothing. */
export function arrivalLinesLite(f: ArrivalFactsLite | null | undefined, t: TFn = fill): string[] {
  if (!f) return [];
  const out: string[] = [];
  if (f.checkInFrom) out.push(t('Giriş {hour} itibarıyla', { hour: dot(f.checkInFrom) }));
  if (f.checkOutUntil) out.push(t('Çıkış en geç {hour}', { hour: dot(f.checkOutUntil) }));
  return out;
}

export const ARRIVAL_MISSING = 'Otel giriş saatini belirtmedi, özel istekle sorun.';

export interface HotelDocFacts { name: string | null; address: string | null; city: string | null; phone: string | null; lines: string[]; missing: string }

/** GET /api/hotels/{id}/arrival-facts (lane D149). */
export const arrivalFacts = (hotelId: string) => api.get<ArrivalFactsLite>(`/api/hotels/${encodeURIComponent(hotelId)}/arrival-facts`);

export async function hotelArrivalFacts(hotelId: string, t: TFn = fill): Promise<HotelDocFacts> {
  const enc = encodeURIComponent(hotelId);
  const [h, a] = await Promise.allSettled([
    api.get<{ name?: string; address?: string; city?: string }>(`/api/hotels/${enc}`),
    api.get<ArrivalFactsLite>(`/api/hotels/${enc}/arrival-facts`),
  ]);
  const hotel = h.status === 'fulfilled' ? h.value : null;
  const facts = a.status === 'fulfilled' ? a.value : null;
  return {
    name: hotel?.name ?? null, address: hotel?.address ?? null, city: hotel?.city ?? null, phone: facts?.phone ?? null,
    lines: arrivalLinesLite(facts, t), missing: t(ARRIVAL_MISSING),
  };
}
