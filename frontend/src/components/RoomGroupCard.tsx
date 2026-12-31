import { formatCurrency } from '@/lib/utils';
import { MEAL_PLAN_LABEL } from '@/lib/partner';
import { offerPolicyText } from '@/lib/cancellation';
import type { RoomGroup } from '@/lib/offer-groups';
import type { AvailableOffer } from '@/lib/hotel-stay';
import { selectRoomName } from '@/lib/a11y-names';
import { nightlyForText, roomSplitText } from '@/lib/rooms';

/** One card per room type with one row per rate plan (APP-HOME-CONTRACT 2.2). */
export function RoomGroupCard({ group, checkIn, pending, onSelect }: {
  group: RoomGroup; checkIn: string; pending: boolean; onSelect: (o: AvailableOffer) => void;
}) {
  const first = group.offers[0];
  return (
    <div className="rounded-xl bg-surface-container-lowest p-4 shadow-sm" data-testid="room-group">
      <h4 className="text-sm font-semibold text-on-surface">{first.roomTypeName}</h4>
      <p className="text-xs text-on-surface-variant">
        {first.rooms >= 2 ? 'Oda başına en fazla' : 'En fazla'} {first.maxAdults} yetişkin{first.maxChildren > 0 ? `, ${first.maxChildren} çocuk` : ''}
      </p>
      <div className="mt-3 space-y-2">
        {group.offers.map(o => {
          const policy = offerPolicyText(o.cancellationPolicy, o.freeCancellationDaysBefore, checkIn);
          const free = o.cancellationPolicy === 'FREE_CANCELLATION' && policy.endsWith('ücretsiz iptal');
          const split = roomSplitText(o.roomGuests);
          const nightly = o.nights > 0 ? o.totalAmount / o.nights : o.totalAmount;
          return (
            <div key={`${o.roomTypeId}-${o.ratePlanId}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-container p-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-on-surface">{MEAL_PLAN_LABEL[o.mealPlan] ?? o.ratePlanName}</p>
                {split && <p className="text-xs text-on-surface-variant" data-testid="room-split">{split}</p>}
                <p className={`flex items-center gap-1 text-xs ${free ? 'text-green-700' : 'text-on-surface-variant'}`}>
                  {free && <span aria-hidden="true" className="material-symbols-outlined text-[14px]">check</span>}
                  {policy}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <p className="num-strong text-base text-primary">{formatCurrency(o.totalAmount, o.currency)}</p>
                  <p className="num text-xs text-on-surface-variant">{o.nights} gece · {nightlyForText(o.rooms)} {formatCurrency(nightly, o.currency)}</p>
                </div>
                <button type="button" onClick={() => onSelect(o)} disabled={pending}
                  aria-label={pending ? undefined : selectRoomName(first.roomTypeName, MEAL_PLAN_LABEL[o.mealPlan] ?? o.ratePlanName, o.totalAmount, o.currency)}
                  className="min-h-11 rounded-lg bg-secondary px-4 text-sm font-medium text-on-secondary transition hover:brightness-110 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary disabled:opacity-60">
                  {pending ? 'Yükleniyor...' : 'Seç'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
