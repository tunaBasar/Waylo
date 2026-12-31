/**
 * Voucher chip of the partner order list. A voucher opens on the first day of the service (check-in, pick-up, departure,
 * 00:00 Istanbul, like the scan's "20.01.2027 00:00 itibarıyla geçerli olur"); before that day the list says so instead of
 * "Kullanılmadı".
 */
const TR_DAY = (iso: string) => iso.slice(0, 10).split('-').reverse().join('.');

/** Istanbul calendar day of an instant or a plain date. */
function istanbulDay(v: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const t = Date.parse(v);
  return Number.isNaN(t) ? v.slice(0, 10) : new Date(t + 3 * 3_600_000).toISOString().slice(0, 10);
}

export function voucherChipText(status: string, label: string, startsOn: string | null | undefined, today: string): string {
  if (status === 'ACTIVE' && startsOn) {
    const day = istanbulDay(startsOn);
    if (day > today) return `Voucher: ${TR_DAY(day)} itibarıyla geçerli`;
  }
  return `Voucher: ${label}`;
}
