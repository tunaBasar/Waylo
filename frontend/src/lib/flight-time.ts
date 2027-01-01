/**
 * Hours of a flight as people read them. The server sends instants in UTC ("2027-02-06T03:30:00Z"): until an offer carries the
 * airports' own hours they are read in Turkish time, never in UTC (01.01.2027: the list showed 03:30 for a 06:30 flight) and
 * never in the zone of the device. A text without a zone, or with the offset of the place ("+01:00"), is its wall clock.
 */
const UTC = /(Z|[+-]00:?00)$/;
const WALL = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/;

/** Wall clock parts of a flight time, null when the text is no date with an hour. */
export function flightWallClock(iso: string): { day: string; clock: string } | null {
  if (!UTC.test(iso)) {
    const m = WALL.exec(iso);
    return m ? { day: m[1], clock: m[2] } : null;
  }
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return null;
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(at)).map(p => [p.type, p.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, clock: `${parts.hour}:${parts.minute}` };
}

/** "06:30", empty when unknown. */
export function flightClock(iso: string): string {
  return flightWallClock(iso)?.clock ?? '';
}

/**
 * i6 (hog 01.01): the time to show for a departure or an arrival: the airport's own hour when the server sends it
 * (departureLocal / arrivalLocal, no zone), else the instant read in Turkish time by flightWallClock.
 */
export const depOf = (o: { departureLocal?: string | null; departureTime: string }): string => o.departureLocal || o.departureTime;
export const arrOf = (o: { arrivalLocal?: string | null; arrivalTime: string }): string => o.arrivalLocal || o.arrivalTime;
