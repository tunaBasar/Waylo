/** Branch opening hours for the car search. Backend rule (RentalRules.within): open <= time <= close. */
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

export function hoursNote(w: HoursWindow, adjustedTo: string): string {
  return `Şube ${w.open}–${w.close} arası açık, saat ${adjustedTo} olarak ayarlandı.`;
}

export function closedReasonText(w: HoursWindow | null): string {
  return w ? `Seçtiğiniz saat şube çalışma saatleri (${w.open}–${w.close}) dışında.` : 'Seçtiğiniz saat şube çalışma saatleri dışında.';
}

export const timeText = (d: Date): string => hhmm(d.getHours() * 60 + d.getMinutes());
