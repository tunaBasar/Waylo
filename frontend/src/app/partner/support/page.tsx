'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePartner } from '@/lib/partner-context';
import { ApiError } from '@/lib/api';
import { partnerErrorMessage } from '@/lib/partner';
import { caseOrigin, supportApi, type SupportCase } from '@/lib/support';
import { Button, EmptyState, LoadingRows, PageHeader, Section, focusRing } from '@/components/partner/ui';
import { cn } from '@/lib/utils';
import { SupportStatusPill, SupportThread } from '@/components/SupportThread';
import { SupportNewCase } from '@/components/SupportNewCase';
import { useSingleFlight } from '@/lib/use-single-flight';
import { DisputeReturnRecord } from '@/components/support/DisputeCaseFile';
import { disputeApi, isDispute } from '@/lib/support-dispute';
import { carReturnApi } from '@/lib/car-return-api';

const fmt = (iso: string) => new Date(iso).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' });

export default function PartnerSupportPage() {
  const flight = useSingleFlight();
  const { organizationId, membership, loading: workspaceLoading } = usePartner();
  // Part 1: customer cases of the organization (as before).
  const [cases, setCases] = useState<SupportCase[] | null>(null);
  // car return lane 2 B: "Talebi açın" of a disputed rental opens /partner/support?case=<id>
  const [selected, setSelected] = useState<string | null>(() => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('case')));
  const [detail, setDetail] = useState<SupportCase | null>(null);
  const [error, setError] = useState<string | null>(null);
  // An applicant (PENDING organization) has no right to read customer cases: the first part is hidden then, no red error.
  const [noCustomerCases, setNoCustomerCases] = useState(false);
  // Part 2: "Waylo'ya yazın", the person's own BUSINESS cases (the customer endpoints, never visible to other partners).
  const [own, setOwn] = useState<SupportCase[] | null>(null);
  const [ownSelected, setOwnSelected] = useState<string | null>(null);
  const [ownDetail, setOwnDetail] = useState<SupportCase | null>(null);
  const [ownError, setOwnError] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [receipt, setReceipt] = useState<string | null>(null);

  const loadList = useCallback(() => {
    if (!organizationId) return;
    supportApi.partnerList(organizationId).then(r => { setCases(r.data); setError(null); })
      .catch(e => {
        if (e instanceof ApiError && e.status === 403) { setNoCustomerCases(true); setError(null); return; }
        setError(partnerErrorMessage(e, 'Talepler yüklenemedi'));
      });
  }, [organizationId]);

  const loadOwn = useCallback(() => {
    supportApi.myList().then(r => { setOwn(r.data.filter(c => c.topic === 'BUSINESS')); setOwnError(null); })
      .catch(e => setOwnError(partnerErrorMessage(e, 'Talepleriniz yüklenemedi')));
  }, []);

  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => { loadOwn(); }, [loadOwn]);

  useEffect(() => {
    if (!organizationId || !selected) return;
    let alive = true;
    supportApi.partnerGet(organizationId, selected).then(r => { if (alive) setDetail(r.data); })
      .catch(e => { if (alive) setError(partnerErrorMessage(e, 'Talep yüklenemedi')); });
    return () => { alive = false; };
  }, [organizationId, selected]);

  useEffect(() => {
    if (!ownSelected) return;
    let alive = true;
    supportApi.myGet(ownSelected).then(r => { if (alive) setOwnDetail(r.data); })
      .catch(e => { if (alive) setOwnError(partnerErrorMessage(e, 'Talep yüklenemedi')); });
    return () => { alive = false; };
  }, [ownSelected]);

  const showCustomerPart = !noCustomerCases && (workspaceLoading || !!organizationId);
  const shown = detail && detail.id === selected ? detail : null;
  const ownShown = ownDetail && ownDetail.id === ownSelected ? ownDetail : null;

  return (
    <div className="space-y-space-lg">
      <PageHeader title="Destek talepleri" subtitle="Müşteri talepleriniz ve Waylo ile yazışmanız" />

      {showCustomerPart && <Section title="Müşteri talepleri" description="Siparişlerinizle ilgili müşteri talepleri" bodyClassName="p-0 lg:p-0">
        {error && <p role="alert" className="m-4 rounded-xl bg-error-container p-3 text-sm text-on-error-container">{error}</p>}
        {(workspaceLoading || (!cases && !error)) && <div className="p-4"><LoadingRows /></div>}
        {cases && cases.length === 0 && <EmptyState icon="support_agent" title="Destek talebi yok" />}
        {cases && cases.length > 0 && (
          <ul className="divide-y divide-outline-variant">
            {cases.map(c => (
              <li key={c.id}>
                <button type="button" onClick={() => setSelected(c.id)} data-testid="support-case-row"
                  aria-current={selected === c.id ? 'true' : undefined}
                  className={cn('flex min-h-11 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-container-low active:bg-surface-container lg:px-5',
                    selected === c.id && 'bg-primary-container/40', focusRing)}>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-on-surface">{c.subject}</span>
                    <span className="block text-xs text-on-surface-variant">{caseOrigin(c)} · {fmt(c.updatedAt)}</span>
                    {c.companyAskedAt && c.status !== 'CLOSED' && (
                      <span className="block text-xs font-semibold text-error" data-testid="support-waylo-asks">Waylo yanıtınızı bekliyor</span>
                    )}
                  </span>
                  <SupportStatusPill status={c.status} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>}
      {shown && organizationId && isDispute(shown) && (
        <Section title="İade kaydı" description="Müşterinin itiraz ettiği dönüş kaydı, Waylo da aynısını görür.">
          <DisputeReturnRecord orderItemId={shown.orderItemId}
            loadCars={async () => ((await carReturnApi.money(organizationId)).data ?? []).filter(m => m.orderId === shown.orderId)}
            loadDetail={async rentalId => (await carReturnApi.detail(organizationId, rentalId)).data}
            loadPhoto={(rentalId, photoId) => carReturnApi.photo(organizationId, rentalId, photoId)} />
        </Section>
      )}
      {shown && organizationId && (
        <SupportThread detail={shown} role="PARTNER"
          loadPhoto={photoId => disputeApi.partnerPhoto(organizationId, shown.id, photoId)}
          attach={async file => (await disputeApi.partnerUpload(organizationId, shown.id, file)).data.id}
          onReply={async (body, photoIds) => { await flight(`support-reply:${shown.id}`, async () => { setDetail((await disputeApi.partnerReply(organizationId, shown.id, body, photoIds ?? [])).data); loadList(); }); }} />
      )}

      <Section id="waylo-yazin" title="Waylo'ya yazın" description="Başvurunuz, belgeleriniz veya panel hakkında Waylo ekibine yazın."
        actions={!writing ? <Button type="button" variant="secondary" onClick={() => { setWriting(true); setReceipt(null); }} data-testid="write-to-waylo-open">Yeni mesaj</Button> : undefined}
        bodyClassName="p-0 lg:p-0">
        {ownError && <p role="alert" className="m-4 rounded-xl bg-error-container p-3 text-sm text-on-error-container">{ownError}</p>}
        {receipt && <p className="m-4 rounded-xl bg-tertiary-container p-3 text-sm text-on-tertiary-container" data-testid="write-to-waylo-receipt">{receipt}</p>}
        {writing && (
          <div className="p-4">
            <SupportNewCase fixedTopic="BUSINESS" onCancel={() => setWriting(false)}
              onCreated={(c, r) => { setWriting(false); setReceipt(r); setOwnSelected(c.id); setOwnDetail(null); loadOwn(); }} />
          </div>
        )}
        {own && own.length === 0 && !writing && <EmptyState icon="forum" title="Waylo ile yazışmanız yok" />}
        {own && own.length > 0 && (
          <ul className="divide-y divide-outline-variant">
            {own.map(c => (
              <li key={c.id}>
                <button type="button" onClick={() => setOwnSelected(c.id)} data-testid="waylo-case-row"
                  aria-current={ownSelected === c.id ? 'true' : undefined}
                  className={cn('flex min-h-11 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-container-low active:bg-surface-container lg:px-5',
                    ownSelected === c.id && 'bg-primary-container/40', focusRing)}>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-on-surface">{c.subject}</span>
                    <span className="block text-xs text-on-surface-variant">{fmt(c.updatedAt)}</span>
                  </span>
                  <SupportStatusPill status={c.status} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>
      {ownShown && (
        <SupportThread detail={ownShown} role="CUSTOMER" ownLabel={membership?.organizationName || 'İşletme'}
          onReply={async body => { await flight(`support-reply:${ownShown.id}`, async () => { setOwnDetail((await supportApi.myReply(ownShown.id, body)).data); loadOwn(); }); }}
          onClose={async () => { setOwnDetail((await supportApi.myClose(ownShown.id)).data); loadOwn(); }} />
      )}
    </div>
  );
}
