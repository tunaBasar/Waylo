/** Branch opening hours for the car search. Backend rule (RentalRules.within): open <= time <= close. */
import { trT, type TFn } from '@/i18n/i18n';

export interface BranchHours { openTime?: string; closeTime?: string }
export interface HoursWindow { open: string; close: string }

export function toMinutes(t: string): number {
  const m = /^(\d{1,2}):(\d{2})/.exec(t ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
}

const hhmm = (min: number): string => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Widest window of the given branches (a city search spans several). Null without usable hours. */
export function hoursWindow(branches: BranchHours[]): HoursWindow | null {
  const usable = branches.map((b) => [toMinutes(b.openTime ?? ''), toMinutes(b.closeTime ?? '')]).filter(([o, c]) => !Number.isNaN(o) && !Number.isNaN(c) && c > o);
  if (usable.length === 0) return null;
  return { open: hhmm(Math.min(...usable.map((u) => u[0]))), close: hhmm(Math.max(...usable.map((u) => u[1]))) };
}

/** Moves a date's time into the window (half-hour grid), keeping the day. */
export function clampDate(d: Date, w: HoursWindow | null): { date: Date; changed: boolean } {
  if (!w) return { date: d, changed: false };
  const o = toMinutes(w.open);
  const c = toMinutes(w.close);
  const t = d.getHours() * 60 + d.getMinutes();
  if (t >= o && t <= c) return { date: d, changed: false };
  const target = t < o ? Math.ceil(o / 30) * 30 : Math.floor(c / 30) * 30;
  const next = new Date(d);
  next.setHours(Math.floor(target / 60), target % 60, 0, 0);
  return { date: next, changed: true };
}

export function hoursNote(w: HoursWindow, adjustedTo: string, t: TFn = trT): string {
  return t('Şube {open}–{close} arası açık, saat {time} olarak ayarlandı.', { open: w.open, close: w.close, time: adjustedTo });
}

export function closedReasonText(w: HoursWindow | null, t: TFn = trT): string {
  return w ? t('Seçtiğiniz saat şube çalışma saatleri ({open}–{close}) dışında.', { open: w.open, close: w.close }) : t('Seçtiğiniz saat şube çalışma saatleri dışında.');
}

export const timeText = (d: Date): string => hhmm(d.getHours() * 60 + d.getMinutes());

/** "Şube çalışma saatleri: 09:00–18:00" (empty without a window). */
export function hoursLine(w: HoursWindow | null, t: TFn = trT): string {
  return w ? t('Şube çalışma saatleri: {open}–{close}', { open: w.open, close: w.close }) : '';
}

/** Stay default times squeezed into the pickup and return branch windows (user-chosen times are never passed here). */
export function fitCarTimes(base: { pickupAt: Date; returnAt: Date }, pickupWindow: HoursWindow | null, returnWindow: HoursWindow | null): { pickupAt: Date; returnAt: Date } {
  return { pickupAt: clampDate(base.pickupAt, pickupWindow).date, returnAt: clampDate(base.returnAt, returnWindow).date };
}

/** The nearest valid time on the same day when `d` is outside the window, otherwise null. */
export function timeFix(d: Date, w: HoursWindow | null): Date | null {
  const r = clampDate(d, w);
  return r.changed ? r.date : null;
}

/** "Saati 09:00 olarak değiştir" */
export function fixButtonText(time: string, t: TFn = trT): string {
  return t('Saati {time} olarak değiştir', { time });
}
