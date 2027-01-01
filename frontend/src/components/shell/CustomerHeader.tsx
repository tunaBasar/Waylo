'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { loadCart } from '@/lib/cart';
import { cartBadge } from '@/lib/home';
import { loginUrl } from '@/lib/surface';
import { cn } from '@/lib/utils';
import { NotificationBell } from '@/components/NotificationBell';
import { useT } from '@/lib/i18n-context';
import { LanguageToggle } from '@/components/i18n/LanguageChoice';

export const FOCUS_RING = 'outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface';

export const PRODUCT_LINKS = [
  { href: '/plan', label: 'Tatil', icon: 'beach_access' },
  { href: '/paketler', label: 'Paketler', icon: 'card_travel' },
  { href: '/flights', label: 'Uçak', icon: 'flight' },
  { href: '/hotels', label: 'Otel', icon: 'hotel' },
  { href: '/bus', label: 'Otobüs', icon: 'directions_bus' },
  { href: '/vehicles', label: 'Araç', icon: 'directions_car' },
  { href: '/turlar', label: 'Tur', icon: 'tour' },
] as const;

export const isActivePath = (pathname: string, href: string, exact = false) =>
  exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

/** Number of items in the signed-in user's cart; follows saveCart's "waylo-cart" event and other tabs. 0 until mounted. */
function subscribeCart(onChange: () => void): () => void {
  window.addEventListener('waylo-cart', onChange);
  window.addEventListener('storage', onChange);
  return () => { window.removeEventListener('waylo-cart', onChange); window.removeEventListener('storage', onChange); };
}
const cartSnapshot = () => { try { return loadCart().length; } catch { return 0; } };

export function useCartCount(): number {
  useAuth(); // re-render on sign-in/out: the cart is keyed by the user
  return useSyncExternalStore(subscribeCart, cartSnapshot, () => 0);
}

export function Wordmark() {
  const { t } = useT();
  return (
    <Link href="/" aria-label={t('Waylo, ana sayfa')}
      className={cn('flex min-h-11 items-center rounded-lg px-1 font-display text-2xl font-extrabold tracking-tight text-primary', FOCUS_RING)}>
      Waylo
    </Link>
  );
}

export function CartLink() {
  const count = useCartCount();
  const badge = cartBadge(count);
  const pathname = usePathname();
  const active = isActivePath(pathname, '/cart');
  const { t } = useT();
  return (
    <Link href="/cart" aria-label={badge ? t('Sepet, {count} ürün', { count }) : t('Sepet')} aria-current={active ? 'page' : undefined}
      className={cn('relative flex h-11 w-11 items-center justify-center rounded-full text-on-surface transition-colors hover:bg-surface-container-low active:bg-surface-container',
        active && 'text-primary', FOCUS_RING)}>
      <span aria-hidden="true" className="material-symbols-outlined text-[22px]">shopping_cart</span>
      {badge && (
        <span aria-hidden="true" data-testid="cart-badge"
          className="absolute right-0.5 top-0.5 min-w-5 rounded-full bg-primary px-1 text-center text-[11px] font-bold leading-5 text-on-primary">
          {badge}
        </span>
      )}
    </Link>
  );
}

type MenuEntry = { href: string; label: string; icon: string };

const ACCOUNT_ITEMS: MenuEntry[] = [
  { href: '/profile', label: 'Profil', icon: 'person' },
  { href: '/rentals', label: 'Kiralamalarım', icon: 'car_rental' },
  { href: '/friends', label: 'Arkadaşlarım', icon: 'group' },
  { href: '/split-invitations', label: 'Bölüşme davetleri', icon: 'call_split' },
  { href: '/price-alerts', label: 'Fiyat alarmlarım', icon: 'notifications' },
  // y1 (Kerem): the saved company invoice data, reachable without an order
  { href: '/profile/sirket', label: 'Şirket bilgilerim', icon: 'domain' },
  { href: '/support', label: 'Destek', icon: 'support_agent' },
  { href: '/settings', label: 'Ayarlar', icon: 'settings' },
];

