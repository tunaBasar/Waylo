'use client';

/**
 * z3 01.01.2027 (BUSINESS-STAFF-CONTRACT 3): the guide's start page begins with today's departure and its participants
 * (until the end of the day), then the next departures. Name, age group, phone of the order and room; tours have no
 * special requests (D129: hotel, car and bus only). Full list with search, print and CSV behind "Tam liste".
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { partnerTourApi, departureText, type ManagedTour, type ManifestRow } from '@/lib/tours';
import { nextDepartures } from '@/lib/business-staff';
import { ageGroupText } from '@/lib/participants';
import { callPhone, groupSizes, groupText, personRoomText, roomText } from '@/lib/tour-manifest';

const link = 'font-semibold text-primary underline';
type Row = ManifestRow & { singleRooms?: number | null; phone?: string | null; singleRoom?: boolean | null; group?: number | null };

function TodayDeparture({ org, tour, departure }: { org: string; tour: ManagedTour; departure: ManagedTour['departures'][number] }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    partnerTourApi.travellers(org, tour.id, departure.id)
      .then(r => { if (alive) setRows((r.data ?? []) as Row[]); }, () => { if (alive) { setRows([]); setFailed(true); } });
    return () => { alive = false; };
  }, [org, tour.id, departure.id]);
  const href = `/partner/tour/${tour.id}/departures/${departure.id}`;
  const sizes = groupSizes(rows ?? []);
  // z3: a tour without a night has no room; a minor is reached through the guardian, an adult by own phone or the buyer's
  const room = (r: Row) => tour.nights === 0 ? '' : r.group != null ? personRoomText(r, sizes.get(r.group) ?? 1) : roomText(r.singleRooms);
  return (
    <div className="space-y-2 rounded-xl border border-primary/40 p-3" data-testid="today-departure">
      <h2 className="text-base font-bold text-on-surface">Bugünkü kalkış: {tour.title}, {departureText(departure)}</h2>
      {rows === null ? <p className="text-on-surface-variant">Katılımcılar yükleniyor...</p>
        : failed ? <p className="text-error">Katılımcı listesi yüklenemedi. Sayfayı yenileyin.</p>
        : rows.length === 0 ? <p className="text-on-surface-variant">Bu kalkış için satılmış yer yok.</p> : (
          <>
            <p className="text-on-surface-variant">{rows.length} katılımcı</p>
            <ul className="divide-y divide-outline-variant">
              {rows.map((r, i) => (
                <li key={`${r.holdId}:${i}`} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
                  <span className="font-medium text-on-surface">{r.name} <span className="text-on-surface-variant">· {ageGroupText(r.age)}{r.age != null ? `, ${r.age}` : ''}</span></span>
                  <span className="flex flex-wrap gap-x-3 text-on-surface-variant">
                    {r.group != null && <span>{groupText(r.group, sizes)}</span>}
                    {room(r) && <span>{room(r)}</span>}
                    {r.age < 18 ? (r.guardian && <span>Veli: {r.guardian}</span>) : (() => {
                      const c = callPhone(r);
                      return c.phone && <a className={link} href={`tel:${c.phone.replace(/[^+0-9]/g, '')}`}>{c.own ? c.phone : `${c.phone} (alıcı)`}</a>;
                    })()}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      <Link className={`${link} inline-flex min-h-11 items-center`} href={href}>Tam liste: ara, yazdır, CSV</Link>
    </div>
  );
}

export function StaffTourHome({ org, tours, today }: { org: string; tours: ManagedTour[]; today: string }) {
  const all = nextDepartures(tours, today);
  const todays = all.filter(x => x.departure.date === today);
  const later = all.filter(x => x.departure.date !== today);
  return (
    <>
      {todays.map(({ tour, departure }) => <TodayDeparture key={departure.id} org={org} tour={tour} departure={departure} />)}
      {todays.length === 0 && <p className="text-on-surface-variant">Bugün kalkış yok.</p>}
      <h2 className="font-semibold text-on-surface">Sonraki kalkışlar ({later.length})</h2>
      {later.length === 0 ? <p className="text-on-surface-variant">Yaklaşan kalkış yok.</p> : (
        <ul className="space-y-2">{later.map(({ tour, departure }) => (
          <li key={departure.id}>{tour.title}, {departureText(departure)}{' '}
            <Link className={link} href={`/partner/tour/${tour.id}/departures/${departure.id}`}>Katılımcılar</Link></li>))}</ul>)}
    </>
  );
}
