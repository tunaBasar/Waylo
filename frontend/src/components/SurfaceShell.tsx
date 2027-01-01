'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/auth';
import { loginUrl } from '@/lib/surface';
import { groupNav, isNavActive } from '@/lib/panel-nav';
import { useT } from '@/lib/i18n-context';

export interface NavItem {
  href: string;
  label: string;
  icon: string;
  /** Match only the exact path (surface home pages). */
  exact?: boolean;
  /** Rail heading the link sits under (PHOTO-LED-DESIGN-CONTRACT 8.1). Links without a group come first. */
  group?: string;
  /** A count that waits for the user (e.g. open guest requests at "Gelenler"); shown only when above 0. */
  badge?: number;
}

interface SurfaceShellProps {
  brand: string;
  /** Surface name shown next to the wordmark, e.g. "İşletme Paneli" or "Yönetim". */
  subtitle: string;
  icon: string;
  nav: NavItem[];
  /** Order of the rail headings; groups not named here follow in the order they appear. */
  groupOrder?: string[];
  /** Kept for older call sites; the bottom tab bar is gone (8.1), the drawer shows `nav`. */
  bottomNav?: NavItem[];
  /** Header slot on desktop (the partner organisation switcher); on phones it opens the content. */
  headerExtra?: React.ReactNode;
  children: React.ReactNode;
}

export const PANEL_FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface';

export function Spinner() {
  // customer pages wait here too; partner and admin stay Turkish (their paths are always "tr")
  const { t } = useT();
  return (
    <div className="min-h-screen flex items-center justify-center" role="status" aria-label={t('Yükleniyor')}>
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
    </div>
  );
}

function PanelWordmark() {
  return (
    <Link href="/" aria-label="Waylo, müşteri sitesi"
      className={cn('flex min-h-11 items-center rounded-lg px-1 font-display text-2xl font-extrabold tracking-tight text-primary transition-colors hover:text-primary-hover active:text-primary-pressed', PANEL_FOCUS)}>
      Waylo
    </Link>
  );
}

