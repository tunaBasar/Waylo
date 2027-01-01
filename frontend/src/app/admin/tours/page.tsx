'use client';

/**
 * DECISIONS-3112 8.1 and 8.2 admin review: agency documents (TÜRSAB belgesi, vergi levhası) and tours in review with
 * their cover photos. A tour is published when the agency has an approved TÜRSAB document and one photo is approved.
 */
import { useCallback, useEffect, useState } from 'react';
import { Button, DataTable, EmptyState, PageHeader, Section, StatusChip, type Column } from '@/components/panel';
import { DocumentPreviewDialog, ReasonDialog } from '@/components/admin/ReviewDialogs';
import { useAdminOrganizations } from '@/components/admin/DocumentCheck';
import { DOCUMENT_REJECT_PRESETS, documentCheckRows } from '@/lib/document-check';
import { NumberUsageNote } from '@/components/admin/NumberUsageNote';
import { ErrorNotice } from '@/components/packages/panel/Dialogs';
import { TourReviewFacts } from '@/components/admin/TourReviewFacts';
import { TourMinDecisions } from '@/components/admin/TourMinDecisions';
import { istanbulDateTime } from '@/lib/istanbul-time';
import { adminApi } from '@/lib/admin';
import { orgLabel, orgNameMap } from '@/lib/org-names';
import { useAuth } from '@/lib/auth';
import {
  AGENCY_DOC_LABEL, PHOTO_REVIEW_LABEL, TOUR_STATUS_LABEL, TOUR_STATUS_TONE, adminTourApi, durationText, formatTry, istanbulToday,
  tourErrorText, type AgencyDocument, type ManagedTour, type TourPhoto,
} from '@/lib/tours';

function AdminPhoto({ photo, onDone }: { photo: TourPhoto; onDone: () => Promise<void> }) {
  const [src, setSrc] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let url: string | null = null;
    void adminTourApi.photoBlob(photo.id).then(b => { url = URL.createObjectURL(b); setSrc(url); }).catch(() => setSrc(null));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [photo.id]);
  async function run(fn: () => Promise<unknown>) { setBusy(true); try { await fn(); await onDone(); } finally { setBusy(false); } }
  return (
    <li className="overflow-hidden rounded-xl border border-outline-variant">
      {/* eslint-disable-next-line @next/next/no-img-element -- private blob URL */}
      {src ? <img src={src} alt={`Kapak fotoğrafı ${photo.position + 1}`} className="aspect-[4/3] w-full object-cover" />
        : <div className="aspect-[4/3] w-full bg-surface-container" aria-hidden="true" />}
      <div className="flex flex-wrap items-center gap-2 p-2">
        <StatusChip tone={photo.review === 'APPROVED' ? 'success' : photo.review === 'REJECTED' ? 'error' : 'warning'}>{PHOTO_REVIEW_LABEL[photo.review]}</StatusChip>
        {photo.review !== 'APPROVED' && <Button type="button" variant="secondary" disabled={busy} onClick={() => void run(() => adminTourApi.approvePhoto(photo.id))}>Onayla</Button>}
        {photo.review !== 'REJECTED' && <Button type="button" variant="ghost" disabled={busy} onClick={() => setRejecting(true)}>Reddet</Button>}
      </div>
      {rejecting && (
        <ReasonDialog title="Fotoğrafı reddet" confirmLabel="Reddet" busy={busy}
          onClose={() => setRejecting(false)} onConfirm={r => void run(() => adminTourApi.rejectPhoto(photo.id, r)).then(() => setRejecting(false))} />
      )}
    </li>
  );
}

