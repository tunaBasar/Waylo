import type { CarUnavailable } from '@/api';
import { trT, type TFn } from '@/i18n/i18n';

/** "2026-12-05T10:00:00" -> "05.12". */
export function dayMonth(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}` : '';
}

/** Note under an unavailable car card (UX-FIXES-CONTRACT 8). */
export function unavailableNote(u: Pick<CarUnavailable, 'reason' | 'minDriverAge' | 'freeFrom' | 'freeUntil'>, t: TFn = trT): string {
  if (u.reason === 'DRIVER_TOO_YOUNG') return t('Sürücü yaşı en az {count} olmalı.', { count: u.minDriverAge ?? 18 });
  if (u.freeFrom && u.freeUntil) return t('Bu tarihlerde dolu. {from} - {to} arası müsait.', { from: dayMonth(u.freeFrom), to: dayMonth(u.freeUntil) });
  return t('Bu tarihlerde dolu.');
}

/** The free stretch the "Bu tarihleri ara" button searches, or null when there is none. */
export function freeWindow(u: Pick<CarUnavailable, 'freeFrom' | 'freeUntil'>): { pickupAt: string; returnAt: string } | null {
  return u.freeFrom && u.freeUntil ? { pickupAt: u.freeFrom, returnAt: u.freeUntil } : null;
}
