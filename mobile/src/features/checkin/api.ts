import { api } from '@/api';
import { trT, type TFn } from '@/i18n/i18n';

export interface OrderCheckin { id: string; orderItemId: string; seatNumber: string | null; status: string; checkedInAt: string | null }

export const checkinApi = {
  mine: () => api.get<OrderCheckin[]>('/api/checkins/me'),
  checkIn: (orderItemId: string) => api.post<OrderCheckin>(`/api/checkins/order-items/${encodeURIComponent(orderItemId)}`, {}),
};

/** Mirrors frontend/src/lib/checkin.ts (CHECKIN-CONTRACT.md): departure-24h .. departure-1h inclusive, INTERNAL supplier only. */
export function checkinWindow(departureAt: string, now: number, supplier?: string | null, itemCancelled = false, boarded = false, t: TFn = trT): { open: boolean; reason: string | null } {
  if (supplier && supplier !== 'INTERNAL') return { open: false, reason: t('Bu uçuşun check-in işlemi havayolunda yapılır') };
  if (itemCancelled) return { open: false, reason: t('İptal edilen bilet için check-in yapılamaz') };
  if (boarded) return { open: false, reason: t('Uçuşa binildi') };
  const dep = Date.parse(departureAt);
  if (Number.isNaN(dep)) return { open: false, reason: t('Kalkış saati bilinmiyor') };
  if (now < dep - 24 * 3600_000) return { open: false, reason: t('Online check-in kalkıştan 24 saat önce açılır') };
  if (now > dep - 3600_000) return { open: false, reason: t('Online check-in kalkıştan 1 saat önce kapanır') };
  return { open: true, reason: null };
}

/** D67-D71: a paid order with a checked-in flight cannot be cancelled. Mirrors frontend/src/lib/checkin.ts. */
export const checkedInNoCancelText = (t: TFn = trT) => t('Check-in yapıldı, bu uçuş artık iptal edilemez.');
export const CHECKED_IN_NO_CANCEL_TEXT = checkedInNoCancelText(trT);

const CHECKIN_DONE = ['CHECKED_IN', 'BOARDING_PASS_ISSUED', 'BOARDED'];

export function hasCheckedInFlight(
  items: readonly { id: string; vertical: string }[],
  checkins: readonly { orderItemId: string; status: string }[] | null | undefined,
): boolean {
  if (!checkins) return false;
  return items.some((i) => i.vertical === 'FLIGHT' && checkins.some((c) => c.orderItemId === i.id && CHECKIN_DONE.includes(c.status)));
}
