'use client';

import { addDaysIso, todayIso } from '@/lib/hotel-stay';
import { FormEvent, Suspense, useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ApiError } from '@/lib/api';
import { PlaceTypeahead, SwapPlacesButton } from '@/components/PlaceTypeahead';
import { fetchAirportOptions, resolvePlace } from '@/lib/places';
import type { PlaceOption } from '@/lib/places';
import { RecentSearches, useRecentSearches } from '@/components/RecentSearches';
import { flightRecentAdults, type FlightRecent } from '@/lib/recent-searches';
import { FareStrip } from '@/components/FareStrip';
import { FARE_STRIP_DAYS, stripStart } from '@/lib/flight-fares';
import type { FareDay } from '@/lib/flight-fares';
import { CABIN_LABEL, flightErrorMessage, getFlightCalendar, groupTotalText, MAX_FLIGHT_ADULTS, parseAdults, searchFlightOffers } from '@/lib/flight';
import type { FlightOffer } from '@/lib/flight';
import { PriceAlertButton } from '@/components/PriceAlertButton';
import { alertRequestFromFlightSearch } from '@/lib/price-alerts';
import { arrivalDayOffset, durationText, travelMinutes } from '@/lib/travel-time';

const time = (iso: string) => new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
const money = (v: number, currency: string) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(v);
const searchQuery = (from: string, to: string, date: string, adults: number) =>
  new URLSearchParams({ from, to, date, ...(adults > 1 ? { adults: String(adults) } : {}) });

