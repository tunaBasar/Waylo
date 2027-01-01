'use client';

import { SurfaceShell, type NavItem } from '@/components/SurfaceShell';
import { SurfaceGuard } from '@/components/SurfaceGuard';
import { WaitingWorkProvider, useWaitingWork } from '@/components/admin/WaitingWork';
import { menuLabel } from '@/lib/admin-review';

// Rail groups (PHOTO-LED-DESIGN-CONTRACT 8.1).
const GENEL = 'Genel';
const OPERASYON = 'Operasyon';
const ISLETMELER = 'İşletmeler ve belgeler';
const UCUS = 'Uçuş';
const FINANS = 'Finans';
const KULLANICILAR = 'Kullanıcılar';
const GROUP_ORDER = [GENEL, OPERASYON, ISLETMELER, UCUS, FINANS, KULLANICILAR];

const nav: NavItem[] = [
  { href: '/admin', label: 'Genel Bakış', icon: 'dashboard', exact: true, group: GENEL },
  { href: '/admin/bookings', label: 'Siparişler', icon: 'confirmation_number', group: OPERASYON },
  { href: '/admin/payments', label: 'Ödemeler', icon: 'payments', group: OPERASYON },
  { href: '/admin/checkins', label: 'Check-in', icon: 'check_circle', group: OPERASYON },
  { href: '/admin/support', label: 'Destek', icon: 'support_agent', group: OPERASYON },
  { href: '/admin/group-requests', label: 'Grup talepleri', icon: 'groups', group: OPERASYON },
  { href: '/admin/notifications', label: 'Bildirimler', icon: 'notifications', group: OPERASYON },
  { href: '/admin/reviews', label: 'Değerlendirmeler', icon: 'reviews', group: OPERASYON },
  { href: '/admin/packages', label: 'Hazır paketler', icon: 'luggage', group: OPERASYON },
  { href: '/admin/organizations', label: 'İşletmeler', icon: 'domain', group: ISLETMELER },
  { href: '/admin/hotel-publications', label: 'Otel Yayınları', icon: 'storefront', group: ISLETMELER },
  { href: '/admin/hotel-documents', label: 'Otel belgeleri', icon: 'assignment_turned_in', group: ISLETMELER },
  { href: '/admin/vehicles', label: 'Araçlar', icon: 'directions_car', group: ISLETMELER },
  { href: '/admin/car-documents', label: 'Araç Belgeleri', icon: 'assignment_turned_in', group: ISLETMELER },
  { href: '/admin/driver-licences', label: 'Ehliyetler', icon: 'badge', group: ISLETMELER },
  { href: '/admin/car-returns', label: 'Araç dönüşleri', icon: 'car_rental', group: ISLETMELER },
  { href: '/admin/bus-documents', label: 'Otobüs Belgeleri', icon: 'assignment_turned_in', group: ISLETMELER },
  { href: '/admin/bus-terminals', label: 'Otobüs Durakları', icon: 'directions_bus', group: ISLETMELER },
  { href: '/admin/bus-agent', label: 'Acente bilgileri', icon: 'badge', group: ISLETMELER },
  { href: '/admin/tours', label: 'Turlar ve acenteler', icon: 'tour', group: ISLETMELER },
  { href: '/admin/flights', label: 'Uçuşlar', icon: 'flight', group: UCUS },
  { href: '/admin/flight-schedules', label: 'Uçuş Planları', icon: 'event_repeat', group: UCUS },
  { href: '/admin/airports', label: 'Havalimanları', icon: 'flight_takeoff', group: UCUS },
  { href: '/admin/seats', label: 'Koltuklar', icon: 'airline_seat_recline_normal', group: UCUS },
  { href: '/admin/supplier-balance', label: 'Tedarikçi Bakiyesi', icon: 'account_balance_wallet', group: UCUS },
  { href: '/admin/service-fee', label: 'Uçuş hizmet bedeli', icon: 'flight_takeoff', group: UCUS },
  { href: '/admin/payouts', label: 'Hak ediş ödemeleri', icon: 'account_balance', group: FINANS },
  { href: '/admin/tax-rates', label: 'Vergi oranları', icon: 'receipt_long', group: FINANS },
  { href: '/admin/withholding-tax', label: 'Stopaj raporu', icon: 'request_quote', group: FINANS },
  { href: '/admin/month-end', label: 'Ay sonu', icon: 'receipt_long', group: FINANS },
  { href: '/admin/campaigns', label: 'Kampanyalar', icon: 'sell', group: FINANS },
  { href: '/admin/users', label: 'Kullanıcılar', icon: 'manage_accounts', group: KULLANICILAR },
  { href: '/admin/customers', label: 'Müşteriler', icon: 'group', group: KULLANICILAR },
];

/** Menu with the waiting counts of 5.1 in the labels: "Araç Belgeleri (3)". */
function AdminShell({ children }: { children: React.ReactNode }) {
  const { byHref } = useWaitingWork();
  const withCounts = nav.map(item => ({ ...item, label: menuLabel(item.label, byHref[item.href]) }));
  return (
    <SurfaceShell brand="Waylo" subtitle="Yönetim" icon="admin_panel_settings" nav={withCounts} groupOrder={GROUP_ORDER}>
      {children}
    </SurfaceShell>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <SurfaceGuard>
      <WaitingWorkProvider>
        <AdminShell>{children}</AdminShell>
      </WaitingWorkProvider>
    </SurfaceGuard>
  );
}
