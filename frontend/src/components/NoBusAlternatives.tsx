'use client';

import Link from 'next/link';
import { useT } from '@/lib/i18n-context';

const LINK = 'inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-outline-variant px-4 text-sm font-medium text-primary hover:bg-surface-container';

/**
 * Dead end of a bus search: the text plus working actions for the other modes. Each action is a link (href) or a
 * button (onClick), so the planner can switch its transport mode in place.
 */
export function NoBusAlternatives({ text, flights, cars }: {
  text: string;
  flights: { href?: string; onClick?: () => void };
  cars: { href?: string; onClick?: () => void };
}) {
  const { t } = useT();
  const action = (a: { href?: string; onClick?: () => void }, icon: string, label: string) => a.href
    ? <Link href={a.href} onClick={a.onClick} className={LINK}><span className="material-symbols-outlined text-[18px]" aria-hidden="true">{icon}</span>{label}</Link>
    : <button type="button" onClick={a.onClick} className={LINK}><span className="material-symbols-outlined text-[18px]" aria-hidden="true">{icon}</span>{label}</button>;
  return (
    <div className="space-y-2 md:col-span-2" data-testid="no-bus-alternatives">
      <p className="text-sm text-on-surface-variant">{t(text)}</p>
      <div className="flex flex-wrap gap-2">
        {action(flights, 'flight', t('Uçak seçeneklerine bakın'))}
        {action(cars, 'directions_car', t('Araç kiralama seçeneklerine bakın'))}
      </div>
    </div>
  );
}
