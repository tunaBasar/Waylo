'use client';

import { financeNavFor, hotelNavFor, packagesNavFor } from '@/lib/partner-permissions';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { PartnerProvider, usePartner } from '@/lib/partner-context';
import { SurfaceShell, type NavItem } from '@/components/SurfaceShell';
import { SurfaceGuard } from '@/components/SurfaceGuard';
import { PendingApplicationNotice } from '@/components/partner/WaitingOnYou';
import { inputClass } from '@/components/partner/ui';
import { cn } from '@/lib/utils';
import { todayInIstanbul } from '@/lib/istanbul-time';
import { missingOrgDocumentsText, documentTypeLabel, partnerCarApi, type PartnerCarStatus } from '@/lib/partner-car';
import { BUS_DOC_LABEL, missingBusDocumentsText, partnerBusApi, type BusPartnerStatus } from '@/lib/bus';
import { TOUR_NAV } from './tour/nav';
import { TEAM_NAV_ITEM, businessStaffNav, isOrgStaff } from '@/lib/business-staff';
import { onDocumentsChanged } from '@/lib/documents-changed';
import { useOpenHotelRequests, withArrivalsBadge } from '@/components/partner/OpenGuestRequests';
import { PAGE_FORBIDDEN_TEXT, PAGE_FORBIDDEN_TITLE, pageAllowed } from '@/lib/partner-page-guard';
import { EmptyState, LoadingRows } from '@/components/partner/ui';
import { inReviewDocumentsText, splitDocumentBanner, type BannerDocument } from '@/lib/panel-labels';

const UNSAVED_LEAVE_MESSAGE =
  'Kaydedilmemiş değişiklikler kaybolacak. Sayfadan ayrılmak istiyor musunuz?';

// ── Car status banner ──────────────────────────────────────────────────────────

function CarStatusBanner() {
  const { organizationId, membership } = usePartner();
  // Status is stored with the org it belongs to, so switching orgs never shows a stale banner.
  const [loaded, setLoaded] = useState<{ orgId: string; status: PartnerCarStatus; docs: BannerDocument[] } | null>(null);

  const [version, setVersion] = useState(0);
  useEffect(() => onDocumentsChanged(() => setVersion(v => v + 1)), []);
  useEffect(() => {
    if (!organizationId) return;
    let cancelled = false;
    partnerCarApi.status(organizationId)
      .then(async res => {
        const docs = await partnerCarApi.documents(organizationId).then(d => d.data ?? []).catch(() => [] as BannerDocument[]);
        if (!cancelled) setLoaded({ orgId: organizationId, status: res.data, docs });
      })
      .catch(() => { /* banner is advisory; page itself reports API errors */ });
    return () => { cancelled = true; };
  }, [organizationId, version]);

  const status = loaded && loaded.orgId === organizationId ? loaded.status : null;
  if (!status) return null;
  const docSplit = splitDocumentBanner(status.missingOrgDocuments, loaded?.docs ?? [], todayInIstanbul());

  const isIndividual = membership?.organizationLegalType === 'INDIVIDUAL';
  const gateClosed = isIndividual && !status.individualGateOpen;
  if (status.sellable && !gateClosed) return null;

  return (
    <div className="space-y-2 rounded-xl bg-warning-container px-4 py-3 text-sm text-on-warning-container">
      {/* Individual gate message (shown alongside other messages) */}
      {gateClosed && (
        <div className="flex items-start gap-2">
          <span aria-hidden="true" className="material-symbols-outlined text-[20px]">lock</span>
          <span>Şahıs işletmelerin ilanları yasal düzenleme tamamlanana kadar satışa kapalı. Şube, filo ve belgelerinizi şimdiden hazırlayabilirsiniz.</span>
        </div>
      )}
      {/* Missing org documents */}
      {docSplit.missing.length > 0 && (
        <div className="flex items-start gap-2">
          <span aria-hidden="true" className="material-symbols-outlined text-[20px]">description</span>
          <span>{missingOrgDocumentsText(docSplit.missing)} <a href="/partner/car/documents" className="font-semibold underline">Belgelere git</a></span>
        </div>
      )}
      {docSplit.inReview.length > 0 && (
        <div className="flex items-start gap-2 text-on-surface-variant">
          <span aria-hidden="true" className="material-symbols-outlined text-[20px]">hourglass_top</span>
          <span>{inReviewDocumentsText(docSplit.inReview.map(documentTypeLabel))}</span>
        </div>
      )}
      {/* No sellable vehicles (missingOrgDocuments empty) */}
      {!status.sellable && status.missingOrgDocuments.length === 0 && (
        <div className="flex items-start gap-2">
          <span aria-hidden="true" className="material-symbols-outlined text-[20px]">directions_car</span>
          <span>Satışa açık araç yok: Filo sayfasında eksik araç belgelerini tamamlayın.</span>
        </div>
      )}
    </div>
  );
}

