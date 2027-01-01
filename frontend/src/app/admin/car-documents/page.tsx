'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminPage } from '@/lib/admin-paging';
import { MoreRows } from '@/components/admin/MoreRows';
import { Button, DataTable, EmptyState, LoadingRows, PageHeader, StatCard, StatusChip, Toolbar, type Tone } from '@/components/panel';
import { FilterChips } from '@/components/admin/FilterChips';
import { DocumentPreviewDialog, ReasonDialog, type PreviewFact } from '@/components/admin/ReviewDialogs';
import { useAdminOrganizations } from '@/components/admin/DocumentCheck';
import { DOCUMENT_REJECT_PRESETS, documentCheckRows, type DocumentCheckRow } from '@/lib/document-check';
import { NumberUsageNote } from '@/components/admin/NumberUsageNote';
import { useUsers, userLabel } from '@/components/admin/useUsers';
import { useAuth } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { useSingleFlight } from '@/lib/use-single-flight';
import { approveCarDocument, rejectCarDocument, getAdminCarDocumentFile } from '@/lib/car';
import { documentQueueEmptyText, formatLocalDate } from '@/lib/partner-car';
import { decisionLine, orgNameText } from '@/lib/admin-review';

type DocFilter = 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED';

type AdminCarDocument = {
  id: string;
  organizationId: string;
  organizationName?: string | null;
  organizationDeleted?: boolean;
  legalType?: string | null;
  vehicleId: string | null;
  vehicleLabel?: string | null;
  type: string;
  documentNumber: string | null;
  validUntil: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  rejectReason: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  fileName: string;
  createdAt: string | null;
};

const DOC_TYPE_LABEL: Record<string, string> = {
  RENTAL_AUTHORIZATION: 'Araç Kiralama Yetki Belgesi',
  TAX_CERTIFICATE: 'Vergi Levhası',
  IDENTITY_DOCUMENT: 'Kimlik Belgesi',
  VEHICLE_REGISTRATION: 'Araç Ruhsatı',
  RENTAL_INSURANCE: 'Kasko Sigortası',
  TRAFFIC_INSURANCE: 'Trafik Sigortası',
};

const DOC_FILTER_LABEL: Record<DocFilter, string> = {
  ALL: 'Tümü',
  PENDING: 'Beklemede',
  APPROVED: 'Onaylı',
  REJECTED: 'Reddedilen',
};

const statusConfig: Record<string, { label: string; tone: Tone }> = {
  PENDING: { label: 'Beklemede', tone: 'warning' },
  APPROVED: { label: 'Onaylı', tone: 'success' },
  REJECTED: { label: 'Reddedildi', tone: 'error' },
};

/** A personal identity number is shown masked in the list (w1-operasyon 8), the file shows it in full. */
function shownNumber(doc: AdminCarDocument): string {
  const n = doc.documentNumber || '-';
  if (doc.type !== 'IDENTITY_DOCUMENT' || n.length <= 4) return n;
  return `${'•'.repeat(n.length - 4)}${n.slice(-4)}`;
}

function AdminOnly() {
  return (
    <div className="text-center py-12">
      <span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl mb-3 block">lock</span>
      <p className="text-on-surface-variant text-sm">Bu sayfa yalnızca yöneticiler içindir</p>
    </div>
  );
}

type RejectTarget = { doc: AdminCarDocument; revoke: boolean };

