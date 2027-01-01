'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '@/components/Toast';
import { Button, DataTable, EmptyState, LoadingRows, PageHeader, Section, StatusChip, Toolbar } from '@/components/panel';
import { FilterChips } from '@/components/admin/FilterChips';
import { DocumentPreviewDialog, ReasonDialog, type PreviewFact } from '@/components/admin/ReviewDialogs';
import { useAdminOrganizations } from '@/components/admin/DocumentCheck';
import { DOCUMENT_REJECT_PRESETS, documentCheckRows, type DocumentCheckRow } from '@/lib/document-check';
import { NumberUsageNote } from '@/components/admin/NumberUsageNote';
import { useUsers, userLabel } from '@/components/admin/useUsers';
import { decisionLine, orgNameText } from '@/lib/admin-review';
import {
  ADMIN_CHECK_HINT, DOCUMENT_STATUS_LABEL, DOCUMENT_STATUS_TONE, HOTEL_DOC_LABEL, adminHotelDocumentsApi, formatDocDate,
  type AdminHotelDocument, type HotelDocumentStatus,
} from '@/lib/hotel-documents';
import { formatFileSize } from '@/lib/file-drop';
import { api } from '@/lib/api';
import { adminPage } from '@/lib/admin-paging';
import { MoreRows } from '@/components/admin/MoreRows';

interface HotelWithoutCertificate {
  hotelId: string; name: string; city: string | null; organizationId: string | null; organizationName: string | null;
  state?: 'EXPIRED' | 'MISSING';
}

/** reviewedBy and approvalRevokedAt come from the admin list only (contract 5.7). */
type AdminDoc = AdminHotelDocument & { reviewedBy?: string | null; approvalRevokedAt?: string | null };

const TABS: HotelDocumentStatus[] = ['PENDING', 'APPROVED', 'REJECTED'];
const TAB_LABEL: Record<HotelDocumentStatus, string> = { PENDING: 'Bekleyen', APPROVED: 'Onaylanan', REJECTED: 'Reddedilen' };
const EMPTY_TEXT: Record<HotelDocumentStatus, string> = {
  PENDING: 'İncelenecek belge yok.', APPROVED: 'Onaylanmış belge yok.', REJECTED: 'Reddedilmiş belge yok.',
};