export default function AdminToursPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [docs, setDocs] = useState<AgencyDocument[] | null>(null);
  const [tours, setTours] = useState<ManagedTour[] | null>(null);
  const [open, setOpen] = useState<ManagedTour | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rejectDoc, setRejectDoc] = useState<AgencyDocument | null>(null);
  const [approved, setApproved] = useState<AgencyDocument[] | null>(null);
  const [rejectTour, setRejectTour] = useState(false);
  const [preview, setPreview] = useState<AgencyDocument | null>(null);
  const orgs = useAdminOrganizations();
  const [openDocs, setOpenDocs] = useState<AgencyDocument[] | null>(null);
  const [published, setPublished] = useState<ManagedTour[] | null>(null);
  const [orgNames, setOrgNames] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const [d, a, t, p] = await Promise.all([adminTourApi.documents('PENDING'), adminTourApi.documents('APPROVED'),
        adminTourApi.list('PENDING_REVIEW'), adminTourApi.list('PUBLISHED')]);
      setDocs(d.data ?? []);
      setApproved(a.data ?? []);
      setTours(t.data?.items ?? []);
      setPublished(p.data?.items ?? []);
    } catch (e) {
      setDocs([]); setTours([]); setPublished([]);
      setError(tourErrorText(e, 'Kayıtlar yüklenemedi.'));
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
  useEffect(() => { if (isAdmin) void load(); }, [isAdmin, load]);
  // company names for the document lists (w1-operasyon: "a7b2b6ff" instead of the agency)
  useEffect(() => {
    if (isAdmin) void adminApi.organizations('ALL').then(r => setOrgNames(orgNameMap([r.data ?? []]))).catch(() => undefined);
  }, [isAdmin]);

  async function openTour(id: string) {
    try {
      setOpen((await adminTourApi.get(id)).data);
      // every document of every status: the review shows the TÜRSAB number and the state of the agency's documents
      setOpenDocs(null);
      void adminTourApi.documents().then(r => setOpenDocs(r.data ?? [])).catch(() => setOpenDocs([]));
    } catch (e) { setError(tourErrorText(e, 'Tur açılamadı.')); }
  }

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try { await fn(); await load(); if (open) await openTour(open.id); } catch (e) { setError(tourErrorText(e, 'İşlem tamamlanamadı.')); } finally { setBusy(false); }
  }

  const docColumns: Column<AgencyDocument>[] = [
    { key: 'type', header: 'Belge', primary: true, cell: d => AGENCY_DOC_LABEL[d.type] },
    {
      key: 'number', header: 'Belge no',
      cell: d => (
        <span className="block">
          <span className="num block">{d.documentNumber}</span>
          {d.type === 'TAX_CERTIFICATE' && <NumberUsageNote number={d.documentNumber} organizationId={d.organizationId} />}
          {d.type === 'PACKAGE_TOUR_INSURANCE' && (
            <span className="block text-xs text-on-surface-variant">{d.insurer}, {d.validFrom?.split('-').reverse().join('.')}-{d.validUntil?.split('-').reverse().join('.')}</span>
          )}
        </span>
      ),
    },
    { key: 'org', header: 'İşletme', cell: d => orgLabel(orgNames, d.organizationId) },
    { key: 'date', header: 'Yüklendi', cell: d => istanbulDateTime(d.createdAt) },
  ];
  const tourColumns: Column<ManagedTour>[] = [
    { key: 'title', header: 'Tur', primary: true, cell: t => t.title },
    { key: 'agency', header: 'Acente', cell: t => t.agencyName },
    { key: 'days', header: 'Süre', cell: t => durationText(t.days, t.nights) },
    { key: 'price', header: 'Yetişkin', numeric: true, cell: t => formatTry(t.priceAdult) },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Turlar ve acenteler" subtitle="Acente belgelerini ve incelemedeki turları onaylayın veya gerekçeyle geri gönderin." />
      <ErrorNotice text={error} />
      <Section title="Bekleyen acente belgeleri">
        <DataTable columns={docColumns} rows={docs ?? []} rowKey={d => d.id} loading={docs === null} caption="Acente belgeleri"
          empty={<EmptyState bare icon="assignment_turned_in" title="Bekleyen belge yok." />}
          actions={d => (
            <>
              <Button type="button" variant="secondary" onClick={() => setPreview(d)}>Görüntüle</Button>
              <Button type="button" disabled={busy} onClick={() => setPreview(d)}>İncele ve onayla</Button>
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setRejectDoc(d)}>Reddet</Button>
            </>
          )} />
      </Section>
      <Section title="Onaylı acente belgeleri" description="İptal edilen veya geçerliliğini yitiren bir belgenin onayını geri alın. TÜRSAB belgesinin onayı geri alınınca acentenin turları hemen satıştan kalkar.">
        <DataTable columns={docColumns} rows={approved ?? []} rowKey={d => d.id} loading={approved === null} caption="Onaylı acente belgeleri"
          empty={<EmptyState bare icon="verified" title="Onaylı belge yok." />}
          actions={d => (
            <>
              <Button type="button" variant="secondary" onClick={() => setPreview(d)}>Görüntüle</Button>
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setRejectDoc(d)}>Onayı geri al</Button>
            </>
          )} />
      </Section>
      <Section title="İncelemedeki turlar">
        <DataTable columns={tourColumns} rows={tours ?? []} rowKey={t => t.id} loading={tours === null} caption="İncelemedeki turlar"
          empty={<EmptyState bare icon="tour" title="İncelemede tur yok." />}
          actions={t => <Button type="button" variant="secondary" onClick={() => void openTour(t.id)}>İncele</Button>} />
      </Section>
      <TourMinDecisions />
      <Section title="Yayındaki turlar" description="Yanlışlıkla yayınlanan bir turu gerekçeyle satıştan kaldırıp acenteye geri gönderin. Alınmış rezervasyonlar ve kalkışlar değişmez.">
        <DataTable columns={tourColumns} rows={published ?? []} rowKey={t => t.id} loading={published === null} caption="Yayındaki turlar"
          empty={<EmptyState bare icon="travel_explore" title="Yayında tur yok." />}
          actions={t => <Button type="button" variant="secondary" onClick={() => void openTour(t.id)}>İncele</Button>} />
      </Section>
      {open && (
        <Section title={open.title} description={`${open.agencyName}, ${open.departureCity} kalkışlı, ${durationText(open.days, open.nights)}`}
          actions={<StatusChip tone={TOUR_STATUS_TONE[open.status]}>{TOUR_STATUS_LABEL[open.status]}</StatusChip>}>
          <div className="space-y-4">
            <p className="text-sm text-on-surface">{open.summary}</p>
            {open.description && <p className="whitespace-pre-line text-sm text-on-surface-variant">{open.description}</p>}
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              {open.plan.map(p => <li key={p.day}><span className="font-semibold">{p.title}</span>{p.text ? `: ${p.text}` : ''}</li>)}
            </ol>
            <TourReviewFacts tour={open} documents={openDocs} today={istanbulToday()} />
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {open.photos.map(p => <AdminPhoto key={p.id} photo={p} onDone={() => openTour(open.id)} />)}
            </ul>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(null)}>Kapat</Button>
              <Button type="button" variant="danger" disabled={busy} onClick={() => setRejectTour(true)}>{open.status === 'PUBLISHED' ? 'Satıştan kaldır' : 'Geri gönder'}</Button>
              <Button type="button" disabled={busy || open.status !== 'PENDING_REVIEW'}
                onClick={() => void run(async () => { await adminTourApi.publish(open.id); setOpen(null); })}>Yayınla</Button>
            </div>
          </div>
        </Section>
      )}
      {rejectDoc && (
        <ReasonDialog title={rejectDoc.status === 'APPROVED' ? 'Belgenin onayını geri al' : 'Belgeyi reddet'}
          text="Gerekçe acenteye gösterilir." confirmLabel={rejectDoc.status === 'APPROVED' ? 'Onayı geri al' : 'Reddet'} busy={busy}
          presets={rejectDoc.status === 'APPROVED' ? undefined : DOCUMENT_REJECT_PRESETS}
          onClose={() => setRejectDoc(null)} onConfirm={r => void run(() => adminTourApi.rejectDocument(rejectDoc.id, r)).then(() => setRejectDoc(null))} />
      )}
      {rejectTour && open && (
        <ReasonDialog title={open.status === 'PUBLISHED' ? 'Turu satıştan kaldır' : 'Turu geri gönder'}
          text={open.status === 'PUBLISHED' ? 'Tur satıştan kalkar ve acenteye geri gönderilir. Alınmış rezervasyonlar değişmez. Gerekçe acenteye gösterilir.' : 'Gerekçe acenteye gösterilir.'}
          confirmLabel={open.status === 'PUBLISHED' ? 'Satıştan kaldır' : 'Geri gönder'} busy={busy}
          onClose={() => setRejectTour(false)}
          onConfirm={r => void run(async () => { await adminTourApi.reject(open.id, r); setOpen(null); }).then(() => setRejectTour(false))} />
      )}
      {preview && (
        <DocumentPreviewDialog title={AGENCY_DOC_LABEL[preview.type]} fileName={preview.fileName}
          load={() => adminTourApi.documentBlob(preview.id)} onClose={() => setPreview(null)}
          facts={[
            { label: 'İşletme', value: orgLabel(orgNames, preview.organizationId) },
            { label: 'Belge no', value: preview.documentNumber },
            ...(preview.type === 'PACKAGE_TOUR_INSURANCE' ? [{ label: 'Sigorta', value: `${preview.insurer ?? '-'}, ${preview.validFrom?.split('-').reverse().join('.') ?? ''}-${preview.validUntil?.split('-').reverse().join('.') ?? ''}` }] : []),
            { label: 'Yüklendi', value: istanbulDateTime(preview.createdAt) },
            ...(preview.type === 'TAX_CERTIFICATE' ? [{ label: 'Aynı numara', value: <NumberUsageNote number={preview.documentNumber} organizationId={preview.organizationId} /> }] : []),
          ]}
          // w1-operasyon-5 (6): the application beside the file, ticked before the approval
          checks={preview.status === 'APPROVED' ? undefined : documentCheckRows({
            organizationName: orgs.get(preview.organizationId)?.name ?? orgLabel(orgNames, preview.organizationId),
            legalType: orgs.get(preview.organizationId)?.legalType, ownerName: orgs.get(preview.organizationId)?.ownerName,
            documentType: AGENCY_DOC_LABEL[preview.type], documentNumber: preview.documentNumber, taxNumberOnDoc: preview.type === 'TAX_CERTIFICATE',
          })}
          actions={ready => preview.status === 'APPROVED' ? (
            <Button type="button" variant="ghost" disabled={busy} onClick={() => { setRejectDoc(preview); setPreview(null); }}>Onayı geri al</Button>
          ) : (
            <>
              <Button type="button" disabled={busy} onClick={() => { if (!ready()) return; const id = preview.id; setPreview(null); void run(() => adminTourApi.approveDocument(id)); }}>Onayla</Button>
              <Button type="button" variant="ghost" disabled={busy} onClick={() => { setRejectDoc(preview); setPreview(null); }}>Reddet</Button>
            </>
          )} />
      )}
    </div>
  );
}
