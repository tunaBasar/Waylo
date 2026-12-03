import type { CarUnavailable } from '@/api';

/** "2026-12-05T10:00:00" -> "05.12". */
export function dayMonth(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}` : '';
}

/** Note under an unavailable car card (UX-FIXES-CONTRACT 8). */
export function unavailableNote(u: Pick<CarUnavailable, 'reason' | 'minDriverAge' | 'freeFrom' | 'freeUntil'>): string {
  if (u.reason === 'DRIVER_TOO_YOUNG') return `Sürücü yaşı en az ${u.minDriverAge ?? 18} olmalı.`;
  if (u.freeFrom && u.freeUntil) return `Bu tarihlerde dolu. ${dayMonth(u.freeFrom)} - ${dayMonth(u.freeUntil)} arası müsait.`;
  return 'Bu tarihlerde dolu.';
}

/** The free stretch the "Bu tarihleri ara" button searches, or null when there is none. */
export function freeWindow(u: Pick<CarUnavailable, 'freeFrom' | 'freeUntil'>): { pickupAt: string; returnAt: string } | null {
  return u.freeFrom && u.freeUntil ? { pickupAt: u.freeFrom, returnAt: u.freeUntil } : null;
}
