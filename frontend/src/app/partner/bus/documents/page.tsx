'use client';

import { DateField } from '@/components/calendar/DateField';

/** Company and bus documents of a BUS partner org (upload, review status, download). */
import { FileDrop } from '@/components/FileDrop';
import { useEffect, useRef, useState } from 'react';
import { usePartner } from '@/lib/partner-context';
import {
  busErrorMessage, partnerBusApi, BUS_DOC_LABEL, BUS_DOC_HINT, ORG_BUS_DOC_TYPES, BUS_BUS_DOC_TYPES, formatTripTime,
  AUTHORIZATION_TYPES, UNSCHEDULED_AUTHORIZATION_MESSAGE, isScheduledAuthorization,
  type AuthorizationType, type BusDocType, type BusDocument, type BusUnit,
} from '@/lib/bus';
import { useToast } from '@/components/Toast';
import { Button, Card, EmptyState, Field, LoadingRows, PageHeader, StatusPill, inputClass } from '@/components/partner/ui';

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
    <Card className="p-4">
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
          hint={isAuthorization ? 'Biletlerde yetki belgesi numarası olarak yazılır.' : undefined}>
          <input className={inputClass} value={documentNumber} maxLength={100}
          onChange={e => setDocumentNumber(e.target.value)} /></Field>
        {unscheduled && <p className="sm:col-span-2 text-sm text-error">{UNSCHEDULED_AUTHORIZATION_MESSAGE}</p>}
        <Field label="Geçerlilik bitiş" hint={needsDate ? 'Gerekli' : 'İsteğe bağlı'}>
          <DateField ariaLabel="Geçerlilik bitiş" value={validUntil} onChange={setValidUntil} />
        </Field>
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
        {error && <p className="sm:col-span-2 text-sm text-error">{error}</p>}
        <div className="sm:col-span-2 flex gap-2">
          <Button type="submit" icon="upload_file" disabled={saving || !ready}>{saving ? 'Yükleniyor' : 'Yükle'}</Button>
          <Button type="button" variant="ghost" onClick={() => onDone(false)}>Vazgeç</Button>
        </div>
      </form>
    </Card>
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
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-space-lg">
      <PageHeader title="Belgeler" subtitle="Firma ve otobüs belgeleri, platform onayından sonra geçerli olur"
        actions={!showForm && <Button icon="upload_file" onClick={() => setShowForm(true)}>Belge yükle</Button>} />
      {showForm && organizationId && (
        <UploadForm organizationId={organizationId} buses={buses}
          onDone={saved => { setShowForm(false); if (saved) setVersion(v => v + 1); }} />
      )}
      {docs.length === 0 ? (
        !showForm && <EmptyState icon="description" title="Henüz belge yok" description="Belge yükleyerek başlayın." />
      ) : (
        <div className="space-y-2">
          {docs.map(d => {
            const expired = !!d.validUntil && d.validUntil < today;
            const bus = buses.find(b => b.id === d.busId);
            return (
              <Card key={d.id} className="p-3 flex flex-wrap items-center gap-4">
                <span className="text-sm text-on-surface flex-1 min-w-0 truncate">
                  {BUS_DOC_LABEL[d.type]}{bus && <span className="text-on-surface-variant"> ({bus.plateNumber})</span>}
                  <span className="text-xs text-outline block">
                    {d.authorizationType ? `${d.authorizationType} · ` : ''}{d.documentNumber}
                  </span>
                  {d.type === 'TRANSPORT_AUTHORIZATION' && !d.authorizationType && (
                    <span className="text-xs text-error block">Belge türü (D1/B1) kayıtlı değil, yeniden yükleyin.</span>
                  )}
                  {BUS_DOC_HINT[d.type] && d.type === 'AGENCY_CONTRACT' && (
                    <span className="text-xs text-on-surface-variant block">{BUS_DOC_HINT[d.type]}</span>
                  )}
                </span>
                {d.validUntil && <span className="text-xs text-outline">Geçerlilik: {formatTripTime(d.validUntil + 'T00:00').slice(0, 10)}</span>}
                <StatusPill tone={expired || d.status === 'REJECTED' ? 'error' : d.status === 'APPROVED' ? 'success' : 'neutral'}>
                  {expired ? 'Süresi doldu' : d.status === 'APPROVED' ? 'Onaylandı' : d.status === 'REJECTED' ? 'Reddedildi' : 'Onay bekliyor'}
                </StatusPill>
                {d.status === 'REJECTED' && d.rejectReason && <span className="text-xs text-error">Red nedeni: {d.rejectReason}</span>}
                <Button variant="ghost" icon="download" onClick={() => download(d)}>İndir</Button>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}