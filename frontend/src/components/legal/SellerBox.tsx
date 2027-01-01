'use client';

import { useT } from '@/lib/i18n-context';
import { LegalBindingLine } from '@/components/legal/LegalLangNote';
import { fillCompanyKnown } from '@/lib/legal-company';
import { sellerBoxLines, WAYLO_ROLE_TEXT } from '@/lib/legal-texts';

/** DECISIONS-3112 6.5: who provides and who sells one item; unknown values say "eklenecek". Own component (lane kurum shares the pages). */
export function SellerBox({ vertical, provider, licence, supplier }: { vertical: string; provider?: string | null; licence?: string | null; supplier?: string | null }) {
  const { t } = useT();
  return (
    <details className="rounded-lg bg-surface-container-lowest px-3 text-xs text-on-surface-variant" data-testid="seller-box">
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-on-surface">{t('Satıcı ve hizmet sağlayıcı')}</summary>
      <dl className="space-y-1 pb-3" lang="tr">
        <LegalBindingLine />
        {sellerBoxLines({ vertical, provider, licence, supplier }).map((l) => ({ ...l, shown: fillCompanyKnown(l.value) })).filter((l) => l.shown).map((l) => (
          <div key={l.label} className="flex flex-wrap gap-x-1"><dt>{l.label}:</dt><dd className="font-medium text-on-surface">{l.shown}</dd></div>
        ))}
        <p className="pt-1">{WAYLO_ROLE_TEXT}</p>
      </dl>
    </details>
  );
}
