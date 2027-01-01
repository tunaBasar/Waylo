'use client';

import { taxNumberHint } from '@/lib/tax-number-hint';
import { DateField } from '@/components/calendar/DateField';

/** Company and bus documents of a BUS partner org (upload, review status, download). */
import { FileDrop } from '@/components/FileDrop';
import { useEffect, useRef, useState } from 'react';
import { todayInIstanbul } from '@/lib/istanbul-time';
import { notifyDocumentsChanged } from '@/lib/documents-changed';
import { usePartner } from '@/lib/partner-context';
import {
  busErrorMessage, partnerBusApi, BUS_DOC_LABEL, BUS_DOC_HINT, ORG_BUS_DOC_TYPES, BUS_BUS_DOC_TYPES, formatTripTime,
  AUTHORIZATION_TYPES, UNSCHEDULED_AUTHORIZATION_MESSAGE, isScheduledAuthorization,
  type AuthorizationType, type BusDocType, type BusDocument, type BusUnit,
} from '@/lib/bus';
import { useToast } from '@/components/Toast';
import { Button, DataTable, EmptyState, Field, LoadingRows, PageHeader, Section, StatusChip, inputClass } from '@/components/partner/ui';
import { firstProblem } from '@/lib/form-gate';

const ALL_TYPES: BusDocType[] = [...ORG_BUS_DOC_TYPES, ...BUS_BUS_DOC_TYPES];

