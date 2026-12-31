'use client';

import { CATEGORY_LABEL, FUEL_LABEL, TRANSMISSION_LABEL, dayMonthYear, freeWindowTimes, unavailableNote, type CarUnavailable } from '@/lib/car';
import { carModelText } from '@/lib/cart-display';
import { useT } from '@/lib/i18n-context';
import { ApproxForeign } from '@/components/i18n/ForeignPrice';

const money = (v: number, c: string, locale: string) => new Intl.NumberFormat(locale, { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol' }).format(v);

/**
 * Car cards for categories that are not offered for the searched dates, each with the reason and, when there is a
 * free stretch, a button that searches those dates (UX-FIXES-CONTRACT 8).
 */
export function CarUnavailableCards({ items, title, onSearchDates }: {
  items: CarUnavailable[];
  title?: string;
  onSearchDates: (w: { pickupDate: string; pickupTime: string; returnDate: string; returnTime: string }) => void;
}) {
  const { t, locale } = useT();
  if (items.length === 0) return null;
  return (
    <div className="space-y-space-sm" data-testid="car-unavailable">
      {title && <h3 className="text-sm font-semibold text-on-surface">{title}</h3>}
      {items.map(u => {
        const w = freeWindowTimes(u);
        return (
          <div key={`${u.category}-${u.transmission}`} data-testid="car-unavailable-card"
            className="rounded-xl border border-outline-variant bg-surface-container-lowest p-4 opacity-90">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-base font-bold text-on-surface">{carModelText(u.exampleModel, t)}</p>
                <p className="mt-1 text-xs text-on-surface-variant">
                  {t('{category} · {transmission} · {fuel} · {count} koltuk', { category: t(CATEGORY_LABEL[u.category]), transmission: t(TRANSMISSION_LABEL[u.transmission]), fuel: t(FUEL_LABEL[u.fuelType]), count: u.seatCount })}
                </p>
              </div>
              <p className="num text-sm text-on-surface-variant">{t('{price} / gün', { price: money(u.dailyRate, u.currency, locale) })}{u.currency === 'TRY' && <> <ApproxForeign amount={u.dailyRate} /></>}</p>
            </div>
            <p className="mt-2 text-sm text-on-surface-variant" data-testid="car-unavailable-note">{unavailableNote(u, t)}</p>
            {w && (
              <div className="mt-3 flex justify-end">
                <button type="button" onClick={() => onSearchDates(w)} data-testid="car-search-free-dates"
                  title={`${dayMonthYear(`${w.pickupDate}T00:00`)} - ${dayMonthYear(`${w.returnDate}T00:00`)}`}
                  className="min-h-11 rounded-lg bg-secondary-container px-4 py-2 text-sm font-medium text-on-secondary-container">
                  {t('Bu tarihleri ara')}
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
