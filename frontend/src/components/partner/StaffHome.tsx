'use client';

/** BUSINESS-STAFF-CONTRACT (D128) 3: the start page of a "Çalışan": today's work of his kind of business, nothing else. */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, EmptyState, LoadingRows, PageHeader } from '@/components/partner/ui';
import { usePartner } from '@/lib/partner-context';
import { partnerCarApi, formatLocalDateTime, type Rental } from '@/lib/partner-car';
import { partnerBusApi, tripStopsText, type Trip } from '@/lib/bus';
import { partnerTourApi, type ManagedTour } from '@/lib/tours';
import { openTodaysRentals, todaysTrips } from '@/lib/business-staff';
import { StaffTourHome } from './StaffTourHome';

type Loaded = { org: string; rentals?: { toPickUp: Rental[]; out: Rental[] }; trips?: Trip[]; tours?: ManagedTour[]; error?: string };

const todayIstanbul = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const link = 'font-semibold text-primary underline';

export function StaffHome() {
  const { organizationId, isCarRentalOrg, isBusOrg, isTourOrg } = usePartner();
  const [data, setData] = useState<Loaded | null>(null);

  useEffect(() => {
    if (!organizationId) return;
    let alive = true;
    const org = organizationId;
    const done = (d: Omit<Loaded, 'org'>) => { if (alive) setData({ org, ...d }); };
    const fail = () => done({ error: 'Bugünün işleri yüklenemedi. Sayfayı yenileyin.' });
    if (isCarRentalOrg) {
      // the tabs of Kiralamalar: open work only (s2-3)
      const q = (phase: string) => partnerCarApi.rentalPage(org, `phase=${phase}&day=${todayIstanbul()}&size=100`).then(r => r.data?.items ?? []);
      Promise.all([q('TO_PICK_UP'), q('ON_RENT'), q('RETURN_PENDING')])
        .then(([toPickUp, onRent, pending]) => done({ rentals: { toPickUp, out: [...onRent, ...pending] } }), fail);
    }
    else if (isBusOrg) {
      const d = todayIstanbul();
      partnerBusApi.tripPage(org, `from=${d}&to=${d}&size=100`).then(r => done({ trips: r.data?.items ?? [] }), fail);
    }
    else if (isTourOrg) partnerTourApi.list(org).then(r => done({ tours: r.data ?? [] }), fail);
    return () => { alive = false; };
  }, [organizationId, isCarRentalOrg, isBusOrg, isTourOrg]);

  const today = todayIstanbul();
  const d = data?.org === organizationId ? data : null;
  return (
    <section className="space-y-space-sm" data-testid="staff-home">
      <PageHeader title="Bugünün işleri" subtitle="Çalışan olarak görebildiğiniz işler. Fiyat, belge ve kazanç işlemlerini işletme sahibi yapar." />
      {!d ? <LoadingRows /> : d.error ? <EmptyState icon="error" title="Yüklenemedi" description={d.error} /> : (
        <Card className="p-4 text-sm space-y-3">
          {d.rentals && (() => {
            const t = openTodaysRentals(d.rentals.toPickUp, d.rentals.out, today);
            return <>
              <h2 className="font-semibold text-on-surface">Bugün teslim edilecekler ({t.pickups.length})</h2>
              {t.pickups.length === 0 ? <p className="text-on-surface-variant">Bugün teslim yok.</p> : (
                <ul className="space-y-1">{t.pickups.map(r => <li key={r.id}><span className="num">{formatLocalDateTime(r.pickupAt)}</span>: {r.driverLicence?.fullName ?? 'Sürücü'}</li>)}</ul>)}
              <h2 className="font-semibold text-on-surface">Bugün dönecekler ({t.returns.length})</h2>
              {t.returns.length === 0 ? <p className="text-on-surface-variant">Bugün dönüş yok.</p> : (
                <ul className="space-y-1">{t.returns.map(r => <li key={r.id}><span className="num">{formatLocalDateTime(r.returnAt)}</span>: {r.driverLicence?.fullName ?? 'Sürücü'}</li>)}</ul>)}
              <Link className={link} href="/partner/car/rentals">Kiralamalara git</Link>
            </>;
          })()}
          {d.trips && (() => {
            const t = todaysTrips(d.trips, today);
            return <>
              <h2 className="font-semibold text-on-surface">Bugünün seferleri ({t.length})</h2>
              {t.length === 0 ? <p className="text-on-surface-variant">Bugün sefer yok.</p> : (
                <ul className="space-y-2">{t.map(x => (
                  <li key={x.id}>{x.code}: {tripStopsText(x.stops)}{' '}
                    <Link className={link} href={`/partner/bus/boarding?trip=${encodeURIComponent(x.id)}`}>Biniş</Link>{' · '}
                    <Link className={link} href={`/partner/bus/manifest?trip=${encodeURIComponent(x.id)}`}>Yolcu listesi</Link></li>))}</ul>)}
            </>;
          })()}
          {d.tours && <StaffTourHome org={d.org} tours={d.tours} today={today} />}
          <p className="text-on-surface-variant">Müşteri geldiğinde <Link className={link} href="/partner/redeem">QR Okut</Link> sayfasından kodunu okutun.</p>
        </Card>
      )}
    </section>
  );
}
