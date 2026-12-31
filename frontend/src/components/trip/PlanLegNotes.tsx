'use client';

import { useEffect, useState } from 'react';
import type { CartItem } from '@/lib/cart';
import { legNotes, loadPlan, type PlanState } from '@/lib/plan';
import { useT } from '@/lib/i18n-context';

/** Hints under a planned bus or flight leg (PERSONA-FIXES 12.2, 12.3): seats for the party, nights on the road. Information only. */
export function PlanLegNotes({ item, plan }: { item: CartItem; plan: PlanState | null | undefined }) {
  const { t } = useT();
  const notes = legNotes(item, plan, t);
  if (notes.length === 0) return null;
  return (
    <div role="status" className="rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container" data-testid="plan-leg-notes">
      {notes.map(n => <p key={n}>{n}</p>)}
    </div>
  );
}

/** The same hints in the cart: the plan is read from sessionStorage after mount (server and first render agree). */
export function CartPlanLegNotes({ item }: { item: CartItem }) {
  const [plan, setPlan] = useState<PlanState | null>(null);
  useEffect(() => { void Promise.resolve().then(() => setPlan(loadPlan())); }, []);
  return <PlanLegNotes item={item} plan={plan} />;
}
