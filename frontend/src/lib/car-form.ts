/**
 * Car search form helpers: branch opening hours for the time pickers and the single promo code field.
 * Pure and import-free so node tests can load it. Backend rule (RentalRules.within): open <= time <= close.
 */
import type { TFn } from './i18n';

/** Turkish default of the texts below (import-free at runtime). */
const trT: TFn = (text, values) => text.replace(/\{(\w+)\}/g, (all, k: string) => (values && k in values ? String(values[k]) : all));

export interface BranchHours { openTime?: string; closeTime?: string }
export interface HoursWindow { open: string; close: string }

const STEP = 30;

/** "09:00:00" or "09:00" -> minutes after midnight, NaN when malformed. */
export function toMinutes(t: string): number {
  const m = /^(\d{1,2}):(\d{2})/.exec(t ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
}

export function fromMinutes(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

/** The widest window of the given branches (a city search spans several). Null without usable hours. */
export function hoursWindow(branches: BranchHours[]): HoursWindow | null {
  const usable = branches.map(b => [toMinutes(b.openTime ?? ''), toMinutes(b.closeTime ?? '')]).filter(([o, c]) => !Number.isNaN(o) && !Number.isNaN(c) && c > o);
  if (usable.length === 0) return null;
  return { open: fromMinutes(Math.min(...usable.map(u => u[0]))), close: fromMinutes(Math.max(...usable.map(u => u[1]))) };
}

/** Only the half-hour slots inside the window (all slots without a window). */
export function slotsWithin(slots: string[], w: HoursWindow | null): string[] {
  if (!w) return slots;
  const o = toMinutes(w.open);
  const c = toMinutes(w.close);
  return slots.filter(s => toMinutes(s) >= o && toMinutes(s) <= c);
}

/** The nearest valid half-hour slot: before opening -> first slot at or after opening, after closing -> last slot at or before closing. */
export function clampToWindow(time: string, w: HoursWindow | null): { time: string; changed: boolean } {
  if (!w) return { time, changed: false };
  const o = toMinutes(w.open);
  const c = toMinutes(w.close);
  const t = toMinutes(time);
  if (Number.isNaN(t) || (t >= o && t <= c)) return { time, changed: false };
  const first = Math.ceil(o / STEP) * STEP;
  const last = Math.floor(c / STEP) * STEP;
  return { time: fromMinutes(t < o ? first : last), changed: true };
}

/** "Şube 09:00–18:00 arası açık, saat 09:00 olarak ayarlandı." */
export function hoursNote(w: HoursWindow, adjustedTo: string, t: TFn = trT): string {
  return t('Şube {open}–{close} arası açık, saat {time} olarak ayarlandı.', { open: w.open, close: w.close, time: adjustedTo });
}

/** Why a search came back empty or was refused for the chosen time (OUTSIDE_BRANCH_HOURS). */
export function closedReasonText(w: HoursWindow | null, t: TFn = trT): string {
  return w ? t('Seçtiğiniz saat şube çalışma saatleri ({open}–{close}) dışında.', { open: w.open, close: w.close }) : t('Seçtiğiniz saat şube çalışma saatleri dışında.');
}

/** The promo code is asked once, on the opened offer only: any other card never sends it. */
export function promoForOffer(code: string, openKey: string | null, offerKey: string): string | undefined {
  const c = code.trim();
  return c && openKey === offerKey ? c : undefined;
}

export interface CarTimes { pickupDate: string; pickupTime: string; returnDate: string; returnTime: string }

/** "Şube çalışma saatleri: 09:00–18:00" (empty without a window). */
export function hoursLine(w: HoursWindow | null, t: TFn = trT): string {
  return w ? t('Şube çalışma saatleri: {open}–{close}', { open: w.open, close: w.close }) : '';
}

/** Stay defaults (12:00 / 10:00) squeezed into the pickup and return branch windows. Dates and unknown windows stay as they are. */
export function fitCarTimes(base: CarTimes, pickupWindow: HoursWindow | null, returnWindow: HoursWindow | null): CarTimes {
  return {
    ...base,
    pickupTime: clampToWindow(base.pickupTime, pickupWindow).time,
    returnTime: clampToWindow(base.returnTime, returnWindow).time,
  };
}

/** The nearest valid slot when `time` is outside the window, otherwise null (nothing to fix). */
export function timeFix(time: string, w: HoursWindow | null): string | null {
  const r = clampToWindow(time, w);
  return r.changed ? r.time : null;
}

/** "Saati 09:00 olarak değiştir" */
export function fixButtonText(time: string, t: TFn = trT): string {
  return t('Saati {time} olarak değiştir', { time });
}
