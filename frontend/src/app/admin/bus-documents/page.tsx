'use client';

/** Admin review of bus company and bus documents: list, open file in the page, approve, reject or take an approval back with a reason. */
import { useEffect, useState } from 'react';
import { adminPage } from '@/lib/admin-paging';
import { MoreRows } from '@/components/admin/MoreRows';
import { Button, DataTable, EmptyState, LoadingRows, PageHeader, StatusChip, Toolbar, type Tone } from '@/components/panel';
import { FilterChips } from '@/components/admin/FilterChips';
import { DocumentPreviewDialog, ReasonDialog, type PreviewFact } from '@/components/admin/ReviewDialogs';
import { useAdminOrganizations } from '@/components/admin/DocumentCheck';
import { DOCUMENT_REJECT_PRESETS, documentCheckRows, type DocumentCheckRow } from '@/lib/document-check';
import { NumberUsageNote } from '@/components/admin/NumberUsageNote';
import { useUsers, userLabel } from '@/components/admin/useUsers';
import { useAuth } from '@/lib/auth';
import { useSingleFlight } from '@/lib/use-single-flight';
import { adminBusApi, BUS_DOC_LABEL, type AdminBusDocument, type BusDocStatus } from '@/lib/bus';
import { documentQueueEmptyText, formatLocalDate } from '@/lib/partner-car';
import { decisionLine, orgNameText } from '@/lib/admin-review';

type Filter = 'ALL' | BusDocStatus;
const FILTER_LABEL: Record<Filter, string> = { ALL: 'Tümü', PENDING: 'Beklemede', APPROVED: 'Onaylı', REJECTED: 'Reddedilen' };
const STATUS_LABEL: Record<BusDocStatus, string> = { PENDING: 'Beklemede', APPROVED: 'Onaylı', REJECTED: 'Reddedildi' };
const STATUS_TONE: Record<BusDocStatus, Tone> = { PENDING: 'warning', APPROVED: 'success', REJECTED: 'error' };
const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

/** The service sends reviewedBy and reviewedAt with every document (BusDtos.DocumentResponse). */
type Doc = AdminBusDocument['document'] & { reviewedBy?: string | null; reviewedAt?: string | null };

async function fileOf(id: string): Promise<Blob> {
  const res = await fetch(`${API_BASE}/api/admin/bus-documents/${encodeURIComponent(id)}/file`, {
    headers: { Authorization: `Bearer ${sessionStorage.getItem('waylo_token') ?? localStorage.getItem('waylo_token') ?? ''}` },
  });
  if (!res.ok) throw new Error('Belge açılamadı.');
  return res.blob();
}

