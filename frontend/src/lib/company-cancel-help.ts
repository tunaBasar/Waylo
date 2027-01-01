/**
 * COMPANY-CANCEL-HELP-CONTRACT.md (D139): the "Şimdi ne yapabilirsiniz?" block of an order whose item was cancelled by the
 * company (bus company, hotel, rental company, agency, airline) or by Waylo. Pure helpers, twin of
 * mobile/src/features/orders/companyCancelHelp.ts (same names, same behaviour).
 */
export type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;

const trT: TFn = (text, values) => (values ? text.replace(/\{(\w+)\}/g, (_m, k: string) => String(values[k] ?? `{${k}}`)) : text);

export interface HelpItem {
  id: string;
  vertical: string;
  description: string;
  cancelOutcome?: string | null;
  cancelledBy?: string | null;
  cancelReason?: string | null;
  cancelledAt?: string | null;
  pickupAt?: string | null;
  returnAt?: string | null;
  checkIn?: string | null;
  checkOut?: string | null;
  hotelId?: string | null;
  pickupBranchId?: string | null;
  returnBranchId?: string | null;
  tourId?: string | null;
  adults?: number | null;
  freeCancellationUntil?: string | null;
  flight?: { departureAt?: string | null; arrivalAt?: string | null } | null;
}

export interface HelpAction { label: string; vertical: 'BUS' | 'FLIGHT' | 'HOTEL' | 'CAR' | 'TOUR'; params: Record<string, string> }

/** The item was cancelled by the company or Waylo (not by the customer). */
export function isCompanyCancel(item: HelpItem): boolean {
  return !!item.cancelOutcome && (item.cancelledBy === 'SELLER' || item.cancelledBy === 'WAYLO');
}

/** Who cancelled and why: the seller's stored text as the customer got it, else a short line naming who. */
/**
 * y5: the box goes once the customer cancelled the rest of the order (the hotel too), nothing is left to act on.
 * hog 01.01 (#078ba4bc): an order the company cancelled completely (one bus ticket) keeps the box, like the mail.
 */
export function helpBoxGone(items: readonly HelpItem[] | null | undefined): boolean {
  const list = items ?? [];
  return list.length > 0 && list.every((i) => !!i.cancelOutcome) && !list.every((i) => isCompanyCancel(i));
}

export function companyCancelWho(item: HelpItem, t: TFn = trT): string[] {
  const reason = item.cancelReason?.trim();
  if (reason) return reason.split('\n').map((l) => l.trim()).filter(Boolean);
  return [item.cancelledBy === 'WAYLO' ? t('Bu hizmeti Waylo iptal etti.') : t('Bu hizmeti firma iptal etti.')];
}

/** "Ankara - İzmir, 20.01.2027 21:30, ..." of package-booking's bus line: from, to and the day (yyyy-MM-dd). */
export function busRoute(description: string): { from: string; to: string; date: string } | null {
  const m = /^(.+?) - (.+?), (\d{2})\.(\d{2})\.(\d{4})/u.exec(description ?? '');
  return m ? { from: m[1].trim(), to: m[2].trim(), date: `${m[5]}-${m[4]}-${m[3]}` } : null;
}

/** "TK123 IST-ESB, 20.01.2027 09:00" of a flight line: airports and the day. */
export function flightRoute(description: string): { from: string; to: string; date: string } | null {
  const m = /^\S+ ([A-Z]{3})-([A-Z]{3}), (\d{2})\.(\d{2})\.(\d{4})/.exec(description ?? '');
  return m ? { from: m[1], to: m[2], date: `${m[5]}-${m[4]}-${m[3]}` } : null;
}

/** Passengers of a bus line (", koltuk 11, 12" = 2), at least 1. */
export function busParty(description: string): number {
  const m = /, koltuk ([0-9A-Za-z]+(?:, [0-9A-Za-z]+)*)$/.exec(description ?? '');
  return m ? m[1].split(', ').length : 1;
}

/** Hotel name of a hotel line ("Ova Butik Otel · Standart · ..."), else null. */
export function hotelName(description: string): string | null {
  const i = (description ?? '').indexOf(' · ');
  return i > 0 ? description.slice(0, i).trim() : null;
}

const day = (v?: string | null): string => (v ? v.slice(0, 10) : '');
const time = (v?: string | null): string => (v && v.length >= 16 ? v.slice(11, 16) : '');

/**
 * The search the customer can start at once, prefilled from the cancelled item. hotelCity: the hotel's city (from the
 * hotel), the hotel search needs it. Null when the item does not give the data. An empty day on the search page shows the
 * nearest days itself.
 */
