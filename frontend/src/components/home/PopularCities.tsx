'use client';

import { useEffect, useState } from 'react';
import { creditText, hotelCoverUrl } from '@/lib/hotel-media';
import { POPULAR_CITIES, type CityCard } from '@/lib/home';
import { PLAN_DISCOVER_DAYS, planApi } from '@/lib/plan';
import { todayIso } from '@/lib/hotel-stay';
import { cn } from '@/lib/utils';
import { useT } from '@/lib/i18n-context';
import { ApproxForeign } from '@/components/i18n/ForeignPrice';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

const money = (amount: number, currency: string, locale = 'tr-TR') =>
  new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 }).format(amount);

/** The card price in the page language (the cache keeps the Turkish text for other currencies). */
const priceIn = (c: CityCard, locale: string) => (c.amount != null ? money(c.amount, 'TRY', locale) : c.price);

// loaded once per page session, like the app
let cache: Promise<CityCard[]> | null = null;
function load(): Promise<CityCard[]> {
  const from = todayIso();
  return Promise.all(POPULAR_CITIES.map(async (c): Promise<CityCard | null> => {
    try {
      const r = await planApi.discover({ city: c.value, adults: 2, page: 0, size: 1, sort: 'price', from, days: PLAN_DISCOVER_DAYS });
      const h = r.body?.data?.[0];
      return h && h.fromPrice
        ? { ...c, cover: hotelCoverUrl(API_BASE, h), credit: h.coverCredit ?? null, price: money(h.fromPrice.amount, h.fromPrice.currency), amount: h.fromPrice.currency === 'TRY' ? h.fromPrice.amount : null, total: r.total }
        : null;
    } catch { return null; }
  })).then(a => a.filter((x): x is CityCard => x !== null));
}

/** HIZ 01.01.2027: the cards of the last visit (30 min), so a second visit shows the hero photo at once, not after 4 requests. */
const STORE_KEY = 'waylo.popularCities.v1';
const STORE_MS = 30 * 60_000;
function readStored(): CityCard[] | null {
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') as { at: number; cards: CityCard[] } | null;
    return v && Date.now() - v.at < STORE_MS && Array.isArray(v.cards) && v.cards.length ? v.cards : null;
  } catch { return null; }
}
function store(cards: CityCard[]) {
  try { if (cards.length) localStorage.setItem(STORE_KEY, JSON.stringify({ at: Date.now(), cards })); } catch { /* full or blocked */ }
}

/** The popular city cards (cheapest bookable hotel per city, its cover and the bookable hotel count). Null while loading. */
export function usePopularCities(): CityCard[] | null {
  const [cards, setCards] = useState<CityCard[] | null>(null);
  useEffect(() => {
    let alive = true;
    const stored = cache ? null : readStored();
    if (stored) queueMicrotask(() => { if (alive) setCards(c => c ?? stored); });
    cache ??= load().then(c => { if (c.length === 0) cache = null; else store(c); return c; });
    cache.then(c => { if (alive) setCards(c); });
    return () => { alive = false; };
  }, []);
  return cards;
}

const pressable = 'group text-left outline-none transition-transform focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface active:scale-[0.98]';

/** Credit line on the photo scrim (white text on photo-scrim, AA). */
function Credit({ credit, onPhoto = false }: { credit: string | null; onPhoto?: boolean }) {
  const { t } = useT();
  const text = creditText(credit, t);
  if (!text) return null;
  return <span className={cn('block truncate text-xs', onPhoto ? 'text-on-photo' : 'text-on-surface-variant')} title={text ?? undefined} data-testid="cover-credit">{text}</span>;
}

/** "Öne çıkan": one wide photo card (PHOTO-LED-DESIGN-CONTRACT 6.2). */
export function FeaturedCity({ city, onPick }: { city: CityCard; onPick: (c: CityCard) => void }) {
  const { t, locale } = useT();
  return (
    <section aria-labelledby="featured-title" className="space-y-3">
      <h2 id="featured-title" className="text-xl font-bold text-on-surface">{t('Öne çıkan')}</h2>
      <button type="button" onClick={() => onPick(city)} aria-label={t('{title}, gecelik {price}\'den, tatil planlayın', { title: t(city.title), price: priceIn(city, locale) })}
        className={cn(pressable, 'relative block h-56 w-full overflow-hidden rounded-photo bg-surface-container shadow-card sm:h-72')}>
        {city.cover && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={city.cover} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
        )}
        <span className="absolute inset-x-0 bottom-0 block bg-photo-scrim px-5 py-4 text-on-photo">
          <span className="block text-2xl font-extrabold">{t(city.title)}</span>
          <span className="block text-sm font-semibold">{t('Gecelik {price}\'den', { price: priceIn(city, locale) })}</span>
          <ApproxForeign amount={city.amount} className="block text-on-photo" />
          <Credit credit={city.credit} onPhoto />
        </span>
      </button>
    </section>
  );
}

/** "Popüler tatil şehirleri": 4 columns on desktop, a horizontal scroller on phones. Hidden when nothing loads. */
export function PopularCities({ cards, onPick }: { cards: CityCard[]; onPick: (c: CityCard) => void }) {
  const { t, locale } = useT();
  if (cards.length === 0) return null;
  return (
    <section aria-labelledby="popular-title" className="space-y-3">
      <h2 id="popular-title" className="text-xl font-bold text-on-surface">{t('Popüler tatil şehirleri')}</h2>
      <ul className="no-scrollbar -mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0">
        {cards.map(c => (
          <li key={c.value} className="w-56 shrink-0 snap-start lg:w-auto">
            <button type="button" onClick={() => onPick(c)} aria-label={t('{title}, gecelik {price}\'den', { title: t(c.title), price: priceIn(c, locale) })}
              className={cn(pressable, 'block w-full overflow-hidden rounded-photo border border-outline-variant bg-surface-container-lowest shadow-card hover:border-primary')}>
              <span className="relative block aspect-[4/3] w-full overflow-hidden bg-surface-container">
                {c.cover ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.cover} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
                ) : (
                  <span aria-hidden="true" className="material-symbols-outlined flex h-full items-center justify-center text-[40px] text-on-surface-variant">image</span>
                )}
              </span>
              <span className="block space-y-0.5 p-4">
                <span className="block truncate text-base font-bold text-on-surface">{t(c.title)}</span>
                <span className="block text-sm text-on-surface-variant">{t('Gecelik {price}\'den', { price: priceIn(c, locale) })}</span>
                <ApproxForeign amount={c.amount} className="block" />
                {c.cover && <Credit credit={c.credit} />}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