export default function CarDocumentsPage() {
  const { user } = useAuth();
  const flight = useSingleFlight();
  const isAdmin = user?.role === 'ADMIN';
  const [documents, setDocuments] = useState<AdminCarDocument[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(0);
  const [more, setMore] = useState(false);
  // the numbers of the cards: one small request per status (X-Total-Count), not the whole list
  const [counts, setCounts] = useState<Record<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED', number | null>>({ ALL: null, PENDING: null, APPROVED: null, REJECTED: null });
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<DocFilter>('PENDING');
  const [busy, setBusy] = useState<string | null>(null);
  const [rejectFor, setRejectFor] = useState<RejectTarget | null>(null);
  const [preview, setPreview] = useState<{ title: string; fileName: string; load: () => Promise<Blob>; facts: PreviewFact[]; id: string; checks?: DocumentCheckRow[] } | null>(null);
  const orgs = useAdminOrganizations();
  const [error, setError] = useState('');
  const reviewers = useUsers(documents.map(d => d.reviewedBy));

  const listPath = (f: DocFilter) => `/api/admin/car-documents${f === 'ALL' ? '' : `?status=${f}`}`;
  useEffect(() => {
    if (!isAdmin) return;
    let alive = true;
    adminPage<AdminCarDocument>(listPath(filter), 0)
      .then(p => { if (alive) { setDocuments(p.items); setTotal(p.total); setPageNo(0); } })
      .catch(() => { if (alive) setError('Belgeler yüklenemedi.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [isAdmin, filter]);

  useEffect(() => {
    if (!isAdmin) return;
    let alive = true;
    for (const k of ['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as const) {
      adminPage<AdminCarDocument>(listPath(k), 0, 1).then(p => { if (alive) setCounts(c => ({ ...c, [k]: p.total })); }).catch(() => undefined);
    }
    return () => { alive = false; };
  }, [isAdmin]);

  function loadMore() {
    setMore(true);
    adminPage<AdminCarDocument>(listPath(filter), pageNo + 1)
      .then(p => { setDocuments(prev => [...prev, ...p.items.filter(x => !prev.some(y => y.id === x.id))]); setTotal(p.total); setPageNo(pageNo + 1); })
      .catch(() => setError('Belgeler yüklenemedi.'))
      .finally(() => setMore(false));
  }

  async function handleReject(target: RejectTarget, reason: string) {
    const id = target.doc.id;
    await flight(`car-doc-reject:${id}`, async () => {
      setBusy(id);
      setError('');
      try {
        await rejectCarDocument(id, { reason });
        const at = new Date().toISOString();
        setDocuments(docs => docs.map(d => d.id === id
          ? { ...d, status: 'REJECTED' as const, rejectReason: reason, reviewedBy: user?.id ?? d.reviewedBy, reviewedAt: at } : d));
        setRejectFor(null);
      } catch (cause) {
        const apiError = cause as ApiError;
        setError(apiError.message || 'Belge reddedilemedi.');
      } finally {
        setBusy(null);
      }
    });
  }

  async function handleApprove(id: string) {
    await flight(`car-doc-approve:${id}`, async () => {
      setBusy(id);
      setError('');
      try {
        await approveCarDocument(id);
        const at = new Date().toISOString();
        setDocuments(docs => docs.map(d => d.id === id
          ? { ...d, status: 'APPROVED' as const, rejectReason: null, reviewedBy: user?.id ?? d.reviewedBy, reviewedAt: at } : d));
      } catch (cause) {
        const apiError = cause as ApiError;
        setError(apiError.message || 'Belge onaylanamadı.');
      } finally {
        setBusy(null);
      }
    });
  }

  const openPreview = useCallback((doc: AdminCarDocument) => {
    setPreview({
      id: doc.id,
      title: DOC_TYPE_LABEL[doc.type] || doc.type,
      fileName: doc.fileName,
      load: () => getAdminCarDocumentFile(doc.id),
      // w1-operasyon-5 (6): the application beside the file, ticked before the approval
      checks: doc.status === 'PENDING' ? documentCheckRows({
        organizationName: doc.organizationName, legalType: orgs.get(doc.organizationId)?.legalType ?? doc.legalType,
        ownerName: orgs.get(doc.organizationId)?.ownerName, documentType: DOC_TYPE_LABEL[doc.type] || doc.type,
        documentNumber: shownNumber(doc), taxNumberOnDoc: doc.type === 'TAX_CERTIFICATE',
      }) : undefined,
      facts: [
        { label: 'İşletme', value: `${doc.organizationName || '-'}${doc.legalType ? ` · ${doc.legalType}` : ''}` },
        ...(doc.vehicleLabel ? [{ label: 'Araç', value: doc.vehicleLabel }] : []),
        { label: 'Belge no', value: shownNumber(doc) },
        { label: 'Son kullanma', value: doc.validUntil ? formatLocalDate(doc.validUntil) : '-' },
        ...(doc.type === 'TAX_CERTIFICATE' && doc.documentNumber
          ? [{ label: 'Aynı numara', value: <NumberUsageNote number={doc.documentNumber} organizationId={doc.organizationId} /> }] : []),
      ],
    });
  }, [orgs]);

  if (!isAdmin) return <AdminOnly />;

  /** The decision buttons of a row; inDialog closes the preview first (hog 01.01.2027). */
  function decide(doc: AdminCarDocument, inDialog = false, ready?: () => boolean) {
    const then = (f: () => void) => () => { if (inDialog) setPreview(null); f(); };
    return (
      <>
        {doc.status === 'PENDING' && (
          <>
            {inDialog ? (
              <Button icon="check" disabled={busy === doc.id} onClick={() => { if (ready && !ready()) return; setPreview(null); void handleApprove(doc.id); }}>
                {busy === doc.id ? 'Kaydediliyor...' : 'Onayla'}
              </Button>
            ) : <Button icon="fact_check" disabled={busy === doc.id} onClick={() => openPreview(doc)}>İncele ve onayla</Button>}
            <Button variant="danger" icon="close" disabled={busy === doc.id} onClick={then(() => setRejectFor({ doc, revoke: false }))}>Reddet</Button>
          </>
        )}
        {doc.status === 'APPROVED' && (
          <Button variant="secondary" icon="undo" disabled={busy === doc.id} onClick={then(() => setRejectFor({ doc, revoke: true }))}>Onayı geri al</Button>
        )}
      </>
    );
  }

  const previewDoc = preview ? documents.find(d => d.id === preview.id) : undefined;
  const filtered = documents.filter(d => filter === 'ALL' || d.status === filter);

  return (
    <div className="space-y-space-md">
      <PageHeader title="Araç Belge Yönetimi" actions={<span className="bg-tertiary-container text-on-tertiary-container text-xs font-semibold px-2.5 py-0.5 rounded-full tabular-nums">{counts.ALL ?? '-'}</span>} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Tümü" icon="description" value={counts.ALL ?? '-'} />
        <StatCard label="Beklemede" icon="schedule" value={counts.PENDING ?? '-'} />
        <StatCard label="Onaylı" icon="check_circle" value={counts.APPROVED ?? '-'} />
        <StatCard label="Reddedilen" icon="cancel" value={counts.REJECTED ?? '-'} />
      </div>

      <Toolbar>
        <FilterChips label="Durum" options={(Object.keys(DOC_FILTER_LABEL) as DocFilter[]).map(f => ({ key: f, label: DOC_FILTER_LABEL[f] }))}
          value={filter} onChange={setFilter} />
      </Toolbar>

      {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}

      {loading ? (
        <LoadingRows />
      ) : (
        <DataTable<AdminCarDocument>
          caption="Araç belgeleri"
          rows={filtered}
          rowKey={doc => doc.id}
          empty={<EmptyState bare icon="description" title={documentQueueEmptyText(filter)} />}
          columns={[
            {
              key: 'type', header: 'Belge', primary: true,
              cell: doc => (
                <span className="block">
                  <span className="block font-semibold">{DOC_TYPE_LABEL[doc.type] || doc.type}</span>
                  <span className="block text-xs font-normal text-on-surface-variant">Belge no: {shownNumber(doc)}</span>
                  {doc.type === 'TAX_CERTIFICATE' && doc.documentNumber && (
                    <NumberUsageNote number={doc.documentNumber} organizationId={doc.organizationId} />
                  )}
                  {doc.status === 'REJECTED' && doc.rejectReason && <span className="block text-xs font-normal text-error">Red nedeni: {doc.rejectReason}</span>}
                </span>
              ),
            },
            {
              key: 'org', header: 'İşletme ve araç',
              cell: doc => (
                <span className="block text-xs">
                  <span className="block">{orgNameText(doc.organizationName, doc.organizationDeleted)}{doc.legalType ? <span className="text-on-surface-variant"> · {doc.legalType}</span> : null}</span>
                  {doc.vehicleLabel && <span className="block text-on-surface-variant">{doc.vehicleLabel}</span>}
                </span>
              ),
            },
            {
              key: 'dates', header: 'Tarihler',
              cell: doc => {
                const decision = decisionLine(doc.status, doc.reviewedAt, userLabel(reviewers, doc.reviewedBy));
                return (
                  <span className="block space-y-0.5 text-xs text-on-surface-variant">
                    <span className="block">Son kullanma: <span className="text-on-surface">{doc.validUntil ? formatLocalDate(doc.validUntil) : '-'}</span></span>
                    {doc.createdAt && <span className="block">Yüklendi: <span className="text-on-surface">{new Date(doc.createdAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })}</span></span>}
                    {decision && <span className="block text-on-surface">{decision}</span>}
                  </span>
                );
              },
            },
            {
              key: 'status', header: 'Durum',
              cell: doc => { const sc = statusConfig[doc.status] || statusConfig.PENDING; return <StatusChip tone={sc.tone}>{sc.label}</StatusChip>; },
            },
          ]}
          actions={doc => (
            <div className="flex w-full flex-wrap gap-2 md:w-auto md:justify-end">
              <Button variant="secondary" icon="visibility" onClick={() => openPreview(doc)}>Belgeyi aç</Button>
              {decide(doc)}
            </div>
          )}
        />
      )}
      {!loading && <MoreRows shown={documents.length} total={total} noun="belge" busy={more} onMore={loadMore} />}

      {rejectFor && (
        <ReasonDialog
          title={rejectFor.revoke ? 'Onayı geri al' : 'Belgeyi reddet'}
          text={rejectFor.revoke
            ? 'Belge reddedilmiş sayılır. Bu belgeye bağlı araçların ya da işletmenin satışı durur, mevcut kiralamalar sürer.'
            : undefined}
          confirmLabel={rejectFor.revoke ? 'Onayı geri al' : 'Reddi gönder'}
          presets={rejectFor.revoke ? undefined : DOCUMENT_REJECT_PRESETS}
          busy={busy === rejectFor.doc.id}
          onClose={() => setRejectFor(null)}
          onConfirm={reason => void handleReject(rejectFor, reason)}
        />
      )}
      {preview && <DocumentPreviewDialog title={preview.title} fileName={preview.fileName} load={preview.load} onClose={() => setPreview(null)}
        facts={preview.facts} checks={preview.checks} actions={previewDoc ? (ready => decide(previewDoc, true, ready)) : undefined} />}
    </div>
  );
}
