/**
 * Car search form helpers: branch opening hours for the time pickers and the single promo code field.
 * Pure and import-free so node tests can load it. Backend rule (RentalRules.within): open <= time <= close.
 */
export interface BranchHours { openTime: string; closeTime: string }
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
  const usable = branches.map(b => [toMinutes(b.openTime), toMinutes(b.closeTime)]).filter(([o, c]) => !Number.isNaN(o) && !Number.isNaN(c) && c > o);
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
export function hoursNote(w: HoursWindow, adjustedTo: string): string {
  return `Şube ${w.open}–${w.close} arası açık, saat ${adjustedTo} olarak ayarlandı.`;
}

/** Why a search came back empty or was refused for the chosen time (OUTSIDE_BRANCH_HOURS). */
export function closedReasonText(w: HoursWindow | null): string {
  return w ? `Seçtiğiniz saat şube çalışma saatleri (${w.open}–${w.close}) dışında.` : 'Seçtiğiniz saat şube çalışma saatleri dışında.';
}

/** The promo code is asked once, on the opened offer only: any other card never sends it. */
export function promoForOffer(code: string, openKey: string | null, offerKey: string): string | undefined {
  const c = code.trim();
  return c && openKey === offerKey ? c : undefined;
}
