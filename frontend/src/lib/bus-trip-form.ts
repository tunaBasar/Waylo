/**
 * s3-otobus-firmasi-3 (1): the new trip form never disables its button silently. tripFormProblem names the first missing
 * or wrong field and its element id, the form shows it and moves the focus there. Rules of bus-service TripRules:
 * at least two stops, no terminal twice, departure not before arrival, times increase, first departure in the future.
 * The first stop needs only a departure, the last only an arrival (the other one is filled with the same value).
 */
export interface TripStopDraft { terminalId: string; arrivalAt: string; departureAt: string }
export interface TripFormProblem { field: string; message: string }

const FULL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

/** The stops as sent: first arrival = first departure, last departure = last arrival. */
export function completeStops(stops: TripStopDraft[]): TripStopDraft[] {
  return stops.map((s, i) => ({
    ...s,
    arrivalAt: i === 0 && !s.arrivalAt ? s.departureAt : s.arrivalAt,
    departureAt: i === stops.length - 1 && !s.departureAt ? s.arrivalAt : s.departureAt,
  }));
}

export function tripFormProblem(f: { busId: string; code: string; stops: TripStopDraft[]; fullPrice: string; now: string }): TripFormProblem | null {
  if (!f.busId) return { field: 'trip-bus', message: 'Otobüs seçin.' };
  if (!f.code.trim()) return { field: 'trip-code', message: 'Sefer kodunu yazın.' };
  const stops = completeStops(f.stops);
  const seen = new Set<string>();
  let last = '';
  for (let i = 0; i < stops.length; i++) {
    const s = stops[i];
    const n = i + 1;
    if (!s.terminalId) return { field: `trip-stop-${i}`, message: `${n}. durağı seçin.` };
    if (seen.has(s.terminalId)) return { field: `trip-stop-${i}`, message: `${n}. durak rotada iki kez var. Başka bir durak seçin.` };
    seen.add(s.terminalId);
    const isFirst = i === 0, isLast = i === stops.length - 1;
    if (!isFirst && !FULL.test(s.arrivalAt)) return { field: `trip-arr-${i}`, message: `${n}. durağın varış tarihini ve saatini eksiksiz girin (gün, ay, yıl, saat, dakika).` };
    if (!isLast && !FULL.test(s.departureAt)) return { field: `trip-dep-${i}`, message: `${n}. durağın kalkış tarihini ve saatini eksiksiz girin (gün, ay, yıl, saat, dakika).` };
    if (s.departureAt < s.arrivalAt) return { field: `trip-dep-${i}`, message: `${n}. durağın kalkışı varıştan önce olamaz.` };
    if (last && s.arrivalAt <= last) return { field: `trip-arr-${i}`, message: `${n}. durağın varışı önceki duraktan sonra olmalı.` };
    last = s.departureAt;
  }
  if (stops[0].departureAt <= f.now) return { field: 'trip-dep-0', message: 'İlk kalkış geçmişte kalıyor. İleri bir tarih ve saat girin.' };
  if (!(Number(f.fullPrice) > 0)) return { field: 'trip-price-full', message: 'Tüm güzergah fiyatını yazın (0\'dan büyük).' };
  return null;
}