// ── Bus status banner ──────────────────────────────────────────────────────────

function BusStatusBanner() {
  const { organizationId } = usePartner();
  const [loaded, setLoaded] = useState<{ orgId: string; status: BusPartnerStatus; docs: BannerDocument[] } | null>(null);

  const [version, setVersion] = useState(0);
  useEffect(() => onDocumentsChanged(() => setVersion(v => v + 1)), []);
  useEffect(() => {
    if (!organizationId) return;
    let cancelled = false;
    partnerBusApi.status(organizationId)
      .then(async res => {
        const docs = await partnerBusApi.documents(organizationId).then(d => d.data ?? []).catch(() => [] as BannerDocument[]);
        if (!cancelled) setLoaded({ orgId: organizationId, status: res.data, docs });
      })
      .catch(() => { /* advisory only */ });
    return () => { cancelled = true; };
  }, [organizationId, version]);

  const status = loaded && loaded.orgId === organizationId ? loaded.status : null;
  if (!status || (status.sellable && status.salesEnabled)) return null;
  const docSplit = splitDocumentBanner(status.missingOrgDocuments, loaded?.docs ?? [], todayInIstanbul());
  return (
    <div className="space-y-2 rounded-xl bg-warning-container px-4 py-3 text-sm text-on-warning-container">
      {!status.salesEnabled && (
        <div className="flex items-start gap-2">
          <span aria-hidden="true" className="material-symbols-outlined text-[20px]">lock</span>
          <span>Otobüs bileti satışı yasal onay tamamlanana kadar kapalı. Otobüs, sefer ve belgelerinizi şimdiden hazırlayabilirsiniz.</span>
        </div>
      )}
      {docSplit.missing.length > 0 && (
        <div className="flex items-start gap-2">
          <span aria-hidden="true" className="material-symbols-outlined text-[20px]">description</span>
          <span>{missingBusDocumentsText(docSplit.missing)} <a href="/partner/bus/documents" className="font-semibold underline">Belgelere git</a></span>
        </div>
      )}
      {docSplit.inReview.length > 0 && (
        <div className="flex items-start gap-2 text-on-surface-variant">
          <span aria-hidden="true" className="material-symbols-outlined text-[20px]">hourglass_top</span>
          <span>{inReviewDocumentsText(docSplit.inReview.map(t => (Object.prototype.hasOwnProperty.call(BUS_DOC_LABEL, t) ? BUS_DOC_LABEL[t as keyof typeof BUS_DOC_LABEL] : 'Bilinmiyor')))}</span>
        </div>
      )}
    </div>
  );
}

// ── Rail groups (PHOTO-LED-DESIGN-CONTRACT 8.1): product links first, then these ──

const SATIS = 'Satış';
const FINANS = 'Finans';
const EKIP = 'Ekip ve destek';
const HESAP = 'Hesap';
const GROUP_ORDER = [SATIS, FINANS, EKIP, HESAP];

// ── Hotel nav ─────────────────────────────────────────────────────────────────

