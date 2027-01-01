/**
 * s4 01.01.2027: one guard for every partner page. A page opens only when its address belongs to an entry of the menu the
 * user's role gets (PartnerShell builds that menu with businessStaffNav, hotelNavFor, financeNavFor, packagesNavFor), so a
 * "Çalışan" who types /partner/tour/new sees "Erişim yok" instead of a form the server refuses anyway.
 */
type NavLike = { href: string };

export const PAGE_FORBIDDEN_TITLE = 'Erişim yok';
export const PAGE_FORBIDDEN_TEXT = 'Bu sayfa hesabınızın yetkileri içinde değil. Menüdeki sayfaları kullanabilirsiniz; başka bir yetki için işletme sahibine başvurun.';

/** Pages without a menu entry of their own, opened from the entries named here. */
const DETAIL_PAGES: { path: RegExp; from: string[] }[] = [
  { path: /^\/partner\/bus\/manifest$/, from: ['/partner/bus/boarding', '/partner/bus/trips', '/partner/bus/bookings'] },
  { path: /^\/partner\/bus\/seat-plan$/, from: ['/partner/bus/buses', '/partner/bus/trips'] },
];
/** Participant list of a departure: TOUR_DESK (owner and "Çalışan" of the agency), linked from the staff start page (D128). */
const TOUR_PARTICIPANTS = /^\/partner\/tour\/[^/]+\/departures\/[^/]+$/;

function clean(pathname: string): string {
  const p = pathname.split(/[?#]/)[0];
  return p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p;
}

function under(path: string, href: string): boolean {
  const h = clean(href);
  if (!h.startsWith('/partner')) return false;
  if (h === '/partner') return path === h; // the start page is not the parent of every page
  return path === h || path.startsWith(`${h}/`);
}

/**
 * True when the page may open with this menu. The start page /partner always opens (it shows the role's own start page).
 * Null nav (membership still loading) decides nothing yet: true. tourDesk: the company is a travel agency.
 */
export function pageAllowed(pathname: string, nav: NavLike[] | null, opts: { tourDesk?: boolean } = {}): boolean {
  const path = clean(pathname);
  if (nav == null || path === '/partner' || !path.startsWith('/partner/')) return true;
  if (nav.some(i => under(path, i.href))) return true;
  if (opts.tourDesk && TOUR_PARTICIPANTS.test(path)) return true;
  const detail = DETAIL_PAGES.find(d => d.path.test(path));
  return !!detail && detail.from.some(f => nav.some(i => under(f, i.href)));
}