/** "Hesap" menu button (menu button pattern: Enter/Space/ArrowDown open, arrows move, Escape closes and returns focus). */
export function AccountMenu({ hasMembership }: { hasMembership: boolean }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const { t } = useT();

  const items = (): HTMLElement[] => Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
  const focusAt = (i: number) => { const all = items(); if (all.length) all[(i + all.length) % all.length].focus(); };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  if (!user) {
    return (
      <Link href={loginUrl(pathname)}
        className={cn('flex min-h-11 items-center rounded-full bg-primary px-5 text-sm font-semibold text-on-primary transition-colors hover:bg-primary/90 active:scale-[0.98]', FOCUS_RING)}>
        {t('Giriş yap')}
      </Link>
    );
  }

  const close = (refocus: boolean) => { setOpen(false); if (refocus) button.current?.focus(); };
  const openAt = (i: number) => { setOpen(true); requestAnimationFrame(() => focusAt(i)); };
  const entries = hasMembership
    ? [...ACCOUNT_ITEMS, { href: '/partner', label: 'İşletme Paneli', icon: 'storefront' }]
    : ACCOUNT_ITEMS;

  const onMenuKey = (e: React.KeyboardEvent) => {
    const all = items();
    const i = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); focusAt(i + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusAt(i - 1); }
    else if (e.key === 'Home') { e.preventDefault(); focusAt(0); }
    else if (e.key === 'End') { e.preventDefault(); focusAt(all.length - 1); }
    else if (e.key === 'Escape') { e.preventDefault(); close(true); }
    else if (e.key === 'Tab') setOpen(false);
  };

  const itemClass = cn('flex min-h-11 w-full items-center gap-3 px-4 text-left text-sm text-on-surface transition-colors hover:bg-surface-container-low focus-visible:bg-surface-container-low active:bg-surface-container', 'outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary');

  return (
    <div ref={box} className="relative">
      <button ref={button} type="button" aria-haspopup="menu" aria-expanded={open} aria-controls="account-menu"
        onClick={() => (open ? setOpen(false) : openAt(0))}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); openAt(0); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); openAt(-1); }
          else if (e.key === 'Escape' && open) { e.preventDefault(); close(true); }
        }}
        aria-label={t('Hesap')}
        className={cn('flex min-h-11 items-center gap-2 rounded-full border border-outline-variant px-1.5 min-[1440px]:px-3 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-low active:bg-surface-container', FOCUS_RING)}>
        {/* a11y round 2 (F1): the initials are decoration drawn by CSS, so the visible text matches the name "Hesap" (WCAG 2.5.3) */}
        <span aria-hidden="true" data-initials={`${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`}
          className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-container text-xs font-bold text-on-primary-container before:content-[attr(data-initials)]" />
        <span aria-hidden="true" className="hidden min-[1440px]:inline">{t('Hesap')}</span>
        <span aria-hidden="true" className="hidden min-[1600px]:inline-flex"><span aria-hidden="true" className="material-symbols-outlined text-[20px]">{open ? 'expand_less' : 'expand_more'}</span></span>
      </button>
      {open && (
        <div ref={menu} id="account-menu" role="menu" aria-label={t('Hesap')} onKeyDown={onMenuKey}
          className="absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest py-2 shadow-card">
          <p className="truncate px-4 pb-2 text-xs text-on-surface-variant" role="none">{user.firstName} {user.lastName}</p>
          {entries.map(item => (
            <Link key={item.href} href={item.href} role="menuitem" tabIndex={-1} onClick={() => setOpen(false)}
              aria-current={isActivePath(pathname, item.href) ? 'page' : undefined} className={itemClass}>
              <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-on-surface-variant">{item.icon}</span>
              {t(item.label)}
            </Link>
          ))}
          <div role="separator" className="my-1 border-t border-outline-variant" />
          <button type="button" role="menuitem" tabIndex={-1} onClick={() => { setOpen(false); logout(); }} className={cn(itemClass, 'text-error')}>
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">logout</span>
            {t('Çıkış yap')}
          </button>
        </div>
      )}
    </div>
  );
}

const topLink = (active: boolean) => cn(
  'flex min-h-11 items-center gap-1.5 rounded-full px-2.5 text-sm font-medium transition-colors hover:bg-surface-container-low active:bg-surface-container',
  active ? 'bg-primary-container text-on-primary-container font-semibold' : 'text-on-surface-variant hover:text-on-surface',
  FOCUS_RING,
);

/** D103 web header (PHOTO-LED-DESIGN-CONTRACT 6.1): full on desktop, compact (wordmark, cart, bell) below 1024 px. */
export function CustomerHeader({ hasMembership }: { hasMembership: boolean }) {
  const pathname = usePathname();
  const { user } = useAuth();
  const { t } = useT();
  return (
    <header className="sticky top-0 z-40 border-b border-outline-variant bg-surface-container-lowest">
      <div className="mx-auto flex min-h-16 max-w-[1200px] flex-wrap items-center gap-2 px-4 lg:px-5 min-[1440px]:max-w-[1360px] min-[1440px]:gap-4 min-[1440px]:px-6">
        <Wordmark />
        <nav aria-label={t('Ürünler')} className="hidden min-w-0 flex-1 items-center gap-0.5 whitespace-nowrap lg:flex min-[1440px]:gap-1">
          {PRODUCT_LINKS.map(l => {
            const active = isActivePath(pathname, l.href);
            return (
              <Link key={l.href} href={l.href} aria-current={active ? 'page' : undefined} className={topLink(active)} data-header-entry>
                {/* words only: with Tur seven entries plus the signed-in account no longer fit with icons, not even at 1920 (e2e 26) */}
                {t(l.label)}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
          <nav aria-label={t('Seyahatleriniz')} className="hidden items-center gap-1 lg:flex">
            {[{ href: '/orders', label: 'Seyahatlerim', icon: 'luggage' }, { href: '/favourites', label: 'Favoriler', icon: 'favorite' }].map(l => {
              const active = isActivePath(pathname, l.href);
              // below 1440 px icon only (aria-label + tooltip): the product entries and the account button need the room
              return (
                <Link key={l.href} href={l.href} aria-current={active ? 'page' : undefined} aria-label={t(l.label)}
                  className={cn(topLink(active), 'group relative w-11 justify-center px-0 min-[1440px]:w-auto min-[1440px]:px-3')} data-header-entry>
                  <span aria-hidden="true" className="inline-flex min-[1440px]:hidden"><span aria-hidden="true" className="material-symbols-outlined text-[22px]">{l.icon}</span></span>
                  <span aria-hidden="true" className="hidden min-[1440px]:inline">{t(l.label)}</span>
                  <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-full z-50 mt-1 -translate-x-1/2 whitespace-nowrap rounded-md bg-inverse-surface px-2 py-1 text-xs text-inverse-on-surface opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 min-[1440px]:hidden">{t(l.label)}</span>
                </Link>
              );
            })}
          </nav>
          <span data-header-entry className="flex"><LanguageToggle /></span>
          <span data-header-entry className="flex"><CartLink /></span>
          {user && <span data-header-entry className="flex"><NotificationBell /></span>}
          <div className="ml-1 hidden lg:block" data-header-entry><AccountMenu hasMembership={hasMembership} /></div>
        </div>
      </div>
    </header>
  );
}
