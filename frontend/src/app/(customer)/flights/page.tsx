'use client';

import { addDaysIso } from '@/lib/hotel-stay';
import { FormEvent, Suspense, useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ApiError } from '@/lib/api';
import { PlaceTypeahead, SwapPlacesButton } from '@/components/PlaceTypeahead';
import { fetchAirportOptions, resolvePlace } from '@/lib/places';
import type { PlaceOption } from '@/lib/places';
import { RecentSearches, useRecentSearches } from '@/components/RecentSearches';
import type { FlightRecent } from '@/lib/recent-searches';
import { FareStrip } from '@/components/FareStrip';
import { FARE_STRIP_DAYS, stripStart } from '@/lib/flight-fares';
import type { FareDay } from '@/lib/flight-fares';
import { CABIN_LABEL, flightErrorMessage, getFlightCalendar, searchFlightOffers } from '@/lib/flight';
import type { FlightOffer } from '@/lib/flight';

const time = (iso: string) => new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
const money = (v: number, currency: string) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(v);

function FlightsContent() {
  const dateId = useId();
  const params = useSearchParams();
  const router = useRouter();
  const initialFrom = params.get('from') ?? '';
  const initialTo = params.get('to') ?? '';
  const [fromText, setFromText] = useState(initialFrom);
  const [toText, setToText] = useState(initialTo);
  const [fromSel, setFromSel] = useState<PlaceOption | null>(initialFrom ? { key: initialFrom, label: initialFrom, value: initialFrom } : null);
  const [toSel, setToSel] = useState<PlaceOption | null>(initialTo ? { key: initialTo, label: initialTo, value: initialTo } : null);
  const [date, setDate] = useState(params.get('date') ?? '');
  const [offers, setOffers] = useState<FlightOffer[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [fares, setFares] = useState<FareDay[] | null>(null);
  const [faresLoading, setFaresLoading] = useState(false);
  const recent = useRecentSearches('flight');

  async function run(f: string, t: string, d: string) {
    setLoading(true);
    setError('');
    try {
      const res = await searchFlightOffers({ from: f, to: t, date: d });
      setOffers(res.data);
    } catch (cause) {
      setOffers(null);
      setError(flightErrorMessage((cause as ApiError).code, 'Ucus aramasi yapilamadi.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const f = params.get('from'), t = params.get('to'), d = params.get('date');
    if (f && t && d) void Promise.resolve().then(() => run(f, t, d));
  }, [params]);

  useEffect(() => {
    const f = params.get('from'), t = params.get('to'), d = params.get('date');
    const start = d ? stripStart(d, new Date().toLocaleDateString('sv-SE')) : null;
    if (!f || !t || !start) return;
    let alive = true;
    void Promise.resolve().then(() => {
      if (!alive) return;
      setFaresLoading(true);
      return getFlightCalendar({ from: f, to: t, start, days: FARE_STRIP_DAYS })
        .then(res => { if (alive) setFares(res.data); })
        .catch(() => { if (alive) setFares(null); })
        .finally(() => { if (alive) setFaresLoading(false); });
    });
    return () => { alive = false; };
  }, [params]);

  function swap() {
    setFromText(toText); setToText(fromText);
    setFromSel(toSel); setToSel(fromSel);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const [fromPick, toPick] = await Promise.all([resolvePlace(fromText, fromSel, fetchAirportOptions), resolvePlace(toText, toSel, fetchAirportOptions)]);
    const from = fromPick?.value ?? '', to = toPick?.value ?? '';
    if (!from || !to || !date) { setError('Kalkis, varis ve tarih secin.'); return; }
    if (from === to) { setError('Kalkis ve varis ayni olamaz.'); return; }
    recent.save({ from, to, fromLabel: fromPick?.label ?? from, toLabel: toPick?.label ?? to, date });
    router.push(`/flights?${new URLSearchParams({ from, to, date })}`);
  }

  function pickRecent(e: FlightRecent) {
    setFromText(e.fromLabel); setToText(e.toLabel);
    setFromSel({ key: e.from, label: e.fromLabel, value: e.from });
    setToSel({ key: e.to, label: e.toLabel, value: e.to });
    setDate(e.date);
    recent.save(e);
    router.push(`/flights?${new URLSearchParams({ from: e.from, to: e.to, date: e.date })}`);
  }

  return (
    <div className="space-y-space-md">
      <h2 className="text-xl font-semibold text-on-surface tracking-tight">Ucus Ara</h2>
      <form onSubmit={submit} className="grid gap-3 rounded-xl bg-surface-container-lowest p-4 shadow-sm md:grid-cols-[1fr_auto_1fr_1fr_auto]">
        <PlaceTypeahead label="Nereden" text={fromText} onTextChange={setFromText} onSelect={setFromSel} fetchOptions={fetchAirportOptions} placeholder="Havalimani veya sehir" />
        <SwapPlacesButton onClick={swap} />
        <PlaceTypeahead label="Nereye" text={toText} onTextChange={setToText} onSelect={setToSel} fetchOptions={fetchAirportOptions} placeholder="Havalimani veya sehir" />
        <div>
          <label htmlFor={dateId} className="mb-1 block text-xs font-medium text-on-surface-variant">Tarih</label>
          <input id={dateId} type="date" value={date} onChange={e => setDate(e.target.value)} min={new Date().toISOString().slice(0, 10)}
            className="w-full rounded-lg bg-surface-container px-3 py-2 text-sm" />
        </div>
        <div className="flex items-end">
          <button className="w-full rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-container">Ucus Ara</button>
        </div>
      </form>
      <RecentSearches kind="flight" items={recent.items} onPick={pickRecent} onClear={recent.clear} />
      <p className="text-xs text-on-surface-variant">1 yolcu icin arama yapilir.</p>
      {error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      {initialFrom && initialTo && date && (faresLoading || fares) && (
        <FareStrip days={faresLoading ? null : fares} selected={params.get('date') ?? ''}
          onSelect={d => router.push(`/flights?${new URLSearchParams({ from: initialFrom, to: initialTo, date: d })}`)} />
      )}
      {loading ? (
        <p className="py-12 text-center text-sm text-on-surface-variant">Teklifler araniyor...</p>
      ) : offers && offers.length === 0 ? (
        <div className="py-12 text-center">
          <span className="material-symbols-outlined text-outline text-5xl mb-3 block">flight_takeoff</span>
          <p className="text-sm text-on-surface-variant">Bu tarihte uygun ucus bulunamadi</p>
          {initialFrom && initialTo && date && (
            <button type="button" onClick={() => router.push(`/flights?${new URLSearchParams({ from: initialFrom, to: initialTo, date: addDaysIso(date, 1) })}`)}
              className="mt-3 rounded-lg border border-outline-variant px-4 py-2 text-sm font-medium text-primary">
              Sonraki gun ara
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-space-sm">
          {(offers ?? []).map(o => (
            <div key={o.offerId} className="rounded-xl bg-surface-container-lowest p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-lg font-bold text-on-surface">{o.flightNumber}</span>
                  <span className="ml-1.5 text-xs text-on-surface-variant">{o.airline} · {CABIN_LABEL[o.cabin] ?? o.cabin}</span>
                </div>
                <p className="text-lg font-bold text-primary">{money(o.totalAmount, o.currency)}</p>
              </div>
              <div className="mt-3 flex items-center justify-between">
                <div><p className="text-xl font-bold text-on-surface">{time(o.departureTime)}</p><p className="text-sm font-bold text-on-surface">{o.departureAirport}</p></div>
                <div className="mx-4 h-px flex-1 bg-primary-fixed" />
                <div className="text-right"><p className="text-xl font-bold text-on-surface">{time(o.arrivalTime)}</p><p className="text-sm font-bold text-on-surface">{o.arrivalAirport}</p></div>
              </div>
              <div className="mt-3 flex items-center justify-between">
                <p className="text-xs text-on-surface-variant">{o.availableSeats} koltuk kaldi</p>
                <Link href={`/flights/offer?id=${encodeURIComponent(o.offerId)}`} className="rounded-lg bg-tertiary px-4 py-2 text-sm font-medium text-on-tertiary">Sec</Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function FlightsPage() {
  return <Suspense fallback={null}><FlightsContent /></Suspense>;
}
