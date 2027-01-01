'use client';

import { useCallback, useEffect, useState } from 'react';
import { DataTable, EmptyState, Field, LoadingRows, PageHeader, StatusChip, Toolbar, focusRing, inputClass } from '@/components/panel';
import { SupportStatusPill, SupportThread } from '@/components/SupportThread';
import { cn } from '@/lib/utils';
import { useSingleFlight } from '@/lib/use-single-flight';
import { isDelayed } from '@/lib/support-hours';
import { STATUS_LABEL, supportApi, type SupportCase, type SupportStatus } from '@/lib/support';
import { adminApi } from '@/lib/admin';
import { adminPage } from '@/lib/admin-paging';
import { MoreRows } from '@/components/admin/MoreRows';
import { matchesQuery, supportCaseOrigin } from '@/lib/admin-review';
import { customerLine, useUsers } from '@/components/admin/useUsers';
import { AskCompany, DisputeCaseFile } from '@/components/support/DisputeCaseFile';
import { disputeApi, isDispute } from '@/lib/support-dispute';
import Link from 'next/link';
import { orderQuery, useInitialQuery } from '@/components/admin/useInitialQuery';
import { useSupportOrderNow } from '@/components/admin/SupportOrderNow';

const fmt = (iso: string) => new Date(iso).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' });

/** D134: from a case to its order and its customer (same tab, the list keeps its order). */
function CaseLinks({ orderId, email }: { orderId: string | null; email: string | null | undefined }) {
  return (
    <span className="flex flex-wrap gap-x-3 text-xs" data-testid="support-case-links">
      {orderId && <Link className="inline-flex min-h-11 items-center text-primary underline" href={`/admin/bookings?q=${orderQuery(orderId)}`}>Siparişi aç</Link>}
      {email && <Link className="inline-flex min-h-11 items-center text-primary underline" href={`/admin/customers?q=${encodeURIComponent(email)}`}>Müşteriyi aç</Link>}
    </span>
  );
}