export default function AdminHotelDocumentsPage() {
  const toast = useToast();
  const [status, setStatus] = useState<HotelDocumentStatus>('PENDING');
  const [docs, setDocs] = useState<AdminDoc[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(0);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [rejectFor, setRejectFor] = useState<{ doc: AdminDoc; revoke: boolean } | null>(null);
  const [preview, setPreview] = useState<{ title: string; fileName: string; load: () => Promise<Blob>; facts: PreviewFact[]; id: string; checks?: DocumentCheckRow[] } | null>(null);
  const orgs = useAdminOrganizations();
  const inFlight = useRef(false);
  const reviewers = useUsers(docs.map(d => d.reviewedBy));
  const [noCert, setNoCert] = useState<HotelWithoutCertificate[]>([]);
  const [noCertLoading, setNoCertLoading] = useState(true);
  const [noCertError, setNoCertError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void api.get<HotelWithoutCertificate[]>('/api/admin/hotels/without-certificate')
      .then(r => { if (!cancelled) { setNoCert(r.data ?? []); setNoCertError(null); } })
      .catch(e => { if (!cancelled) setNoCertError(e instanceof Error ? e.message : 'Liste yüklenemedi.'); })
      .finally(() => { if (!cancelled) setNoCertLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const load = useCallback(async (s: HotelDocumentStatus) => {
    setLoading(true);
    try {
      // one page on the server (hog 01.01.2027), the next with "Daha fazla göster"
      const p = await adminPage<AdminDoc>(`/api/admin/hotel-documents?status=${encodeURIComponent(s)}`, 0);
      setDocs(p.items);
      setTotal(p.total);
      setPageNo(0);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Belgeler yüklenemedi.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return load(status); });
    return () => { cancelled = true; };
  }, [status, load]);

  async function act(id: string, action: () => Promise<unknown>, done: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(id);
    try {
      await action();
      toast.success(done);
      setRejectFor(null);
      await load(status);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'İşlem tamamlanamadı.');
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  /** 5.5: the file opens inside the page, no new tab that a popup blocker or a missing PDF viewer leaves empty. */
  function openFile(d: AdminDoc) {
    setPreview({
      id: d.id, title: HOTEL_DOC_LABEL[d.type], fileName: d.fileName, load: () => adminHotelDocumentsApi.download(d.id),
      // w1-operasyon-5 (6): the application beside the file, ticked before the approval
      checks: d.status === 'PENDING' ? documentCheckRows({
        organizationName: d.organizationName, legalType: d.organizationId ? orgs.get(d.organizationId)?.legalType : null,
        ownerName: d.organizationId ? orgs.get(d.organizationId)?.ownerName : null, documentType: HOTEL_DOC_LABEL[d.type],
        documentNumber: d.documentNumber, taxNumberOnDoc: d.type === 'TAX_CERTIFICATE',
        ...(d.type === 'TOURISM_CERTIFICATE' ? { place: `${d.hotelName ?? ''}${d.hotelCity ? `, ${d.hotelCity}` : ''}` } : {}),
      }) : undefined,
      facts: [
        { label: 'İşletme', value: d.organizationName ?? '-' },
        ...(d.type === 'TOURISM_CERTIFICATE' ? [{ label: 'Tesis', value: `${d.hotelName ?? '-'}${d.hotelCity ? `, ${d.hotelCity}` : ''}` }] : []),
        { label: 'Belge no', value: d.documentNumber },
        { label: 'Yüklendi', value: formatDocDate(d.createdAt) },
        ...(d.validUntil ? [{ label: 'Geçerlilik bitişi', value: formatDocDate(d.validUntil) }] : []),
        ...(d.type === 'TAX_CERTIFICATE' ? [{ label: 'Aynı numara', value: <NumberUsageNote number={d.documentNumber} organizationId={d.organizationId} /> }] : []),
      ],
    });
  }

  /** The decision buttons of a row; inDialog closes the preview first (hog 01.01.2027). */
  function decide(d: AdminDoc, inDialog = false, ready?: () => boolean, open?: () => void) {
    const then = (f: () => void) => () => { if (inDialog) setPreview(null); f(); };
    return (
      <>
        {d.status === 'PENDING' && (
          <>
            {inDialog
              ? <Button icon="check" disabled={busy === d.id}
                onClick={() => { if (ready && !ready()) return; setPreview(null); void act(d.id, () => adminHotelDocumentsApi.approve(d.id), 'Belge onaylandı.'); }}>Onayla</Button>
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
  const previewDoc = preview ? docs.find(d => d.id === preview.id) : undefined;

  return (
    <div className="space-y-space-md">
      <PageHeader title="Otel belgeleri" subtitle="Vergi levhası ve turizm işletmesi belgeleri" />
      <p className="flex gap-2 rounded-xl bg-secondary-container px-4 py-3 text-sm text-on-secondary-container">
        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">info</span>
        <span>{ADMIN_CHECK_HINT}</span>
      </p>

      <Toolbar>
        <FilterChips label="Belge durumu" options={TABS.map(t => ({ key: t, label: TAB_LABEL[t] }))} value={status} onChange={setStatus} />
      </Toolbar>

      {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}

      {loading ? <LoadingRows /> : (
        <div data-testid="hotel-document-list">
          <DataTable<AdminDoc>
            caption="Otel belgeleri"
            rows={docs}
            rowKey={d => d.id}
            empty={<EmptyState bare icon="description" title={EMPTY_TEXT[status]} />}
            columns={[
              {
                key: 'type', header: 'Belge', primary: true,
                cell: d => (
                  <span className="block">
                    <span className="block font-semibold">{HOTEL_DOC_LABEL[d.type]}</span>
                    <span className="num block text-xs font-normal text-on-surface-variant">Belge no: {d.documentNumber}</span>
                    {d.type === 'TAX_CERTIFICATE' && <NumberUsageNote number={d.documentNumber} organizationId={d.organizationId} />}
                    {d.status === 'REJECTED' && d.rejectReason && <span className="block text-xs font-normal text-error">Red sebebi: {d.rejectReason}</span>}
                  </span>
                ),
              },
              {
                key: 'org', header: 'İşletme',
                cell: d => (
                  <span className="block text-xs">
                    <span className="block">{orgNameText(d.organizationName, d.organizationDeleted)}</span>
                    {d.type === 'TOURISM_CERTIFICATE' && <span className="block text-on-surface-variant">Tesis: {d.hotelName ?? '-'}{d.hotelCity ? `, ${d.hotelCity}` : ''}</span>}
                  </span>
                ),
              },
              {
                key: 'dates', header: 'Tarihler',
                cell: d => (
                  <span className="block text-xs">
                    <span className="block">Yüklendi: <span className="num">{formatDocDate(d.createdAt)}</span></span>
                    {d.validUntil && <span className="block text-on-surface-variant">Geçerlilik bitişi: <span className="num">{formatDocDate(d.validUntil)}</span></span>}
                    {(() => {
                      const line = decisionLine(d.status, d.reviewedAt, userLabel(reviewers, d.reviewedBy), d.approvalRevokedAt);
                      return line ? <span className="block">{line}</span> : null;
                    })()}
                  </span>
                ),
              },
              { key: 'file', header: 'Dosya', cell: d => <span className="block max-w-[14rem] break-all text-xs">{d.fileName} ({formatFileSize(d.sizeBytes)})</span> },
              { key: 'status', header: 'Durum', cell: d => <StatusChip tone={DOCUMENT_STATUS_TONE[d.status]}>{DOCUMENT_STATUS_LABEL[d.status]}</StatusChip> },
            ]}
            actions={d => (
              <div className="flex w-full flex-wrap gap-2 md:w-auto md:justify-end">
                <Button variant="secondary" icon="visibility" onClick={() => openFile(d)}>Belgeyi aç</Button>
                {decide(d, false, undefined, () => openFile(d))}
              </div>
            )}
          />
          <MoreRows shown={docs.length} total={total} noun="belge" busy={more} onMore={() => {
            setMore(true);
            void adminPage<AdminDoc>(`/api/admin/hotel-documents?status=${encodeURIComponent(status)}`, pageNo + 1)
              .then(p => { setDocs(prev => [...prev, ...p.items.filter(x => !prev.some(y => y.id === x.id))]); setTotal(p.total); setPageNo(pageNo + 1); })
              .catch(e => setError(e instanceof Error ? e.message : 'Belgeler yüklenemedi.'))
              .finally(() => setMore(false));
          }} />
        </div>
      )}

      {rejectFor && (
        <ReasonDialog
          title={rejectFor.revoke ? 'Onayı geri al' : 'Belgeyi reddet'}
          text={rejectFor.revoke
            ? (rejectFor.doc.type === 'TAX_CERTIFICATE'
              ? 'Belge reddedilmiş sayılır. Başka onaylı vergi levhası yoksa işletmenin bütün otelleri satıştan kalkar, mevcut rezervasyonlar sürer.'
              : 'Belge reddedilmiş sayılır. Başka onaylı belgesi yoksa otel satıştan kalkar, mevcut rezervasyonlar sürer.')
            : undefined}
          confirmLabel={rejectFor.revoke ? 'Onayı geri al' : 'Reddi gönder'}
          presets={rejectFor.revoke ? undefined : DOCUMENT_REJECT_PRESETS}
          busy={busy === rejectFor.doc.id}
          onClose={() => setRejectFor(null)}
          onConfirm={reason => void act(rejectFor.doc.id, () => adminHotelDocumentsApi.reject(rejectFor.doc.id, reason),
            rejectFor.revoke ? 'Onay geri alındı.' : 'Belge reddedildi.')}
        />
      )}
      {preview && <DocumentPreviewDialog title={preview.title} fileName={preview.fileName} load={preview.load} onClose={() => setPreview(null)}
        facts={preview.facts} checks={preview.checks} actions={previewDoc ? (ready => decide(previewDoc, true, ready)) : undefined} />}

      <div data-testid="hotels-without-certificate">
        <Section id="no-certificate" bodyClassName="space-y-3"
          title={`Belgesi onaylanmamış yayındaki oteller${!noCertLoading && !noCertError ? ` (${noCert.length})` : ''}`}>
          {noCertError && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{noCertError}</p>}
          {noCertLoading ? <LoadingRows /> : !noCertError && (
            <DataTable<HotelWithoutCertificate>
              caption="Belgesi onaylanmamış yayındaki oteller"
              rows={noCert}
              rowKey={h => h.hotelId}
              empty={<EmptyState bare icon="verified" title="Belgesi eksik yayında otel yok." />}
              columns={[
                { key: 'name', header: 'Otel', primary: true, cell: h => <span>{h.name}<span className="font-normal text-on-surface-variant">{h.city ? `, ${h.city}` : ''}</span></span> },
                { key: 'org', header: 'İşletme', cell: h => h.organizationName ?? '-' },
                {
                  key: 'state', header: 'Durum',
                  cell: h => h.state === 'EXPIRED'
                    ? <span data-testid={`cert-expired-${h.hotelId}`}><StatusChip tone="error">Belgenin süresi doldu</StatusChip></span>
                    : <StatusChip tone="warning">Belge onaylanmamış</StatusChip>,
                },
              ]}
            />
          )}
        </Section>
      </div>
    </div>
  );
}
