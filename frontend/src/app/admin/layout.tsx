'use client';

import { SurfaceShell, type NavItem } from '@/components/SurfaceShell';
import { SurfaceGuard } from '@/components/SurfaceGuard';

const nav: NavItem[] = [
  { href: '/admin', label: 'Genel Bakış', icon: 'dashboard', exact: true },
  { href: '/admin/organizations', label: 'İşletmeler', icon: 'domain' },
  { href: '/admin/hotel-publications', label: 'Otel Yayınları', icon: 'storefront' },
  { href: '/admin/hotel-documents', label: 'Otel belgeleri', icon: 'assignment_turned_in' },
  { href: '/admin/users', label: 'Kullanıcılar', icon: 'manage_accounts' },
  { href: '/admin/flights', label: 'Uçuşlar', icon: 'flight' },
  { href: '/admin/flight-schedules', label: 'Uçuş Planları', icon: 'event_repeat' },
  { href: '/admin/airports', label: 'Havalimanları', icon: 'flight_takeoff' },
  { href: '/admin/seats', label: 'Koltuklar', icon: 'airline_seat_recline_normal' },
  { href: '/admin/supplier-balance', label: 'Tedarikçi Bakiyesi', icon: 'account_balance_wallet' },
  { href: '/admin/payouts', label: 'Ödemeler (payout)', icon: 'account_balance' },
  { href: '/admin/vehicles', label: 'Araçlar', icon: 'directions_car' },
  { href: '/admin/car-documents', label: 'Araç Belgeleri', icon: 'assignment_turned_in' },
  { href: '/admin/driver-licences', label: 'Ehliyetler', icon: 'badge' },
  { href: '/admin/bus-documents', label: 'Otobüs Belgeleri', icon: 'assignment_turned_in' },
  { href: '/admin/bus-terminals', label: 'Otobüs Durakları', icon: 'directions_bus' },
  { href: '/admin/bus-agent', label: 'Acente bilgileri', icon: 'badge' },
  { href: '/admin/bookings', label: 'Siparişler', icon: 'confirmation_number' },
  { href: '/admin/customers', label: 'Müşteriler', icon: 'group' },
  { href: '/admin/campaigns', label: 'Kampanyalar', icon: 'sell' },
  { href: '/admin/tax-rates', label: 'Vergi oranları', icon: 'receipt_long' },
  { href: '/admin/service-fee', label: 'Uçuş hizmet bedeli', icon: 'flight_takeoff' },
  { href: '/admin/withholding-tax', label: 'Stopaj raporu', icon: 'request_quote' },
  { href: '/admin/payments', label: 'Ödemeler', icon: 'payments' },
  { href: '/admin/notifications', label: 'Bildirimler', icon: 'notifications' },
  { href: '/admin/checkins', label: 'Check-in', icon: 'check_circle' },
  { href: '/admin/support', label: 'Destek', icon: 'support_agent' },
  { href: '/admin/reviews', label: 'Değerlendirmeler', icon: 'reviews' },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <SurfaceGuard>
      <SurfaceShell brand="WAYLO" subtitle="Platform Yönetimi" icon="admin_panel_settings" nav={nav} bottomNav={nav}>
        {children}
      </SurfaceShell>
    </SurfaceGuard>
  );
}