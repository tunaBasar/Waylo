'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { partnerApi } from '@/lib/partner';
import { cn } from '@/lib/utils';
import { useT } from '@/lib/i18n-context';

const row = cn(
  'flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left text-sm font-medium text-on-surface transition-colors',
  'hover:bg-surface-container-low active:bg-surface-container outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
);

const LINKS = [
  { href: '/profile/travellers', label: 'Yolcularım', icon: 'groups' },
  { href: '/friends', label: 'Arkadaşlar', icon: 'group' },
  { href: '/split-invitations', label: 'Bölüşme davetleri', icon: 'call_split' },
  { href: '/favourites', label: 'Favorilerim', icon: 'favorite' },
  { href: '/price-alerts', label: 'Alarmlarım', icon: 'notifications' },
  { href: '/rentals', label: 'Kiralamalarım', icon: 'car_rental' },
  { href: '/yardim', label: 'Sık sorulan sorular', icon: 'help' },
  { href: '/support', label: 'Destek taleplerim', icon: 'support_agent' },
  { href: '/settings', label: 'Ayarlar', icon: 'settings' },
];

/** Active organization membership of a signed-in non-admin user (same check as the customer layout). */
export function useHasMembership(): boolean {
  const { user } = useAuth();
  const [has, setHas] = useState(false);
  useEffect(() => {
    if (!user || user.role === 'ADMIN') return;
    let cancelled = false;
    partnerApi.myMemberships()
      .then(res => { if (!cancelled) setHas((res.data ?? []).some(m => m.status === 'ACTIVE')); })
      .catch(() => { if (!cancelled) setHas(false); });
    return () => { cancelled = true; };
  }, [user]);
  return !!user && has;
}

/** Account hub list on /profile (the app's Hesap tab): icon, label, chevron; İşletme Paneli for members; Çıkış yap. */
export function AccountLinks() {
  const { logout } = useAuth();
  const member = useHasMembership();
  const { t } = useT();
  const links = member ? [...LINKS, { href: '/partner', label: 'İşletme Paneli', icon: 'storefront' }] : LINKS;
  return (
    <nav aria-label={t('Hesap')} className="overflow-hidden rounded-photo border border-outline-variant bg-surface-container-lowest">
      <ul className="divide-y divide-outline-variant">
        {links.map(l => (
          <li key={l.href}>
            <Link href={l.href} className={row}>
              <span aria-hidden="true" className="material-symbols-outlined text-[22px] text-primary">{l.icon}</span>
              <span className="flex-1">{t(l.label)}</span>
              <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-on-surface-variant">chevron_right</span>
            </Link>
          </li>
        ))}
        <li>
          <button type="button" onClick={() => logout()} className={cn(row, 'text-error')}>
            <span aria-hidden="true" className="material-symbols-outlined text-[22px]">logout</span>
            <span className="flex-1">{t('Çıkış yap')}</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}
