'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { creditText } from '@/lib/hotel-media';
import { nightlyText, ratingChip } from '@/lib/hotel-detail';
import { RatingChipView } from './RatingChip';
import { HotelNameContext } from '@/components/FavouriteHeart';
import { useT } from '@/lib/i18n-context';
import { ApproxForeign } from '@/components/i18n/ForeignPrice';

export interface HotelPhotoCardProps {
  /** Detail page link (with the stay query when there is one). */
  href: string;
  name: string;
  /** "Antalya, Türkiye" line. */
  town: string;
  /** Approved cover photo url (hotelCoverUrl) or null for the icon fallback. */
  coverUrl: string | null;
  /** Credit of the cover photo; shown on the photo scrim. */
  coverCredit?: string | null;
  averageScore?: number | null;
  reviewCount?: number | null;
  starRating?: number | null;
  /** Lowest nightly price: "Gecelik ₺X'den". Left out without a real price. */
  nightly?: { amount: number; currency: string } | null;
  /** Label above the price, "Gecelik" by default; "2 oda, gecelik" for a search of several rooms (PERSONA-FIXES 13.6). */
  nightlyLabel?: string;
  /** Extra line under the price (occupancy, meal plan and cancellation of a dated search). */
  detail?: ReactNode;
  /** Button placed on the photo's top right, outside the link (FavouriteHeart). */
  action?: ReactNode;
  testId?: string;
  className?: string;
  /** Show kuruş in the price ("₺1.000,00'den"); default whole lira. */
  priceDecimals?: boolean;
  /** Called when the link is followed (e.g. the planner saves its pick). */
  onClick?: () => void;
}

/**
 * Photo-led hotel card (PHOTO-LED-DESIGN-CONTRACT 6.3): cover photo with name, town and credit on the scrim,
 * then the 5-point rating chip and "Gecelik ₺X'den". The whole card is one link; `action` sits on top of it.
 */
export function HotelPhotoCard({
  href, name, town, coverUrl, coverCredit, averageScore, reviewCount, starRating, nightly, nightlyLabel, detail, action, testId, className = '', priceDecimals = false, onClick,
}: HotelPhotoCardProps) {
  const { t, locale } = useT();
  const [failed, setFailed] = useState(false);
  const credit = coverUrl && !failed ? creditText(coverCredit, t) : null;
  const rating = ratingChip(averageScore, reviewCount, locale, t);
  const label = nightlyLabel ?? t('Gecelik');
  const price = nightly ? nightlyText(nightly, priceDecimals, locale, t) : null;
  // Accessible name: name, town, stars, then the price line (rule of lib/a11y-names hotelCardName), in the language.
  const cardName = [name, town, starRating ? t('{count} yıldızlı', { count: starRating }) : '', price ? `${label} ${price}` : '']
    .filter(Boolean).join(', ');
  return (
    <div className={`relative ${className}`}>
      {action && <div className="absolute right-3 top-3 z-10"><HotelNameContext.Provider value={name}>{action}</HotelNameContext.Provider></div>}
      {/* the name leaves out the photo credit (it stays visible) */}
      <Link href={href} data-testid={testId} onClick={onClick}
        aria-label={cardName}
        className="group block h-full overflow-hidden rounded-photo bg-surface-container-lowest shadow-card transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none motion-reduce:hover:translate-y-0">
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface-container">
          {coverUrl && !failed ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={coverUrl} alt={name} loading="lazy" onError={() => setFailed(true)}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-surface-container-high">
              <span aria-hidden="true" className="material-symbols-outlined text-6xl text-outline">hotel</span>
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 space-y-0.5 bg-photo-scrim px-4 pb-3 pt-2.5 text-on-photo">
            <h3 className="line-clamp-2 text-lg font-bold leading-snug">{name}</h3>
            <p className="flex items-center gap-1 text-sm">
              <span aria-hidden="true" className="material-symbols-outlined text-[16px]">location_on</span>
              <span className="truncate">{town}</span>
            </p>
            {credit && <p className="truncate text-[11px] leading-4 opacity-90" title={credit ?? undefined} data-testid="cover-credit">{credit}</p>}
          </div>
        </div>
        <div className="flex items-end justify-between gap-3 p-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <RatingChipView rating={rating} className="shadow-none ring-1 ring-outline-variant" />
              {!rating && reviewCount === 0 && <span className="text-xs text-on-surface-variant" data-testid="no-reviews">{t('Henüz değerlendirme yok')}</span>}
              {!!starRating && (
                <span className="text-xs text-on-surface-variant">{t('{count} yıldızlı', { count: starRating })}</span>
              )}
            </div>
            {detail && <div className="text-xs text-on-surface-variant">{detail}</div>}
          </div>
          {nightly && (
            <p className="shrink-0 text-right" data-testid="card-nightly">
              <span className="block text-xs text-on-surface-variant">{label}</span>
              <span className="num text-lg font-bold text-on-surface">{price}</span>
              {nightly.currency === 'TRY' && <ApproxForeign amount={nightly.amount} className="block" />}
            </p>
          )}
        </div>
      </Link>
    </div>
  );
}
