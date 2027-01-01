'use client';

/** Paid and cancelled tickets of a BUS partner org; identities masked (section 3.3), full list on the trip manifest. */
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  BOOKING_STATUS_FILTERS, TRIP_VIEWS, appendPage, bookingQueryString, countText, readBookingParams, writeBookingParams,
  type BookingListParams,
} from '@/lib/bus-trip-list';
import { DateField } from '@/components/calendar/DateField';
import { usePartner } from '@/lib/partner-context';
import { PartnerSpecialRequestNote } from '@/components/partner/PartnerSpecialRequest';
import {
  partnerBusApi, istanbulNowLocal, BOOKING_STATUS_LABEL, GENDER_LABEL, formatMoney, formatTripTime,
  type BusBooking, type Trip,
} from '@/lib/bus';
import { IDENTITY_TYPE_LABEL, type IdentityType } from '@/lib/identity';
import { Button, DataTable, EmptyState, Field, LoadingRows, PageHeader, StatusChip, focusRing, inputClass } from '@/components/partner/ui';
import { cn } from '@/lib/utils';

export default function BusBookingsPage() {
  return <Suspense fallback={<LoadingRows />}><BookingsContent /></Suspense>;
}

/** The trips of the listed bookings only, at most 100 per request (the trip list is paged on the server). */
async function tripsOf(orgId: string, list: BusBooking[]): Promise<Trip[]> {
  const ids = [...new Set(list.map(x => x.tripId))];
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
  const found = await Promise.all(chunks.map(c => partnerBusApi.tripsByIds(orgId, c).then(r => r.data?.items ?? [])));
  return found.flat();
}

function BookingsContent() {
  const { organizationId, loading: workspaceLoading } = usePartner();
  const router = useRouter();
  const search = useSearchParams();
  const params = readBookingParams(k => search.get(k));
  const paramsKey = writeBookingParams(params);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bookings, setBookings] = useState<BusBooking[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(0);
  const [more, setMore] = useState(false);
  const [query, setQuery] = useState(params.q);
  const today = istanbulNowLocal().slice(0, 10);
  const setParams = (p: BookingListParams) => router.replace(`/partner/bus/bookings${writeBookingParams(p)}`, { scroll: false });

  useEffect(() => {
    let alive = true;
    if (!organizationId) return;
    const p = readBookingParams(k => new URLSearchParams(paramsKey).get(k));
    partnerBusApi.bookingPage(organizationId, bookingQueryString(p, istanbulNowLocal().slice(0, 10), 0))
      .then(async r => {
        const list = r.data?.items ?? [];
        return [list, await tripsOf(organizationId, list), r.data?.total ?? 0] as const;
      })
      .then(([b, t, n]) => { if (alive) { setBookings(b); setTrips(t); setTotal(n); setPageNo(0); setError(null); } })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Yüklenemedi'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [organizationId, paramsKey]);

  async function loadMore() {
    if (!organizationId) return;
    setMore(true);
    try {
      const r = await partnerBusApi.bookingPage(organizationId, bookingQueryString(params, today, pageNo + 1));
      const list = r.data?.items ?? [];
      const t = await tripsOf(organizationId, list);
      setBookings(prev => appendPage(prev, list));
      setTrips(prev => appendPage(prev, t));
      setTotal(r.data?.total ?? total);
      setPageNo(pageNo + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Yüklenemedi');
    } finally {
      setMore(false);
    }
  }

  if (workspaceLoading || loading) return <LoadingRows />;
  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={error} />;
  const count = countText(bookings.length, total, 'bilet');

  return (
    <div className="space-y-space-lg">
      <PageHeader title="Biletler" subtitle="Satılan biletler ve yolcu listesi. Binişte QR Okut ekranını kullanın." />
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Biniş zamanı">
          {TRIP_VIEWS.map(v => (
            <button key={v.key} type="button" aria-pressed={params.view === v.key} onClick={() => setParams({ ...params, view: v.key, date: null })}
              className={cn('min-h-11 rounded-full px-4 text-sm font-semibold active:scale-95', focusRing,
                params.view === v.key ? 'bg-primary text-on-primary' : 'border border-outline-variant text-on-surface')}>{v.label}</button>
          ))}
        </div>
        <Field label="Tarih"><DateField kind="filter" ariaLabel="Biniş tarihi" value={params.date ?? ''}
          onChange={v => setParams(v ? { ...params, view: 'day', date: v } : { ...params, view: 'today', date: null })} /></Field>
        <Field label="Durum">
          <select className={inputClass} aria-label="Durum" value={params.status}
            onChange={e => setParams({ ...params, status: e.target.value as BookingListParams['status'] })}>
            {BOOKING_STATUS_FILTERS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </Field>
        <form className="flex items-end gap-2" onSubmit={e => { e.preventDefault(); setParams({ ...params, q: query }); }}>
          <Field label="Ara"><input type="search" className={inputClass} placeholder="Sipariş kodu, yolcu adı, sefer kodu" value={query}
            onChange={e => setQuery(e.target.value)} aria-label="Sipariş kodu, yolcu adı veya sefer kodu" /></Field>
          <Button type="submit" variant="secondary">Ara</Button>
        </form>
      </div>
      <p className="text-sm text-on-surface-variant" role="status">{count.text}</p>
      {bookings.length === 0 ? (
        <EmptyState icon="confirmation_number" title="Bu filtrede bilet yok" description="Başka bir gün veya Yaklaşan ve Geçmiş biletlere bakın." />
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
                  <li><PartnerSpecialRequestNote refId={b.id} plain accessHref="/partner/bus/buses#erisim" /></li>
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
      {count.more && (
        <Button variant="secondary" className="min-h-12 w-full" disabled={more} onClick={() => void loadMore()}>
          {more ? 'Yükleniyor...' : 'Daha fazla göster'}
        </Button>
      )}
    </div>
  );
}
