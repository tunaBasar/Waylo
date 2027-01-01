/** Customer-facing cancellation texts (CANCELLATION-CONTRACT.md). Every text function takes `t` (default Turkish). */
import { trT, type TFn } from './i18n';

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
function fmtIstanbul(instant: string, tr: TFn = trT): string {
  const t = new Date(new Date(instant).getTime() + 3 * 3_600_000);
  // The date pattern comes from the dictionary: "17.01.2027" in Turkish, "17/01/2027" in English (as the app).
  const date = tr('{day}.{month}.{year}', { day: pad2(t.getUTCDate()), month: pad2(t.getUTCMonth() + 1), year: t.getUTCFullYear() });
  return `${date} ${pad2(t.getUTCHours())}:${pad2(t.getUTCMinutes())}`;
}

/** "2026-12-05" -> day before as "04.12.2026". */
function prevDayDmy(iso: string, t: TFn = trT): string {
  const dmy = isoToDmy(shiftIso(iso, 1));
  const [day, month, year] = dmy.split('.');
  // The date pattern comes from the dictionary: "17.01.2027" in Turkish, "17/01/2027" in English.
  return year ? t('{day}.{month}.{year}', { day, month, year }) : dmy;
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
  t: TFn = trT,
): string {
  if (policy === 'NON_REFUNDABLE') return t('İade edilmez');
  if (daysBefore == null || !checkIn) return t('Ücretsiz iptal koşulu için giriş tarihi seçin');
  const deadline = shiftIso(checkIn, daysBefore);
  if (deadline <= localTodayIso(now)) return t('İade edilmez (ücretsiz iptal süresi geçti)');
  // y10/y5/i2: rule and date in one sentence ("Girişten 1 gün öncesine, 23.01.2027 gün sonuna kadar ücretsiz iptal")
  return daysBefore > 0
    ? t('Girişten {count} gün öncesine, {date} gün sonuna kadar ücretsiz iptal', { count: daysBefore, date: prevDayDmy(deadline, t) })
    : t('{date} gün sonuna kadar ücretsiz iptal', { date: prevDayDmy(deadline, t) });
}

/** Order card (after booking), from the stored snapshot. No Turkish suffix is ever appended to a time. */
export function orderPolicyText(
  policy: string | null | undefined,
  hours: number | null | undefined,
  freeCancellationUntil: string | null | undefined,
  now: Date = new Date(),
  t: TFn = trT,
): string {
  if (policy === 'NON_REFUNDABLE') return t('İade edilmez');
  if (freeCancellationUntil) {
    if (new Date(freeCancellationUntil).getTime() <= now.getTime()) return t('İade edilmez (ücretsiz iptal süresi geçti)');
    const stamp = fmtIstanbul(freeCancellationUntil, t); // shown: "dd.MM.yyyy HH:mm", English "dd/MM/yyyy HH:mm"
    if (stamp.endsWith(' 00:00')) {
      // parsed from the Turkish form: the English date pattern has no dots (it crashed the English orders page)
      const [d, m, y] = fmtIstanbul(freeCancellationUntil).slice(0, 10).split('.');
      return t('{date} gün sonuna kadar ücretsiz iptal', { date: prevDayDmy(`${y}-${m}-${d}`, t) });
    }
    return policy === 'FREE_UNTIL' && hours != null
      ? t('Başlangıçtan {count} saat öncesine, {time} saatine kadar ücretsiz iptal', { count: hours, time: stamp })
      : t('{time} saatine kadar ücretsiz iptal', { time: stamp });
  }
  if (policy === 'FREE_UNTIL' && hours != null) return t('Başlangıçtan {count} saat öncesine kadar ücretsiz iptal', { count: hours });
  return t('Hizmet başlangıcına kadar ücretsiz iptal');
}

/** Amount format of the page language (the symbol as everywhere, never "TRY 13,800.00", persona i7): the dictionary answers "Ocak" in Turkish only (₺2.500,00 / ₺2,500.00). */
const moneyLocale = (t: TFn): string => (t('Ocak') === 'Ocak' ? 'tr-TR' : 'en-GB');

