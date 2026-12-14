import type { Membership } from './partner';

type NavLike = { href: string };

const MANAGE_ONLY_HREFS = ['/partner/room-types', '/partner/rate-plans', '/partner/calendar', '/partner/automation'];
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
  if (!membership || canViewFinance(membership)) return fullNav;
  return fullNav.filter(item => !FINANCE_HREFS.includes(item.href));
}

/** Hotel sidebar without the entries the user's role would only get a 403 for. Null membership (loading) keeps everything. */
export function hotelNavFor<T extends NavLike>(membership: Membership | null | undefined, hotelId: string | null | undefined, fullNav: T[]): T[] {
  if (!membership) return fullNav;
  const manage = canManageHotel(membership, hotelId);
  const team = canViewTeam(membership);
  return fullNav.filter(item => {
    if (MANAGE_ONLY_HREFS.includes(item.href)) return manage;
    if (item.href === TEAM_HREF) return team;
    return true;
  });
}
