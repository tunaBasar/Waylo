'use client';

/**
 * Carrier trip manifest (BUS-COMPLIANCE-CONTRACT.md section 7, for U-ETDS): the only screen with full identity
 * numbers. Personal data: kept in component state, the CSV is generated in memory and never stored.
 */
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { usePartner } from '@/lib/partner-context';
import {
  partnerBusApi, busErrorMessage, BOOKING_STATUS_LABEL, GENDER_LABEL, formatMoney, formatTripTime, type TripManifest,
} from '@/lib/bus';
import { IDENTITY_TYPE_LABEL, manifestCsv } from '@/lib/identity';
import { Button, Card, EmptyState, LoadingRows, PageHeader, StatusPill } from '@/components/partner/ui';

function download(m: TripManifest) {
  const csv = manifestCsv(m.rows);
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `yolcu-listesi-${m.code.replace(/[^A-Za-z0-9_-]/g, '')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function ManifestContent() {
  const tripId = useSearchParams().get('trip') ?? '';
  const { organizationId, loading: workspaceLoading } = usePartner();
  const [manifest, setManifest] = useState<TripManifest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    if (!organizationId || !tripId) return;
    partnerBusApi.manifest(organizationId, tripId)
      .then(r => { if (alive) { setManifest(r.data); setError(null); } })
      .catch(e => { if (alive) setError(busErrorMessage(e, 'Yolcu listesi yüklenemedi')); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [organizationId, tripId]);

  if (!tripId) return <EmptyState icon="error" title="Sefer seçilmedi" description="Seferler sayfasından bir sefer seçin." />;
  if (workspaceLoading || loading) return <LoadingRows />;
  if (error || !manifest) return <EmptyState icon="error" title="Yüklenemedi" description={error ?? ''} />;
  const sold = manifest.rows.filter(r => r.status === 'CONFIRMED').length;

  return (
    <div className="space-y-space-lg">
      <PageHeader title={`Yolcu listesi: ${manifest.code}`}
        subtitle={`${formatTripTime(manifest.departureAt)} · ${sold} satılan koltuk. U-ETDS bildirimi için kullanın.`}
        actions={manifest.rows.length > 0 && <Button icon="download" onClick={() => download(manifest)}>CSV indir</Button>} />
      <Link href="/partner/bus/trips" className="text-sm text-primary">Seferlere dön</Link>
      {manifest.rows.length === 0 ? (
        <EmptyState icon="group" title="Henüz yolcu yok" description="Ödemesi tamamlanan biletler burada görünür." />
      ) : (
        <Card className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-on-surface-variant">
              <tr>
                {['Koltuk', 'Yolcu', 'Cinsiyet', 'Kimlik', 'Uyruk', 'İletişim', 'Biniş - İniş', 'Bilet zamanı', 'Ücret', 'Durum'].map(h => (
                  <th key={h} className="px-3 py-2 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {manifest.rows.map(r => (
                <tr key={r.ticketId} className={`border-t border-outline-variant ${r.status === 'CANCELLED' ? 'opacity-60' : ''}`}>
                  <td className="num px-3 py-2">{r.seatNo}</td>
                  <td className="px-3 py-2">
                    {r.passengerName}
                    {r.disabled && <span className="block text-xs text-primary">Engelli yolcu</span>}
                  </td>
                  <td className="px-3 py-2">{GENDER_LABEL[r.gender]}</td>
                  <td className="px-3 py-2">
                    {r.identityNumber
                      ? <>{IDENTITY_TYPE_LABEL[r.identityType ?? 'TCKN']}: <span className="num">{r.identityNumber}</span></>
                      : <span className="text-outline">Yok</span>}
                  </td>
                  <td className="px-3 py-2">{r.nationality ?? ''}</td>
                  <td className="px-3 py-2 text-xs">{r.contactPhone ?? ''}{r.contactEmail && <span className="block">{r.contactEmail}</span>}</td>
                  <td className="px-3 py-2 text-xs">{r.boardingStop ?? '?'} - {r.alightingStop ?? '?'}</td>
                  <td className="px-3 py-2 text-xs">{r.bookedAt ? new Date(r.bookedAt).toLocaleString('tr-TR') : ''}</td>
                  <td className="num px-3 py-2">{formatMoney(r.price)}</td>
                  <td className="px-3 py-2">
                    <StatusPill tone={r.status === 'CONFIRMED' ? 'success' : 'neutral'}>{BOOKING_STATUS_LABEL[r.status]}</StatusPill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

export default function BusManifestPage() {
  return <Suspense fallback={<LoadingRows />}><ManifestContent /></Suspense>;
}
