import { offerPolicyText } from '@/lib/cancellation';
import { MEAL_PLAN_LABEL } from '@/lib/partner';
import { perPersonText } from '@/lib/per-person';
import type { RoomGroup } from '@/lib/offer-groups';
import type { AvailableOffer } from '@/lib/hotel-stay';
import { landingMoney } from '@/lib/hotels-landing';
import { nightlyForText, roomSplitText } from '@/lib/rooms';
import { useT } from '@/lib/i18n-context';
import { ApproxForeign } from '@/components/i18n/ForeignPrice';

/** One card per room type with one row per rate plan (APP-HOME-CONTRACT 2.2). Room type and plan names are hotel data. */
export function RoomGroupCard({ group, checkIn, pending, onSelect, people }: {
  group: RoomGroup; checkIn: string; pending: boolean; onSelect: (o: AvailableOffer) => void;
  /** i1-3: guests of the search, for a small "kişi başı" under the total (from 2 guests) */
  people?: number;
}) {
  const { t, locale } = useT();
  const first = group.offers[0];
  const guests = [
    t('{count} yetişkin', { count: first.maxAdults }),
    ...(first.maxChildren > 0 ? [t('{count} çocuk (bebek dahil)', { count: first.maxChildren })] : []),
  ].join(', ');
  const money = (amount: number, currency: string) => landingMoney(amount, currency, locale);
  // Accessible name: whole amounts without kuruş, else two decimals (rule of lib/a11y-names), in `locale`.
  const ariaMoney = (v: number, currency: string) => {
    const whole = Math.round(v * 100) % 100 === 0;
    return new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 }).format(v);
  };
  return (
    <div className="rounded-xl bg-surface-container-lowest p-4 shadow-sm" data-testid="room-group">
      <h4 className="text-sm font-semibold text-on-surface">{t(first.roomTypeName)}</h4>
      <p className="text-xs text-on-surface-variant">
        {first.rooms >= 2 ? t('Oda başına en fazla {guests}', { guests }) : t('En fazla {guests}', { guests })}
      </p>
      <div className="mt-3 space-y-2">
        {group.offers.map(o => {
          const policy = offerPolicyText(o.cancellationPolicy, o.freeCancellationDaysBefore, checkIn, new Date(), t);
          // Free when the rule gives a date (the policy text then is the "... ücretsiz iptal" sentence).
          const free = o.cancellationPolicy === 'FREE_CANCELLATION'
            && offerPolicyText(o.cancellationPolicy, o.freeCancellationDaysBefore, checkIn).endsWith('ücretsiz iptal');
          const split = roomSplitText(o.roomGuests, t);
          const nightly = o.nights > 0 ? o.totalAmount / o.nights : o.totalAmount;
          const plan = MEAL_PLAN_LABEL[o.mealPlan] ? t(MEAL_PLAN_LABEL[o.mealPlan]) : o.ratePlanName;
          return (
            <div key={`${o.roomTypeId}-${o.ratePlanId}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-container p-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-on-surface">{plan}<span className="sr-only"> · </span></p>{/* s1: meal plan and cancel rule are two facts, also for copy and screen readers */}
                {split && <p className="text-xs text-on-surface-variant" data-testid="room-split">{split}</p>}
                <p className={`flex items-center gap-1 text-xs ${free ? 'text-success' : 'text-on-surface-variant'}`}>
                  {free && <span aria-hidden="true" className="material-symbols-outlined text-[14px]">check</span>}
                  {policy}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <p className="num-strong text-base text-primary">{money(o.totalAmount, o.currency)}</p>
                  {o.currency === 'TRY' && <p><ApproxForeign amount={o.totalAmount} /></p>}
                  <p className="num text-xs text-on-surface-variant">
                    {`${t('{count} gece', { count: o.nights })} · ${nightlyForText(o.rooms, t)} ${money(nightly, o.currency)}`}
                  </p>
                  {perPersonText(o.totalAmount, people, o.currency, t, locale) && <p className="num text-xs text-on-surface-variant" data-testid="room-per-person">{perPersonText(o.totalAmount, people, o.currency, t, locale)}</p>}
                </div>
                <button type="button" onClick={() => onSelect(o)} disabled={pending}
                  aria-label={pending ? undefined : t('Seç: {room}, {plan}, {price}', { room: first.roomTypeName, plan, price: ariaMoney(o.totalAmount, o.currency) })}
                  className="min-h-11 rounded-lg bg-secondary px-4 text-sm font-medium text-on-secondary transition hover:brightness-110 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary disabled:opacity-60">
                  {pending ? t('Yükleniyor...') : t('Seç')}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
