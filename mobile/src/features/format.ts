import { trT, type TFn } from '@/i18n/i18n';
import { getActiveLocale, isTurkishLocale } from '@/i18n/activeLocale';

const verticalNames = (t: TFn): Record<string, string> => ({ HOTEL: t('Otel'), CAR: t('Araç'), FLIGHT: t('Uçuş'), BUS: t('Otobüs') });
export const VERTICAL_TR: Record<string, string> = verticalNames(trT);
export const verticalText = (v: string, t: TFn = trT) => verticalNames(t)[v] ?? v;

/** `locale` is the language's number locale (useT().locale); the default keeps today's Turkish text. */
export const money = (v: number, currency: string, locale = getActiveLocale()) => {
  try { return new Intl.NumberFormat(locale, isTurkishLocale(locale) ? { style: 'currency', currency } : { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(v); }
  catch { return `${v.toFixed(2)} ${currency}`; }
};

/**
 * Date-time for display in Europe/Istanbul as "dd.MM.yyyy HH:mm".
 * - Instants with "Z" or an offset (flights, vouchers) are converted to Istanbul time (UTC+3, no DST since 2016).
 * - Offsetless local date-times ("2026-11-06T09:00:00", car/bus local times) are shown as is.
 * Walkthrough 2026-11-26: slicing an instant showed an 11:45 departure as 08:45.
 */
export function fmtLocal(iso: string | null | undefined, locale = getActiveLocale()): string {
  if (!iso) return '';
  const sep = isTurkishLocale(locale) ? '.' : '/';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/);
  if (!m) return iso;
  if (!m[6]) return `${m[3]}${sep}${m[2]}${sep}${m[1]} ${m[4]}:${m[5]}`;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const d = new Date(t + 3 * 3_600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}${sep}${p(d.getUTCMonth() + 1)}${sep}${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/** Same labels as the web order page. */
const voucherStatuses = (t: TFn): Record<string, string> => ({
  ACTIVE: t('Geçerli'), REDEEMED: t('Kullanıldı'), VOID: t('İptal edildi'), NO_SHOW: t('Gelinmedi'),
});
export const VOUCHER_STATUS_TR: Record<string, string> = voucherStatuses(trT);
export const voucherStatusText = (s: string, t: TFn = trT) => voucherStatuses(t)[s] ?? s;

const orderStatuses = (t: TFn): Record<string, string> => ({
  PENDING: t('Ödeme bekleniyor'), CONFIRMED: t('Onaylandı'), CANCELLED: t('İptal edildi'), EXPIRED: t('Süresi doldu'),
});
export const ORDER_STATUS_TR: Record<string, string> = orderStatuses(trT);

const orderExpiredNote = (t: TFn) => t('Ödeme süresi içinde tamamlanmadığı için sizin için ayrılan yerler bırakıldı. Bu sipariş artık ödenemez, lütfen yeniden arama yapın.');
export const ORDER_EXPIRED_NOTE = orderExpiredNote(trT);

/** Known statuses get a Turkish label, unknown future ones show raw in a neutral badge. */
export function orderStatusInfo(status: string, t: TFn = trT): { label: string; known: boolean; note: string | null } {
  const label = orderStatuses(t)[status];
  return { label: label ?? status, known: label !== undefined, note: status === 'EXPIRED' ? orderExpiredNote(t) : null };
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** "2026-12-01" -> "01.12.2026". */
function isoToDmy(iso: string): string {
  const sep = isTurkishLocale() ? '.' : '/';
  return `${iso.slice(8, 10)}${sep}${iso.slice(5, 7)}${sep}${iso.slice(0, 4)}`;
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
  const sep = isTurkishLocale() ? '.' : '/';
  return `${pad2(t.getUTCDate())}${sep}${pad2(t.getUTCMonth() + 1)}${sep}${t.getUTCFullYear()} ${pad2(t.getUTCHours())}:${pad2(t.getUTCMinutes())}`;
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
  t: TFn = trT,
): string {
  if (policy === 'NON_REFUNDABLE') return t('İade edilmez');
  if (daysBefore == null || !checkIn) return t('Ücretsiz iptal koşulu için giriş tarihi seçin');
  const deadline = shiftIso(checkIn, daysBefore);
  if (deadline <= localTodayIso(now)) return t('İade edilmez (ücretsiz iptal süresi geçti)');
  // y10/y5/i2: rule and date in one sentence ("Girişten 1 gün öncesine, 23.01.2027 gün sonuna kadar ücretsiz iptal")
  return daysBefore > 0
    ? t('Girişten {count} gün öncesine, {date} gün sonuna kadar ücretsiz iptal', { count: daysBefore, date: prevDayDmy(deadline) })
    : t('{date} gün sonuna kadar ücretsiz iptal', { date: prevDayDmy(deadline) });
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
    const stamp = fmtIstanbul(freeCancellationUntil); // "dd.MM.yyyy HH:mm"
    if (stamp.endsWith(' 00:00')) {
      const [d, m, y] = stamp.slice(0, 10).split(/[./]/); // English uses "/" (it crashed the English order card)
      return t('{date} gün sonuna kadar ücretsiz iptal', { date: prevDayDmy(`${y}-${m}-${d}`) });
    }
    return policy === 'FREE_UNTIL' && hours != null
      ? t('Başlangıçtan {count} saat öncesine, {time} saatine kadar ücretsiz iptal', { count: hours, time: stamp })
      : t('{stamp} saatine kadar ücretsiz iptal', { stamp });
  }
  if (policy === 'FREE_UNTIL' && hours != null) return t('Başlangıçtan {count} saat öncesine kadar ücretsiz iptal', { count: hours });
  return t('Hizmet başlangıcına kadar ücretsiz iptal');
}

export function refundText(amount: number, currency: string, t: TFn = trT, locale = 'tr-TR'): string {
  return amount > 0 ? t('{amount} iade edilecek', { amount: money(amount, currency, locale) }) : t('İade yapılmayacak');
}

/** Cancel dialog (BUS-COMPLIANCE-CONTRACT.md section 5), same texts as the web: refund and/or the 6-month open ticket. */
export function cancelPreviewText(totalRefund: number, currency: string,
  items: { outcome?: string | null; chargedAmount?: number | null }[] | null | undefined, t: TFn = trT, locale = 'tr-TR'): string {
  const open = (items ?? []).filter((i) => i.outcome === 'OPEN_TICKET').reduce((sum, i) => sum + (i.chargedAmount ?? 0), 0);
  if (!(open > 0)) return refundText(totalRefund, currency, t, locale);
  const ticket = t('Tam iade süresi geçtiği için para iadesi yapılmaz. {amount} tutarında, 6 ay geçerli ve tüm otobüs firmalarında kullanılabilen açık bilet verilecek.', { amount: money(open, currency, locale) });
  return totalRefund > 0 ? `${refundText(totalRefund, currency, t, locale)}. ${ticket}` : ticket;
}

export function cancelBlockedText(reason: string | null | undefined, t: TFn = trT): string {
  if (reason === 'DEPARTED') return t('Otobüs kalkış yaptı, bilet iptal edilemez.');
  return t('Bu sipariş iptal edilemez ({reason}).', { reason: reason ?? t('bilinmeyen neden') });
}

/** PERSONA-FIXES 9.4: the one refund sentence of screen, mail and help (same as frontend/src/lib/cancellation.ts). */
const refundBankNote = (t: TFn) => t('Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir.');
export const REFUND_BANK_NOTE = refundBankNote(trT);
export const refundDoneText = (refund: string, t: TFn = trT): string => `${t('{amount} iade edildi.', { amount: refund })} ${refundBankNote(t)}`;

/** Order item result after cancel, with the open ticket code (section 5.2). */
export function itemOutcomeText(outcome: string, refund: string, openTicketCode?: string | null, t: TFn = trT): string {
  if (outcome === 'REFUND') return refundDoneText(refund, t);
  if (outcome === 'NO_SHOW') return t('Gelinmedi, iade yapılmadı');
  if (outcome === 'OPEN_TICKET') return openTicketCode ? t('Açık bilet verildi: {code} (6 ay geçerli)', { code: openTicketCode }) : t('Açık bilet verildi (6 ay geçerli)');
  return t('İade yapılmadı');
}

/** Display only: old hotel orders stored "2026-11-27-2026-11-29, 2 gece, 1 oda". Shows the leading ISO range as dd.MM.yyyy-dd.MM.yyyy. */
export function displayItemText(text: string | null | undefined, t?: (text: string, values?: Readonly<Record<string, string | number>>) => string): string {
  if (!text) return '';
  const dated = text.replace(/^(\d{4})-(\d{2})-(\d{2})-(\d{4})-(\d{2})-(\d{2})(?=\D|$)/, '$3.$2.$1-$6.$5.$4');
  // DECISIONS-3112 9.2: the counted words of the stored line ("2 gece, 1 oda") follow the page language; names stay as stored.
  if (!t) return dated;
  const counted = dated.replace(/(\d+) (gece|oda|yetişkin|çocuk|bebek|koltuk|kişi|yolcu|gün)(?![\p{L}])/gu, (_m, n: string, w: string) => t(`{count} ${w}`, { count: Number(n) }));
  // Bus and flight lines of package-booking (busDescription, flightDescription): ", biniş <stop>" and ", koltuk 1, 2" /
  // ", koltuk 12A" at the end. The stop name stays as stored (same frames as the mails, CountWords.java).
  // English page: the dates the line carries ("07.01.2027 21:00") get slashes, like the rest of the page
  const english = t('biniş {stop}', { stop: 'x' }) !== 'biniş x';
  const dates = english ? counted.replace(/(\d{2})\.(\d{2})\.(\d{4})(?!\d)/g, '$1/$2/$3') : counted;
  // Car line "Renault Clio veya benzeri (Ekonomi, Manuel)": "or similar", the class and the gearbox follow the language,
  // the model stays as stored
  const car = dates.replace(/^(.+?) veya benzeri \(([^,()]+)(?:, ([^,()]+))?\)/u, (_m, model: string, cls: string, gear?: string) =>
    gear ? t('{model} veya benzeri ({carClass}, {gearbox})', { model, carClass: t(cls), gearbox: t(gear) })
      : t('{model} veya benzeri ({carClass})', { model, carClass: t(cls) }));
  return car
    .replace(/, biniş (.+?)(?=, koltuk |$)/u, (_m, stop: string) => `, ${t('biniş {stop}', { stop })}`)
    .replace(/, koltuk ([0-9A-Z]+(?:, [0-9A-Z]+)*)$/u, (_m, seats: string) => `, ${t('koltuk {seats}', { seats, count: seats.split(', ').length })}`);
}

const mealPlans = (t: TFn): Record<string, string> => ({
  ROOM_ONLY: t('Sadece oda'), BREAKFAST: t('Kahvaltı dahil'), HALF_BOARD: t('Yarım pansiyon'),
  FULL_BOARD: t('Tam pansiyon'), ALL_INCLUSIVE: t('Her şey dahil'),
});
export const MEAL_PLAN_TR: Record<string, string> = mealPlans(trT);
export const mealPlanText = (code: string, t: TFn = trT) => mealPlans(t)[code] ?? code;

const fold = (v: string) => v.replace(/İ/g, 'i').replace(/I/g, 'ı').toLocaleLowerCase('tr-TR').replace(/ı/g, 'i')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ç/g, 'c').replace(/ö/g, 'o').replace(/ü/g, 'u');

/** "Rate plan · meal plan · N gece", skipping the meal text when the rate plan name already says it. */
export function offerSubtitle(ratePlanName: string, mealPlan: string, nights: number, t: TFn = trT): string {
  const meal = mealPlanText(mealPlan, t);
  const parts = [ratePlanName];
  if (!fold(ratePlanName).includes(fold(meal))) parts.push(meal);
  parts.push(t('{count} gece', { count: nights }));
  return parts.join(' · ');
}

export interface PlatformPolicy { policy: string | null; freeHoursBefore: number | null }
export type PlatformPolicies = Record<string, PlatformPolicy | undefined>;

/** Rule before booking (USER-DECISIONS-0812 section 1.4), from GET /api/cancellation-policies. Same wording as web. */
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
    const time = fmtIstanbul(new Date(deadline).toISOString());
    return vertical === 'CAR'
      ? t('Araç alışından {count} saat öncesine, {time} saatine kadar ücretsiz iptal', { count: rule.freeHoursBefore, time })
      : t('Kalkıştan {count} saat öncesine, {time} saatine kadar ücretsiz iptal', { count: rule.freeHoursBefore, time });
  }
  return vertical === 'CAR' ? t('Araç alışından {count} saat öncesine kadar ücretsiz iptal', { count: rule.freeHoursBefore })
    : t('Kalkıştan {count} saat öncesine kadar ücretsiz iptal', { count: rule.freeHoursBefore });
}

