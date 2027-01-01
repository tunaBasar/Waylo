'use client';

/**
 * Carrier trip manifest (BUS-COMPLIANCE-CONTRACT.md section 7, for U-ETDS): the only screen with full identity
 * numbers. Personal data: kept in component state, the CSV is generated in memory and never stored.
 */
import { maskNumber } from '@/lib/tour-manifest';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { usePartner } from '@/lib/partner-context';
import { PartnerSpecialRequestNote } from '@/components/partner/PartnerSpecialRequest';
import { isOrgStaff } from '@/lib/business-staff';
import {
  partnerBusApi, busErrorMessage, BOOKING_STATUS_LABEL, GENDER_LABEL, formatMoney, formatTripTime, type TripManifest,
} from '@/lib/bus';
import { IDENTITY_TYPE_LABEL, manifestCsv } from '@/lib/identity';
import { guardianLine, manifestAgeText } from '@/lib/bus-guardian';
import { COMPANY_SALE_LABEL } from '@/lib/bus-seat-plan';
import { Button, DataTable, EmptyState, LoadingRows, PageHeader, StatusChip } from '@/components/partner/ui';

type ManifestRow = TripManifest['rows'][number];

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
  const { organizationId, membership, loading: workspaceLoading } = usePartner();
  const [manifest, setManifest] = useState<TripManifest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [shown, setShown] = useState<Set<string>>(new Set());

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
  const sold = manifest.rows.filter(r => r.status === 'CONFIRMED' && !r.companySale).length;
  const companySold = manifest.rows.filter(r => r.companySale).length;
  const closed = manifest.closedSeats ?? [];

  return (
    <div className="space-y-space-lg">
      <PageHeader title={`Yolcu listesi: ${manifest.code}`} back={isOrgStaff(membership) ? { href: '/partner/bus/boarding', label: 'Binişe dön' } : { href: '/partner/bus/trips', label: 'Seferlere dön' }}
        subtitle={`${formatTripTime(manifest.departureAt)} · ${sold} Waylo bileti${companySold > 0 ? `, ${companySold} firma satışı` : ''}${closed.length > 0 ? `, ${closed.length} kapatılmış koltuk (yolcu değil)` : ''}. U-ETDS bildirimi için kullanın.`}
        actions={manifest.rows.length > 0 && (
          <span className="flex flex-wrap gap-2 print:hidden">
            <Button icon="print" variant="secondary" onClick={() => window.print()}>Yazdır</Button>
            <Button icon="download" onClick={() => download(manifest)}>CSV indir</Button>
          </span>
        )} />
      {closed.length > 0 && (
        <p className="text-sm text-on-surface" data-testid="manifest-closed-seats">
          Kapatılmış {closed.length === 1 ? 'koltuk' : 'koltuklar'} (yolcu değil, listede yok): <span className="num">{closed.join(', ')}</span>
        </p>
      )}
      {manifest.rows.length === 0 ? (
        <EmptyState icon="group" title="Henüz yolcu yok" description="Ödemesi tamamlanan biletler burada görünür." />
      ) : (
        <>
        {manifest.rows.some(r => r.identityNumber?.includes('*')) && (
          <p className="text-sm text-on-surface-variant print:hidden" data-testid="staff-identity-note">Kimlik numaralarının yalnız son 4 hanesi görünür. Tam listeyi işletme sahibi yazdırabilir.</p>
        )}
        <div className="md:overflow-x-auto md:[&_thead]:static print:overflow-visible print:text-[10px]">
          <DataTable<ManifestRow>
            caption={`Yolcu listesi: ${manifest.code}`}
            rows={manifest.rows}
            rowKey={r => r.ticketId}
            columns={[
              {
                key: 'passenger', header: 'Yolcu', primary: true,
                cell: r => (
                  <span>
                    <span className="num">Koltuk {r.seatNo}</span>: {r.passengerName ?? (r.companySale ? COMPANY_SALE_LABEL : '')}
                    {r.disabled && <span className="block text-xs text-primary">Engelli yolcu</span>}
                    {r.bookingId && <PartnerSpecialRequestNote refId={r.bookingId} plain accessHref="/partner/bus/buses#erisim" />}
                  </span>
                ),
              },
              { key: 'gender', header: 'Cinsiyet', cell: r => (r.gender ? GENDER_LABEL[r.gender] : '') },
              {
                key: 'age', header: 'Yaş / Veli',
                cell: r => (
                  <span className="text-xs">
                    <span className="num">{manifestAgeText(r.age)}</span>
                    {r.guardianName && <span className="block">{guardianLine(r.guardianName)}{r.guardianPhone ? `, ${r.guardianPhone}` : ''}</span>}
                  </span>
                ),
              },
              {
                key: 'identity', header: 'Kimlik',
                // feedback s3 (29): masked on the conductor's phone, "Göster" opens one row; print and CSV stay full
                cell: r => r.identityNumber
                  ? <span className="inline-flex flex-wrap items-center gap-2">
                      {IDENTITY_TYPE_LABEL[r.identityType ?? 'TCKN']}:
                      <span className="num print:hidden">{shown.has(r.ticketId) ? r.identityNumber : maskNumber(r.identityNumber)}</span>
                      <span className="num hidden print:inline">{r.identityNumber}</span>
                      {/* z1: staff get the number already masked by the server, nothing to open */}
                      {!r.identityNumber.includes('*') && <Button type="button" variant="ghost" className="min-h-11 print:hidden" aria-pressed={shown.has(r.ticketId)}
                        onClick={() => setShown(x => { const n = new Set(x); if (n.has(r.ticketId)) n.delete(r.ticketId); else n.add(r.ticketId); return n; })}>
                        {shown.has(r.ticketId) ? 'Gizle' : 'Göster'}
                      </Button>}
                    </span>
                  : <span className="text-on-surface-variant">Yok</span>,
              },
              { key: 'nat', header: 'Uyruk', cell: r => r.nationality ?? '' },
              { key: 'contact', header: 'İletişim', cell: r => <span className="text-xs">{r.contactPhone ?? ''}{r.contactEmail && <span className="block">{r.contactEmail}</span>}</span> },
              { key: 'stops', header: 'Biniş - İniş', cell: r => <span className="text-xs">{r.boardingStop ?? '?'} - {r.alightingStop ?? '?'}</span> },
              { key: 'booked', header: 'Bilet zamanı', cell: r => <span className="num text-xs">{r.bookedAt ? new Date(r.bookedAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' }) : ''}</span> },
              { key: 'price', header: 'Ücret', numeric: true, cell: r => <span className="num">{r.price == null ? '' : formatMoney(r.price)}</span> },
              { key: 'status', header: 'Durum', cell: r => (r.companySale ? <StatusChip tone="info">{COMPANY_SALE_LABEL}</StatusChip> : <StatusChip tone={r.status === 'CONFIRMED' ? 'success' : 'neutral'}>{BOOKING_STATUS_LABEL[r.status]}</StatusChip>) },
            ]}
          />
        </div>
        </>
      )}
    </div>
  );
}

export default function BusManifestPage() {
  return <Suspense fallback={<LoadingRows />}><ManifestContent /></Suspense>;
}