const hotelNav: NavItem[] = [
  { href: '/partner/room-types', label: 'Oda tipleri', icon: 'bed' },
  { href: '/partner/amenities', label: 'Olanaklar', icon: 'pool' },
  { href: '/partner/rate-plans', label: 'Fiyat seçenekleri', icon: 'sell' },
  { href: '/partner/calendar', label: 'Takvim', icon: 'calendar_month' },
  { href: '/partner/documents', label: 'Belgeler', icon: 'description' },
  { href: '/partner/automation', label: 'Otomatik takvim', icon: 'autorenew' },
  { href: '/partner/bulk-prices', label: 'Toplu fiyat', icon: 'price_change' },
  { href: '/partner/reports', label: 'Raporlar', icon: 'bar_chart' },
  { href: '/partner/channel', label: 'Kanal bağlantısı', icon: 'key' },
  { href: '/partner/arrivals', label: 'Gelenler', icon: 'hotel', group: SATIS },
  { href: '/partner/orders', label: 'Siparişler', icon: 'receipt_long', group: SATIS },
  { href: '/partner/packages', label: 'Paketlerim', icon: 'luggage', group: SATIS },
  { href: '/partner/redeem', label: 'QR Okut', icon: 'qr_code_scanner', group: SATIS },
  { href: '/partner/earnings', label: 'Kazançlar', icon: 'payments', group: FINANS },
  { href: '/partner/team', label: 'Ekip', icon: 'group', group: EKIP },
  { href: '/partner/support', label: 'Destek', icon: 'support_agent', group: EKIP },
  { href: '/yardim#isletmeler', label: 'Yardım', icon: 'help', group: EKIP },
  { href: '/partner/reviews', label: 'Yorumlar', icon: 'reviews', group: EKIP },
  { href: '/partner', label: 'İşletmeler', icon: 'business', exact: true, group: HESAP },
];

const onboardingNav: NavItem[] = [
  { href: '/partner', label: 'İşletmeler', icon: 'storefront', exact: true, group: HESAP },
  { href: '/isletme/basvuru', label: 'İşletme başvurusu', icon: 'add_business', exact: true, group: HESAP },
  { href: '/yardim#isletmeler', label: 'Yardım', icon: 'help', group: HESAP },
  { href: '/', label: 'Müşteri sayfası', icon: 'home', exact: true, group: HESAP },
];

// ── Car rental nav ─────────────────────────────────────────────────────────────

const carNav: NavItem[] = [
  { href: '/partner/car/branches', label: 'Şubeler', icon: 'location_on' },
  { href: '/partner/car/vehicles', label: 'Filo', icon: 'directions_car' },
  { href: '/partner/car/rates', label: 'Fiyatlar', icon: 'attach_money' },
  { href: '/partner/car/one-way', label: 'Tek yön', icon: 'swap_horiz' },
  { href: '/partner/car/documents', label: 'Belgeler', icon: 'description' },
  { href: '/partner/car/rentals', label: 'Kiralamalar', icon: 'receipt_long' },
  { href: '/partner/orders', label: 'Siparişler', icon: 'receipt_long', group: SATIS },
  { href: '/partner/packages', label: 'Paketlerim', icon: 'luggage', group: SATIS },
  { href: '/partner/redeem', label: 'QR Okut', icon: 'qr_code_scanner', group: SATIS },
  { href: '/partner/earnings', label: 'Kazançlar', icon: 'payments', group: FINANS },
  { href: '/partner/support', label: 'Destek', icon: 'support_agent', group: EKIP },
];

