'use client';

import { useEffect, useState } from 'react';
import { Button, DataTable, EmptyState, LoadingRows, PageHeader, StatCard, StatusChip, Toolbar, inputClass, type Tone } from '@/components/panel';
import { FilterChips } from '@/components/admin/FilterChips';
import { useAuth } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { useSingleFlight } from '@/lib/use-single-flight';
import { getAdminCarDocuments, approveCarDocument, rejectCarDocument, getAdminCarDocumentFile } from '@/lib/car';
import { documentQueueEmptyText, formatLocalDate } from '@/lib/partner-car';

type DocFilter = 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED';

type AdminCarDocument = {
  id: string;
  organizationId: string;
  organizationName?: string | null;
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

function AdminOnly() {
  return (
    <div className="text-center py-12">
      <span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl mb-3 block">lock</span>
      <p className="text-on-surface-variant text-sm">Bu sayfa yalnızca yöneticiler içindir</p>
    </div>
  );
}

export default function CarDocumentsPage() {
  const { user } = useAuth();
  const flight = useSingleFlight();
  const isAdmin = user?.role === 'ADMIN';
  const [documents, setDocuments] = useState<AdminCarDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<DocFilter>('PENDING');
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    getAdminCarDocuments()
      .then(res => setDocuments(res.data))
      .catch(() => setError('Belgeler yüklenemedi.'))
      .finally(() => setLoading(false));
  }, [isAdmin]);

  async function handleReject(id: string) {
    const reason = rejectReason[id] || '';
    await flight(`car-doc-reject:${id}`, async () => {
      setRejecting(id);
      setError('');
      try {
        await rejectCarDocument(id, { reason });
        setDocuments(docs => docs.map(d => d.id === id ? { ...d, status: 'REJECTED' as const } : d));
      } catch (cause) {
        const apiError = cause as ApiError;
        setError(apiError.message || 'Belge reddedilemedi.');
      } finally {
        setRejecting(null);
      }
    });
  }

  async function handleApprove(id: string) {
    await flight(`car-doc-approve:${id}`, async () => {
      setRejecting(id);
      setError('');
      try {
        await approveCarDocument(id);
        setDocuments(docs => docs.map(d => d.id === id ? { ...d, status: 'APPROVED' as const } : d));
      } catch (cause) {
        const apiError = cause as ApiError;
        setError(apiError.message || 'Belge onaylanamadı.');
      } finally {
        setRejecting(null);
      }
    });
  }

  async function handleDownload(id: string) {
    setDownloading(id);
    setError('');
    try {
      const blob = await getAdminCarDocumentFile(id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `car-doc-${id}-${documents.find(d => d.id === id)?.fileName || 'document'}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      setError('Belge indirilemedi.');
    } finally {
      setDownloading(null);
    }
  }

  if (!isAdmin) return <AdminOnly />;

  const filtered = documents.filter(d => filter === 'ALL' || d.status === filter);
  const pendingCount = documents.filter(d => d.status === 'PENDING').length;

  return (
    <div className="space-y-space-md">
      <PageHeader title="Araç Belge Yönetimi" actions={<span className="bg-tertiary-container text-on-tertiary-container text-xs font-semibold px-2.5 py-0.5 rounded-full tabular-nums">{documents.length}</span>} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Tümü" icon="description" value={documents.length} />
        <StatCard label="Beklemede" icon="schedule" value={pendingCount} />
        <StatCard label="Onaylı" icon="check_circle" value={documents.filter(d => d.status === 'APPROVED').length} />
        <StatCard label="Reddedilen" icon="cancel" value={documents.filter(d => d.status === 'REJECTED').length} />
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
                  <span className="block text-xs font-normal text-on-surface-variant">Belge no: {doc.documentNumber || '-'}</span>
                  {doc.status === 'REJECTED' && doc.rejectReason && <span className="block text-xs font-normal text-error">Red nedeni: {doc.rejectReason}</span>}
                </span>
              ),
            },
            {
              key: 'org', header: 'İşletme ve araç',
              cell: doc => (
                <span className="block text-xs">
                  <span className="block">{doc.organizationName || '-'}{doc.legalType ? <span className="text-on-surface-variant"> · {doc.legalType}</span> : null}</span>
                  {doc.vehicleLabel && <span className="block text-on-surface-variant">{doc.vehicleLabel}</span>}
                </span>
              ),
            },
            {
              key: 'dates', header: 'Tarihler',
              cell: doc => (
                <span className="block space-y-0.5 text-xs text-on-surface-variant">
                  <span className="block">Son kullanma: <span className="text-on-surface">{doc.validUntil ? formatLocalDate(doc.validUntil) : '-'}</span></span>
                  {doc.createdAt && <span className="block">Oluşturma: <span className="text-on-surface">{new Date(doc.createdAt).toLocaleString('tr-TR')}</span></span>}
                  {doc.reviewedBy && <span className="block">İnceleme: <span className="text-on-surface">{doc.reviewedBy}</span></span>}
                  {doc.reviewedAt && <span className="block">İnceleme tarihi: <span className="text-on-surface">{new Date(doc.reviewedAt).toLocaleString('tr-TR')}</span></span>}
                </span>
              ),
            },
            {
              key: 'status', header: 'Durum',
              cell: doc => { const sc = statusConfig[doc.status] || statusConfig.PENDING; return <StatusChip tone={sc.tone}>{sc.label}</StatusChip>; },
            },
          ]}
          actions={doc => (
            <div className="flex w-full flex-wrap gap-2 md:w-auto md:justify-end">
              <Button variant="secondary" icon="download" disabled={downloading !== null} onClick={() => handleDownload(doc.id)}>
                {downloading === doc.id ? 'İndiriliyor...' : 'Belgeyi indir'}
              </Button>
              {doc.status === 'PENDING' && (
                <>
                  <Button disabled={rejecting === doc.id} onClick={() => handleApprove(doc.id)}>
                    {rejecting === doc.id ? 'Onaylanıyor...' : 'Onayla'}
                  </Button>
                  <Button variant="danger" disabled={rejecting === doc.id} onClick={() => handleReject(doc.id)}>
                    {rejecting === doc.id ? 'Reddediliyor...' : 'Reddet'}
                  </Button>
                  {rejecting === doc.id && (
                    <input
                      type="text"
                      aria-label="Red nedeni"
                      value={rejectReason[doc.id] || ''}
                      onChange={e => setRejectReason(prev => ({ ...prev, [doc.id]: e.target.value }))}
                      placeholder="Red nedeni (opsiyonel)"
                      className={`${inputClass} min-w-[12rem] flex-1`}
                      autoFocus
                    />
                  )}
                </>
              )}
            </div>
          )}
        />
      )}
    </div>
  );
}
