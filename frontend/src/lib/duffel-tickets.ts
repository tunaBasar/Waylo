/** Admin "Geciken Duffel biletleri" (fox D98). Pure helpers, no imports, so node tests can load this file. */

/** i7-6: one date form per language, inline so node tests load this file without imports (same rule as lib/short-date). */
const dateSep = (): string => (typeof document !== 'undefined' && document.documentElement.lang === 'en' ? '/' : '.');
export type LateTicketStatus = 'TICKETING_UNKNOWN' | 'TICKETING_REVIEW';

export interface LateTicket {
  holdId: string;
  orderId: string | null;
  duffelOrderId: string | null;
  pnr: string | null;
  airline: string | null;
  flightNumber: string | null;
  departureTime: string | null;
  status: LateTicketStatus;
  label: string;
  ticketingStartedAt: string | null;
  lastCheckedAt: string | null;
}

export const STATUS_LABEL: Record<string, string> = {
  TICKETING_UNKNOWN: 'Bilet gecikiyor',
  TICKETING_REVIEW: "Duffel'de elle kontrol gerekli",
};

export const CANCEL_CONFIRM_TEXT =
  "Bu bilet Duffel'de iptal edilecek. Duffel iptali onaylarsa müşteriye hizmet bedeli dahil tam iade yapılır ve 'Biletiniz kesilemedi' e-postası gider. Duffel iptal edemezse sipariş elle inceleme listesinde kalır.";

export const EMPTY_TEXT = 'Geciken bilet yok.';

/** ISO instant -> "dd.MM.yyyy HH:mm" in Europe/Istanbul (fixed UTC+3), "-" when missing or invalid. */
export function formatIstanbul(instant: string | null | undefined): string {
  if (!instant) return '-';
  const ms = new Date(instant).getTime();
  if (Number.isNaN(ms)) return '-';
  const t = new Date(ms + 3 * 3_600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  const sep = dateSep();
  return `${p(t.getUTCDate())}${sep}${p(t.getUTCMonth() + 1)}${sep}${t.getUTCFullYear()} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`;
}

export function statusText(status: string | null | undefined, label?: string | null): string {
  return (status && STATUS_LABEL[status]) || label || 'Bilet gecikiyor';
}

/** "TK100, Türk Hava Yolları" style text from whatever the row has. */
export function flightText(t: Pick<LateTicket, 'flightNumber' | 'airline'>): string {
  const parts = [t.flightNumber, t.airline].filter((x): x is string => !!x && x.trim() !== '');
  return parts.length ? parts.join(', ') : '-';
}

export type CancelOutcome =
  | { kind: 'removed'; message: string }
  | { kind: 'review'; message: string };

/** What the page does with the FlightHold returned by cancel-at-duffel. */
export function cancelOutcome(holdStatus: string | null | undefined): CancelOutcome {
  if (holdStatus === 'TICKETING_REVIEW' || holdStatus === 'TICKETING_UNKNOWN') {
    return { kind: 'review', message: "Duffel iptali onaylamadı. Sipariş Duffel'de elle kontrol gerekli olarak kaldı." };
  }
  return { kind: 'removed', message: "Bilet Duffel'de iptal edildi, müşteriye iade başlatıldı." };
}

export function cancelErrorMessage(status: number | null | undefined, code: string | null | undefined): string {
  if (status === 409 || code === 'CANCEL_NOT_AVAILABLE') {
    return "Bu bilet Duffel'de iptal edilemez. Sipariş ödenmemiş ya da uygun durumda değil, listeyi yenileyin.";
  }
  return "Duffel'de iptal edilemedi, biraz sonra yeniden deneyin.";
}
