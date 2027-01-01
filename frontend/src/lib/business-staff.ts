/**
 * BUSINESS-STAFF-CONTRACT (D128): the "Çalışan" of a car rental, bus or travel agency organisation. Mirrors auth-service
 * AccessService: reservations, scan and the desk of the kind of business, nothing with prices, fleet, trips, tours,
 * documents, settings, money or the team.
 */
type RoleLike = { role: string; scopeType: string };
type MembershipLike = { roles: RoleLike[] } | null | undefined;
type NavLike = { href: string };

export const STAFF_ROLE = 'ORGANIZATION_STAFF';
export const TEAM_NAV_ITEM = { href: '/partner/team', label: 'Ekip', icon: 'group', group: 'Ekip ve destek' };

/** Staff and nothing higher: an owner who also holds the staff role keeps his owner menu. */
export function isOrgStaff(m: MembershipLike): boolean {
  return !!m && m.roles.some(r => r.role === STAFF_ROLE) && !m.roles.some(r => r.role === 'ORGANIZATION_OWNER');
}

export function isOrgOwner(m: MembershipLike): boolean {
  return !!m && m.roles.some(r => r.role === 'ORGANIZATION_OWNER' && r.scopeType === 'ORGANIZATION');
}

export type StaffBusiness = 'CAR_RENTAL' | 'BUS' | 'TRAVEL_AGENCY';

/** The one sentence of the team page. */
export const STAFF_ROLE_TEXT: Record<StaffBusiness, string> = {
  CAR_RENTAL: 'Çalışan kiralamaları görür, QR kodu okutur, aracı teslim eder ve dönüşü fotoğraf ve tutarlarla kaydeder. Fiyatları, filoyu, belgeleri, kazançları, banka hesabını ve ekibi göremez, değiştiremez.',
  BUS: 'Çalışan seferleri ve yolcu listesini görür, biniş için QR kodu okutur. Seferleri, fiyatları, koltuk satışlarını, belgeleri, ayarları, kazançları, banka hesabını ve ekibi göremez, değiştiremez; sefer iptal edemez.',
  TRAVEL_AGENCY: 'Çalışan turların kalkışlarını ve katılımcı listesini görür, QR kodu okutur. Turları, fiyatları, belgeleri, kazançları, banka hesabını ve ekibi göremez, değiştiremez; kalkış iptal edemez.',
};

/** Pages a staff member may open; every other page of these menus answers 403 for him. */
const STAFF_HREFS = ['/partner/car/rentals', '/partner/bus/boarding', '/partner/orders', '/partner/redeem', '/partner/support'];

/**
 * Menu of a car, bus or agency organisation: a staff member keeps only his pages, the owner gets "Ekip".
 * Null membership (loading) keeps the menu as it is.
 */
export function businessStaffNav<T extends NavLike>(m: MembershipLike, nav: T[], team: T): T[] {
  if (!m) return nav;
  if (isOrgStaff(m)) return nav.filter(i => STAFF_HREFS.includes(i.href));
  if (isOrgOwner(m) && !nav.some(i => i.href === team.href)) {
    const support = nav.findIndex(i => i.href === '/partner/support');
    return support < 0 ? [...nav, team] : [...nav.slice(0, support), team, ...nav.slice(support)];
  }
  return nav;
}

// ---- start page of a staff member (local date-times of the services, Istanbul) ----

const day = (v: string | null | undefined) => (v ?? '').slice(0, 10);

/**
 * s2-3 (01.01.2027): the car desk's open work from the tabs of Kiralamalar (server phases), never from the rental status
 * (a returned rental stays CONFIRMED): pick-ups of today from "Teslim edilecek", returns of today from "Kirada" and
 * "Dönüş onayı bekliyor". Completed and cancelled rentals are not asked for.
 */
export function openTodaysRentals<R extends { pickupAt: string; returnAt: string }>(toPickUp: R[], out: R[], today: string) {
  return {
    pickups: toPickUp.filter(r => day(r.pickupAt) === today).sort((a, b) => a.pickupAt.localeCompare(b.pickupAt)),
    returns: out.filter(r => day(r.returnAt) === today).sort((a, b) => a.returnAt.localeCompare(b.returnAt)),
  };
}

/** Bus desk: trips leaving today (first stop), not cancelled, by time. */
export function todaysTrips<T extends { status: string; stops: { departureAt?: string | null }[] }>(list: T[], today: string): T[] {
  return list.filter(t => t.status !== 'CANCELLED' && day(t.stops[0]?.departureAt) === today)
    .sort((a, b) => (a.stops[0]?.departureAt ?? '').localeCompare(b.stops[0]?.departureAt ?? ''));
}

/** Agency desk: the next departures from today on, not cancelled, at most `max`. */
export function nextDepartures<T extends { id: string; title: string; departures: { id: string; date: string; time: string; state: string }[] }>(
  tours: T[], today: string, max = 10): { tour: T; departure: T['departures'][number] }[] {
  return tours.flatMap(t => t.departures.filter(d => d.state !== 'CANCELLED' && d.date >= today).map(d => ({ tour: t, departure: d })))
    .sort((a, b) => `${a.departure.date}${a.departure.time}`.localeCompare(`${b.departure.date}${b.departure.time}`)).slice(0, max);
}