export function searchAction(item: HelpItem, hotelCity?: string | null, t: TFn = trT): HelpAction | null {
  const clean = (o: Record<string, string | number | null | undefined>): Record<string, string> =>
    Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => [k, String(v)]));
  if (item.vertical === 'BUS') {
    const r = busRoute(item.description);
    return r ? { label: t('Aynı güzergâhta başka sefer bul'), vertical: 'BUS', params: clean({ from: r.from, to: r.to, date: r.date, adults: busParty(item.description) }) } : null;
  }
  if (item.vertical === 'FLIGHT') {
    const r = flightRoute(item.description);
    return r ? { label: t('Aynı güzergâhta başka uçuş bul'), vertical: 'FLIGHT', params: clean({ from: r.from, to: r.to, date: r.date, adults: 1 }) } : null;
  }
  if (item.vertical === 'HOTEL') {
    if (!hotelCity || !item.checkIn || !item.checkOut) return null;
    return { label: t('Aynı şehirde, aynı tarihlerde otel bul'), vertical: 'HOTEL', params: clean({ city: hotelCity, checkIn: item.checkIn, checkOut: item.checkOut, adults: item.adults }) };
  }
  if (item.vertical === 'CAR') {
    if (!item.pickupBranchId || !item.pickupAt || !item.returnAt) return null;
    return { label: t('Aynı yerde, aynı tarihlerde araç bul'), vertical: 'CAR', params: clean({
      branch: item.pickupBranchId, returnBranch: item.returnBranchId, pickup: day(item.pickupAt), return: day(item.returnAt),
      pickupTime: time(item.pickupAt), returnTime: time(item.returnAt) }) };
  }
  if (item.vertical === 'TOUR') {
    return item.tourId ? { label: t('Bu turun başka tarihlerini gör'), vertical: 'TOUR', params: { tourId: item.tourId } } : null;
  }
  return null;
}

/** y5 (Okan): what our own search found for the cancelled bus trip's route and day; null = not asked or not answered. */
export interface RouteAlternatives { flight?: { from: string; to: string } | null; carCity?: string | null; carBranchId?: string | null }

/** The place code of a flight place answer: a city code first ("ANK" all airports), else the first airport. */
export function flightPlaceCode(places: ReadonlyArray<{ iataCode: string; type?: string | null }> | null | undefined): string | null {
  const list = places ?? [];
  return (list.find((p) => p.type === 'city') ?? list[0])?.iataCode ?? null;
}

const nextIsoDay = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
};

/**
 * y5: besides "başka sefer", a flight on the same route and day and a car at the destination, only when our own search
 * sells one there (alt.flight found by the fare calendar, alt.carCity by the branch list). Nothing found = no line.
 */
export function alternativeActions(item: HelpItem, alt: RouteAlternatives | null | undefined, t: TFn = trT): HelpAction[] {
  if (item.vertical !== 'BUS' || !alt) return [];
  const r = busRoute(item.description);
  if (!r) return [];
  const out: HelpAction[] = [];
  if (alt.flight) {
    out.push({ label: t('Aynı gün uçuş bul ({from} - {to})', { from: r.from, to: r.to }), vertical: 'FLIGHT',
      params: { from: alt.flight.from, to: alt.flight.to, date: r.date, adults: String(busParty(item.description)) } });
  }
  if (alt.carCity) {
    out.push({ label: t('{city} varışında araç kirala', { city: alt.carCity }), vertical: 'CAR',
      params: { city: alt.carCity, pickup: r.date, return: nextIsoDay(r.date), ...(alt.carBranchId ? { branch: alt.carBranchId } : {}) } });
  }
  return out;
}

const query = (p: Record<string, string>) => Object.entries(p).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');

/** z7: the special request is about an animal (dog, cat, pet): the other-hotel search gets the "Evcil hayvan kabul edilir" filter. */
export function isPetRequest(text: string | null | undefined): boolean {
  return /köpe[kğ]|kedi|evcil|\bpets?\b|\bdog\b|\bcat\b/iu.test(text ?? '');
}

/**
 * z7 (D129 + D139): the company declined a special request of an active item. The same search as after a company cancel, for a
 * pet request with the pets filter. Null when the item does not give the data.
 */
export function declinedRequestAction(item: HelpItem, requestText: string | null | undefined, hotelCity?: string | null, t: TFn = trT): HelpAction | null {
  const a = searchAction(item, hotelCity, t);
  if (!a) return null;
  return a.vertical === 'HOTEL' && isPetRequest(requestText) ? { ...a, params: { ...a.params, amenities: 'pets_allowed' } } : a;
}

/** Web address of an action (the search pages read these parameters). */
export function webHref(a: HelpAction): string {
  if (a.vertical === 'TOUR') return `/turlar/${encodeURIComponent(a.params.tourId)}`;
  const path = a.vertical === 'BUS' ? '/bus' : a.vertical === 'FLIGHT' ? '/flights' : a.vertical === 'HOTEL' ? '/hotels' : '/vehicles';
  return `${path}?${query(a.params)}`;
}

