// Bus results name the terminals and the route (SEARCH-DISCOVERY-CONTRACT.md section 27). Pure, no I/O, no clock.
import type { TripOffer, TripStop } from '@/api';

/** "yyyy-MM-ddTHH:mm:ss" -> "HH:mm"; '' when unparsable. */
const hm = (s: string | null | undefined): string => (s ? /T(\d{2}:\d{2})/.exec(s)?.[1] ?? '' : '');

/**
 * "Esenler Otogarı → AŞTİ Otogarı"; null when a name is missing (older responses). tr: the screen's t(); the names stay
 * as stored, English adds "(bus stations)" once (i7-3).
 */
export function terminalLine(t: Pick<TripOffer, 'fromTerminalName' | 'toTerminalName'>, tr?: (text: string, values?: Readonly<Record<string, string | number>>) => string): string | null {
  const a = t.fromTerminalName?.trim();
  const b = t.toTerminalName?.trim();
  if (!a || !b) return null;
  return tr ? tr('{from} → {to}||otogarlar', { from: a, to: b }) : `${a} → ${b}`;
}

/** The "Güzergah" toggle is offered only for trips with more than two stops. */
export const showRoute = (t: Pick<TripOffer, 'stops'>): boolean => (t.stops?.length ?? 0) > 2;

export interface RouteRow {
  key: string;
  time: string;
  city: string;
  terminal: string;
  mark: 'Biniş' | 'İniş' | null;
  muted: boolean;
}

/**
 * Every stop in order. Time: departure where the bus leaves (arrival at the last stop and at the passenger's
 * alighting stop). The passenger's part fromSeq..toSeq is not muted; its ends are marked "Biniş" and "İniş".
 */
export function routeRows(t: Pick<TripOffer, 'stops' | 'fromSeq' | 'toSeq'>): RouteRow[] {
  return [...(t.stops ?? [])].sort((a, b) => a.seq - b.seq).map((st: TripStop) => {
    const mark = st.seq === t.fromSeq ? 'Biniş' : st.seq === t.toSeq ? 'İniş' : null;
    const time = st.seq === t.toSeq ? hm(st.arrivalAt) || hm(st.departureAt) : hm(st.departureAt) || hm(st.arrivalAt);
    return { key: String(st.seq), time, city: st.city, terminal: st.terminalName, mark, muted: st.seq < t.fromSeq || st.seq > t.toSeq };
  });
}

/** Screen reader text of one row: "08:30, Ankara, AŞTİ Otogarı, Biniş". tr: the screen's t() for the mark words. */
export const routeRowLabel = (r: RouteRow, tr: (text: string) => string = (x) => x): string =>
  [r.time, r.city, r.terminal, r.mark ? tr(r.mark) : null, r.muted ? tr('yolculuğunuz dışında') : null].filter(Boolean).join(', ');
