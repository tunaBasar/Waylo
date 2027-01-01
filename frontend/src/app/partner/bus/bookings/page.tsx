'use client';

/** Paid and cancelled tickets of a BUS partner org; identities masked (section 3.3), full list on the trip manifest. */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePartner } from '@/lib/partner-context';
import {
  partnerBusApi, BOOKING_STATUS_LABEL, GENDER_LABEL, formatMoney, formatTripTime,
  type BusBooking, type Trip,
} from '@/lib/bus';
import { IDENTITY_TYPE_LABEL, type IdentityType } from '@/lib/identity';
import { DataTable, EmptyState, LoadingRows, PageHeader, StatusChip, focusRing } from '@/components/partner/ui';
import { cn } from '@/lib/utils';

export default function BusBookingsPage() {
  const { organizationId, loading: workspaceLoading } = usePartner();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bookings, setBookings] = useState<BusBooking[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);

  useEffect(() => {
    let alive = true;
    if (!organizationId) return;
    // only the trips of the listed bookings, at most 100 per request (the trip list is paged on the server)
    partnerBusApi.bookings(organizationId)
      .then(async b => {
        const list = b.data ?? [];
        const ids = [...new Set(list.map(x => x.tripId))];
        const chunks: string[][] = [];
        for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
        const found = await Promise.all(chunks.map(c => partnerBusApi.tripsByIds(organizationId, c).then(r => r.data?.items ?? [])));
        return [list, found.flat()] as const;
      })
      .then(([b, t]) => { if (alive) { setBookings(b); setTrips(t); setError(null); } })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Yüklenemedi'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [organizationId]);

  if (workspaceLoading || loading) return <LoadingRows />;
  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={error} />;

  return (
    <div className="space-y-space-lg">
      <PageHeader title="Biletler" subtitle="Satılan biletler ve yolcu listesi. Binişte QR Okut ekranını kullanın." />
      {bookings.length === 0 ? (
        <EmptyState icon="confirmation_number" title="Henüz bilet yok" description="Ödemesi tamamlanan biletler burada görünür." />
      ) : (
        <DataTable<BusBooking>
          caption="Satılan biletler"
          rows={bookings}
          rowKey={b => b.id}
          columns={[
            {
              key: 'route', header: 'Sefer', primary: true,
              cell: b => {
                const trip = trips.find(t => t.id === b.tripId);
                const from = trip?.stops.find(s => s.seq === b.fromSeq);
                const to = trip?.stops.find(s => s.seq === b.toSeq);
                return (
                  <p className="font-semibold text-on-surface">
                    {trip ? `${trip.code}: ` : ''}{from?.city ?? '?'} - {to?.city ?? '?'}
                    <span className="block text-sm font-normal text-on-surface-variant num">{formatTripTime(b.boardingAt)}</span>
                  </p>
                );
              },
            },
            {
              key: 'passengers', header: 'Yolcular',
              cell: b => (
                <ul className="space-y-1 text-sm text-on-surface-variant">
                  {b.tickets.map(t => (
                    <li key={t.id}>
                      Koltuk {t.seatNo}: {t.passengerName} ({GENDER_LABEL[t.gender]}){t.disabled ? ', engelli yolcu' : ''}
                      {t.identityNumber && (
                        <span className="block text-xs">
                          {IDENTITY_TYPE_LABEL[(t.identityType ?? 'TCKN') as IdentityType]}: {t.identityNumber}
                          {t.nationality ? ` (${t.nationality})` : ''}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              ),
            },
            { key: 'amount', header: 'Tutar', numeric: true, cell: b => <span className="num-strong">{formatMoney(b.totalAmount, b.currency)}</span> },
            { key: 'status', header: 'Durum', cell: b => <StatusChip tone={b.status === 'CONFIRMED' ? 'success' : 'neutral'}>{BOOKING_STATUS_LABEL[b.status]}</StatusChip> },
          ]}
          actions={b => (
            <Link href={`/partner/bus/manifest?trip=${encodeURIComponent(b.tripId)}`}
              className={cn('inline-flex min-h-11 items-center rounded-full border border-outline-variant px-4 text-sm font-semibold text-primary transition-colors hover:bg-surface-container-low active:bg-surface-container', focusRing)}>
              Yolcu listesi
            </Link>
          )}
        />
      )}
    </div>
  );
}