function UploadForm({ organizationId, buses, onDone }: {
  organizationId: string; buses: BusUnit[]; onDone: (saved: boolean) => void;
}) {
  const [type, setType] = useState<BusDocType>('TRANSPORT_AUTHORIZATION');
  const [documentNumber, setDocumentNumber] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [busId, setBusId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [authorizationType, setAuthorizationType] = useState<AuthorizationType>('D1');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const busLevel = BUS_BUS_DOC_TYPES.includes(type);
  const needsDate = type !== 'TAX_CERTIFICATE' && type !== 'AGENCY_CONTRACT';
  const isAuthorization = type === 'TRANSPORT_AUTHORIZATION';
  const unscheduled = isAuthorization && !isScheduledAuthorization(authorizationType);
  const ready = !!file && documentNumber.trim() && (!busLevel || busId) && (!needsDate || validUntil) && !unscheduled;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || !file || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      await partnerBusApi.uploadDocument(organizationId, {
        file, type, documentNumber: documentNumber.trim(), validUntil: validUntil || null, busId: busLevel ? busId : null,
        authorizationType: isAuthorization ? authorizationType : null,
      });
      onDone(true);
    } catch (err) {
      setError(busErrorMessage(err, 'Belge yüklenemedi'));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <Section title="Belge yükle">
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Belge tipi" hint={BUS_DOC_HINT[type]}>
          <select className={inputClass} value={type} onChange={e => setType(e.target.value as BusDocType)}>
            {ALL_TYPES.map(t => <option key={t} value={t}>{BUS_DOC_LABEL[t]}</option>)}
          </select>
        </Field>
        {isAuthorization && (
          <Field label="Yetki belgesi türü">
            <select className={inputClass} value={authorizationType}
              onChange={e => setAuthorizationType(e.target.value as AuthorizationType)}>
              {AUTHORIZATION_TYPES.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
            </select>
          </Field>
        )}
        <Field label={isAuthorization ? 'Yetki belgesi no' : 'Belge no'}
          hint={isAuthorization ? 'Biletlerde yetki belgesi numarası olarak yazılır.' : taxNumberHint(type, documentNumber) ?? undefined}>
          <input className={inputClass} value={documentNumber} maxLength={100}
          onChange={e => setDocumentNumber(e.target.value)} /></Field>
        {unscheduled && <p className="sm:col-span-2 text-sm text-error">{UNSCHEDULED_AUTHORIZATION_MESSAGE}</p>}
        <Field label={needsDate ? 'Geçerlilik bitişi (zorunlu)' : 'Geçerlilik bitişi'} hint={needsDate ? undefined : 'İsteğe bağlı'}>
          <DateField kind="expiry" ariaLabel={needsDate ? 'Geçerlilik bitişi (zorunlu)' : 'Geçerlilik bitişi'} value={validUntil} onChange={setValidUntil} />        </Field>
        <Field label="Otobüs">
          <select className={inputClass} value={busId} disabled={!busLevel} onChange={e => setBusId(e.target.value)}>
            <option value="">{busLevel ? 'Otobüs seçin' : 'Firma belgesi'}</option>
            {busLevel && buses.map(b => <option key={b.id} value={b.id}>{b.plateNumber}</option>)}
          </select>
        </Field>
        <div className="space-y-1">
          <span className="text-xs font-medium text-on-surface-variant">Dosya</span>
          <FileDrop label="Dosya" value={file} onChange={setFile} disabled={saving} />
        </div>
        {error && <p role="alert" className="sm:col-span-2 text-sm text-error">{error}</p>}
        <div className="sm:col-span-2 flex flex-wrap justify-end gap-2 border-t border-outline-variant pt-4">
          <Button type="button" variant="ghost" onClick={() => onDone(false)}>Vazgeç</Button>
          <Button type="submit" icon="upload_file" disabled={saving} blocked={firstProblem([[file, 'Belge dosyasını seçin.'], [documentNumber.trim(), 'Belge numarasını yazın.'], [!busLevel || busId, 'Otobüs seçin.'], [!needsDate || validUntil, 'Geçerlilik bitiş tarihini girin.'], [!unscheduled, 'Bu belge şu an yüklenemiyor, sayfadaki açıklamaya bakın.']])}>{saving ? 'Yükleniyor' : 'Yükle'}</Button>
        </div>
      </form>
    </Section>
  );
}

export default function BusDocumentsPage() {
  const { organizationId, loading: workspaceLoading } = usePartner();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [docs, setDocs] = useState<BusDocument[]>([]);
  const [buses, setBuses] = useState<BusUnit[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    if (!organizationId) return;
    Promise.all([partnerBusApi.documents(organizationId), partnerBusApi.buses(organizationId)])
      .then(([d, b]) => { if (alive) { setDocs(d.data ?? []); setBuses(b.data ?? []); setError(null); } })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Yüklenemedi'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [organizationId, version]);

  async function download(d: BusDocument) {
    if (!organizationId) return;
    try {
      const blob = await partnerBusApi.downloadDocument(organizationId, d.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = d.fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(busErrorMessage(e, 'Belge indirilemedi'));
    }
  }

  if (workspaceLoading || loading) return <LoadingRows />;
  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={error} />;
  const today = todayInIstanbul();

  return (
    <div className="space-y-space-lg">
      <PageHeader title="Belgeler" subtitle="Firma ve otobüs belgeleri, platform onayından sonra geçerli olur"
        actions={!showForm && <Button icon="upload_file" onClick={() => setShowForm(true)}>Belge yükle</Button>} />
      {showForm && organizationId && (
        <UploadForm organizationId={organizationId} buses={buses}
          onDone={saved => { setShowForm(false); if (saved) { setVersion(v => v + 1); notifyDocumentsChanged(); } }} />
      )}
      {docs.length === 0 ? (
        !showForm && <EmptyState icon="description" title="Henüz belge yok" description="Belge yükleyerek başlayın." />
      ) : (
        <DataTable<BusDocument>
          caption="Belgeler"
          rows={docs}
          rowKey={d => d.id}
          columns={[
            {
              key: 'doc', header: 'Belge', primary: true,
              cell: d => {
                const bus = buses.find(b => b.id === d.busId);
                return (
                  <span className="block min-w-0 text-sm text-on-surface">
                    {BUS_DOC_LABEL[d.type]}{bus && <span className="text-on-surface-variant"> ({bus.plateNumber})</span>}
                    <span className="num block text-xs font-normal text-on-surface-variant">
                      {d.authorizationType ? `${d.authorizationType} · ` : ''}{d.documentNumber}
                    </span>
                    {d.type === 'TRANSPORT_AUTHORIZATION' && !d.authorizationType && (
                      <span className="block text-xs font-normal text-error">Belge türü (D1/B1) kayıtlı değil, yeniden yükleyin.</span>
                    )}
                    {BUS_DOC_HINT[d.type] && d.type === 'AGENCY_CONTRACT' && (
                      <span className="block text-xs font-normal text-on-surface-variant">{BUS_DOC_HINT[d.type]}</span>
                    )}
                  </span>
                );
              },
            },
            {
              key: 'valid', header: 'Geçerlilik',
              cell: d => d.validUntil ? <span className="num text-sm">{formatTripTime(d.validUntil + 'T00:00').slice(0, 10)}</span> : '-',
            },
            {
              key: 'status', header: 'Durum',
              cell: d => {
                const expired = !!d.validUntil && d.validUntil < today;
                return (
                  <span className="inline-flex flex-col items-end gap-1 md:items-start">
                    <StatusChip tone={expired || d.status === 'REJECTED' ? 'error' : d.status === 'APPROVED' ? 'success' : 'neutral'}>
                      {expired ? 'Süresi doldu' : d.status === 'APPROVED' ? 'Onaylandı' : d.status === 'REJECTED' ? 'Reddedildi' : 'Onay bekliyor'}
                    </StatusChip>
                    {d.status === 'REJECTED' && d.rejectReason && <span className="text-xs text-error">Red nedeni: {d.rejectReason}</span>}
                  </span>
                );
              },
            },
          ]}
          actions={d => <Button variant="secondary" icon="download" onClick={() => download(d)}>İndir</Button>}
        />
      )}
    </div>
  );
}
