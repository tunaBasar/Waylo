'use client';

import { Suspense, useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import Link from 'next/link';
import { NotificationBell } from '@/components/NotificationBell';
import { partnerApi } from '@/lib/partner';
import { SurfaceShell, type NavItem } from '@/components/SurfaceShell';
import { SurfaceGuard } from '@/components/SurfaceGuard';
import { Notice } from '@/components/Notice';

const baseNav: NavItem[] = [
  { href: '/', label: 'Ana Sayfa', icon: 'home', exact: true },
  { href: '/hotels', label: 'Oteller', icon: 'hotel' },
  { href: '/flights', label: 'Uçuşlar', icon: 'flight' },
  { href: '/vehicles', label: 'Araçlar', icon: 'directions_car' },
  { href: '/bus', label: 'Otobüs', icon: 'directions_bus' },
  { href: '/cart', label: 'Sepet', icon: 'shopping_cart' },
  { href: '/orders', label: 'Siparişlerim', icon: 'receipt_long' },
  { href: '/friends', label: 'Arkadaşlarım', icon: 'group' },
  { href: '/split-invitations', label: 'Bölüşme davetleri', icon: 'call_split' },
  { href: '/price-alerts', label: 'Fiyat alarmlarım', icon: 'notifications' },
  { href: '/support', label: 'Destek', icon: 'support_agent' },
  { href: '/rentals', label: 'Kiralamalarım', icon: 'car_rental' },
  { href: '/profile', label: 'Profil', icon: 'person' },
  { href: '/settings', label: 'Ayarlar', icon: 'settings' },
];

const partnerLink: NavItem = { href: '/partner', label: 'İşletme Paneli', icon: 'storefront' };

export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [hasMembership, setHasMembership] = useState(false);

  // Customers who belong to an organization get one link to the partner surface.
  useEffect(() => {
    if (!user || user.role === 'ADMIN') return;
    let cancelled = false;
    partnerApi.myMemberships()
      .then(res => { if (!cancelled) setHasMembership((res.data ?? []).some(m => m.status === 'ACTIVE')); })
      .catch(() => { if (!cancelled) setHasMembership(false); });
    return () => { cancelled = true; };
  }, [user]);

  const nav = hasMembership ? [...baseNav.slice(0, -2), partnerLink, ...baseNav.slice(-2)] : baseNav;

  return (
    <SurfaceGuard>
      <SurfaceShell brand="WAYLO" subtitle="Seyahatinizi planlayın" icon="flight" nav={nav} bottomNav={nav}
        headerExtra={(
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1"><Suspense fallback={null}><Notice /></Suspense></div>
            {user && <NotificationBell />}
          </div>
        )}>
        {children}
        <footer className="mt-12 flex gap-4 border-t border-outline-variant pt-4 text-sm text-on-surface-variant">
          <Link href="/yardim" className="font-semibold hover:text-on-surface">Yardım</Link>
          <Link href="/isletme" className="font-semibold hover:text-on-surface">Waylo İşletme</Link>
        </footer>
      </SurfaceShell>
    </SurfaceGuard>
  );
}