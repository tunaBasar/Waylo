'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { isActivePath } from './CustomerHeader';
import { useT } from '@/lib/i18n-context';

const TABS = [
  { href: '/', label: 'Ana Sayfa', icon: 'home', exact: true },
  { href: '/hotels', label: 'Keşfet', icon: 'explore', exact: false },
  { href: '/orders', label: 'Seyahatlerim', icon: 'luggage', exact: false },
  { href: '/favourites', label: 'Favoriler', icon: 'favorite', exact: false },
  { href: '/profile', label: 'Hesap', icon: 'person', exact: false },
] as const;

/** Fixed bottom bar below 1024 px, like the app's BottomBar (PHOTO-LED-DESIGN-CONTRACT 6.1). */
/**
 * hog (b), 360 px with 130 % system text: the long Turkish tab words break at a syllable with a hyphen ("Seyahat-lerim")
 * instead of being cut or split at any letter. Other words and languages break at spaces only.
 */
const SOFT: Record<string, string> = { Seyahatlerim: 'Seyahat\u00ADlerim', Favoriler: 'Favori\u00ADler' };
function softHyphens(label: string): string {
  return label.split(' ').map(w => SOFT[w] ?? w).join(' ');
}

export function CustomerBottomBar() {
  const pathname = usePathname();
  const { t: tr } = useT();
  return (
    <nav aria-label={tr('Ana menü')}
      data-bottom-bar className="fixed inset-x-0 bottom-0 z-40 border-t border-outline-variant bg-surface-container-lowest safe-area-bottom lg:hidden">
      <ul className="mx-auto flex max-w-xl items-stretch justify-around px-1">
        {TABS.map(t => {
          const active = isActivePath(pathname, t.href, t.exact);
          return (
            <li key={t.href} className="min-w-0 flex-1">
              <Link href={t.href} aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-medium transition-colors',
                  'outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary hover:bg-surface-container-low active:bg-surface-container',
                  active ? 'font-bold text-primary' : 'text-on-surface-variant',
                )}>
                <span aria-hidden="true"
                  className={cn('material-symbols-outlined flex h-7 w-14 max-w-full items-center justify-center rounded-full text-[22px]', active && 'bg-primary-container text-on-primary-container')}
                  style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}>
                  {t.icon}
                </span>
                {/* hog (b): at 130 % text the label wraps (hyphenated) instead of being cut */}
                {/* tab labels stay 0.75rem (scale with the system text, 15.6 px at 130 %): 5 tabs on 360 px, each with its icon */}
                <span className="max-w-full text-center text-[0.75rem] leading-tight [hyphens:manual]">{softHyphens(tr(t.label))}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