export default function AdminSupportPage() {
  const flight = useSingleFlight();
  const [status, setStatus] = useState<SupportStatus | ''>('');
  const [cases, setCases] = useState<SupportCase[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<SupportCase | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  useInitialQuery(setQuery);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);

  const [orgNames, setOrgNames] = useState<Record<string, string>>({});
  const customers = useUsers((cases ?? []).map(c => c.customerId));

  // 5.6: company names instead of ids (one page of every non archived organization)
  useEffect(() => {
    let alive = true;
    adminApi.organizations('ALL')
      .then(r => { if (alive) setOrgNames(Object.fromEntries((r.data ?? []).map(o => [o.id, o.name]))); })
      .catch(() => { /* names stay unknown, the list still works */ });
    return () => { alive = false; };
  }, []);

  const loadList = useCallback(() => {
    adminPage<SupportCase>(supportApi.adminListPath(status || undefined), 0)
      .then(r => { setCases(r.items); setTotal(r.total); setPage(0); setError(null); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Talepler yüklenemedi'));
  }, [status]);

  useEffect(() => { loadList(); }, [loadList]);

  function loadMore() {
    setMore(true);
    adminPage<SupportCase>(supportApi.adminListPath(status || undefined), page + 1)
      .then(r => { setCases(prev => [...(prev ?? []), ...r.items.filter(c => !(prev ?? []).some(p => p.id === c.id))]); setTotal(r.total); setPage(page + 1); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Talepler yüklenemedi'))
      .finally(() => setMore(false));
  }

  useEffect(() => {
    if (!selected) return;
    let alive = true;
    supportApi.adminGet(selected).then(r => { if (alive) setDetail(r.data); })
      .catch((e: unknown) => { if (alive) setError(e instanceof Error ? e.message : 'Talep yüklenemedi'); });
    return () => { alive = false; };
  }, [selected]);

  const shown = detail && detail.id === selected ? detail : null;
  // w1-operasyon-3: the order as it is now, and a warning when it changed while the reply was written
  const o = useSupportOrderNow(shown?.orderId);

  return (
    <div className="space-y-space-md">
      <PageHeader title="Destek talepleri" />
      <Toolbar>
        <Field label="Durum">
          <select className={inputClass} value={status} data-testid="support-status-filter"
            onChange={e => setStatus(e.target.value as SupportStatus | '')}>
            <option value="">Tümü</option>
            {(Object.keys(STATUS_LABEL) as SupportStatus[]).map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </Field>
        <Field label="Müşteri ara" hint="Ad, e-posta ya da sipariş no">
          <input type="search" className={inputClass} value={query} onChange={e => setQuery(e.target.value)} placeholder="Örnek: ayse@ornek.com" />
        </Field>
      </Toolbar>
      {error && <p role="alert" className="rounded-xl bg-error-container p-3 text-sm text-on-error-container">{error}</p>}
      {!cases && !error ? <LoadingRows /> : cases && (
        <DataTable<SupportCase>
          caption="Destek talepleri"
          rows={cases.filter(c => matchesQuery(query, customers[c.customerId]?.fullName, customers[c.customerId]?.email, c.orderId ?? null))}
          rowKey={c => c.id}
          empty={<div data-testid="support-empty"><EmptyState bare icon="support_agent" title="Talep bulunamadı." /></div>}
          columns={[
            {
              key: 'subject', header: 'Konu', primary: true,
              cell: c => (
                <>
                <button type="button" onClick={() => setSelected(c.id)} data-testid="support-case-row" aria-pressed={selected === c.id}
                  className={cn('-mx-2 block min-h-11 rounded-lg px-2 py-1 text-left transition-colors hover:bg-surface-container-low active:bg-surface-container', selected === c.id && 'bg-primary-container/60', focusRing)}>
                  <span className="block text-sm font-semibold text-primary underline-offset-2 hover:underline">{c.subject}</span>
                  <span className="block text-xs font-normal text-on-surface" data-testid="support-customer">
                    {customerLine(customers, c.customerId)}
                  </span>
                  <span className="block text-xs font-normal text-on-surface-variant">
                    {supportCaseOrigin(c as { orderId?: string | null; topic?: string | null })}{c.supplierOrganizationId ? ` · ${orgNames[c.supplierOrganizationId] ?? 'İşletme'}` : ''}
                  </span>
                </button>
                <CaseLinks orderId={c.orderId} email={customers[c.customerId]?.email} />
                </>
              ),
            },
            { key: 'updated', header: 'Güncelleme', cell: c => <span className="tabular-nums">{fmt(c.updatedAt)}</span> },
            {
              key: 'status', header: 'Durum',
              cell: c => (
                <span className="inline-flex flex-wrap items-center justify-end gap-2 md:justify-start">
                  {isDelayed(c.status, c.updatedAt) && <span data-testid="support-delayed"><StatusChip tone="error">Gecikti</StatusChip></span>}
                  <SupportStatusPill status={c.status} />
                  {c.companyAskedAt && c.status !== 'CLOSED' && <span data-testid="support-company-wait"><StatusChip tone="warning">Firmanın yanıtı bekleniyor</StatusChip></span>}
                </span>
              ),
            },
          ]}
        />
      )}
      {shown && isDispute(shown) && <DisputeCaseFile detail={shown} onChange={setDetail} />}
      {cases && cases.length > 0 && <MoreRows shown={cases.length} total={total} noun="talep" busy={more} onMore={loadMore} />}
      {shown && !isDispute(shown) && shown.supplierOrganizationId && shown.status !== 'CLOSED' && (
        <div className="rounded-xl border border-outline-variant bg-surface p-4"><AskCompany detail={shown} onChange={setDetail} /></div>
      )}
      {shown && o.box}
      {shown && (
        <SupportThread detail={shown} role="ADMIN" beforeSend={o.beforeSend}
          loadPhoto={photoId => disputeApi.adminPhoto(shown.id, photoId)}
          onNote={async body => { await flight(`support-note:${shown.id}`, async () => { setDetail((await disputeApi.adminNote(shown.id, body)).data); }); }}
          onReply={async body => { await flight(`support-reply:${shown.id}`, async () => { setDetail((await supportApi.adminReply(shown.id, body)).data); loadList(); }); }}
          onClose={async () => { await flight(`support-close:${shown.id}`, async () => { setDetail((await supportApi.adminClose(shown.id)).data); loadList(); }); }} />
      )}
    </div>
  );
}
