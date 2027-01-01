/** Twin of mobile/src/features/orders/calendarIcs.ts, keep both identical below this comment. */
/**
 * i6-2 "Takvime ekle": one calendar event per paid item, made on the device. Hours are the wall clock of the place with
 * its zone (Europe/Istanbul), so a phone in Berlin puts a 22:00 bus at 21:00 its own time. No price, no names.
 */
export interface CalendarItem { id: string; title: string; start: string; end?: string | null; place?: string | null; orderCode: string }

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const stamp = (iso: string) => iso.replace(/[-:]/g, '').slice(0, 15);

/** "2027-01-31T22:00" -> "20270131T220000"; a day "2027-02-01" -> all-day value. */
function when(iso: string): { prop: string; value: string } {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return { prop: ';VALUE=DATE', value: iso.replace(/-/g, '') };
  // an instant with a zone (a flight) is written in UTC; a wall-clock time is the place's time in Istanbul
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(iso)) return { prop: '', value: `${new Date(iso).toISOString().replace(/[-:]/g, '').slice(0, 15)}Z` };
  const v = iso.slice(0, 16);
  return { prop: ';TZID=Europe/Istanbul', value: `${stamp(`${v}:00`)}` };
}

export function calendarIcs(item: CalendarItem, nowIso: string): string {
  const s = when(item.start);
  const e = item.end ? when(item.end) : null;
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Waylo//Takvim//TR', 'CALSCALE:GREGORIAN',
    'BEGIN:VTIMEZONE', 'TZID:Europe/Istanbul', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0300', 'TZNAME:+03', 'END:STANDARD', 'END:VTIMEZONE',
    'BEGIN:VEVENT',
    `UID:${item.id}@waylo`,
    `DTSTAMP:${stamp(nowIso)}Z`,
    `DTSTART${s.prop}:${s.value}`,
    ...(e ? [`DTEND${e.prop}:${e.value}`] : []),
    `SUMMARY:${esc(item.title)}`,
    ...(item.place ? [`LOCATION:${esc(item.place)}`] : []),
    `DESCRIPTION:${esc(`Waylo sipariş ${item.orderCode}`)}`,
    'END:VEVENT', 'END:VCALENDAR',
  ];
  return `${lines.join('\r\n')}\r\n`;
}
