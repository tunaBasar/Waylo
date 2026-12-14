'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '@/components/Toast';
import { Button, DataTable, EmptyState, LoadingRows, PageHeader, Section, StatusChip, Toolbar, inputClass } from '@/components/panel';
import { FilterChips } from '@/components/admin/FilterChips';
import {
  ADMIN_CHECK_HINT, DOCUMENT_STATUS_LABEL, DOCUMENT_STATUS_TONE, HOTEL_DOC_LABEL, adminHotelDocumentsApi, formatDocDate,
  type AdminHotelDocument, type HotelDocumentStatus,
} from '@/lib/hotel-documents';
import { formatFileSize } from '@/lib/file-drop';
import { api } from '@/lib/api';

interface HotelWithoutCertificate {
  hotelId: string; name: string; city: string | null; organizationId: string | null; organizationName: string | null;
  state?: 'EXPIRED' | 'MISSING';
}

const TABS: HotelDocumentStatus[] = ['PENDING', 'APPROVED', 'REJECTED'];
const TAB_LABEL: Record<HotelDocumentStatus, string> = { PENDING: 'Bekleyen', APPROVED: 'Onaylanan', REJECTED: 'Reddedilen' };
const EMPTY_TEXT: Record<HotelDocumentStatus, string> = {
  PENDING: 'İncelenecek belge yok.', APPROVED: 'Onaylanmış belge yok.', REJECTED: 'Reddedilmiş belge yok.',
};

export default function AdminHotelDocumentsPage() {
  const toast = useToast();
  const [status, setStatus] = useState<HotelDocumentStatus>('PENDING');
  const [docs, setDocs] = useState<AdminHotelDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const inFlight = useRef(false);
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
      setDocs((await adminHotelDocumentsApi.list(s)).data ?? []);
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
      setRejecting(null);
      setReason('');
      await load(status);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'İşlem tamamlanamadı.');
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  async function openFile(id: string) {
    setBusy(id);
    try {
      const url = URL.createObjectURL(await adminHotelDocumentsApi.download(id));
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Dosya açılamadı.');
    } finally {
      setBusy(null);
    }
  }

  const reasonOk = reason.trim().length >= 1 && reason.trim().length <= 500;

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
          <DataTable<AdminHotelDocument>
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
                    {d.status === 'REJECTED' && d.rejectReason && <span className="block text-xs font-normal text-error">Red sebebi: {d.rejectReason}</span>}
                  </span>
                ),
              },
              {
                key: 'org', header: 'İşletme',
                cell: d => (
                  <span className="block text-xs">
                    <span className="block">{d.organizationName ?? '-'}</span>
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
                  </span>
                ),
              },
              { key: 'file', header: 'Dosya', cell: d => <span className="block max-w-[14rem] break-all text-xs">{d.fileName} ({formatFileSize(d.sizeBytes)})</span> },
              { key: 'status', header: 'Durum', cell: d => <StatusChip tone={DOCUMENT_STATUS_TONE[d.status]}>{DOCUMENT_STATUS_LABEL[d.status]}</StatusChip> },
            ]}
            actions={d => (
              <div className="flex w-full flex-col gap-3 md:items-end">
                <div className="flex flex-wrap gap-2 md:justify-end">
                  <Button variant="secondary" icon="open_in_new" disabled={busy === d.id} onClick={() => void openFile(d.id)}>Belgeyi aç</Button>
                  {d.status === 'PENDING' && rejecting !== d.id && (
                    <>
                      <Button icon="check" disabled={busy === d.id}
                        onClick={() => void act(d.id, () => adminHotelDocumentsApi.approve(d.id), 'Belge onaylandı.')}>Onayla</Button>
                      <Button variant="danger" icon="close" disabled={busy === d.id} onClick={() => { setRejecting(d.id); setReason(''); }}>Reddet</Button>
                    </>
                  )}
                </div>
                {rejecting === d.id && (
                  <form className="flex w-full flex-wrap items-end gap-2 text-left md:justify-end" onSubmit={e => {
                    e.preventDefault();
                    if (reasonOk) void act(d.id, () => adminHotelDocumentsApi.reject(d.id, reason.trim()), 'Belge reddedildi.');
                  }}>
                    <label className="min-w-[240px] flex-1 space-y-1">
                      <span className="text-xs font-medium text-on-surface-variant">Red sebebi (başvuru sahibi görür)</span>
                      <input className={inputClass} value={reason} maxLength={500} autoFocus onChange={e => setReason(e.target.value)} />
                    </label>
                    <Button type="button" variant="ghost" onClick={() => setRejecting(null)}>Vazgeç</Button>
                    <Button type="submit" variant="danger" disabled={!reasonOk || busy === d.id}>Reddi gönder</Button>
                  </form>
                )}
              </div>
            )}
          />
        </div>
      )}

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
