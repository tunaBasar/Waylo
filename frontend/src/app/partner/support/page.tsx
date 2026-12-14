'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePartner } from '@/lib/partner-context';
import { partnerErrorMessage } from '@/lib/partner';
import { supportApi, type SupportCase } from '@/lib/support';
import { EmptyState, LoadingRows, PageHeader, Section, focusRing } from '@/components/partner/ui';
import { cn } from '@/lib/utils';
import { SupportStatusPill, SupportThread } from '@/components/SupportThread';
import { useSingleFlight } from '@/lib/use-single-flight';

const fmt = (iso: string) => new Date(iso).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' });

export default function PartnerSupportPage() {
  const flight = useSingleFlight();
  const { organizationId, loading: workspaceLoading } = usePartner();
  const [cases, setCases] = useState<SupportCase[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<SupportCase | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(() => {
    if (!organizationId) return;
    supportApi.partnerList(organizationId).then(r => { setCases(r.data); setError(null); })
      .catch(e => setError(partnerErrorMessage(e, 'Talepler yüklenemedi')));
  }, [organizationId]);

  useEffect(() => { loadList(); }, [loadList]);

  useEffect(() => {
    if (!organizationId || !selected) return;
    let alive = true;
    supportApi.partnerGet(organizationId, selected).then(r => { if (alive) setDetail(r.data); })
      .catch(e => { if (alive) setError(partnerErrorMessage(e, 'Talep yüklenemedi')); });
    return () => { alive = false; };
  }, [organizationId, selected]);

  const shown = detail && detail.id === selected ? detail : null;

  return (
    <div className="space-y-space-lg">
      <PageHeader title="Destek talepleri" subtitle="Siparişlerinizle ilgili müşteri talepleri" />
      {error && <p role="alert" className="rounded-xl bg-error-container p-3 text-sm text-on-error-container">{error}</p>}
      {(workspaceLoading || (!cases && !error)) && <LoadingRows />}
      {cases && cases.length === 0 && <EmptyState icon="support_agent" title="Destek talebi yok" />}
      {cases && cases.length > 0 && (
        <Section title="Talepler" bodyClassName="p-0 lg:p-0">
          <ul className="divide-y divide-outline-variant">
            {cases.map(c => (
              <li key={c.id}>
                <button type="button" onClick={() => setSelected(c.id)} data-testid="support-case-row"
                  aria-current={selected === c.id ? 'true' : undefined}
                  className={cn('flex min-h-11 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-container-low active:bg-surface-container lg:px-5',
                    selected === c.id && 'bg-primary-container/40', focusRing)}>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-on-surface">{c.subject}</span>
                    <span className="block text-xs text-on-surface-variant">Sipariş #{c.orderId} · {fmt(c.updatedAt)}</span>
                  </span>
                  <SupportStatusPill status={c.status} />
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {shown && organizationId && (
        <SupportThread detail={shown} role="PARTNER"
          onReply={async body => { await flight(`support-reply:${shown.id}`, async () => { setDetail((await supportApi.partnerReply(organizationId, shown.id, body)).data); loadList(); }); }} />
      )}
    </div>
  );
}
