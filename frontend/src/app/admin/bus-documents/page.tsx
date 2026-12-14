'use client';

/** Admin review of bus company and bus documents: list, open file, approve, reject with reason. */
import { useEffect, useState } from 'react';
import { Button, DataTable, EmptyState, LoadingRows, PageHeader, StatusChip, Toolbar, inputClass, type Tone } from '@/components/panel';
import { FilterChips } from '@/components/admin/FilterChips';
import { useAuth } from '@/lib/auth';
import { useSingleFlight } from '@/lib/use-single-flight';
import { adminBusApi, BUS_DOC_LABEL, type AdminBusDocument, type BusDocStatus } from '@/lib/bus';
import { documentQueueEmptyText, formatLocalDate } from '@/lib/partner-car';

type Filter = 'ALL' | BusDocStatus;
const FILTER_LABEL: Record<Filter, string> = { ALL: 'Tümü', PENDING: 'Beklemede', APPROVED: 'Onaylı', REJECTED: 'Reddedilen' };
const STATUS_LABEL: Record<BusDocStatus, string> = { PENDING: 'Beklemede', APPROVED: 'Onaylı', REJECTED: 'Reddedildi' };
const STATUS_TONE: Record<BusDocStatus, Tone> = { PENDING: 'warning', APPROVED: 'success', REJECTED: 'error' };
const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

export default function AdminBusDocumentsPage() {
  const { user } = useAuth();
  const flight = useSingleFlight();
  const isAdmin = user?.role === 'ADMIN';
  const [items, setItems] = useState<AdminBusDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('PENDING');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [rejectFor, setRejectFor] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!isAdmin) return;
    adminBusApi.documents()
      .then(res => setItems(res.data ?? []))
      .catch(() => setError('Belgeler yüklenemedi.'))
      .finally(() => setLoading(false));
  }, [isAdmin]);

  function patch(id: string, status: BusDocStatus, rejectReason: string | null) {
    setItems(list => list.map(i => (i.document.id === id ? { ...i, document: { ...i.document, status, rejectReason } } : i)));
  }

  async function approve(id: string) {
    await flight(`bus-doc-approve:${id}`, async () => {
      setBusy(id); setError('');
      try { await adminBusApi.approve(id); patch(id, 'APPROVED', null); }
      catch (e) { setError(e instanceof Error ? e.message : 'Onaylanamadı.'); }
      finally { setBusy(null); }
    });
  }

  async function reject(id: string) {
    if (!reason.trim()) { setError('Red nedeni gerekli.'); return; }
    await flight(`bus-doc-reject:${id}`, async () => {
      setBusy(id); setError('');
      try { await adminBusApi.reject(id, reason.trim()); patch(id, 'REJECTED', reason.trim()); setRejectFor(null); setReason(''); }
      catch (e) { setError(e instanceof Error ? e.message : 'Reddedilemedi.'); }
      finally { setBusy(null); }
    });
  }

  async function download(i: AdminBusDocument) {
    setBusy(i.document.id); setError('');
    try {
      const res = await fetch(`${API_BASE}/api/admin/bus-documents/${encodeURIComponent(i.document.id)}/file`, {
        headers: { Authorization: `Bearer ${sessionStorage.getItem('waylo_token') ?? localStorage.getItem('waylo_token') ?? ''}` },
      });
      if (!res.ok) throw new Error('Belge indirilemedi.');
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url; a.download = i.document.fileName; document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
    } catch (e) { setError(e instanceof Error ? e.message : 'Belge indirilemedi.'); }
    finally { setBusy(null); }
  }

  if (!isAdmin) {
    return <p className="text-center py-12 text-on-surface-variant text-sm">Bu sayfa yalnızca yöneticiler içindir</p>;
  }
  const shown = items.filter(i => filter === 'ALL' || i.document.status === filter);

  return (
    <div className="space-y-space-md">
      <PageHeader title="Otobüs Belge Yönetimi" />
      <Toolbar>
        <FilterChips label="Durum" options={(Object.keys(FILTER_LABEL) as Filter[]).map(f => ({ key: f, label: FILTER_LABEL[f] }))}
          value={filter} onChange={setFilter} />
      </Toolbar>
      {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      {loading ? <LoadingRows /> : (
        <DataTable<AdminBusDocument>
          caption="Otobüs belgeleri"
          rows={shown}
          rowKey={i => i.document.id}
          empty={<EmptyState bare icon="description" title={documentQueueEmptyText(filter)} />}
          columns={[
            {
              key: 'type', header: 'Belge', primary: true,
              cell: i => (
                <span className="block">
                  <span className="block font-semibold">{BUS_DOC_LABEL[i.document.type] ?? i.document.type}</span>
                  <span className="block text-xs font-normal text-on-surface-variant">
                    {i.organizationName ?? i.document.organizationId}{i.busLabel ? ` / ${i.busLabel}` : ''} / Belge no: {i.document.documentNumber}
                  </span>
                  {i.document.status === 'REJECTED' && i.document.rejectReason && <span className="block text-xs font-normal text-error">Red nedeni: {i.document.rejectReason}</span>}
                </span>
              ),
            },
            { key: 'valid', header: 'Son kullanma', cell: i => (i.document.validUntil ? formatLocalDate(i.document.validUntil) : '-') },
            { key: 'status', header: 'Durum', cell: i => <StatusChip tone={STATUS_TONE[i.document.status]}>{STATUS_LABEL[i.document.status]}</StatusChip> },
          ]}
          actions={i => {
            const d = i.document;
            return (
              <div className="flex w-full flex-wrap gap-2 md:w-auto md:justify-end">
                <Button variant="secondary" icon="download" disabled={busy === d.id} onClick={() => download(i)}>Belgeyi indir</Button>
                {d.status === 'PENDING' && (
                  <>
                    <Button disabled={busy === d.id} onClick={() => approve(d.id)}>Onayla</Button>
                    {rejectFor === d.id ? (
                      <>
                        <input value={reason} onChange={e => setReason(e.target.value)} placeholder="Red nedeni" maxLength={500} aria-label="Red nedeni"
                          className={`${inputClass} min-w-[12rem] flex-1`} autoFocus />
                        <Button variant="danger" disabled={busy === d.id} onClick={() => reject(d.id)}>Reddet</Button>
                      </>
                    ) : (
                      <Button variant="secondary" onClick={() => { setRejectFor(d.id); setReason(''); }}>Reddet</Button>
                    )}
                  </>
                )}
              </div>
            );
          }}
        />
      )}
    </div>
  );
}