/** Customer-facing cancellation texts (CANCELLATION-CONTRACT.md). */
const pad2 = (n: number) => String(n).padStart(2, '0');

/** "2026-12-01" -> "01.12.2026". */
function isoToDmy(iso: string): string {
  return `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
}

function shiftIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10);
}

function localTodayIso(now: Date): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/** Instant -> "dd.MM.yyyy HH:mm" in Europe/Istanbul (fixed UTC+3, no DST). */
function fmtIstanbul(instant: string): string {
  const t = new Date(new Date(instant).getTime() + 3 * 3_600_000);
  return `${pad2(t.getUTCDate())}.${pad2(t.getUTCMonth() + 1)}.${t.getUTCFullYear()} ${pad2(t.getUTCHours())}:${pad2(t.getUTCMinutes())}`;
}

/** "2026-12-05" -> day before as "04.12.2026". */
function prevDayDmy(iso: string): string {
  return isoToDmy(shiftIso(iso, 1));
}

/**
 * Hotel offer / quote (before booking). Free until D 00:00 Europe/Istanbul where D = checkIn - N days.
 * Never claims free cancellation without a date.
 */
export function offerPolicyText(
  policy: string | null | undefined,
  daysBefore: number | null | undefined,
  checkIn: string | null | undefined,
  now: Date = new Date(),
): string {
  if (policy === 'NON_REFUNDABLE') return 'İade edilmez';
  if (daysBefore == null || !checkIn) return 'Ücretsiz iptal koşulu için giriş tarihi seçin';
  const deadline = shiftIso(checkIn, daysBefore);
  if (deadline <= localTodayIso(now)) return 'İade edilmez (ücretsiz iptal süresi geçti)';
  return `${prevDayDmy(deadline)} gün sonuna kadar ücretsiz iptal`;
}

/** Order card (after booking), from the stored snapshot. No Turkish suffix is ever appended to a time. */
export function orderPolicyText(
  policy: string | null | undefined,
  hours: number | null | undefined,
  freeCancellationUntil: string | null | undefined,
  now: Date = new Date(),
): string {
  if (policy === 'NON_REFUNDABLE') return 'İade edilmez';
  if (freeCancellationUntil) {
    if (new Date(freeCancellationUntil).getTime() <= now.getTime()) return 'İade edilmez (ücretsiz iptal süresi geçti)';
    const stamp = fmtIstanbul(freeCancellationUntil); // "dd.MM.yyyy HH:mm"
    if (stamp.endsWith(' 00:00')) {
      const [d, m, y] = stamp.slice(0, 10).split('.');
      return `${prevDayDmy(`${y}-${m}-${d}`)} gün sonuna kadar ücretsiz iptal`;
    }
    return `${stamp} saatine kadar ücretsiz iptal`;
  }
  if (policy === 'FREE_UNTIL' && hours != null) return `Başlangıca ${hours} saat kalaya kadar ücretsiz iptal`;
  return 'Hizmet başlangıcına kadar ücretsiz iptal';
}

export function refundText(amount: number, currency: string): string {
  if (!(amount > 0)) return 'İade yapılmayacak';
  const formatted = new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(amount);
  return `${formatted} iade edilecek`;
}

/**
 * Cancel dialog text (BUS-COMPLIANCE-CONTRACT.md section 5): money refund and, for a late bus cancellation, the
 * 6-month open ticket worth the amount paid for those tickets. Shown before the customer confirms.
 */
export function cancelPreviewText(totalRefund: number, currency: string,
  items: { outcome?: string | null; chargedAmount?: number | null }[] | null | undefined): string {
  const open = (items ?? []).filter(i => i.outcome === 'OPEN_TICKET').reduce((s, i) => s + (i.chargedAmount ?? 0), 0);
  if (!(open > 0)) return refundText(totalRefund, currency);
  const fmt = (n: number) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(n);
  const ticket = `Tam iade süresi geçtiği için para iadesi yapılmaz. ${fmt(open)} tutarında, 6 ay geçerli ve tüm otobüs firmalarında kullanılabilen açık bilet verilecek.`;
  return totalRefund > 0 ? `${refundText(totalRefund, currency)}. ${ticket}` : ticket;
}

/** Reason codes of a blocked cancel in Turkish. */
export function cancelBlockedText(reason: string | null | undefined): string {
  if (reason === 'DEPARTED') return 'Otobüs kalkış yaptı, bilet iptal edilemez.';
  return `Bu sipariş iptal edilemez (${reason ?? 'bilinmeyen neden'}).`;
}

/** PERSONA-FIXES 9.4: the one refund sentence of screen, mail and help (`refund` is the formatted amount, "₺5.800,00"). */
export const REFUND_BANK_NOTE = 'Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir.';
export const refundDoneText = (refund: string): string => `${refund} iade edildi. ${REFUND_BANK_NOTE}`;

/** Order item result after cancel, including the open ticket code (section 5.2). */
export function itemOutcomeText(outcome: string, refund: string, openTicketCode?: string | null): string {
  if (outcome === 'REFUND') return refundDoneText(refund);
  if (outcome === 'NO_SHOW') return 'Gelinmedi, iade yapılmadı';
  if (outcome === 'OPEN_TICKET') return openTicketCode ? `Açık bilet verildi: ${openTicketCode} (6 ay geçerli)` : 'Açık bilet verildi (6 ay geçerli)';
  return 'İade yapılmadı';
}

export interface PlatformPolicy { policy: string | null; freeHoursBefore: number | null }
export type PlatformPolicies = Record<string, PlatformPolicy | undefined>;

/**
 * Rule shown before booking (USER-DECISIONS-0812 section 1.4) from GET /api/cancellation-policies.
 * With a known service start it shows the deadline in Istanbul time, otherwise the generic rule. Null without a rule.
 */
export function platformPolicyText(
  vertical: 'FLIGHT' | 'CAR' | 'BUS',
  rule: PlatformPolicy | null | undefined,
  startInstant?: string | null,
  now: Date = new Date(),
): string | null {
  if (!rule) return null;
  if (vertical === 'BUS') return busPolicyText(rule, startInstant, now);
  if (rule.policy === 'NON_REFUNDABLE') return 'İade edilmez';
  if (rule.policy !== 'FREE_UNTIL' || rule.freeHoursBefore == null) return 'Hizmet başlangıcına kadar ücretsiz iptal';
  const start = startInstant ? new Date(startInstant).getTime() : NaN;
  if (!Number.isNaN(start)) {
    const deadline = start - rule.freeHoursBefore * 3_600_000;
    if (deadline <= now.getTime()) return 'İade edilmez (ücretsiz iptal süresi geçti)';
    return `${fmtIstanbul(new Date(deadline).toISOString())} saatine kadar ücretsiz iptal`;
  }
  const word = vertical === 'CAR' ? 'Teslimden' : 'Kalkıştan';
  return `${word} ${rule.freeHoursBefore} saat öncesine kadar ücretsiz iptal`;
}

/** DUFFEL-ADAPTER-CONTRACT 3.5: a DUFFEL flight follows the airline's fare rules, the same sentence on cart, order and mail. */
export const AIRLINE_CANCEL_TEXT = 'Havayolunun ücret kurallarına göre iptal ve iade';

/** A cart item / offer of a DUFFEL flight (DFL. offer id or supplier DUFFEL). */
const duffelFlight = (vertical: string, o: { offerId?: unknown; supplier?: unknown } | null | undefined): boolean =>
  vertical === 'FLIGHT' && !!o && ((typeof o.offerId === 'string' && o.offerId.trim().startsWith('DFL.')) || o.supplier === 'DUFFEL');

/**
 * PERSONA-FIXES (live 31.12): the cancellation line of a cart item. DUFFEL flights get the airline sentence (never the
 * platform's FLIGHT_DUFFEL / FLIGHT rule, which promised a Waylo free cancellation); other items the platform rule of
 * their vertical, nothing while the rules are not loaded yet.
 */
export function cartItemPolicyText(vertical: string, request: Record<string, unknown>, rules: PlatformPolicies,
  startInstant?: string | null, now: Date = new Date()): string | null {
  if (duffelFlight(vertical, request)) return AIRLINE_CANCEL_TEXT;
  if (vertical !== 'FLIGHT' && vertical !== 'CAR' && vertical !== 'BUS') return null;
  return platformPolicyText(vertical, rules[vertical], startInstant, now);
}

/** Order card line of an item: the airline sentence for a DUFFEL flight, else the stored snapshot (orderPolicyText). */
export function orderItemPolicyText(item: { vertical?: string | null; flight?: { supplier?: string | null } | null;
  cancellationPolicy?: string | null; cancelFreeHoursBefore?: number | null; freeCancellationUntil?: string | null }, now: Date = new Date()): string {
  if (item.vertical === 'FLIGHT' && item.flight?.supplier === 'DUFFEL') return AIRLINE_CANCEL_TEXT;
  return orderPolicyText(item.cancellationPolicy, item.cancelFreeHoursBefore, item.freeCancellationUntil, now);
}

const OPEN_TICKET_SENTENCE = 'Sonrasında kalkışa kadar iptalde 6 ay geçerli açık bilet verilir, kalkıştan sonra iptal yapılamaz.';

/**
 * Bus rule (BUS-COMPLIANCE-CONTRACT.md section 5.1-5.3, Karayolu Taşıma Yön. md. 36/8): full refund until N hours before
 * departure, then a 6-month open ticket until departure, nothing after. N comes from GET /api/cancellation-policies.
 */
export function busPolicyText(rule: PlatformPolicy, startInstant?: string | null, now: Date = new Date()): string {
  const hours = rule.policy === 'FREE_UNTIL' && rule.freeHoursBefore != null ? rule.freeHoursBefore : null;
  const start = startInstant ? new Date(startInstant).getTime() : NaN;
  if (!Number.isNaN(start)) {
    if (start <= now.getTime()) return 'Kalkış gerçekleşti, iptal yapılamaz';
    const deadline = hours == null ? start : start - hours * 3_600_000;
    if (deadline <= now.getTime()) return 'Tam iade süresi geçti: kalkışa kadar iptalde 6 ay geçerli açık bilet verilir';
    return `${fmtIstanbul(new Date(deadline).toISOString())} saatine kadar tam iade. ${OPEN_TICKET_SENTENCE}`;
  }
  return hours == null
    ? 'Kalkışa kadar tam iade'
    : `Kalkıştan ${hours} saat öncesine kadar tam iade. ${OPEN_TICKET_SENTENCE}`;
}