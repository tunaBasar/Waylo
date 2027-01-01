/** Twin of mobile/src/features/orders/hotelArrival.ts, keep both identical below this comment. */
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
// s1: the context note ("{hh}.{mm}||saat") is cut here too, partner screens call these helpers without a translator
const fill: TFn = (raw, v) => { const s = raw.split('||')[0]; return v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s; };

/**
 * D149 arrival facts of a hotel, as the hotel entered them (GET /api/hotels/{id}/arrival-facts). null = not stated:
 * nothing is assumed, the check-in line then says the hotel did not state it.
 */
export interface ArrivalFacts {
  checkInFrom?: string | null;
  checkInUntil?: string | null;
  checkOutUntil?: string | null;
  extrasDeposit?: 'YES' | 'NO' | null;
  extrasDepositText?: string | null;
}

const HM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "14:00" -> "14.00" (English "14:00"); '' when not a time. */
export function arrivalTime(hm: string | null | undefined, t: TFn = fill): string {
  const m = HM.exec((hm ?? '').trim());
  return m ? t('{hh}.{mm}||saat', { hh: m[1], mm: m[2] }) : '';
}

/** The one sentence when the hotel stated no check-in time. */
export const arrivalMissingText = (t: TFn = fill) => t('Otel giriş saatini belirtmedi, özel istekle sorun.');

/** Check-in line: from and until, one of them, or the "not stated" sentence. */
export function checkInLine(f: ArrivalFacts | null | undefined, t: TFn = fill): string {
  const from = arrivalTime(f?.checkInFrom, t);
  const until = arrivalTime(f?.checkInUntil, t);
  if (from && until) return t('Giriş: {from} ile {until} arası', { from, until });
  if (from) return t('Giriş: {from} ve sonrası', { from });
  if (until) return t('Giriş: en geç {until}', { until });
  return arrivalMissingText(t);
}

/** Every arrival line: check-in, check-out (when stated), deposit for extras (when stated). */
export function arrivalLines(f: ArrivalFacts | null | undefined, t: TFn = fill): string[] {
  const lines = [checkInLine(f, t)];
  const out = arrivalTime(f?.checkOutUntil, t);
  if (out) lines.push(t('Çıkış: en geç {until}', { until: out }));
  const text = (f?.extrasDepositText ?? '').trim();
  if (f?.extrasDeposit === 'YES') lines.push(text ? t('Otel ekstralar için depozito alır: {text}', { text }) : t('Otel ekstralar için depozito alır.'));
  if (f?.extrasDeposit === 'NO') lines.push(t('Otel ekstralar için depozito almaz.'));
  return lines;
}

/** Arrivals list row of the hotel panel: "geliş 15.00 sonrası"; null when no check-in start is stated. */
export function arrivalRowText(f: ArrivalFacts | null | undefined, t: TFn = fill): string | null {
  const from = arrivalTime(f?.checkInFrom, t);
  return from ? t('geliş {from} sonrası', { from }) : null;
}
