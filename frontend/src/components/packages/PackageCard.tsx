'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { creditText, hotelCoverUrl } from '@/lib/hotel-media';
import { creatorText, nightsText, packageParts, type CuratedPackage } from '@/lib/curated-packages';
import { CARD_ADULTS, CARD_CALENDAR_DAYS, cheapestStay, istanbulToday, priceLineText } from '@/lib/package-price';
import { planApi } from '@/lib/plan';
import { useT } from '@/lib/i18n-context';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

const PART_ICON: Record<'HOTEL' | 'FLIGHT' | 'BUS' | 'CAR', { icon: string; label: string }> = {
  HOTEL: { icon: 'hotel', label: 'Otel' },
  FLIGHT: { icon: 'flight', label: 'Uçak' },
  BUS: { icon: 'directions_bus', label: 'Otobüs' },
  CAR: { icon: 'directions_car', label: 'Araç' },
};

/** Cover url of a package: the hotel cover snapshot (null = icon band, never a stock photo). */
export const packageCoverUrl = (p: CuratedPackage) => hotelCoverUrl(API_BASE, { id: p.hotel.id, coverMediaId: p.hotel.coverMediaId });

/** Photo-led package card (CURATED-PACKAGES-CONTRACT 7): hotel cover with credit, title, city · nights, creator, part icons, stay price line. */
export function PackageCard({ pkg, className = '' }: { pkg: CuratedPackage; className?: string }) {
  const { t, locale } = useT();
  const [failed, setFailed] = useState(false);
  const [priceLine, setPriceLine] = useState<string | null>(null);
  const cover = packageCoverUrl(pkg);
  const credit = cover && !failed ? creditText(pkg.hotel.coverCredit, t) : null;
  const parts = packageParts(pkg);

  // One hotel calendar call per card: from today, 60 days, 2 adults. No line when it fails or has no complete run.
  const { id: hotelId } = pkg.hotel;
  const { nights, startFrom, startTo } = pkg;
  useEffect(() => {
    let alive = true;
    const today = istanbulToday();
    planApi.calendar(hotelId, { from: today, adults: CARD_ADULTS, days: CARD_CALENDAR_DAYS })
      .then(r => { if (alive) setPriceLine(priceLineText(cheapestStay(r.data ?? [], nights, { startFrom, startTo }, today), nights, t, locale)); })
      .catch(() => { if (alive) setPriceLine(null); });
    return () => { alive = false; };
  }, [hotelId, nights, startFrom, startTo, t, locale]);
  return (
    <Link href={`/paketler/${encodeURIComponent(pkg.id)}`} data-testid="package-card"
      className={`group block h-full overflow-hidden rounded-photo bg-surface-container-lowest shadow-card transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${className}`}>
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface-container">
        {cover && !failed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt={pkg.hotel.name} loading="lazy" onError={() => setFailed(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-surface-container-high">
            <span aria-hidden="true" className="material-symbols-outlined text-6xl text-outline">luggage</span>
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 space-y-0.5 bg-photo-scrim px-4 pb-3 pt-2.5 text-on-photo">
          <h3 className="line-clamp-2 text-lg font-bold leading-snug">{pkg.title}</h3>
          <p className="flex items-center gap-1 text-sm">
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">location_on</span>
            <span className="truncate">{pkg.city} · {nightsText(pkg.nights, t)}</span>
          </p>
          {credit && <p className="truncate text-[11px] leading-4 opacity-90" title={pkg.hotel.coverCredit ?? undefined} data-testid="cover-credit">{credit}</p>}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="truncate text-sm text-on-surface">{pkg.hotel.name}</p>
          <p className="truncate text-xs text-on-surface-variant">{creatorText(pkg, t)}</p>
          {priceLine && <p className="mt-1 text-sm font-semibold text-on-surface" data-testid="package-price">{priceLine}</p>}
        </div>
        <ul className="flex shrink-0 items-center gap-1" aria-label={t('Paketin içeriği')}>
          {parts.map(part => (
            <li key={part} className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-container text-primary" title={t(PART_ICON[part].label)}>
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">{PART_ICON[part].icon}</span>
              <span className="sr-only">{t(PART_ICON[part].label)}</span>
            </li>
          ))}
        </ul>
      </div>
    </Link>
  );
}
