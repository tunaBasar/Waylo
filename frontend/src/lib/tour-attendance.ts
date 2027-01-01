/**
 * D147 (01.01.2027): the guide's "Geldi" / "Gelmedi" per participant of a departure, like the bus boarding (D126).
 * Open 12 hours before to 12 hours after the departure; information only (no money, refund or earnings effect).
 */
import { api } from './api';

export type AttendanceState = 'ARRIVED' | 'NO_SHOW';
export interface AttendanceRow { holdId: string; passengerIndex: number; name: string; state: AttendanceState | null; markedAt: string | null }
export interface AttendanceSheet { open: boolean; opensAt: string; closesAt: string; total: number; arrived: number; noShow: number; rows: AttendanceRow[] }

const base = (org: string, tour: string, dep: string) =>
  `/api/partner/organizations/${encodeURIComponent(org)}/tours/${encodeURIComponent(tour)}/departures/${encodeURIComponent(dep)}/attendance`;

export const tourAttendanceApi = {
  get: (org: string, tour: string, dep: string) => api.get<AttendanceSheet>(base(org, tour, dep)),
  /** the state already set (or null) clears the row */
  mark: (org: string, tour: string, dep: string, holdId: string, passengerIndex: number, state: AttendanceState | null) =>
    api.put<AttendanceSheet>(base(org, tour, dep), { holdId, passengerIndex, state }),
};

export const ATTENDANCE_NOTE = 'Geldi ve Gelmedi yalnız bilgi içindir: ödemeyi, iadeyi ve hak edişi etkilemez.';

/** "4 / 6 geldi", with the no-shows when there are any. */
export const attendanceCountText = (s: Pick<AttendanceSheet, 'arrived' | 'noShow' | 'total'>): string =>
  `${s.arrived} / ${s.total} geldi${s.noShow > 0 ? `, ${s.noShow} gelmedi` : ''}`;

/** Passenger index of each manifest row inside its purchase (the manifest lists a hold's passengers in order). */
export function withPassengerIndex<R extends { holdId: string }>(rows: R[]): (R & { passengerIndex: number })[] {
  const seen = new Map<string, number>();
  return rows.map(r => { const i = seen.get(r.holdId) ?? 0; seen.set(r.holdId, i + 1); return { ...r, passengerIndex: i }; });
}

/** The state a press sends: pressing the state already set clears it. */
export const nextAttendance = (current: AttendanceState | null, pressed: AttendanceState): AttendanceState | null =>
  current === pressed ? null : pressed;

/** Empty list text: a search without a hit is not "no places sold" (z3). */
export const participantsEmptyText = (hasRows: boolean, query: string): string =>
  hasRows && query.trim() ? 'Aramanızla eşleşen katılımcı yok.' : 'Bu kalkış için henüz satılmış yer yok.';
