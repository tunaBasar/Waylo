'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '@/components/Toast';
import { Button, Card, EmptyState, LoadingRows, PageHeader, StatusPill, inputClass } from '@/components/partner/ui';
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

      <div className="flex gap-2" role="tablist" aria-label="Belge durumu">
        {TABS.map(t => (
          <button key={t} role="tab" aria-selected={status === t} onClick={() => setStatus(t)}
            className={`min-h-11 rounded-lg px-4 text-sm font-semibold ${status === t ? 'bg-primary text-on-primary' : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'}`}>
            {TAB_LABEL[t]}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}

      {loading ? <LoadingRows /> : docs.length === 0 ? (
        <EmptyState icon="description" title={EMPTY_TEXT[status]} />
      ) : (
        <div className="space-y-3" data-testid="hotel-document-list">
          {docs.map(d => (
            <Card key={d.id} className="space-y-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-base font-semibold text-on-surface">{HOTEL_DOC_LABEL[d.type]}</p>
                  <p className="font-mono text-sm tabular-nums text-on-surface">Belge no: {d.documentNumber}</p>
                </div>
                <StatusPill tone={DOCUMENT_STATUS_TONE[d.status]}>{DOCUMENT_STATUS_LABEL[d.status]}</StatusPill>
              </div>
              <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                <div><dt className="inline text-on-surface-variant">İşletme: </dt><dd className="inline text-on-surface">{d.organizationName ?? '-'}</dd></div>
                {d.type === 'TOURISM_CERTIFICATE' && (
                  <div><dt className="inline text-on-surface-variant">Tesis: </dt>
                    <dd className="inline text-on-surface">{d.hotelName ?? '-'}{d.hotelCity ? `, ${d.hotelCity}` : ''}</dd></div>
                )}
                <div><dt className="inline text-on-surface-variant">Yüklendi: </dt><dd className="inline font-mono tabular-nums text-on-surface">{formatDocDate(d.createdAt)}</dd></div>
                {d.validUntil && <div><dt className="inline text-on-surface-variant">Geçerlilik bitişi: </dt><dd className="inline font-mono tabular-nums text-on-surface">{formatDocDate(d.validUntil)}</dd></div>}
                <div><dt className="inline text-on-surface-variant">Dosya: </dt><dd className="inline text-on-surface">{d.fileName} ({formatFileSize(d.sizeBytes)})</dd></div>
              </dl>
              {d.status === 'REJECTED' && d.rejectReason && <p className="text-sm text-error">Red sebebi: {d.rejectReason}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="ghost" icon="open_in_new" disabled={busy === d.id} onClick={() => void openFile(d.id)}>Belgeyi aç</Button>
                {d.status === 'PENDING' && rejecting !== d.id && (
                  <>
                    <Button icon="check" disabled={busy === d.id}
                      onClick={() => void act(d.id, () => adminHotelDocumentsApi.approve(d.id), 'Belge onaylandı.')}>Onayla</Button>
                    <Button variant="danger" icon="close" disabled={busy === d.id} onClick={() => { setRejecting(d.id); setReason(''); }}>Reddet</Button>
                  </>
                )}
              </div>
              {rejecting === d.id && (
                <form className="flex flex-wrap items-end gap-2" onSubmit={e => {
                  e.preventDefault();
                  if (reasonOk) void act(d.id, () => adminHotelDocumentsApi.reject(d.id, reason.trim()), 'Belge reddedildi.');
                }}>
                  <label className="min-w-[240px] flex-1 space-y-1">
                    <span className="text-xs font-medium text-on-surface-variant">Red sebebi (başvuru sahibi görür)</span>
                    <input className={inputClass} value={reason} maxLength={500} autoFocus onChange={e => setReason(e.target.value)} />
                  </label>
                  <Button type="submit" variant="danger" disabled={!reasonOk || busy === d.id}>Reddi gönder</Button>
                  <Button type="button" variant="ghost" onClick={() => setRejecting(null)}>Vazgeç</Button>
                </form>
              )}
            </Card>
          ))}
        </div>
      )}

      <section className="space-y-3" data-testid="hotels-without-certificate">
        <h2 className="text-lg font-semibold text-on-surface">
          Belgesi onaylanmamış yayındaki oteller{!noCertLoading && !noCertError ? ` (${noCert.length})` : ''}
        </h2>
        {noCertError && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{noCertError}</p>}
        {noCertLoading ? <LoadingRows /> : !noCertError && (noCert.length === 0 ? (
          <EmptyState icon="verified" title="Belgesi eksik yayında otel yok." />
        ) : (
          <ul className="space-y-2">
            {noCert.map(h => (
              <li key={h.hotelId}>
                <Card className="p-3 text-sm">
                  <span className="font-semibold text-on-surface">{h.name}</span>
                  <span className="text-on-surface-variant">{h.city ? `, ${h.city}` : ''} · İşletme: {h.organizationName ?? '-'}</span>
                  {h.state === 'EXPIRED' && (
                    <span className="ml-2 font-semibold text-error" data-testid={`cert-expired-${h.hotelId}`}>Belgenin süresi doldu</span>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        ))}
      </section>
    </div>
  );
}