export default function AdminBusDocumentsPage() {
  const { user } = useAuth();
  const flight = useSingleFlight();
  const isAdmin = user?.role === 'ADMIN';
  const [items, setItems] = useState<AdminBusDocument[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(0);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('PENDING');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [rejectFor, setRejectFor] = useState<{ doc: Doc; revoke: boolean } | null>(null);
  const [preview, setPreview] = useState<{ title: string; fileName: string; load: () => Promise<Blob>; facts: PreviewFact[]; id: string; checks?: DocumentCheckRow[] } | null>(null);
  const orgs = useAdminOrganizations();
  const reviewers = useUsers(items.map(i => (i.document as Doc).reviewedBy));

  // one page of the chosen status on the server (hog 01.01.2027), the next with "Daha fazla göster"
  const listPath = (f: Filter) => `/api/admin/bus-documents${f === 'ALL' ? '' : `?status=${f}`}`;
  useEffect(() => {
    if (!isAdmin) return;
    let alive = true;
    adminPage<AdminBusDocument>(listPath(filter), 0)
      .then(p => { if (alive) { setItems(p.items); setTotal(p.total); setPageNo(0); } })
      .catch(() => { if (alive) setError('Belgeler yüklenemedi.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [isAdmin, filter]);

  function loadMore() {
    setMore(true);
    adminPage<AdminBusDocument>(listPath(filter), pageNo + 1)
      .then(p => { setItems(prev => [...prev, ...p.items.filter(x => !prev.some(y => y.document.id === x.document.id))]); setTotal(p.total); setPageNo(pageNo + 1); })
      .catch(() => setError('Belgeler yüklenemedi.'))
      .finally(() => setMore(false));
  }

  function patch(id: string, status: BusDocStatus, rejectReason: string | null) {
    const reviewedAt = new Date().toISOString();
    setItems(list => list.map(i => (i.document.id === id
      ? { ...i, document: { ...i.document, status, rejectReason, reviewedBy: user?.id ?? null, reviewedAt } as Doc } : i)));
  }

  async function approve(id: string) {
    await flight(`bus-doc-approve:${id}`, async () => {
      setBusy(id); setError('');
      try { await adminBusApi.approve(id); patch(id, 'APPROVED', null); }
      catch (e) { setError(e instanceof Error ? e.message : 'Onaylanamadı.'); }
      finally { setBusy(null); }
    });
  }

  async function reject(id: string, reason: string) {
    await flight(`bus-doc-reject:${id}`, async () => {
      setBusy(id); setError('');
      try { await adminBusApi.reject(id, reason); patch(id, 'REJECTED', reason); setRejectFor(null); }
      catch (e) { setError(e instanceof Error ? e.message : 'Reddedilemedi.'); }
      finally { setBusy(null); }
    });
  }

  if (!isAdmin) {
    return <p className="text-center py-12 text-on-surface-variant text-sm">Bu sayfa yalnızca yöneticiler içindir</p>;
  }
  /** hog 01.01.2027: the file next to the typed data, and the decision inside the dialog. */
  function openFile(i: AdminBusDocument) {
    const d = i.document as Doc;
    setPreview({
      id: d.id, title: BUS_DOC_LABEL[d.type] ?? d.type, fileName: d.fileName, load: () => fileOf(d.id),
      // w1-operasyon-5 (6): the application beside the file, ticked before the approval
      checks: d.status === 'PENDING' ? documentCheckRows({
        organizationName: i.organizationName, legalType: orgs.get(d.organizationId)?.legalType, ownerName: orgs.get(d.organizationId)?.ownerName,
        documentType: BUS_DOC_LABEL[d.type] ?? d.type, documentNumber: d.documentNumber, taxNumberOnDoc: d.type === 'TAX_CERTIFICATE',
      }) : undefined,
      facts: [
        { label: 'İşletme', value: i.organizationName ?? '-' },
        ...(i.busLabel ? [{ label: 'Otobüs', value: i.busLabel }] : []),
        { label: 'Belge no', value: d.documentNumber },
        { label: 'Son kullanma', value: d.validUntil ? formatLocalDate(d.validUntil) : '-' },
        { label: 'Durum', value: STATUS_LABEL[d.status] },
        ...(d.type === 'TAX_CERTIFICATE' ? [{ label: 'Aynı numara', value: <NumberUsageNote number={d.documentNumber} organizationId={d.organizationId} /> }] : []),
      ],
    });
  }

  /** The decision buttons of a row; inDialog closes the preview first, the list reloads after the decision. */
  function decide(d: Doc, inDialog = false, ready?: () => boolean, open?: () => void) {
    const then = (f: () => void) => () => { if (inDialog) setPreview(null); f(); };
    return (
      <>
        {d.status === 'PENDING' && (
          <>
            {inDialog
              ? <Button icon="check" disabled={busy === d.id} onClick={() => { if (ready && !ready()) return; setPreview(null); void approve(d.id); }}>Onayla</Button>
              : <Button icon="fact_check" disabled={busy === d.id} onClick={open}>İncele ve onayla</Button>}
            <Button variant="danger" icon="close" disabled={busy === d.id} onClick={then(() => setRejectFor({ doc: d, revoke: false }))}>Reddet</Button>
          </>
        )}
        {d.status === 'APPROVED' && (
          <Button variant="secondary" icon="undo" disabled={busy === d.id} onClick={then(() => setRejectFor({ doc: d, revoke: true }))}>Onayı geri al</Button>
        )}
      </>
    );
  }

  const previewDoc = preview ? items.find(i => i.document.id === preview.id)?.document as Doc | undefined : undefined;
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
              cell: i => {
                const d = i.document as Doc;
                const decision = decisionLine(d.status, d.reviewedAt, userLabel(reviewers, d.reviewedBy));
                return (
                  <span className="block">
                    <span className="block font-semibold">{BUS_DOC_LABEL[d.type] ?? d.type}</span>
                    <span className="block text-xs font-normal text-on-surface-variant">
                      {orgNameText(i.organizationName, i.organizationDeleted)}{i.busLabel ? ` / ${i.busLabel}` : ''} / Belge no: {d.documentNumber}
                    </span>
                    {d.type === 'TAX_CERTIFICATE' && <NumberUsageNote number={d.documentNumber} organizationId={d.organizationId} />}
                    {d.status === 'REJECTED' && d.rejectReason && <span className="block text-xs font-normal text-error">Red nedeni: {d.rejectReason}</span>}
                    {decision && <span className="block text-xs font-normal text-on-surface-variant">{decision}</span>}
                  </span>
                );
              },
            },
            { key: 'valid', header: 'Son kullanma', cell: i => (i.document.validUntil ? formatLocalDate(i.document.validUntil) : '-') },
            { key: 'status', header: 'Durum', cell: i => <StatusChip tone={STATUS_TONE[i.document.status]}>{STATUS_LABEL[i.document.status]}</StatusChip> },
          ]}
          actions={i => {
            const d = i.document as Doc;
            return (
              <div className="flex w-full flex-wrap gap-2 md:w-auto md:justify-end">
                <Button variant="secondary" icon="visibility" onClick={() => openFile(i)}>Belgeyi aç</Button>
                {decide(d, false, undefined, () => openFile(i))}
              </div>
            );
          }}
        />
      )}
      {!loading && <MoreRows shown={items.length} total={total} noun="belge" busy={more} onMore={loadMore} />}
      {rejectFor && (
        <ReasonDialog
          title={rejectFor.revoke ? 'Onayı geri al' : 'Belgeyi reddet'}
          text={rejectFor.revoke
            ? 'Belge reddedilmiş sayılır. Bu belgeye bağlı otobüsün ya da firmanın seferleri satıştan kalkar, satılmış biletler geçerli kalır.'
            : undefined}
          confirmLabel={rejectFor.revoke ? 'Onayı geri al' : 'Reddi gönder'}
          presets={rejectFor.revoke ? undefined : DOCUMENT_REJECT_PRESETS}
          busy={busy === rejectFor.doc.id}
          onClose={() => setRejectFor(null)}
          onConfirm={reason => void reject(rejectFor.doc.id, reason)}
        />
      )}
      {preview && <DocumentPreviewDialog title={preview.title} fileName={preview.fileName} load={preview.load} onClose={() => setPreview(null)}
        facts={preview.facts} checks={preview.checks} actions={previewDoc ? (ready => decide(previewDoc, true, ready)) : undefined} />}
    </div>
  );
}
