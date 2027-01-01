'use client';

import { taxNumberHint } from '@/lib/tax-number-hint';
import { DateField } from '@/components/calendar/DateField';

/**
 * Documents management page for CAR_RENTAL partner orgs.
 *
 * Implements section 6 of CAR-RENTAL-CONTRACT.md:
 * GET /api/partner/organizations/{orgId}/documents
 * POST /api/partner/organizations/{orgId}/documents (multipart)
 * GET /api/partner/organizations/{orgId}/documents/{docId}/file (download)
 *
 * Document types limited by legalType and org/vehicle level.
 */
import { FileDrop } from '@/components/FileDrop';
import { useEffect, useRef, useState } from 'react';
import { notifyDocumentsChanged } from '@/lib/documents-changed';
import { usePartner } from '@/lib/partner-context';
import { useToast } from '@/components/Toast';
import { partnerErrorMessage } from '@/lib/partner';
import {
  partnerCarApi,
  CAR_DOC_HINT,
  type Document,
  type DocumentType,
  type Vehicle,
  documentTypeLabel,
  carDocumentNeedsValidUntil,
} from '@/lib/partner-car';
import { Button, DataTable, EmptyState, Field, LoadingRows, PageHeader, Section, StatusChip, inputClass } from '@/components/partner/ui';
import { firstProblem } from '@/lib/form-gate';

function UploadForm({ organizationId, legalType, vehicles, onDone }: {
  organizationId: string;
  legalType: string;
  vehicles: { id: string; name: string; plateNumber: string }[];
  onDone: (saved: boolean) => void;
}) {
  const [type, setType] = useState<DocumentType>('RENTAL_AUTHORIZATION');
  const [documentNumber, setDocumentNumber] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  const isOrgLevel = legalType === 'COMPANY'
    ? type === 'RENTAL_AUTHORIZATION' || type === 'TAX_CERTIFICATE'
    : type === 'IDENTITY_DOCUMENT';
  // Mirrors car-rental DocumentType.validUntilRequired: only the tax certificate has no expiry (F74).
  const needsDate = carDocumentNeedsValidUntil(type);

  const validTypes = legalType === 'COMPANY'
    ? ['RENTAL_AUTHORIZATION', 'TAX_CERTIFICATE', 'VEHICLE_REGISTRATION', 'RENTAL_INSURANCE', 'TRAFFIC_INSURANCE'] as DocumentType[]
    : ['IDENTITY_DOCUMENT', 'VEHICLE_REGISTRATION', 'RENTAL_INSURANCE', 'TRAFFIC_INSURANCE'] as DocumentType[];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file || !documentNumber.trim() || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      await partnerCarApi.uploadDocument(organizationId, {
        file,
        type,
        documentNumber: documentNumber.trim(),
        validUntil: validUntil || null,
        vehicleId: isOrgLevel ? null : (vehicleId || null),
      });
      onDone(true);
    } catch (err) {
      setError(partnerErrorMessage(err, 'Belge yüklenemedi'));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <Section title="Belge yükle">
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Belge tipi" hint={CAR_DOC_HINT[type]}>
          <select className={inputClass} value={type} onChange={e => setType(e.target.value as DocumentType)}>
            {validTypes.map(t => (
              <option key={t} value={t}>{documentTypeLabel(t)}</option>
            ))}
          </select>
        </Field>

        <Field label="Belge no" hint={taxNumberHint(type, documentNumber) ?? undefined} error={!documentNumber.trim() ? 'Gerekli' : undefined}>
          <input className={inputClass} value={documentNumber} onChange={e => setDocumentNumber(e.target.value)}
            maxLength={100} autoFocus />
        </Field>

        <Field label={needsDate ? 'Geçerlilik bitişi (zorunlu)' : 'Geçerlilik bitişi'} hint={needsDate ? undefined : 'İsteğe bağlı'} error={needsDate && !validUntil ? 'Bu belge için geçerlilik tarihi gerekli' : undefined}>
          <DateField kind="expiry" ariaLabel={needsDate ? 'Geçerlilik bitişi (zorunlu)' : 'Geçerlilik bitişi'} value={validUntil} onChange={setValidUntil} />        </Field>

        <Field label="Araç">
          <select className={inputClass} value={vehicleId}
            onChange={e => setVehicleId(e.target.value)} disabled={isOrgLevel}>
            <option value="">{isOrgLevel ? 'Belge işletme seviyesinde' : 'Araç seçin'}</option>
            {!isOrgLevel && vehicles.map(v => (
              <option key={v.id} value={v.id}>{v.name} ({v.plateNumber})</option>
            ))}
          </select>
        </Field>

        <div className="space-y-1">
          <span className="text-xs font-medium text-on-surface-variant">Dosya</span>
          <FileDrop label="Dosya" value={file} onChange={setFile} disabled={saving} error={!file ? 'Dosya gerekli' : null} />
        </div>

        {error && <p role="alert" className="sm:col-span-2 text-sm text-error">{error}</p>}
        <div className="sm:col-span-2 flex flex-wrap justify-end gap-2 border-t border-outline-variant pt-4">
          <Button type="button" variant="ghost" onClick={() => onDone(false)}>Vazgeç</Button>
          <Button type="submit" icon="upload_file" disabled={saving} blocked={firstProblem([[file, 'Belge dosyasını seçin.'], [documentNumber.trim(), 'Belge numarasını yazın.'], [!needsDate || validUntil, 'Geçerlilik bitiş tarihini girin.']])}>
            {saving ? 'Yükleniyor' : 'Yükle'}
          </Button>
        </div>
      </form>
    </Section>
  );
}

function formatLocalDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const parts = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!parts) return iso;
  return `${parts[3]}.${parts[2]}.${parts[1]}`;
}

function isExpired(validUntil: string | null): boolean {
  if (!validUntil) return false;
  const [y, m, d] = validUntil.split('-').map(Number);
  const valid = new Date(y, m - 1, d);
  const today = new Date();
  return valid.getFullYear() === today.getFullYear() &&
    valid.getMonth() === today.getMonth() &&
    valid.getDate() === today.getDate()
    ? false
    : valid < today;
}

function DownloadButton({ doc, organizationId }: { doc: Document; organizationId: string }) {
  const toast = useToast();
  const handleDownload = async () => {
    try {
      const blob = await partnerCarApi.downloadDocument(organizationId, doc.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(partnerErrorMessage(err, 'Belge indirilemedi'));
    }
  };

  return <Button variant="secondary" icon="download" onClick={handleDownload}>İndir</Button>;
}

export default function DocumentsPage() {
  const { organizationId, loading: workspaceLoading, membership } = usePartner();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [vehiclesFailed, setVehiclesFailed] = useState(false);

  const reload = () => {
    if (!organizationId) return;
    partnerCarApi.documents(organizationId)
      .then(res => { setDocuments(res.data ?? []); setError(null); })
      .catch(e => { setError(e instanceof Error ? e.message : 'Yüklenemedi'); });
  };

  useEffect(() => {
    let alive = true;
    if (!organizationId) return;
    partnerCarApi.documents(organizationId)
      .then(res => {
        if (alive) {
          setDocuments(res.data ?? []);
          setError(null);
        }
      })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Yüklenemedi'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [organizationId]);

  useEffect(() => {
    if (!organizationId) return;
    partnerCarApi.vehicles(organizationId).then(res => setVehicles(res.data ?? [])).catch(() => setVehiclesFailed(true));
  }, [organizationId]);

  if (workspaceLoading || loading) return <LoadingRows />;
  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={error} />;

  return (
    <div className="space-y-space-lg">
      <PageHeader
        title="Belgeler"
        subtitle="Organizasyon ve araç belgeleri"
        actions={!showForm && (
          <Button icon="upload_file" onClick={() => setShowForm(true)}>Belge yükle</Button>
        )}
      />

      {showForm && vehiclesFailed && <p className="text-xs text-on-surface-variant" data-testid="side-data-note">Araç listesi yüklenemedi, araca bağlı belge seçeneği görünmeyebilir.</p>}
      {showForm && (
        <UploadForm
          organizationId={organizationId!}
          legalType={membership?.organizationLegalType ?? 'COMPANY'}
          vehicles={vehicles.map(v => ({ id: v.id, name: v.brand + ' ' + v.model, plateNumber: v.plateNumber }))}
          onDone={saved => { setShowForm(false); if (saved) { reload(); notifyDocumentsChanged(); } }}
        />
      )}

      {documents.length === 0 ? (
        !showForm && (
          <EmptyState icon="description" title="Henüz belge yok"
            description="Belge yükleyerek başlayın."
            action={<Button icon="upload_file" onClick={() => setShowForm(true)}>Belge yükle</Button>} />
        )
      ) : (
        <DataTable<Document>
          caption="Belgeler"
          rows={documents}
          rowKey={d => d.id}
          columns={[
            {
              key: 'doc', header: 'Belge', primary: true,
              cell: doc => {
                const vehicle = vehicles.find(v => v.id === doc.vehicleId);
                return (
                  <span className="block min-w-0 text-sm text-on-surface">
                    {documentTypeLabel(doc.type)}
                    {vehicle && <span className="text-on-surface-variant"> ({vehicle.brand} {vehicle.model})</span>}
                    <span className="num block text-xs font-normal text-on-surface-variant">{doc.documentNumber}</span>
                  </span>
                );
              },
            },
            { key: 'valid', header: 'Geçerlilik', cell: doc => doc.validUntil ? <span className="num text-sm">{formatLocalDate(doc.validUntil)}</span> : '-' },
            {
              key: 'status', header: 'Durum',
              cell: doc => {
                const expired = isExpired(doc.validUntil);
                return (
                  <span className="inline-flex flex-col items-end gap-1 md:items-start">
                    <StatusChip tone={expired ? 'error' : doc.status === 'APPROVED' ? 'success' : doc.status === 'REJECTED' ? 'error' : 'neutral'}>
                      {expired ? 'Süresi doldu' :
                        doc.status === 'APPROVED' ? 'Onaylandı' :
                        doc.status === 'REJECTED' ? 'Reddedildi' : 'Onay bekliyor'}
                    </StatusChip>
                    {doc.status === 'REJECTED' && doc.rejectReason && (
                      <span className="text-xs text-error">Red nedeni: {doc.rejectReason}</span>
                    )}
                  </span>
                );
              },
            },
          ]}
          actions={doc => <DownloadButton doc={doc} organizationId={organizationId!} />}
        />
      )}
    </div>
  );
}
