// Bus result terminals and route (SEARCH-DISCOVERY-CONTRACT.md section 27): pure helpers, no I/O.

export interface BusStop {
  seq: number;
  city: string;
  terminalName: string;
  /** local "yyyy-MM-ddTHH:mm:ss"; null at the first stop */
  arrivalAt: string | null;
  /** null at the last stop */
  departureAt: string | null;
}

export type StopMark = 'Biniş' | 'İniş' | null;

export interface RouteRow {
  seq: number;
  city: string;
  terminalName: string;
  /** the time shown for the stop: departure where the bus leaves (also at boarding), arrival at the passenger's
   * alighting stop and at the last stop. Format it with formatClock. */
  time: string | null;
  mark: StopMark;
  /** outside the passenger's part fromSeq..toSeq */
  muted: boolean;
}

/**
 * "Esenler Otogarı → AŞTİ Otogarı"; empty when a name is missing (old responses). tr: the screen's t(); the names stay
 * as stored, English adds "(bus stations)" once (i7-3).
 */
export function terminalsLine(o: { fromTerminalName?: string | null; toTerminalName?: string | null }, tr?: (text: string, values?: Readonly<Record<string, string | number>>) => string): string {
  if (!o.fromTerminalName || !o.toTerminalName) return '';
  return tr ? tr('{from} → {to}||otogarlar', { from: o.fromTerminalName, to: o.toTerminalName }) : `${o.fromTerminalName} → ${o.toTerminalName}`;
}

/** The "Güzergah" toggle is shown only when the trip has more than two stops. */
export const showRouteToggle = (stops: BusStop[] | null | undefined) => (stops?.length ?? 0) > 2;

/** Every stop in seq order with its time, the Biniş / İniş marks and the muted flag. */
export function routeRows(stops: BusStop[], fromSeq: number, toSeq: number): RouteRow[] {
  return [...stops].sort((a, b) => a.seq - b.seq).map(s => {
    const mark: StopMark = s.seq === fromSeq ? 'Biniş' : s.seq === toSeq ? 'İniş' : null;
    const time = s.seq === toSeq ? (s.arrivalAt ?? s.departureAt) : (s.departureAt ?? s.arrivalAt);
    return { seq: s.seq, city: s.city, terminalName: s.terminalName, time, mark, muted: s.seq < fromSeq || s.seq > toSeq };
  });
}