function FlightsContent() {
  const dateId = useId();
  const adultsId = useId();
  const params = useSearchParams();
  const router = useRouter();
  const urlAdults = parseAdults(params.get('adults'));
  const [adults, setAdults] = useState(urlAdults);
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

  async function run(f: string, t: string, d: string, n: number) {
    setLoading(true);
    setError('');
    try {
      const res = await searchFlightOffers({ from: f, to: t, date: d, adults: n });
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
    if (f && t && d) void Promise.resolve().then(() => run(f, t, d, parseAdults(params.get('adults'))));
  }, [params]);

  useEffect(() => {
    const f = params.get('from'), t = params.get('to'), d = params.get('date');
    const start = d ? stripStart(d, todayIso()) : null;
    if (!f || !t || !start) return;
    let alive = true;
    void Promise.resolve().then(() => {
      if (!alive) return;
      setFaresLoading(true);
      return getFlightCalendar({ from: f, to: t, start, days: FARE_STRIP_DAYS, adults: parseAdults(params.get('adults')) })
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
    recent.save({ from, to, fromLabel: fromPick?.label ?? from, toLabel: toPick?.label ?? to, date, adults });
    router.push(`/flights?${searchQuery(from, to, date, adults)}`);
  }

  function pickRecent(e: FlightRecent) {
    setFromText(e.fromLabel); setToText(e.toLabel);
    setFromSel({ key: e.from, label: e.fromLabel, value: e.from });
    setToSel({ key: e.to, label: e.toLabel, value: e.to });
    setDate(e.date);
    const n = flightRecentAdults(e);
    setAdults(n);
    recent.save({ ...e, adults: n });
    router.push(`/flights?${searchQuery(e.from, e.to, e.date, n)}`);
  }

  return (
    <div className="space-y-space-md">
      <h2 className="text-xl font-semibold text-on-surface tracking-tight">Ucus Ara</h2>
      <form onSubmit={submit} className="grid gap-3 rounded-xl bg-surface-container-lowest p-4 shadow-sm md:grid-cols-[1fr_auto_1fr_1fr_auto_auto]">
        <PlaceTypeahead label="Nereden" text={fromText} onTextChange={setFromText} onSelect={setFromSel} fetchOptions={fetchAirportOptions} placeholder="Havalimani veya sehir" />
        <SwapPlacesButton onClick={swap} />
        <PlaceTypeahead label="Nereye" text={toText} onTextChange={setToText} onSelect={setToSel} fetchOptions={fetchAirportOptions} placeholder="Havalimani veya sehir" />
        <div>
          <label htmlFor={dateId} className="mb-1 block text-xs font-medium text-on-surface-variant">Tarih</label>
          <input id={dateId} type="date" value={date} onChange={e => setDate(e.target.value)} min={todayIso()}
            className="w-full rounded-lg bg-surface-container px-3 py-2 text-sm" />
        </div>
        <div>
          <label htmlFor={adultsId} className="mb-1 block text-xs font-medium text-on-surface-variant">Yolcu</label>
          <select id={adultsId} value={adults} onChange={e => setAdults(parseAdults(e.target.value))}
            className="w-full rounded-lg bg-surface-container px-3 py-2 text-sm">
            {Array.from({ length: MAX_FLIGHT_ADULTS }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <div className="flex items-end">
          <button className="w-full rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-container">Ucus Ara</button>
        </div>
      </form>
      <RecentSearches kind="flight" items={recent.items} onPick={pickRecent} onClear={recent.clear} />
      {error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      {initialFrom && initialTo && date && (faresLoading || fares) && (
        <FareStrip days={faresLoading ? null : fares} selected={params.get('date') ?? ''}
          onSelect={d => router.push(`/flights?${searchQuery(initialFrom, initialTo, d, urlAdults)}`)} />
      )}
      {loading ? (
        <p className="py-12 text-center text-sm text-on-surface-variant">Teklifler araniyor...</p>
      ) : offers && offers.length === 0 ? (
        <div className="py-12 text-center">
          <span className="material-symbols-outlined text-outline text-5xl mb-3 block">flight_takeoff</span>
          <p className="text-sm text-on-surface-variant">Bu tarihte uygun ucus bulunamadi</p>
          {initialFrom && initialTo && date && (
            <button type="button" onClick={() => router.push(`/flights?${searchQuery(initialFrom, initialTo, addDaysIso(date, 1), urlAdults)}`)}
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
                <div className="text-right">
                  <p className="text-lg font-bold text-primary">{money(o.totalAmount, o.currency)}</p>
                  <p className="text-xs text-on-surface-variant">kisi basi</p>
                  {o.adults > 1 && <p className="text-xs font-semibold text-on-surface">{groupTotalText(o.adults, o.groupTotal, o.currency)}</p>}
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between">
                <div><p className="text-xl font-bold text-on-surface">{time(o.departureTime)}</p><p className="text-sm font-bold text-on-surface">{o.departureAirport}</p></div>
                <div className="mx-4 flex-1 text-center">
                  <div className="h-px bg-primary-fixed" />
                  <p className="mt-1 text-xs text-on-surface-variant">{durationText(travelMinutes(o.departureTime, o.arrivalTime))} · Aktarmasiz</p>
                </div>
                <div className="text-right"><p className="text-xl font-bold text-on-surface">{time(o.arrivalTime)}{arrivalDayOffset(o.departureTime, o.arrivalTime) > 0 && <sup title="ertesi gun" aria-label="ertesi gun" className="ml-0.5 text-xs font-semibold text-error">+{arrivalDayOffset(o.departureTime, o.arrivalTime)}</sup>}</p><p className="text-sm font-bold text-on-surface">{o.arrivalAirport}</p></div>
              </div>
              <div className="mt-3 flex items-center justify-between">
                <p className="text-xs text-on-surface-variant">{o.availableSeats} koltuk kaldi</p>
                <Link href={`/flights/offer?id=${encodeURIComponent(o.offerId)}&adults=${urlAdults}`} className="rounded-lg bg-tertiary px-4 py-2 text-sm font-medium text-on-tertiary">Sec</Link>
              </div>
            </div>
          ))}
        </div>
      )}
      {!loading && offers && params.get('from') && params.get('to') && params.get('date') && (
        <PriceAlertButton request={alertRequestFromFlightSearch({
          from: params.get('from') ?? '', to: params.get('to') ?? '', date: params.get('date') ?? '', adults: urlAdults,
        })} />
      )}
    </div>
  );
}

export default function FlightsPage() {
  return <Suspense fallback={null}><FlightsContent /></Suspense>;
}