const same = (a?: string | null, b?: string | null) => !!a && !!b && a.trim().toLocaleLowerCase('tr') === b.trim().toLocaleLowerCase('tr');

/**
 * Items of the same order that the cancelled trip led to (arrives in their city on their first day) or came back from (leaves
 * their city on their last day). cities: the known city of a HOTEL or CAR item by item id; an item without a known city is
 * never named. Only active items. Nothing is cancelled here.
 */
export function dependentItems<T extends HelpItem>(items: T[], cancelled: HelpItem, cities: Readonly<Record<string, string | undefined>>): T[] {
  if (cancelled.vertical !== 'BUS') return [];
  const r = busRoute(cancelled.description);
  if (!r) return [];
  const arrival = day(cancelled.returnAt) || r.date;
  return items.filter((i) => {
    if (i.id === cancelled.id || i.cancelOutcome) return false;
    const city = cities[i.id];
    const start = i.vertical === 'HOTEL' ? i.checkIn : i.vertical === 'CAR' ? day(i.pickupAt) : null;
    const end = i.vertical === 'HOTEL' ? i.checkOut : i.vertical === 'CAR' ? day(i.returnAt) : null;
    if (!start || !city) return false;
    return (same(city, r.to) && start === arrival) || (same(city, r.from) && end === r.date);
  });
}

/** Turkish dative ending of a clock time "23.59" -> "'a", "12.00" -> "'ye" (the last spoken word decides). */
export function clockDative(hhmm: string): string {
  const [h, m] = hhmm.split(/[.:]/).map(Number);
  const n = m === 0 ? h : m;
  const ones = ['a', 'e', 'ye', 'e', 'e', 'e', 'ya', 'ye', 'e', 'a'];
  const tens = ['a', 'a', 'ye', 'a', 'a', 'ye'];
  return `'${n % 10 !== 0 ? ones[n % 10] : n === 0 ? 'a' : tens[Math.floor(n / 10)]}`;
}

const ISTANBUL = 'Europe/Istanbul';

/** "20-21 Ocak" / "31 Ocak-2 Şubat" of a stay, in the page language. */
export function stayRange(start: string, end: string, locale = 'tr'): string {
  const d = (s: string) => new Date(`${s}T12:00:00Z`);
  const f = (s: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...o }).format(d(s));
  if (start.slice(0, 7) === end.slice(0, 7)) {
    const month = f(end, { month: 'long' });
    return locale.startsWith('tr') ? `${f(start, { day: 'numeric' })}-${f(end, { day: 'numeric' })} ${month}` : `${month} ${f(start, { day: 'numeric' })}-${f(end, { day: 'numeric' })}`;
  }
  return `${f(start, { day: 'numeric', month: 'long' })}-${f(end, { day: 'numeric', month: 'long' })}`;
}

/**
 * "Ova Butik Otel, 20-21 Ocak hâlâ geçerli. 18 Ocak 23.59'a kadar ücretsiz iptal edebilirsiniz." The deadline sentence only
 * while the free cancellation still runs (from the item's own freeCancellationUntil).
 */
export function dependentText(item: HelpItem, now: Date, locale = 'tr', t: TFn = trT): string {
  const name = (item.vertical === 'HOTEL' ? hotelName(item.description) : null) ?? item.description.split(',')[0].trim();
  const start = item.vertical === 'HOTEL' ? item.checkIn ?? '' : day(item.pickupAt);
  const end = item.vertical === 'HOTEL' ? item.checkOut ?? '' : day(item.returnAt);
  const head = start && end ? t('{name}, {dates} hâlâ geçerli.', { name, dates: stayRange(start, end, locale) }) : t('{name} hâlâ geçerli.', { name });
  const until = item.freeCancellationUntil ? new Date(item.freeCancellationUntil) : null;
  if (!until || until.getTime() <= now.getTime()) return head;
  // z5: a deadline at 00:00 is the end of the day before ("26 Ocak 23.59'a kadar", not "27 Ocak 00.00")
  const shown = new Intl.DateTimeFormat('tr', { timeZone: ISTANBUL, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(until) === '00:00' ? new Date(until.getTime() - 60000) : until;
  const date = new Intl.DateTimeFormat(locale, { timeZone: ISTANBUL, day: 'numeric', month: 'long' }).format(shown);
  const clock = new Intl.DateTimeFormat('tr', { timeZone: ISTANBUL, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(shown).replace(':', '.');
  return `${head} ${t('{date} {time} kadar ücretsiz iptal edebilirsiniz.', { date, time: locale.startsWith('tr') ? clock + clockDative(clock) : clock })}`;
}
