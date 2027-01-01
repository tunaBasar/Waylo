/**
 * What a voucher says about time, in plain words (persona round 01.01.2027): first the time the customer comes (car
 * pickup, bus departure, hotel check-in), then whether the code counts now ("20.01.2027 14:00 tarihinden itibaren geçerli"
 * instead of "Geçerli" before the scan accepts it), and the window of the scan only as a small note.
 * Import-free twin of mobile/src/features/orders/voucherWindow.ts; `fmt` formats an instant, `fmtLocal` an offsetless
 * local time, `fmtDay` a calendar day.
 */
export interface WindowVoucher { status: string; validFrom: string; validUntil: string }
export interface WindowItem { vertical?: string; pickupAt?: string | null; checkIn?: string | null }
type T = (text: string, values?: Record<string, string | number>) => string;
export interface WindowFormat { fmt: (iso: string) => string; fmtLocal: (iso: string) => string; fmtDay: (iso: string) => string }

export interface VoucherWindow {
  /** "Alış: 02.01.2027 09:00", null when the item has no start time. */
  start: string | null;
  /** status in words; an ACTIVE voucher before its window says from when it counts */
  status: string;
  /** "Kodun okutulabildiği süre: ... - ..." */
  note: string;
}

export function voucherWindow(v: WindowVoucher, item: WindowItem | null | undefined, statusText: string, nowMs: number, t: T, f: WindowFormat): VoucherWindow {
  let start: string | null = null;
  if (item?.vertical === 'CAR' && item.pickupAt) start = t('Alış: {when}', { when: f.fmtLocal(item.pickupAt) });
  else if (item?.vertical === 'BUS' && item.pickupAt) start = t('Kalkış: {when}', { when: f.fmtLocal(item.pickupAt) });
  else if (item?.vertical === 'HOTEL' && item.checkIn) start = t('Giriş: {when}', { when: f.fmtDay(item.checkIn) });
  else if (item?.vertical === 'TOUR' && item.pickupAt) start = t('Kalkış: {when}', { when: f.fmtLocal(item.pickupAt) });
  let status = statusText;
  if (v.status === 'ACTIVE') {
    const from = Date.parse(v.validFrom);
    const until = Date.parse(v.validUntil);
    if (Number.isFinite(from) && nowMs < from) status = t('{when} tarihinden itibaren geçerli', { when: f.fmt(v.validFrom) });
    else if (Number.isFinite(until) && nowMs > until) status = t('Kullanım süresi doldu');
  }
  // s4 item 10: a tour code is scanned at the start, on the departure day only; "12.02 00:00 - 13.02 00:00" read as two days
  const note = item?.vertical === 'TOUR' && item.pickupAt
    ? t('Kod kalkış günü ({day}) buluşmada okutulur. Turun sonraki günleri için yeniden okutmak gerekmez.', { day: f.fmtDay(item.pickupAt.slice(0, 10)) })
    : t('Kodun okutulabildiği süre: {from} - {until}', { from: f.fmt(v.validFrom), until: f.fmt(v.validUntil) });
  return { start, status, note };
}