/** The grouped links, shared by the desktop rail and the phone drawer. */
function NavGroups({ nav, groupOrder, idPrefix, onNavigate }: {
  nav: NavItem[];
  groupOrder?: string[];
  idPrefix: string;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const groups = groupNav(nav, groupOrder);
  return (
    <div className="space-y-5">
      {groups.map((g, gi) => {
        const headingId = `${idPrefix}-group-${gi}`;
        return (
          <div key={g.label ?? '_'}>
            {g.label && (
              <p id={headingId} className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                {g.label}
              </p>
            )}
            <ul className="space-y-0.5" aria-labelledby={g.label ? headingId : undefined}>
              {g.items.map(item => {
                const active = isNavActive(pathname, item);
                return (
                  <li key={item.href}>
                    <Link href={item.href} aria-current={active ? 'page' : undefined} onClick={onNavigate}
                      className={cn(
                        'flex min-h-11 items-center gap-3 rounded-full px-3 text-sm transition-colors',
                        active
                          ? 'bg-primary-container font-semibold text-on-primary-container'
                          : 'font-medium text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface active:bg-surface-container',
                        'outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                      )}>
                      <span aria-hidden="true" className="material-symbols-outlined text-[20px]"
                        style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}>
                        {item.icon}
                      </span>
                      <span className="min-w-0 truncate">{item.label}</span>
                      {item.badge ? <span className="ml-auto rounded-full bg-error px-2 text-xs font-semibold text-on-error" aria-label={`${item.badge} yanıt bekliyor`}>{item.badge}</span> : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/** Account menu of the panel header: name, e-mail, Çıkış yap (menu button pattern, as the customer "Hesap"). */
function PanelAccountMenu() {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  if (!user) {
    return (
      <span className="flex items-center gap-2">
        <Link href={loginUrl(pathname)}
          className={cn('flex min-h-11 items-center rounded-full bg-primary px-4 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover active:bg-primary-pressed', PANEL_FOCUS)}>
          Giriş yap
        </Link>
        <Link href="/register"
          className={cn('hidden min-h-11 items-center rounded-full border border-outline-variant px-4 text-sm font-medium text-primary transition-colors hover:bg-surface-container-low active:bg-surface-container sm:flex', PANEL_FOCUS)}>
          Kayıt ol
        </Link>
      </span>
    );
  }

  const initials = `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`;
  const openMenu = () => { setOpen(true); requestAnimationFrame(() => menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()); };
  const close = () => { setOpen(false); button.current?.focus(); };

  return (
    <div ref={box} className="relative">
      <button ref={button} type="button" aria-haspopup="menu" aria-expanded={open} aria-controls="panel-account-menu"
        aria-label={`Hesap: ${user.firstName} ${user.lastName}`}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openMenu(); }
          else if (e.key === 'Escape' && open) { e.preventDefault(); close(); }
        }}
        className={cn('flex min-h-11 items-center gap-2 rounded-full border border-outline-variant pl-1.5 pr-2 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-low active:bg-surface-container lg:pr-3', PANEL_FOCUS)}>
        {/* a11y round 2 (F1): initials drawn by CSS, so the visible text is the first name, which the name contains (WCAG 2.5.3) */}
        <span aria-hidden="true" data-initials={initials}
          className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-container text-xs font-bold text-on-primary-container before:content-[attr(data-initials)]" />
        <span aria-hidden="true" className="hidden max-w-[10rem] truncate lg:inline">{user.firstName}</span>
        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">{open ? 'expand_less' : 'expand_more'}</span>
      </button>
      {open && (
        <div ref={menu} id="panel-account-menu" role="menu" aria-label="Hesap"
          onKeyDown={e => {
            if (e.key === 'Escape') { e.preventDefault(); close(); }
            else if (e.key === 'Tab') setOpen(false);
          }}
          className="absolute right-0 top-full z-50 mt-2 w-72 overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest py-2 shadow-card">
          <div role="none" className="px-4 pb-2 pt-1">
            <p className="truncate text-sm font-semibold text-on-surface">{user.firstName} {user.lastName}</p>
            <p className="truncate text-xs text-on-surface-variant">{user.email}</p>
          </div>
          <div role="separator" className="my-1 border-t border-outline-variant" />
          <button type="button" role="menuitem" tabIndex={-1} onClick={() => { setOpen(false); logout(); }}
            className="flex min-h-11 w-full items-center gap-3 px-4 text-left text-sm text-error outline-none transition-colors hover:bg-surface-container-low focus-visible:bg-surface-container-low focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary active:bg-surface-container">
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">logout</span>
            Çıkış yap
          </button>
        </div>
      )}
    </div>
  );
}

/** Left drawer below 1024 px: scrim, focus trap, Escape and the scrim close it, focus returns to the menu button. */
function NavDrawer({ open, onClose, subtitle, nav, groupOrder, returnFocus }: {
  open: boolean;
  onClose: () => void;
  subtitle: string;
  nav: NavItem[];
  groupOrder?: string[];
  returnFocus: React.RefObject<HTMLButtonElement | null>;
}) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const opener = returnFocus.current;
    const focusables = () => Array.from(panel.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? []);
    requestAnimationFrame(() => focusables()[0]?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (e.key !== 'Tab') return;
      const all = focusables();
      if (all.length === 0) return;
      const first = all[0];
      const last = all[all.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      opener?.focus();
    };
  }, [open, onClose, returnFocus]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-scrim" />
      <div ref={panel} id="panel-drawer" role="dialog" aria-modal="true" aria-label="Menü"
        className="absolute inset-y-0 left-0 flex w-[min(20rem,86vw)] flex-col bg-surface-container-lowest shadow-card">
        <div className="flex h-16 shrink-0 items-center gap-2 border-b border-outline-variant px-4">
          <PanelWordmark />
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-on-surface-variant">{subtitle}</span>
          <button type="button" onClick={onClose} aria-label="Menüyü kapat"
            className={cn('flex h-11 w-11 items-center justify-center rounded-full text-on-surface transition-colors hover:bg-surface-container-low active:bg-surface-container', PANEL_FOCUS)}>
            <span aria-hidden="true" className="material-symbols-outlined text-[24px]">close</span>
          </button>
        </div>
        <nav aria-label={subtitle} className="flex-1 overflow-y-auto px-3 py-4">
          <NavGroups nav={nav} groupOrder={groupOrder} idPrefix="drawer" onNavigate={onClose} />
        </nav>
        <div className="border-t border-outline-variant p-3">
          <Link href="/" onClick={onClose}
            className="flex min-h-11 items-center gap-3 rounded-full px-3 text-sm font-medium text-on-surface-variant outline-none transition-colors hover:bg-surface-container-low hover:text-on-surface focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary active:bg-surface-container">
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">open_in_new</span>
            Müşteri sitesi
          </Link>
        </div>
      </div>
    </div>
  );
}

/**
 * D109 panel shell (PHOTO-LED-DESIGN-CONTRACT 8.1): a white 64 px header, a 248 px grouped rail from 1024 px,
 * a compact header with a left drawer below. Each surface passes its own navigation.
 */
export function SurfaceShell({ subtitle, nav, groupOrder, headerExtra, children }: SurfaceShellProps) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  // the drawer closes on navigation (also back/forward)
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) { setLastPath(pathname); if (drawerOpen) setDrawerOpen(false); }

  return (
    <>
      <a href="#panel-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[60] focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-on-primary">
        İçeriğe geç
      </a>
      <header className="fixed inset-x-0 top-0 z-40 h-16 print:hidden border-b border-outline-variant bg-surface-container-lowest">
        <div className="flex h-full items-center gap-2 px-2 sm:px-4 lg:gap-4 lg:px-6">
          <button ref={menuButton} type="button" onClick={() => setDrawerOpen(true)}
            aria-label="Menüyü aç" aria-expanded={drawerOpen} aria-controls="panel-drawer"
            className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-on-surface transition-colors hover:bg-surface-container-low active:bg-surface-container lg:hidden', PANEL_FOCUS)}>
            <span aria-hidden="true" className="material-symbols-outlined text-[24px]">menu</span>
          </button>
          <PanelWordmark />
          <span aria-hidden="true" className="hidden h-6 w-px bg-outline-variant sm:block" />
          <span className="min-w-0 truncate text-sm font-semibold text-on-surface-variant">{subtitle}</span>
          <div className="hidden min-w-0 flex-1 items-center lg:flex">{headerExtra}</div>
          <div className="ml-auto flex shrink-0 items-center gap-1 lg:ml-0">
            <Link href="/"
              className={cn('hidden min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-on-surface-variant transition-colors hover:bg-surface-container-low hover:text-on-surface active:bg-surface-container lg:flex', PANEL_FOCUS)}>
              <span aria-hidden="true" className="material-symbols-outlined text-[20px]">open_in_new</span>
              Müşteri sitesi
            </Link>
            <PanelAccountMenu />
          </div>
        </div>
      </header>

      <aside className="fixed bottom-0 left-0 top-16 z-30 hidden print:!hidden w-[248px] border-r border-outline-variant bg-surface-container-lowest lg:block">
        <nav aria-label={subtitle} className="h-full overflow-y-auto overscroll-contain px-3 py-5">
          <NavGroups nav={nav} groupOrder={groupOrder} idPrefix="rail" />
        </nav>
      </aside>

      <NavDrawer open={drawerOpen} onClose={closeDrawer} subtitle={subtitle} nav={nav} groupOrder={groupOrder} returnFocus={menuButton} />

      <main id="panel-main" tabIndex={-1} className="min-h-screen bg-background pt-16 outline-none lg:pl-[248px] print:min-h-0 print:pt-0 lg:print:pl-0">
        <div className="mx-auto max-w-[1280px] px-4 py-6 lg:px-8 lg:py-8">
          {headerExtra && <div className="mb-6 empty:hidden lg:hidden">{headerExtra}</div>}
          {children}
        </div>
      </main>
    </>
  );
}
