'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fetchBusCityOptions } from '@/lib/places';
import { NO_BUS_FROM_CITY_TEXT, noBusLinks } from '@/lib/no-bus';
import { useT } from '@/lib/i18n-context';

const LINK = 'inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-outline-variant px-4 text-sm font-medium text-primary hover:bg-surface-container active:bg-surface-container-high';

/**
 * D139 (y5): the "Nereden"/"Nereye" box lists only cities with a bus stop on Waylo, so Samsun said just "Sonuç yok". When a
 * typed city (3+ letters, nothing chosen) has no stop, this says so and offers the flight and car searches the site has.
 * No list of nearest served cities: the stops carry no coordinates, so no distance is invented.
 */
export function NoBusCityNote({ text, chosen, other, date }: { text: string; chosen: boolean; other: string; date: string }) {
  const { t } = useT();
  const [empty, setEmpty] = useState<string | null>(null);
  const q = text.trim();
  useEffect(() => {
    if (chosen || q.length < 3) return;
    let live = true;
    const id = setTimeout(() => {
      fetchBusCityOptions(q).then((o) => { if (live) setEmpty(o.length === 0 ? q : null); }).catch(() => { /* unknown: say nothing */ });
    }, 400);
    return () => { live = false; clearTimeout(id); };
  }, [q, chosen]);
  if (chosen || empty !== q) return null;
  const links = noBusLinks(q, other, date);
  return (
    <div className="space-y-2 md:col-span-full" data-testid="no-bus-city" role="status">
      <p className="text-sm text-on-surface-variant">{t(NO_BUS_FROM_CITY_TEXT, { city: q })}</p>
      <div className="flex flex-wrap gap-2">
        <Link href={links.flights} className={LINK}><span className="material-symbols-outlined text-[18px]" aria-hidden="true">flight</span>{t('Uçak seçeneklerine bakın')}</Link>
        <Link href={links.cars} className={LINK}><span className="material-symbols-outlined text-[18px]" aria-hidden="true">directions_car</span>{t('Araç kiralama seçeneklerine bakın')}</Link>
      </div>
    </div>
  );
}
