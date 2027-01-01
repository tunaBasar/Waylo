'use client';

// z4: the plan's total budget next to a total (cart, Bütçe tab of the trip plan). A note only: nothing is blocked.
// Change and remove in place; the budget lives with the plan (tab sessionStorage, like the plan itself).
import { useState } from 'react';
import { usePlan } from '@/app/(customer)/plan/usePlan';
import { useT } from '@/lib/i18n-context';
import { cn } from '@/lib/utils';
import { BUDGET_ADD_TEXT, BUDGET_CANCEL_TEXT, BUDGET_CHANGE_TEXT, BUDGET_FIELD_TEXT, BUDGET_REMOVE_TEXT, BUDGET_SAVE_TEXT, budgetLine, parseBudget } from '@/lib/trip-budget-line';

const link = 'inline-flex min-h-11 items-center px-1 text-sm font-medium text-primary underline underline-offset-4';
const tl = (n: number, locale: string) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'TRY', currencyDisplay: 'narrowSymbol', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);

export function BudgetLine({ total, className }: { total: { amount: number; currency: string } | null | undefined; className?: string }) {
  const { t, locale } = useT();
  const { plan, setPlan } = usePlan();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  if (!plan) return null;
  const save = () => { const b = parseBudget(text); setPlan(b ? { ...plan, budget: b } : (({ budget: _b, ...rest }) => { void _b; return rest; })(plan)); setEditing(false); };
  if (editing) {
    return (
      <div className={cn('flex flex-wrap items-end gap-2', className)} data-testid="budget-edit">
        <label className="min-w-40 flex-1"><span className="mb-1 block text-xs font-medium text-on-surface-variant">{t(BUDGET_FIELD_TEXT)}</span>
          <input inputMode="numeric" autoFocus value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save(); }}
            className="w-full min-h-11 rounded-xl border border-outline-variant bg-surface-container-lowest px-3 text-sm text-on-surface" />
        </label>
        <button type="button" onClick={save} className={link}>{t(BUDGET_SAVE_TEXT)}</button>
        <button type="button" onClick={() => setEditing(false)} className={link}>{t(BUDGET_CANCEL_TEXT)}</button>
      </div>
    );
  }
  if (!plan.budget) {
    return <button type="button" className={cn(link, className)} data-testid="budget-add" onClick={() => { setText(''); setEditing(true); }}>{t(BUDGET_ADD_TEXT)}</button>;
  }
  const l = budgetLine(plan.budget, total, n => tl(n, locale), t);
  return (
    <div className={cn('flex flex-wrap items-center gap-x-2', className)}>
      <p role="status" className={cn('text-sm font-medium', l.over ? 'text-error' : 'text-on-surface')} data-testid="budget-line">{l.text}</p>
      <button type="button" className={link} onClick={() => { setText(String(plan.budget)); setEditing(true); }}>{t(BUDGET_CHANGE_TEXT)}</button>
      <button type="button" className={link} onClick={() => setPlan((({ budget: _b, ...rest }) => { void _b; return rest; })(plan))}>{t(BUDGET_REMOVE_TEXT)}</button>
    </div>
  );
}
