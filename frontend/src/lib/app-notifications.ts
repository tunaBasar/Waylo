export interface AppNotification {
  id: string;
  bookingId?: string | null;
  type: string;
  subject: string | null;
  body: string;
  status: string;
  createdAt: string;
  sentAt: string | null;
}

/** Notifications newer than the moment the panel was last opened. No read flag exists on the backend. */
export function unreadCount(list: AppNotification[], lastSeenIso: string | null): number {
  if (!lastSeenIso) return list.length;
  const seen = Date.parse(lastSeenIso);
  if (Number.isNaN(seen)) return list.length;
  return list.filter(n => Date.parse(n.createdAt) > seen).length;
}

/** "9+" style badge text; empty string when there is nothing to show. */
export function badgeText(count: number): string {
  if (count <= 0) return '';
  return count > 9 ? '9+' : String(count);
}

/** Where a click on a notification goes, decided by the Turkish subject (same rule as the mobile app). Null: no destination. */
export function notificationHref(n: Pick<AppNotification, 'subject' | 'bookingId'>): string | null {
  const subject = (n.subject ?? '').toLocaleLowerCase('tr-TR');
  if (subject.includes('arkadaşlık')) return '/friends';
  if (subject.includes('bölüşme daveti')) return '/split-invitations';
  const split = subject.includes('bölüşme') || subject.includes('pay ödeme');
  // y5: a company cancel ("Seferiniz iptal edildi", "Otel rezervasyonunuz iptal edildi", ...) and its refund open the order too
  const order = subject.startsWith('siparişiniz') || /iptal edildi|iade|cancelled|refund/u.test(subject);
  if (!split && !order) return null;
  return split && !n.bookingId ? '/split-invitations' : '/orders';
}

export function whenText(iso: string, locale = 'tr-TR'): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(locale, { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); // z7: "01.01.2027 09:20", two digits for the day
}
