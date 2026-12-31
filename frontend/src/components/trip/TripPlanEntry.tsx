'use client';

import Link from 'next/link';
import { hasTripPlan } from '@/lib/trip-timeline';
import { useCartItems } from './useCartItems';
import { useT } from '@/lib/i18n-context';

export const TRIP_PLAN_PATH = '/plan/trip';
const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

/** Cart entry (contract 5.3): only for a hotel stay plus a flight, bus or car. */
export function TripPlanLink() {
  const { t } = useT();
  const { items } = useCartItems();
  if (!hasTripPlan(items)) return null;
  return (
    <Link href={TRIP_PLAN_PATH} data-testid="cart-trip-plan"
      className={`flex min-h-13 items-center gap-3 rounded-xl bg-primary-container px-4 py-2 text-on-primary-container transition-colors hover:brightness-95 active:brightness-90 ${FOCUS}`}>
      <span className="material-symbols-outlined text-[24px]" aria-hidden="true">event_note</span>
      <span className="flex-1 text-sm font-semibold">{t('Seyahat planını görün')}</span>
      <span className="material-symbols-outlined text-[24px]" aria-hidden="true">chevron_right</span>
    </Link>
  );
}

/** Seyahatlerim card (contract 5.3): the current plan from the cart, opens the trip plan. */
export function TripPlanCard() {
  const { t } = useT();
  const { items } = useCartItems();
  if (!hasTripPlan(items)) return null;
  return (
    <Link href={TRIP_PLAN_PATH} data-testid="orders-trip-plan"
      className={`flex min-h-16 items-center gap-3 rounded-photo bg-surface-container-lowest p-4 shadow-card transition-colors hover:bg-surface-container-low active:bg-surface-container ${FOCUS}`}>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary-container">
        <span className="material-symbols-outlined text-[24px]" aria-hidden="true">route</span>
      </span>
      <span className="flex-1">
        <span className="block text-base font-semibold text-on-surface">{t('Seyahat planınız')}</span>
        <span className="block text-sm text-on-surface-variant">{t('Sepetinizdeki otel ve ulaşım gün gün')}</span>
      </span>
      <span className="material-symbols-outlined text-[24px] text-on-surface-variant" aria-hidden="true">chevron_right</span>
    </Link>
  );
}
