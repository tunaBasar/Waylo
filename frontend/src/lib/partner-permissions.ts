import type { Membership } from './partner';

type NavLike = { href: string };

// hotel-service: ROOM_MANAGE / HOTEL_MANAGE (owner or manager of the hotel)
const MANAGE_ONLY_HREFS = ['/partner/room-types', '/partner/rate-plans', '/partner/calendar', '/partner/automation',
  '/partner/amenities', '/partner/bulk-prices', '/partner/reports'];
// hotel-service: HOTEL_CREATE, the organization owner only (channel keys, hotel documents); feedback s6 item 7
const OWNER_ONLY_HREFS = ['/partner/channel', '/partner/documents'];
const TEAM_HREF = '/partner/team';

/** HOTEL_MANAGE / ROOM_MANAGE holders: organization owner, or owner/manager granted on this very hotel. */
export function canManageHotel(membership: Membership | null | undefined, hotelId: string | null | undefined): boolean {
  if (!membership) return false;
  return membership.roles.some(r =>
    (r.role === 'ORGANIZATION_OWNER' && r.scopeType === 'ORGANIZATION') ||
    ((r.role === 'HOTEL_OWNER' || r.role === 'HOTEL_MANAGER') && r.scopeType === 'HOTEL' && !!hotelId && r.scopeId === hotelId));
}

/** auth-service MEMBER_VIEW_ROLES: organization owner, hotel owner, hotel manager (any scope). */
export function canViewTeam(membership: Membership | null | undefined): boolean {
  if (!membership) return false;
  return membership.roles.some(r => r.role === 'ORGANIZATION_OWNER' || r.role === 'HOTEL_OWNER' || r.role === 'HOTEL_MANAGER');
}

/** auth-service FINANCE_READ: organization owner, hotel owner, hotel manager (not hotel staff). */
export function canViewFinance(membership: Membership | null | undefined): boolean {
  if (!membership) return false;
  return membership.roles.some(r => r.role === 'ORGANIZATION_OWNER' || r.role === 'HOTEL_OWNER' || r.role === 'HOTEL_MANAGER');
}

/**
 * D148/D150: balance, payouts, bank account and the Kazançlar page are for the whole company: payment answers 403
 * HOTEL_SCOPED to a HOTEL_OWNER / HOTEL_MANAGER. Only the organization owner (any number of hotels) sees them; the hotel
 * roles read their own hotels in "Otel otel" on Raporlar.
 */
export function canViewCompanyMoney(membership: Membership | null | undefined): boolean {
  if (!membership) return false;
  return membership.roles.some(r => r.role === 'ORGANIZATION_OWNER');
}

export const COMPANY_MONEY_FORBIDDEN_TEXT = 'Erişim yok: kazanç ve banka hesabını yalnız işletmenin sahibi görür.';

/** auth-service PACKAGE_MANAGE (D118 section 5): organization owner, hotel owner, hotel manager (not hotel staff). */
export function canManagePackages(membership: Membership | null | undefined): boolean {
  if (!membership) return false;
  return membership.roles.some(r => r.role === 'ORGANIZATION_OWNER' || r.role === 'HOTEL_OWNER' || r.role === 'HOTEL_MANAGER');
}

export const PACKAGES_HREF = '/partner/packages';

/** Any sidebar without "Paketlerim" when the role lacks PACKAGE_MANAGE. Null membership (loading) keeps everything. */
export function packagesNavFor<T extends NavLike>(membership: Membership | null | undefined, fullNav: T[]): T[] {
  if (!membership || canManagePackages(membership)) return fullNav;
  return fullNav.filter(item => item.href !== PACKAGES_HREF);
}

export const FINANCE_FORBIDDEN_TEXT = 'Bu sayfayı yalnızca işletme sahibi ve yöneticisi görebilir.';

const FINANCE_HREFS = ['/partner/earnings'];