export function refundText(amount: number, currency: string, t: TFn = trT): string {
  if (!(amount > 0)) return t('İade yapılmayacak');
  const formatted = new Intl.NumberFormat(moneyLocale(t), { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(amount);
  return t('{amount} iade edilecek', { amount: formatted });
}

/**
 * Cancel dialog text (BUS-COMPLIANCE-CONTRACT.md section 5): money refund and, for a late bus cancellation, the
 * 6-month open ticket worth the amount paid for those tickets. Shown before the customer confirms.
 */
export function cancelPreviewText(totalRefund: number, currency: string,
  items: { outcome?: string | null; chargedAmount?: number | null }[] | null | undefined, t: TFn = trT): string {
  const open = (items ?? []).filter(i => i.outcome === 'OPEN_TICKET').reduce((s, i) => s + (i.chargedAmount ?? 0), 0);
  if (!(open > 0)) return refundText(totalRefund, currency, t);
  const fmt = (n: number) => new Intl.NumberFormat(moneyLocale(t), { style: 'currency', currency }).format(n);
  const ticket = t('Tam iade süresi geçtiği için para iadesi yapılmaz. {amount} tutarında, 6 ay geçerli ve tüm otobüs firmalarında kullanılabilen açık bilet verilecek.', { amount: fmt(open) });
  return totalRefund > 0 ? `${refundText(totalRefund, currency, t)}. ${ticket}` : ticket;
}

/** Reason codes of a blocked cancel in Turkish. */
export function cancelBlockedText(reason: string | null | undefined, t: TFn = trT): string {
  if (reason === 'DEPARTED') return t('Otobüs kalkış yaptı, bilet iptal edilemez.');
  return t('Bu sipariş iptal edilemez ({reason}).', { reason: reason ?? t('bilinmeyen neden') });
}

/** PERSONA-FIXES 9.4: the one refund sentence of screen, mail and help (`refund` is the formatted amount, "₺5.800,00"). */
export const REFUND_BANK_NOTE = 'Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir.';
export const refundDoneText = (refund: string, t: TFn = trT): string =>
  t('{amount} iade edildi. Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir.', { amount: refund });

/** Order item result after cancel, including the open ticket code (section 5.2). */
export function itemOutcomeText(outcome: string, refund: string, openTicketCode?: string | null, t: TFn = trT): string {
  if (outcome === 'REFUND') return refundDoneText(refund, t);
  if (outcome === 'NO_SHOW') return t('Gelinmedi, iade yapılmadı');
  if (outcome === 'OPEN_TICKET') return openTicketCode ? t('Açık bilet verildi: {code} (6 ay geçerli)', { code: openTicketCode }) : t('Açık bilet verildi (6 ay geçerli)');
  return t('İade yapılmadı');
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
  t: TFn = trT,
): string | null {
  if (!rule) return null;
  if (vertical === 'BUS') return busPolicyText(rule, startInstant, now, t);
  if (rule.policy === 'NON_REFUNDABLE') return t('İade edilmez');
  if (rule.policy !== 'FREE_UNTIL' || rule.freeHoursBefore == null) return t('Hizmet başlangıcına kadar ücretsiz iptal');
  const start = startInstant ? new Date(startInstant).getTime() : NaN;
  if (!Number.isNaN(start)) {
    const deadline = start - rule.freeHoursBefore * 3_600_000;
    if (deadline <= now.getTime()) return t('İade edilmez (ücretsiz iptal süresi geçti)');
    const time = fmtIstanbul(new Date(deadline).toISOString(), t);
    return vertical === 'CAR'
      ? t('Araç alışından {count} saat öncesine, {time} saatine kadar ücretsiz iptal', { count: rule.freeHoursBefore, time })
      : t('Kalkıştan {count} saat öncesine, {time} saatine kadar ücretsiz iptal', { count: rule.freeHoursBefore, time });
  }
  // Whole sentences per case: English cannot build "Araç alışından" / "Kalkıştan" + hours from parts.
  return vertical === 'CAR'
    ? t('Araç alışından {count} saat öncesine kadar ücretsiz iptal', { count: rule.freeHoursBefore })
    : t('Kalkıştan {count} saat öncesine kadar ücretsiz iptal', { count: rule.freeHoursBefore });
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
  startInstant?: string | null, now: Date = new Date(), t: TFn = trT): string | null {
  if (duffelFlight(vertical, request)) return t(AIRLINE_CANCEL_TEXT);
  if (vertical !== 'FLIGHT' && vertical !== 'CAR' && vertical !== 'BUS') return null;
  return platformPolicyText(vertical, rules[vertical], startInstant, now, t);
}

/** Order card line of an item: the airline sentence for a DUFFEL flight, else the stored snapshot (orderPolicyText). */
export function orderItemPolicyText(item: { vertical?: string | null; flight?: { supplier?: string | null } | null;
  cancellationPolicy?: string | null; cancelFreeHoursBefore?: number | null; freeCancellationUntil?: string | null }, now: Date = new Date(), t: TFn = trT): string {
  if (item.vertical === 'FLIGHT' && item.flight?.supplier === 'DUFFEL') return t(AIRLINE_CANCEL_TEXT);
  return orderPolicyText(item.cancellationPolicy, item.cancelFreeHoursBefore, item.freeCancellationUntil, now, t);
}

const OPEN_TICKET_SENTENCE = 'Sonrasında kalkışa kadar iptalde 6 ay geçerli açık bilet verilir, kalkıştan sonra iptal yapılamaz.';

/**
 * Bus rule (BUS-COMPLIANCE-CONTRACT.md section 5.1-5.3, Karayolu Taşıma Yön. md. 36/8): full refund until N hours before
 * departure, then a 6-month open ticket until departure, nothing after. N comes from GET /api/cancellation-policies.
 */
export function busPolicyText(rule: PlatformPolicy, startInstant?: string | null, now: Date = new Date(), t: TFn = trT): string {
  const hours = rule.policy === 'FREE_UNTIL' && rule.freeHoursBefore != null ? rule.freeHoursBefore : null;
  const start = startInstant ? new Date(startInstant).getTime() : NaN;
  if (!Number.isNaN(start)) {
    if (start <= now.getTime()) return t('Kalkış gerçekleşti, iptal yapılamaz');
    const deadline = hours == null ? start : start - hours * 3_600_000;
    if (deadline <= now.getTime()) return t('Tam iade süresi geçti: kalkışa kadar iptalde 6 ay geçerli açık bilet verilir');
    const time = fmtIstanbul(new Date(deadline).toISOString(), t);
    // y10/y5/i2: one sentence on list, seat form, cart, order, document and mail
    return `${hours == null ? t('{time} saatine kadar tam iade.', { time }) : t('Kalkıştan {count} saat öncesine, {time} saatine kadar tam iade.', { count: hours, time })} ${t(OPEN_TICKET_SENTENCE)}`;
  }
  return hours == null
    ? t('Kalkışa kadar tam iade')
    : `${t('Kalkıştan {count} saat öncesine kadar tam iade.', { count: hours })} ${t(OPEN_TICKET_SENTENCE)}`;
}

/**
 * y5 (Okan): what we know of the refund's way and what the customer can do, no invented day, same as the mail:
 * "İade bankanıza gönderildi (01.01.2027 12:10). Kartınıza yansıması bankanıza bağlıdır; bir hafta içinde görünmezse bize yazın."
 */
export function refundSentText(at: string | null | undefined, t: TFn = trT): string {
  const d = at ? new Date(at) : null;
  const when = d && !Number.isNaN(d.getTime())
    ? ` (${new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d).replace(',', '')})`
    : '';
  return t('İade bankanıza gönderildi{when}. Kartınıza yansıması bankanıza bağlıdır; bir hafta içinde görünmezse bize yazın.', { when });
}
