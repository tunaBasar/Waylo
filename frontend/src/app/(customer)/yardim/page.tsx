'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { faqGroups, filterFaq } from '@/lib/faq';
import { CAR_DEPOSIT_HELP_PATH, CAR_DEPOSIT_HELP_TITLE } from '@/lib/car-deposit-help';
import { useT } from '@/lib/i18n-context';
import { supportHoursText } from '@/lib/support-hours';
import { inputClass } from '@/components/partner/ui';
import { BusinessHelp } from '@/components/partner/BusinessHelp';

export default function HelpPage() {
  const { t } = useT();
  const [query, setQuery] = useState('');
  const all = useMemo(() => faqGroups(t), [t]);
  const groups = useMemo(() => filterFaq(all, query), [all, query]);
  const searching = query.trim().length > 0;

  return (
    <div className="mx-auto max-w-3xl space-y-space-md">
      <header className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight text-on-surface">{t('Yardım ve sık sorulan sorular')}</h2>
        <p className="text-sm text-on-surface-variant">{supportHoursText(t)}</p>
        <p className="text-sm"><Link href={CAR_DEPOSIT_HELP_PATH} className="font-medium text-primary underline" data-testid="help-car-deposit">{t(CAR_DEPOSIT_HELP_TITLE)}</Link></p>
      </header>

      <div role="search">
        <label htmlFor="faq-search" className="sr-only">{t('Sorularda ara')}</label>
        <input id="faq-search" type="search" value={query} onChange={e => setQuery(e.target.value)}
          placeholder={t('Örneğin: iptal, otobüs, check-in')} className={inputClass} data-testid="faq-search" autoComplete="off" />
      </div>

      {groups.length === 0 && (
        <p className="rounded-xl bg-surface-container p-4 text-sm text-on-surface-variant" data-testid="faq-empty">
          {t('Aramanızla eşleşen soru yok. Başka bir sözcük deneyin ya da')} <Link href="/support" className="font-medium text-primary underline">{t('destek taleplerinize')}</Link> {t('bakın.')}
        </p>
      )}

      {groups.map(g => (
        <section key={g.id} aria-labelledby={`faq-${g.id}`} className="space-y-2" data-testid="faq-group">
          <h3 id={`faq-${g.id}`} className="text-base font-semibold text-on-surface">{g.title}</h3>
          <div className="divide-y divide-outline-variant/40 rounded-xl border border-outline-variant/40 bg-surface-container-lowest">
            {g.items.map(i => (
              <details key={i.q} open={searching} className="group px-4 py-3" data-testid="faq-item">
                <summary className="cursor-pointer list-none text-sm font-medium text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">{i.q}</summary>
                <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-on-surface-variant">{i.a}</p>
              </details>
            ))}
          </div>
        </section>
      ))}

      {!searching && <BusinessHelp />}

      <p className="text-sm text-on-surface-variant">
        {t('Cevabı bulamadınız mı?')} <Link href="/support" className="font-medium text-primary underline">{t('Destek taleplerim')}</Link> {t('sayfasında Yeni talep ile, sipariş vermeden önce de talep açabilirsiniz. Yanıtlar da orada görünür.')}
      </p>
    </div>
  );
}
