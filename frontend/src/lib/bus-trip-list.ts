/**
 * Partner trip list filters (hog 01.01.2027): the window and the page are asked from the server, the filters live in the
 * URL. Import-free, test/bus-trip-list.test.mjs loads it alone.
 */

export type TripView = 'upcoming' | 'today' | 'past' | 'day';
export const TRIP_VIEWS: { key: Exclude<TripView, 'day'>; label: string }[] = [
  { key: 'today', label: 'Bugün' }, { key: 'upcoming', label: 'Yaklaşan' }, { key: 'past', label: 'Geçmiş' },
];
export const TRIP_PAGE_SIZE = 50;
const UPCOMING_DAYS = 14;
const PAST_DAYS = 30;

export interface TripListParams { view: TripView; date: string | null; line: string | null }
export interface TripQuery { from: string; to: string; order: 'asc' | 'desc'; fromCity: string | null; toCity: string | null }

function plusDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** "Ankara|İzmir" <-> a line; null for all lines. */
export function lineKey(fromCity: string, toCity: string): string { return `${fromCity}|${toCity}`; }
export function parseLine(line: string | null): { fromCity: string | null; toCity: string | null } {
  if (!line || !line.includes('|')) return { fromCity: null, toCity: null };
  const [fromCity, toCity] = line.split('|');
  return { fromCity: fromCity || null, toCity: toCity || null };
}

/** URL -> filters; unknown values fall back to "Yaklaşan". A date alone means that one day. */
export function readParams(get: (k: string) => string | null): TripListParams {
  const date = get('date');
  const validDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
  const raw = get('view');
  const view: TripView = validDate ? 'day' : raw === 'today' || raw === 'past' ? raw : 'upcoming';
  return { view, date: validDate, line: get('line') || null };
}

export function writeParams(p: TripListParams): string {
  const q = new URLSearchParams();
  if (p.view === 'day' && p.date) q.set('date', p.date);
  else if (p.view !== 'upcoming') q.set('view', p.view);
  if (p.line) q.set('line', p.line);
  const s = q.toString();
  return s ? `?${s}` : '';
}

/** The server window of a view: Yaklaşan today + 13 days, Bugün today, Geçmiş the 30 days before today newest first. */
export function tripQuery(p: TripListParams, today: string): TripQuery {
  const { fromCity, toCity } = parseLine(p.line);
  if (p.view === 'day' && p.date) return { from: p.date, to: p.date, order: p.date < today ? 'desc' : 'asc', fromCity, toCity };
  if (p.view === 'today') return { from: today, to: today, order: 'asc', fromCity, toCity };
  if (p.view === 'past') return { from: plusDays(today, -PAST_DAYS), to: plusDays(today, -1), order: 'desc', fromCity, toCity };
  return { from: today, to: plusDays(today, UPCOMING_DAYS - 1), order: 'asc', fromCity, toCity };
}

/** Query string of GET /trips for one page. */
export function tripQueryString(q: TripQuery, page: number, size = TRIP_PAGE_SIZE): string {
  const s = new URLSearchParams({ from: q.from, to: q.to, order: q.order, page: String(page), size: String(size) });
  if (q.fromCity) s.set('fromCity', q.fromCity);
  if (q.toCity) s.set('toCity', q.toCity);
  return s.toString();
}

/** "128 sefer", "1 sefer", and whether "Daha fazla göster" has more to load. */
export function countText(shown: number, total: number, noun = 'sefer'): { text: string; more: boolean } {
  const GENITIVE: Record<string, string> = { sefer: 'seferin', bilet: 'biletin', belge: 'belgenin', 'işletme': 'işletmenin', kiralama: 'kiralamanın' };
  const of = GENITIVE[noun] ?? `${noun}in`;
  return { text: shown < total ? `${total} ${of} ${shown} tanesi gösteriliyor` : `${total} ${noun}`, more: shown < total };
}

/** Next page appended, a trip that moved between pages (a change meanwhile) shown once. */
export function appendPage<T extends { id: string }>(shown: T[], next: T[]): T[] {
  const seen = new Set(shown.map(t => t.id));
  return [...shown, ...next.filter(t => !seen.has(t.id))];
}

// ---- partner "Biletler": the same windows, status and search ----

export type BookingStatusFilter = '' | 'CONFIRMED' | 'CANCELLED';
export const BOOKING_STATUS_FILTERS: { key: BookingStatusFilter; label: string }[] = [
  { key: '', label: 'Tümü' }, { key: 'CONFIRMED', label: 'Satılan' }, { key: 'CANCELLED', label: 'İptal' },
];

export interface BookingListParams extends TripListParams { status: BookingStatusFilter; q: string }

/** Default "Bugün": the day's boardings first (daily work), then Yaklaşan and Geçmiş. */
export function readBookingParams(get: (k: string) => string | null): BookingListParams {
  const base = readParams(get);
  const raw = get('view');
  const view: TripView = base.view === 'day' ? 'day' : raw === 'upcoming' || raw === 'past' ? raw : 'today';
  const s = get('status');
  return { ...base, view, status: s === 'CONFIRMED' || s === 'CANCELLED' ? s : '', q: get('q') ?? '' };
}

export function writeBookingParams(p: BookingListParams): string {
  const q = new URLSearchParams();
  if (p.view === 'day' && p.date) q.set('date', p.date);
  else if (p.view !== 'today') q.set('view', p.view);
  if (p.status) q.set('status', p.status);
  if (p.q.trim()) q.set('q', p.q.trim());
  const s = q.toString();
  return s ? `?${s}` : '';
}

export function bookingQueryString(p: BookingListParams, today: string, page: number, size = TRIP_PAGE_SIZE): string {
  const w = tripQuery({ ...p, line: null }, today);
  const s = new URLSearchParams({ from: w.from, to: w.to, order: w.order, page: String(page), size: String(size) });
  if (p.status) s.set('status', p.status);
  if (p.q.trim().length >= 2) s.set('q', p.q.trim());
  return s.toString();
}
