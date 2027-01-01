'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useT } from '@/lib/i18n-context';
import { formatDate, formatTry, tourApi, type TourCard } from '@/lib/tours';

/**
 * Home page: a small "Turlar" row with the next departures of real tours (at most three) and the way to /turlar.
 * Renders nothing while loading, on an error or when no tour is on sale.
 */
export function HomeTours() {
  const { t, locale } = useT();
  const [items, setItems] = useState<TourCard[]>([]);
  useEffect(() => {
    let alive = true;
    tourApi.search('page=0&size=3').then(r => { if (alive) setItems((r.data?.items ?? []).filter(x => x.nextDeparture)); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="home-tours-title" className="space-y-3" data-testid="home-tours">
      <div className="flex items-center gap-3">
        <h2 id="home-tours-title" className="flex-1 text-lg font-bold text-on-surface">{t('Yaklaşan turlar')}</h2>
        <Link href="/turlar" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
          {t('Tüm turlar')}
        </Link>
      </div>
      <ul className="grid gap-2 sm:grid-cols-3">
        {items.map(x => (
          <li key={x.id}>
            <Link href={`/turlar/${x.id}`}
              className="block min-h-11 rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-3 transition-colors hover:border-primary/60 active:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
              <span className="line-clamp-1 block text-sm font-semibold text-on-surface">{x.title}</span>
              <span className="block text-xs text-on-surface-variant">{t('En yakın kalkış {date}', { date: formatDate(x.nextDeparture, locale) })}</span>
              <span className="block text-xs text-on-surface">{t('Kişi başı {price}\'den başlayan', { price: formatTry(x.priceFrom, locale) })}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
