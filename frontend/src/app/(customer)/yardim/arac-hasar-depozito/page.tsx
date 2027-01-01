'use client';

import Link from 'next/link';
import { useT } from '@/lib/i18n-context';
import { CAR_DEPOSIT_HELP, CAR_DEPOSIT_HELP_TITLE } from '@/lib/car-deposit-help';

/** i6, i2, s2: one page on the deposit and damage of a rental car, linked from the car card, the order and the help page. */
export default function CarDepositHelpPage() {
  const { t } = useT();
  return (
    <div className="mx-auto max-w-3xl space-y-space-md">
      <h2 className="text-2xl font-semibold tracking-tight text-on-surface">{t(CAR_DEPOSIT_HELP_TITLE)}</h2>
      {CAR_DEPOSIT_HELP.map(sec => (
        <section key={sec.title} className="space-y-1">
          <h3 className="text-base font-semibold text-on-surface">{t(sec.title)}</h3>
          {sec.body.map(p => <p key={p} className="text-sm text-on-surface">{t(p)}</p>)}
        </section>
      ))}
      <p className="text-sm"><Link href="/support" className="font-medium text-primary underline">{t('Destek taleplerim')}</Link></p>
    </div>
  );
}
