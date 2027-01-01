import type { AppNotification } from './api';

export type NotificationTarget =
  | { kind: 'friends' }
  | { kind: 'split-invitations' }
  | { kind: 'order'; orderId: string }
  | { kind: 'orders' };

/**
 * Where a tap on a notification goes. The DTO has no category field, so the backend subject decides
 * (texts: FriendEventListener, SplitTexts, OrderEventListener). bookingId carries the order id for
 * order and split notifications. Null for notifications that have no destination (e.g. security mails).
 */
export function notificationTarget(n: Pick<AppNotification, 'subject' | 'bookingId'>): NotificationTarget | null {
  const subject = (n.subject ?? '').toLocaleLowerCase('tr-TR');
  if (subject.includes('arkadaşlık')) return { kind: 'friends' };
  if (subject.includes('bölüşme daveti')) return { kind: 'split-invitations' };
  const split = subject.includes('bölüşme') || subject.includes('pay ödeme');
  // y5: a company cancel ("Seferiniz iptal edildi", "Otel rezervasyonunuz iptal edildi", ...) and its refund open the order too
  const order = subject.startsWith('siparişiniz') || /iptal edildi|iade|cancelled|refund/u.test(subject);
  if (!split && !order) return null;
  return n.bookingId ? { kind: 'order', orderId: n.bookingId } : split ? { kind: 'split-invitations' } : { kind: 'orders' };
}

export function notificationHref(t: NotificationTarget): string {
  switch (t.kind) {
    case 'friends': return '/friends';
    case 'split-invitations': return '/split-invitations';
    case 'order': return `/orders/${encodeURIComponent(t.orderId)}`;
    default: return '/orders';
  }
}