/** Any sidebar without the money screens when the user's role lacks FINANCE_READ. Null membership (loading) keeps everything. */
export function financeNavFor<T extends NavLike>(membership: Membership | null | undefined, fullNav: T[]): T[] {
  if (!membership || canViewCompanyMoney(membership)) return fullNav;
  return fullNav.filter(item => !FINANCE_HREFS.includes(item.href));
}

/** Hotel sidebar without the entries the user's role would only get a 403 for. Null membership (loading) keeps everything. */
export function hotelNavFor<T extends NavLike>(membership: Membership | null | undefined, hotelId: string | null | undefined, fullNav: T[]): T[] {
  if (!membership) return fullNav;
  const manage = canManageHotel(membership, hotelId);
  const team = canViewTeam(membership);
  return fullNav.filter(item => {
    if (MANAGE_ONLY_HREFS.includes(item.href)) return manage;
    if (OWNER_ONLY_HREFS.includes(item.href)) return membership.roles.some(r => r.role === 'ORGANIZATION_OWNER' && r.scopeType === 'ORGANIZATION');
    if (item.href === TEAM_HREF) return team;
    return true;
  });
}

// ---------- team page and hotel switcher (contract 4.6), mirrors auth-service RoleGrantService ----------

type RoleLike = { role: string; scopeType: string; scopeId: string };
type MembershipLike = { roles: RoleLike[] } | null | undefined;

function isOrgOwner(membership: MembershipLike): boolean {
  return !!membership && membership.roles.some(r => r.role === 'ORGANIZATION_OWNER' && r.scopeType === 'ORGANIZATION');
}

/** Hotels the user has any role for. An organization owner has all of them. */
export function hotelsForMembership<H extends { id: string }>(membership: MembershipLike, hotels: H[]): H[] {
  if (!membership || isOrgOwner(membership)) return hotels;
  return hotels.filter(h => membership.roles.some(r => r.scopeType === 'HOTEL' && r.scopeId === h.id));
}

/** Hotels in which the user may hand out roles ("Rol ver"): the organization owner everywhere, a hotel owner on his hotels. */
export function hotelsForGrant<H extends { id: string }>(membership: MembershipLike, hotels: H[]): H[] {
  if (!membership) return [];
  if (isOrgOwner(membership)) return hotels;
  return hotels.filter(h => membership.roles.some(r => r.role === 'HOTEL_OWNER' && r.scopeType === 'HOTEL' && r.scopeId === h.id));
}

/** Roles the user may give on a hotel: hotel owners give manager and staff, only the organization owner gives owner. */
export function grantableRolesFor(membership: MembershipLike, hotelId: string | null | undefined): string[] {
  if (!membership || !hotelId) return [];
  if (isOrgOwner(membership)) return ['HOTEL_MANAGER', 'HOTEL_STAFF', 'HOTEL_OWNER'];
  const ownsHotel = membership.roles.some(r => r.role === 'HOTEL_OWNER' && r.scopeType === 'HOTEL' && r.scopeId === hotelId);
  return ownsHotel ? ['HOTEL_MANAGER', 'HOTEL_STAFF'] : [];
}

/** "Yetkiyi kaldır" is shown only to people who may use it (server: organization owner, or hotel owner for manager/staff). */
export function canRevokeGrant(membership: MembershipLike, grant: { role: string; scopeType: string; scopeId: string }): boolean {
  if (!membership || grant.role === 'ORGANIZATION_OWNER') return false;
  if (isOrgOwner(membership)) return true;
  return grant.role !== 'HOTEL_OWNER' && grant.scopeType === 'HOTEL'
    && membership.roles.some(r => r.role === 'HOTEL_OWNER' && r.scopeType === 'HOTEL' && r.scopeId === grant.scopeId);
}

/** D133: a hotel member with only the staff role (reception); his start page is the arrivals list. */
export function isHotelStaffOnly(membership: Membership | null | undefined): boolean {
  return !!membership && membership.roles.length > 0 && membership.roles.every(r => r.role === 'HOTEL_STAFF');
}
