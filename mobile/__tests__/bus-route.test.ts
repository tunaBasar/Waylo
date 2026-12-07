import { routeRowLabel, routeRows, showRoute, terminalLine } from '@/features/bus/route';
import type { TripStop } from '@/api';

const stops: TripStop[] = [
  { seq: 2, city: 'Ankara', terminalName: 'AŞTİ Otogarı', arrivalAt: '2026-12-10T13:00:00', departureAt: '2026-12-10T13:30:00' },
  { seq: 1, city: 'İstanbul', terminalName: 'Esenler Otogarı', arrivalAt: null, departureAt: '2026-12-10T08:00:00' },
  { seq: 3, city: 'Konya', terminalName: 'Konya Otogarı', arrivalAt: '2026-12-10T17:00:00', departureAt: '2026-12-10T17:15:00' },
  { seq: 4, city: 'Antalya', terminalName: 'Antalya Otogarı', arrivalAt: '2026-12-10T21:45:00', departureAt: null },
];

describe('bus route (section 27)', () => {
  it('terminal line', () => {
    expect(terminalLine({ fromTerminalName: 'Esenler Otogarı', toTerminalName: 'AŞTİ Otogarı' })).toBe('Esenler Otogarı → AŞTİ Otogarı');
    expect(terminalLine({ fromTerminalName: 'Esenler Otogarı' })).toBeNull();
    expect(terminalLine({ fromTerminalName: ' ', toTerminalName: 'X' })).toBeNull();
  });

  it('shows the toggle only for more than two stops', () => {
    expect(showRoute({ stops })).toBe(true);
    expect(showRoute({ stops: stops.slice(0, 2) })).toBe(false);
    expect(showRoute({})).toBe(false);
    expect(showRoute({ stops: null })).toBe(false);
  });

  it('orders stops, marks the passenger part and mutes the rest', () => {
    const rows = routeRows({ stops, fromSeq: 2, toSeq: 3 });
    expect(rows.map((r) => r.city)).toEqual(['İstanbul', 'Ankara', 'Konya', 'Antalya']);
    expect(rows.map((r) => r.mark)).toEqual([null, 'Biniş', 'İniş', null]);
    expect(rows.map((r) => r.muted)).toEqual([true, false, false, true]);
    // boarding shows departure, alighting shows arrival, first/last use the time they have
    expect(rows.map((r) => r.time)).toEqual(['08:00', '13:30', '17:00', '21:45']);
  });

  it('full trip: first and last stop nulls', () => {
    const rows = routeRows({ stops, fromSeq: 1, toSeq: 4 });
    expect(rows[0]).toMatchObject({ time: '08:00', mark: 'Biniş', muted: false });
    expect(rows[3]).toMatchObject({ time: '21:45', mark: 'İniş', muted: false });
    expect(rows[1]).toMatchObject({ time: '13:30', mark: null, muted: false });
  });

  it('labels a row for screen readers', () => {
    const rows = routeRows({ stops, fromSeq: 2, toSeq: 3 });
    expect(routeRowLabel(rows[1])).toBe('13:30, Ankara, AŞTİ Otogarı, Biniş');
    expect(routeRowLabel(rows[0])).toBe('08:00, İstanbul, Esenler Otogarı, yolculuğunuz dışında');
  });
});