const busNav: NavItem[] = [
  { href: '/partner/bus/buses', label: 'Otobüsler', icon: 'directions_bus' },
  { href: '/partner/bus/trips', label: 'Seferler', icon: 'route' },
  { href: '/partner/bus/documents', label: 'Belgeler', icon: 'description' },
  { href: '/partner/bus/bookings', label: 'Biletler', icon: 'confirmation_number' },
  { href: '/partner/bus/boarding', label: 'Biniş', icon: 'how_to_reg' },
  { href: '/partner/bus/settings', label: 'Satış ayarları', icon: 'tune' },
  { href: '/partner/orders', label: 'Siparişler', icon: 'receipt_long', group: SATIS },
  { href: '/partner/packages', label: 'Paketlerim', icon: 'luggage', group: SATIS },
  { href: '/partner/redeem', label: 'QR Okut', icon: 'qr_code_scanner', group: SATIS },
  { href: '/partner/earnings', label: 'Kazançlar', icon: 'payments', group: FINANS },
  { href: '/partner/support', label: 'Destek', icon: 'support_agent', group: EKIP },
];

// ── Workspace switcher: in the header on desktop, above the content on phones (hotel selector hidden for CAR_RENTAL) ──

const switcherSelect = cn(inputClass, 'min-h-11 py-1.5 lg:min-h-10');

