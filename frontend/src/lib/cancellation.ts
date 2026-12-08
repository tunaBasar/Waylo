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