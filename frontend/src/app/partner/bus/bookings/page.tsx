'use client';

/** Paid and cancelled tickets of a BUS partner org, with the passenger list per booking. */
import { useEffect, useState } from 'react';
import { usePartner } from '@/lib/partner-context';
import {
  partnerBusApi, BOOKING_STATUS_LABEL, GENDER_LABEL, formatMoney, formatTripTime,
  type BusBooking, type Trip,
} from '@/lib/bus';
import { IDENTITY_TYPE_LABEL, manifestCsv, type IdentityType } from '@/lib/identity';
import { Card, EmptyState, LoadingRows, PageHeader, StatusPill } from '@/components/partner/ui';

/** Downloads the U-ETDS CSV of one trip (confirmed tickets only). Personal data: generated in memory, not stored. */
function downloadManifest(trip: Trip | undefined, tripId: string, bookings: BusBooking[]) {
  const rows = bookings.filter(b => b.tripId === tripId && b.status === 'CONFIRMED').flatMap(b => b.tickets)
    .filter(t => t.status === 'CONFIRMED')
    .map(t => ({
      seatNo: t.seatNo, passengerName: t.passengerName, identityType: t.identityType ?? null,
      identityNumber: t.identityNumber ?? null, nationality: t.nationality ?? null, gender: t.gender, price: t.price,
    }));
  const url = URL.createObjectURL(new Blob([manifestCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `uetds-${(trip?.code ?? tripId).replace(/[^A-Za-z0-9_-]/g, '')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function BusBookingsPage() {
  const { organizationId, loading: workspaceLoading } = usePartner();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bookings, setBookings] = useState<BusBooking[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);

  useEffect(() => {
    let alive = true;
    if (!organizationId) return;
    Promise.all([partnerBusApi.bookings(organizationId), partnerBusApi.trips(organizationId)])
      .then(([b, t]) => { if (alive) { setBookings(b.data ?? []); setTrips(t.data ?? []); setError(null); } })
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
        <div className="space-y-3">
          {bookings.map(b => {
            const trip = trips.find(t => t.id === b.tripId);
            const from = trip?.stops.find(s => s.seq === b.fromSeq);
            const to = trip?.stops.find(s => s.seq === b.toSeq);
            return (
              <Card key={b.id} className="p-4 space-y-2">
                <div className="flex flex-wrap items-center gap-3">
                  <p className="font-semibold text-on-surface flex-1 min-w-0">
                    {trip ? `${trip.code}: ` : ''}{from?.city ?? '?'} - {to?.city ?? '?'}
                    <span className="text-on-surface-variant font-normal"> {formatTripTime(b.boardingAt)}</span>
                  </p>
                  <span className="num text-sm text-on-surface">{formatMoney(b.totalAmount, b.currency)}</span>
                  <StatusPill tone={b.status === 'CONFIRMED' ? 'success' : 'neutral'}>{BOOKING_STATUS_LABEL[b.status]}</StatusPill>
                  {b.status === 'CONFIRMED' && (
                    <button type="button" onClick={() => downloadManifest(trip, b.tripId, bookings)}
                      aria-label="Seferin U-ETDS CSV dosyasını indir"
                      className="rounded-lg border border-outline-variant px-3 py-1 text-xs font-medium text-primary">U-ETDS CSV</button>
                  )}
                </div>
                <ul className="text-sm text-on-surface-variant grid gap-1 sm:grid-cols-2">
                  {b.tickets.map(t => (
                    <li key={t.id}>
                      Koltuk {t.seatNo}: {t.passengerName} ({GENDER_LABEL[t.gender]})
                      {t.identityNumber && (
                        <span className="block text-xs">
                          {IDENTITY_TYPE_LABEL[(t.identityType ?? 'TCKN') as IdentityType]}: {t.identityNumber}
                          {t.nationality ? ` (${t.nationality})` : ''}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}