function WorkspaceBar() {
  const { memberships, organizationId, hotels, hotelId, selectOrganization, selectHotel, loading, error, hasUnsavedChanges, isCarRentalOrg, isBusOrg, isTourOrg } = usePartner();
  if (error || loading || memberships.length === 0) return null;
  return (
    <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-2 lg:flex-nowrap">
      <label className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none lg:max-w-[16rem]">
        <span className="shrink-0 text-xs font-medium text-on-surface-variant">İşletme</span>
        <select className={switcherSelect} value={organizationId ?? ''} disabled={hasUnsavedChanges}
          onChange={e => selectOrganization(e.target.value)}>
          {memberships.map(m => (
            <option key={m.organizationId} value={m.organizationId}>{m.organizationName}</option>
          ))}
        </select>
      </label>
      {/* Hotel selector only for HOTEL orgs */}
      {!isCarRentalOrg && !isBusOrg && !isTourOrg && (
        <label className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none lg:max-w-[16rem]">
          <span className="shrink-0 text-xs font-medium text-on-surface-variant">Otel</span>
          <select className={switcherSelect} value={hotelId ?? ''} disabled={hotels.length === 0 || hasUnsavedChanges}
            title={hasUnsavedChanges ? 'Önce değişiklikleri kaydedin veya geri alın' : undefined}
            onChange={e => selectHotel(e.target.value)}>
            {hotels.length === 0 && <option value="">Otel yok</option>}
            {hotels.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

function WorkspaceError() {
  const { error, reload } = usePartner();
  if (!error) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-error-container text-on-error-container px-4 py-3 text-sm">
      <span aria-hidden="true" className="material-symbols-outlined text-[20px]">error</span>
      <span className="flex-1 min-w-0">İşletme bilgileri yüklenemedi: {error}</span>
      <button type="button" onClick={() => void reload()}
        className="min-h-11 rounded-full px-3 font-semibold underline transition-colors hover:bg-error/10 active:bg-error/20 outline-none focus-visible:ring-2 focus-visible:ring-primary">
        Tekrar dene
      </button>
    </div>
  );
}

// ── Chrome (unsaved changes guard, unchanged) ──────────────────────────────────

function PartnerChrome({ children, nav }: { children: React.ReactNode; nav: NavItem[] | null }) {
  const pathname = usePathname();
  const { hotelId, hasUnsavedChanges, isCarRentalOrg, isBusOrg, isTourOrg, membership, loading } = usePartner();
  // s4: one guard for every partner page, the menu of the role decides (lib/partner-page-guard)
  const allowed = pageAllowed(pathname ?? '', nav, { tourDesk: isTourOrg });
  const leaving = useRef(false);

  // ---- link-click guard (existing) ----
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const guard = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest('a[href]');
      if (!(link instanceof HTMLAnchorElement) || link.target === '_blank' || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const destination = new URL(link.href, window.location.href);
      if (destination.pathname === pathname && destination.search === window.location.search) return;
      if (!window.confirm(UNSAVED_LEAVE_MESSAGE)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener('click', guard, true);
    return () => document.removeEventListener('click', guard, true);
  }, [hasUnsavedChanges, pathname]);

  // ---- back/forward guard ----
  useEffect(() => {
    if (!hasUnsavedChanges) return;

    leaving.current = false;
    window.history.pushState({ ...window.history.state, wayloGuard: true }, '', window.location.href);

    const onPopState = () => {
      if (leaving.current) return;
      if (window.confirm(UNSAVED_LEAVE_MESSAGE)) {
        leaving.current = true;
        window.removeEventListener('popstate', onPopState);
        window.history.back();
      } else {
        window.history.pushState({ ...window.history.state, wayloGuard: true }, '', window.location.href);
      }
    };

    window.addEventListener('popstate', onPopState);

    return () => {
      window.removeEventListener('popstate', onPopState);
      if (!leaving.current && window.history.state?.wayloGuard === true) {
        leaving.current = true;
        window.history.back();
      }
    };
  }, [hasUnsavedChanges]);

  return (
    <div className="space-y-6">
      <WorkspaceError />
      {/* z3: status and documents are owner calls (403 for a "Çalışan"), the banner is the owner's */}
      {isCarRentalOrg && !isOrgStaff(membership) && <CarStatusBanner />}
      {(membership?.organizationStatus === 'PENDING' || membership?.organizationStatus === 'SUSPENDED') && <PendingApplicationNotice />}
      {isBusOrg && !isOrgStaff(membership) && <BusStatusBanner />}
      {/* key: switching hotel remounts the page for HOTEL orgs; for CAR_RENTAL, switching org remounts too */}
      <div key={isCarRentalOrg ? 'car' : isBusOrg ? 'bus' : isTourOrg ? 'tour' : (hotelId ?? 'none')}>
        {loading ? <LoadingRows />
          : allowed ? children : <EmptyState icon="lock" title={PAGE_FORBIDDEN_TITLE} description={PAGE_FORBIDDEN_TEXT} />}
      </div>
    </div>
  );
}

// ── Frame (selects nav based on businessType) ─────────────────────────────────

function PartnerFrame({ children }: { children: React.ReactNode }) {
  const { memberships, loading, error, membership, hotelId, isCarRentalOrg, isBusOrg, isTourOrg, organizationId } = usePartner();
  const hasMembership = loading || error ? null : memberships.length > 0;

  // Determine nav and subtitle
  const noOrg = !loading && !error && memberships.length === 0;
  const businessNav = (n: NavItem[]) => businessStaffNav(membership, n, TEAM_NAV_ITEM as NavItem);
  const openRequests = useOpenHotelRequests(organizationId, !loading && !error && !noOrg && !isCarRentalOrg && !isBusOrg && !isTourOrg).length;
  const nav = withArrivalsBadge(openRequests, packagesNavFor(membership, financeNavFor(membership, noOrg ? onboardingNav : isCarRentalOrg ? businessNav(carNav) : isBusOrg ? businessNav(busNav) : isTourOrg ? businessNav(TOUR_NAV) : hotelNavFor(membership, hotelId, hotelNav))));

  // no decision while the role or the hotel is still loading (a hotel manager's menu depends on the hotel)
  const hotelOrg = !isCarRentalOrg && !isBusOrg && !isTourOrg;
  const guardNav = loading || error || (!noOrg && !membership) || (!noOrg && hotelOrg && !hotelId) ? null : nav;

  return (
    <SurfaceGuard hasMembership={hasMembership}>
      <SurfaceShell brand="Waylo" subtitle="İşletme Paneli" icon={isCarRentalOrg ? 'directions_car' : isBusOrg ? 'directions_bus' : isTourOrg ? 'tour' : 'storefront'}
        nav={nav} groupOrder={GROUP_ORDER} headerExtra={<WorkspaceBar />}>
        <PartnerChrome nav={guardNav}>{children}</PartnerChrome>
      </SurfaceShell>
    </SurfaceGuard>
  );
}

export default function PartnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <PartnerProvider>
      <PartnerFrame>{children}</PartnerFrame>
    </PartnerProvider>
  );
}
