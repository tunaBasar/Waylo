'use client';

// DECISIONS-3112-CONTRACT 9.2: the lira amount first, "yaklaşık € 65" after it; the payment is always in lira.

import { useForeignPrice, useT } from '@/lib/i18n-context';
import { cn } from '@/lib/utils';

/** "yaklaşık € 65" for a lira amount, nothing when the display currency is TRY or the rate is missing or old. */
export function ApproxForeign({ amount, className }: { amount: number | null | undefined; className?: string }) {
  const { approx } = useForeignPrice();
  const text = approx(amount);
  if (!text) return null;
  return <span className={cn('text-xs font-normal text-on-surface-variant', className)}>{text}</span>;
}

/** The lira text the screen already formats, then the foreign estimate. */
export function LiraPrice({ amount, children, className }: { amount: number | null | undefined; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex flex-wrap items-baseline gap-x-1.5', className)}>
      <span>{children}</span>
      <ApproxForeign amount={amount} />
    </span>
  );
}

/** Pay screens: the charge is in Turkish lira, whatever currency is shown. */
export function LiraPaymentNote({ className }: { className?: string }) {
  const { t } = useT();
  return (
    <p className={cn('flex items-start gap-1.5 text-xs text-on-surface-variant', className)}>
      <span aria-hidden="true" className="material-symbols-outlined text-[16px]">info</span>
      <span>{t('Ödeme Türk lirası (TRY) ile alınır. Diğer para birimlerindeki tutarlar yaklaşıktır.')}</span>
    </p>
  );
}