/** DUFFEL-ADAPTER-CONTRACT 3.5: a DUFFEL flight follows the airline's fare rules, the same sentence on cart, order and mail. */
const airlineCancelText = (t: TFn) => t('Havayolunun ücret kurallarına göre iptal ve iade');
export const AIRLINE_CANCEL_TEXT = airlineCancelText(trT);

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
  if (duffelFlight(vertical, request)) return airlineCancelText(t);
  if (vertical !== 'FLIGHT' && vertical !== 'CAR' && vertical !== 'BUS') return null;
  return platformPolicyText(vertical, rules[vertical], startInstant, now, t);
}

/** Order card line of an item: the airline sentence for a DUFFEL flight, else the stored snapshot (orderPolicyText). */
export function orderItemPolicyText(item: { vertical?: string | null; flight?: { supplier?: string | null } | null;
  cancellationPolicy?: string | null; cancelFreeHoursBefore?: number | null; freeCancellationUntil?: string | null }, now: Date = new Date(), t: TFn = trT): string {
  if (item.vertical === 'FLIGHT' && item.flight?.supplier === 'DUFFEL') return airlineCancelText(t);
  return orderPolicyText(item.cancellationPolicy, item.cancelFreeHoursBefore, item.freeCancellationUntil, now, t);
}

