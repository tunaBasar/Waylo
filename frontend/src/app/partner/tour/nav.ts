import type { NavItem } from '@/components/SurfaceShell';

/** Partner menu of a travel agency (DECISIONS-3112 8.1). Same groups as the other business types (PartnerShell). */
export const TOUR_NAV: NavItem[] = [
  { href: '/partner/tour', label: 'Turlar', icon: 'tour' },
  { href: '/partner/tour/documents', label: 'Belgeler', icon: 'description' },
  { href: '/partner/orders', label: 'Siparişler', icon: 'receipt_long', group: 'Satış' },
  { href: '/partner/redeem', label: 'QR Okut', icon: 'qr_code_scanner', group: 'Satış' },
  { href: '/partner/earnings', label: 'Kazançlar', icon: 'payments', group: 'Finans' },
  { href: '/partner/support', label: 'Destek', icon: 'support_agent', group: 'Ekip ve destek' },
];
