'use client';

import { useCallback, useEffect, useState } from 'react';
import { useToast } from '@/components/Toast';
import { DocumentUploadTile, type TileUpload } from '@/components/partner/DocumentUploadTile';
import { Button, DataTable, EmptyState, LoadingRows, PageHeader, Section, StatusChip } from '@/components/partner/ui';
import { usePartner } from '@/lib/partner-context';
import {
  DOCUMENT_STATUS_LABEL, DOCUMENT_STATUS_TONE, HOTEL_DOC_LABEL, TOURISM_CERTIFICATE_HINT, approvedCount, formatDocDate,
  hotelDocumentsApi, requirementTitle,
  type HotelDocument, type HotelDocumentStatusResponse,
} from '@/lib/hotel-documents';
import { formatFileSize } from '@/lib/file-drop';

function openBlob(blob: Blob) {
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export default function PartnerHotelDocumentsPage() {
  const { organizationId, loading, error, isCarRentalOrg, isBusOrg } = usePartner();
  const toast = useToast();
  const [status, setStatus] = useState<HotelDocumentStatusResponse | null>(null);
  const [history, setHistory] = useState<HotelDocument[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!organizationId) return;
    const [s, h] = await Promise.all([hotelDocumentsApi.status(organizationId), hotelDocumentsApi.list(organizationId)]);
    setStatus(s.data);
    setHistory(h.data ?? []);
  }, [organizationId]);

  useEffect(() => {
    if (!organizationId || isCarRentalOrg || isBusOrg) return;
    let cancelled = false;
    void Promise.resolve().then(() => refresh().then(() => { if (!cancelled) setLoadError(null); })
      .catch(e => { if (!cancelled) setLoadError(e instanceof Error ? e.message : 'Belgeler yüklenemedi.'); }));
    return () => { cancelled = true; };
  }, [organizationId, isCarRentalOrg, isBusOrg, refresh]);

  async function open(doc: HotelDocument) {
    if (!organizationId) return;
    setOpening(doc.id);
    try {
      openBlob(await hotelDocumentsApi.download(organizationId, doc.id));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Dosya açılamadı.');
    } finally {
      setOpening(null);
    }
  }

  function uploader(type: 'TAX_CERTIFICATE' | 'TOURISM_CERTIFICATE', hotelId: string | null) {
    return async (up: TileUpload) => {
      if (!organizationId) return;
      await hotelDocumentsApi.upload(organizationId, { file: up.file, type, documentNumber: up.documentNumber, validUntil: up.validUntil, hotelId });
      toast.success('Belge yüklendi. Waylo ekibi inceleyecek.');
      await refresh();
    };
  }

  if (loading) return <LoadingRows />;
  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={error} />;
  if (!organizationId) return <EmptyState icon="storefront" title="Önce bir işletme seçin" description="Belgeler seçili işletme için yüklenir." />;
  if (isCarRentalOrg || isBusOrg) {
    return <EmptyState icon="description" title="Belgeleriniz ayrı sayfada"
      description="Araç kiralama ve otobüs işletmelerinin belgeleri Belgeler sayfasında, menüdeki ilgili bölümde yönetilir." />;
  }
  if (loadError) return <EmptyState icon="error" title="Yüklenemedi" description={loadError} action={<Button onClick={() => void refresh()}>Tekrar dene</Button>} />;
  if (!status) return <LoadingRows />;

  const total = status.requirements.length;

  return (
    <div className="space-y-space-lg">
      <PageHeader title="Belgeler"
        subtitle="Siteye koymak için vergi levhanız ve her tesisinizin turizm işletmesi belgesi onaylanmış olmalı." />
      <Section title="Gerekli belgeler"
        description={<><span className="num">{approvedCount(status.requirements)} / {total}</span> belge onaylandı
          {status.complete && ' (tamamı onaylı, "Siteye koy" ile gönderebilirsiniz)'}</>}>
        <ul className="space-y-3" data-testid="hotel-document-requirements">
          {status.requirements.map(r => (
            <DocumentUploadTile key={`${r.type}:${r.hotelId ?? ''}`} docType={r.type} title={requirementTitle(r)}
              hint={r.type === 'TOURISM_CERTIFICATE' ? TOURISM_CERTIFICATE_HINT : undefined}
              state={r.state} rejectReason={r.rejectReason} dateOptional onUpload={uploader(r.type, r.hotelId)} />
          ))}
        </ul>
      </Section>

      <section className="space-y-space-sm" aria-labelledby="hotel-doc-history">
        <h2 id="hotel-doc-history" className="text-base font-semibold text-on-surface">Yükleme geçmişi</h2>
        <DataTable<HotelDocument>
          caption="Yükleme geçmişi"
          rows={history}
          rowKey={d => d.id}
          empty={<EmptyState bare icon="description" title="Henüz belge yüklemediniz." />}
          columns={[
            {
              key: 'doc', header: 'Belge', primary: true,
              cell: d => (
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-on-surface">{HOTEL_DOC_LABEL[d.type]}{d.hotelName ? `, ${d.hotelName}` : ''}</p>
                  <p className="num text-xs font-normal text-on-surface-variant">{d.documentNumber} · {formatFileSize(d.sizeBytes)}</p>
                  {d.status === 'REJECTED' && d.rejectReason && <p className="text-xs font-normal text-error">Red sebebi: {d.rejectReason}</p>}
                </div>
              ),
            },
            { key: 'created', header: 'Yükleme', cell: d => <span className="num">{formatDocDate(d.createdAt)}</span> },
            { key: 'valid', header: 'Bitiş', cell: d => d.validUntil ? <span className="num">{formatDocDate(d.validUntil)}</span> : '-' },
            { key: 'status', header: 'Durum', cell: d => <StatusChip tone={DOCUMENT_STATUS_TONE[d.status]}>{DOCUMENT_STATUS_LABEL[d.status]}</StatusChip> },
          ]}
          actionsHeader="Dosya"
          actions={d => <Button variant="ghost" icon="open_in_new" disabled={opening === d.id} onClick={() => void open(d)}>{d.fileName}</Button>}
        />
      </section>
    </div>
  );
}