const openTicketSentence = (t: TFn) => t('Sonrasında kalkışa kadar iptalde 6 ay geçerli açık bilet verilir, kalkıştan sonra iptal yapılamaz.');

/** Bus rule (BUS-COMPLIANCE-CONTRACT.md 5.1-5.3), same texts as the web: full refund, then open ticket, nothing after departure. */
export function busPolicyText(rule: PlatformPolicy, startInstant?: string | null, now: Date = new Date(), t: TFn = trT): string {
  const hours = rule.policy === 'FREE_UNTIL' && rule.freeHoursBefore != null ? rule.freeHoursBefore : null;
  const start = startInstant ? new Date(startInstant).getTime() : NaN;
  if (!Number.isNaN(start)) {
    if (start <= now.getTime()) return t('Kalkış gerçekleşti, iptal yapılamaz');
    const deadline = hours == null ? start : start - hours * 3_600_000;
    if (deadline <= now.getTime()) return t('Tam iade süresi geçti: kalkışa kadar iptalde 6 ay geçerli açık bilet verilir');
    const time = fmtIstanbul(new Date(deadline).toISOString());
    return `${hours == null ? t('{stamp} saatine kadar tam iade.', { stamp: time }) : t('Kalkıştan {count} saat öncesine, {time} saatine kadar tam iade.', { count: hours, time })} ${openTicketSentence(t)}`;
  }
  return hours == null ? t('Kalkışa kadar tam iade') : `${t('Kalkıştan {count} saat öncesine kadar tam iade.', { count: hours })} ${openTicketSentence(t)}`;
}

const taxTypes = (t: TFn): Record<string, string> => ({ KDV: t('KDV'), KONAKLAMA_VERGISI: t('Konaklama vergisi') });

/** "KDV 1.000,00 TL · Konaklama vergisi 100,00 TL"; empty string without lines (TAX-ADMIN-CONTRACT.md section 4). */
export function taxLinesText(lines: { type: string; amount: number }[] | null | undefined, currency = 'TRY', t: TFn = trT, locale = 'tr-TR'): string {
  if (!lines || lines.length === 0) return '';
  const unit = currency === 'TRY' ? 'TL' : currency;
  const names = taxTypes(t);
  return lines.map((l) => `${names[l.type] ?? l.type} ${l.amount.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${unit}`).join(' · ');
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
