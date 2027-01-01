'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { usePartner } from '@/lib/partner-context';
import { RETURN_SAVED_MONEY_TEXT, correctable, returnSavedText, type ReturnDetail } from '@/lib/car-return';
import { formatMoney } from '@/lib/partner-car';
import { carReturnApi } from '@/lib/car-return-api';
import { Button, EmptyState, LoadingRows, PageHeader, Section } from '@/components/partner/ui';
import { ReturnForm } from '@/components/partner/car/ReturnForm';
import { ReturnRecordView } from '@/components/car/ReturnRecordView';
import { PickupPhotosCard, ReturnDisputeNote } from '@/components/car/HandoverPhotos';

/** DECISIONS-3112 1.7: "Dönüşü kaydet" of one rental (record, and correct it within 24 hours). */
export default function RentalReturnPage() {
  const { id } = useParams<{ id: string }>();
  const { organizationId, loading: workspaceLoading } = usePartner();
  const [detail, setDetail] = useState<ReturnDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!organizationId || !id) return;
    let alive = true;
    carReturnApi.detail(organizationId, id)
      .then(r => { if (alive) { setDetail(r.data); setEditing(!r.data.current); } })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Yüklenemedi'); });
    return () => { alive = false; };
  }, [organizationId, id]);

  if (workspaceLoading || (!detail && !error)) return <LoadingRows />;
  if (error || !detail || !organizationId) return <EmptyState icon="error" title="Yüklenemedi" description={error ?? ''} />;

  return (
    <div className="max-w-xl space-y-space-md">
      <PageHeader title="Dönüşü kaydet" subtitle={`Kiralama ${id.slice(0, 8).toUpperCase()}`} />
      <Link href="/partner/car/rentals" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary">Kiralamalara dön</Link>

      <ReturnDisputeNote organizationId={organizationId} orderId={detail.facts.orderId} />
      {detail.facts.pickedUpAt && (
        <div id="teslim-fotograflari" className="scroll-mt-24"><Section title="Teslim fotoğrafları">
          <PickupPhotosCard ids={detail.facts.pickupPhotoIds ?? []} closed={!!detail.current}
            upload={async f => (await carReturnApi.uploadPickupPhoto(organizationId, id, f)).data}
            loadPhoto={p => carReturnApi.photo(organizationId, id, p)} />
        </Section></div>
      )}

      {saved && (
        <p role="status" className="rounded-xl bg-tertiary-container p-3 text-sm text-on-tertiary-container">
          {returnSavedText(detail.current, n => formatMoney(n, detail.facts.currency))}{detail.facts.moneyNotice ? '' : ` ${RETURN_SAVED_MONEY_TEXT}`}
        </p>
      )}

      {editing ? (
        <ReturnForm detail={detail}
          upload={async f => (await carReturnApi.uploadPhoto(organizationId, id, f)).data}
          submit={async b => (await carReturnApi.record(organizationId, id, b)).data}
          onSaved={d => { setDetail(d); setEditing(false); setSaved(true); }} />
      ) : detail.current && (
        <Section title={`Dönüş kaydı${detail.versions.length > 1 ? ` (sürüm ${detail.current.version})` : ''}`}>
          <ReturnRecordView record={detail.current} loadPhoto={p => carReturnApi.photo(organizationId, id, p)} deposit={detail.facts.depositAmount} />
          {correctable(detail) && (
            <div className="mt-3">
              <Button variant="secondary" icon="edit" onClick={() => { setEditing(true); setSaved(false); }}>Kaydı düzelt</Button>
              <p className="mt-1 text-xs text-on-surface-variant">
                Kayıt ilk girişten sonra 24 saat düzeltilebilir. Önceki sürümler saklanır.
              </p>
            </div>
          )}
        </Section>
      )}
    </div>
  );
}
