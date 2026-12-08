'use client';

import { DateField } from '@/components/calendar/DateField';

import { addDaysIso, todayIso } from '@/lib/hotel-stay';
import { FormEvent, Suspense, useEffect, useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ApiError } from '@/lib/api';
import { PlaceTypeahead, SwapPlacesButton } from '@/components/PlaceTypeahead';
import { fetchFlightPlaceOptions, resolvePlace } from '@/lib/places';
import type { PlaceOption } from '@/lib/places';
import { RecentSearches, useRecentSearches } from '@/components/RecentSearches';
import { flightRecentAdults, flightRecentReturn, type FlightRecent } from '@/lib/recent-searches';
import { FareStrip } from '@/components/FareStrip';
import { FARE_STRIP_DAYS, stripStart } from '@/lib/flight-fares';
import type { FareDay } from '@/lib/flight-fares';
import { CABIN_LABEL, flightErrorMessage, getFlightCalendar, groupTotalText, MAX_FLIGHT_ADULTS, parseAdults, searchFlightOffers } from '@/lib/flight';
import type { FlightOffer } from '@/lib/flight';
import { PriceAlertButton } from '@/components/PriceAlertButton';
import { alertRequestFromFlightSearch } from '@/lib/price-alerts';
import { arrivalDayOffset } from '@/lib/travel-time';
import { DuffelCardHead, DuffelCardRules, offerMiddleText } from '@/components/DuffelOfferParts';
import { isDuffelOffer, PARTIAL_TEXT } from '@/lib/flight-duffel';
import { offersInCart } from '@/lib/plan';
import { bothInCartText, clampReturn, flightsQuery, legTitle, offerHref, returnDateError, returnDateOf } from '@/lib/flight-round';
import { useCartItems } from '../plan/usePlan';
import type { CartItem } from '@/lib/cart';
import { ResultFilterBar } from '@/components/ResultFilterBar';
import { platformPolicyText } from '@/lib/cancellation';
import { usePlatformPolicies } from '@/lib/use-platform-policies';
import { applyFilters, cabinOptions, companyCounts, decodeFilters, encodeFilters, type ResultFilters, type ResultRow } from '@/lib/result-filters';

/** A flight offer as a sortable row (SEARCH-DISCOVERY-CONTRACT.md section 25): group price when adults > 1. */
const flightRow = (o: FlightOffer): ResultRow => ({
  company: o.airline, departure: o.departureTime, arrival: o.arrivalTime,
  price: o.adults > 1 ? o.groupTotal : o.totalAmount, cabin: o.cabin,
});

const time = (iso: string) => new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
const money = (v: number, currency: string) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(v);
const searchQuery = (from: string, to: string, date: string, adults: number, returnDate: string | null = null) =>
  flightsQuery({ from, to, date, adults, returnDate });

/** One flight card (results of a round trip leg). */
function OfferCard({ o, adults, back, inCart }: { o: FlightOffer; adults: number; back: string; inCart: boolean }) {
  const rules = usePlatformPolicies();
  return (
    <div className="rounded-xl bg-surface-container-lowest p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <div>
          <span className="text-lg font-bold text-on-surface">{o.flightNumber}</span>
          <span className="ml-1.5 text-xs text-on-surface-variant">{o.airline} · {CABIN_LABEL[o.cabin] ?? o.cabin}</span>
        </div>
        <div className="text-right">
          <p className="num-strong text-lg text-primary">{money(o.totalAmount, o.currency)}</p>
          <p className="text-xs text-on-surface-variant">kişi başı</p>
          {o.adults > 1 && <p className="num text-xs text-on-surface">{groupTotalText(o.adults, o.groupTotal, o.currency)}</p>}
        </div>
      </div>
      <DuffelCardHead o={o} />
      <div className="mt-3 flex items-center justify-between">
        <div><p className="num-strong text-xl text-on-surface">{time(o.departureTime)}</p><p className="text-sm font-bold text-on-surface">{o.departureAirport}</p></div>
        <div className="mx-4 flex-1 text-center">
          <div className="h-px bg-primary-fixed" />
          <p className="num mt-1 text-xs text-on-surface-variant">{offerMiddleText(o)}</p>
        </div>
        <div className="text-right"><p className="num-strong text-xl text-on-surface">{time(o.arrivalTime)}{arrivalDayOffset(o.departureTime, o.arrivalTime) > 0 && <sup title="ertesi gün" aria-label="ertesi gün" className="ml-0.5 text-xs font-semibold text-error">+{arrivalDayOffset(o.departureTime, o.arrivalTime)}</sup>}</p><p className="text-sm font-bold text-on-surface">{o.arrivalAirport}</p></div>
      </div>
      {isDuffelOffer(o) ? <DuffelCardRules o={o} rule={platformPolicyText('FLIGHT', rules.FLIGHT_DUFFEL, o.departureTime)} /> : <p className="mt-3 text-xs text-on-surface-variant" data-testid="flight-cancel-rule">{platformPolicyText('FLIGHT', rules.FLIGHT, o.departureTime)}</p>}
      <div className="mt-3 flex items-center justify-between">
        {isDuffelOffer(o) ? <span /> : <p className="text-xs text-on-surface-variant">{o.availableSeats} koltuk kaldı</p>}
        {inCart
          ? <span className="rounded-full bg-primary-container px-3 py-1 text-xs font-semibold text-on-primary-container">Sepette</span>
          : <Link href={offerHref(o.offerId, adults, back)} className="rounded-lg bg-tertiary px-4 py-2 text-sm font-medium text-on-tertiary">Seç</Link>}
      </div>
    </div>
  );
}

/** One leg of a round trip: own title, own 7-day fare strip, own offers and price alert. Reports its offers upward. */
function RoundLeg({ leg, from, to, date, adults, back, cart, filters, onDate, onOffers }: {
  leg: 'out' | 'back'; from: string; to: string; date: string; adults: number; back: string; cart: CartItem[]; filters: ResultFilters;
  onDate: (iso: string) => void; onOffers: (offers: FlightOffer[]) => void;
}) {
  const key = `${from}|${to}|${date}|${adults}`;
  const [res, setRes] = useState<{ key: string; offers: FlightOffer[]; error: string; partial: boolean } | null>(null);
  const [fares, setFares] = useState<{ key: string; days: FareDay[] | null } | null>(null);
  useEffect(() => {
    let alive = true;
    searchFlightOffers({ from, to, date, adults })
      .then(r => { if (alive) { setRes({ key, offers: r.data ?? [], error: '', partial: r.partial }); onOffers(r.data ?? []); } })
      .catch((cause: unknown) => { if (alive) { setRes({ key, offers: [], error: flightErrorMessage((cause as ApiError).code, 'Uçuş araması yapılamadı.'), partial: false }); onOffers([]); } });
    return () => { alive = false; };
  }, [from, to, date, adults, key, onOffers]);
  useEffect(() => {
    const start = stripStart(date, todayIso());
    if (!start) return;
    let alive = true;
    getFlightCalendar({ from, to, start, days: FARE_STRIP_DAYS, adults })
      .then(r => { if (alive) setFares({ key, days: r.data }); })
      .catch(() => { if (alive) setFares({ key, days: null }); });
    return () => { alive = false; };
  }, [from, to, date, adults, key]);
  const cur = res && res.key === key ? res : null;
  const curFares = fares && fares.key === key ? fares : null;
  const inCart = cur ? offersInCart(cart, cur.offers) : [];
  const visible = cur ? applyFilters(cur.offers, filters, flightRow) : [];
  return (
    <section className="space-y-space-sm" aria-label={legTitle(leg, from, to, date)}>
      <h3 className="text-base font-semibold text-on-surface" data-testid={`leg-title-${leg}`}>{legTitle(leg, from, to, date)}</h3>
      {(!curFares || curFares.days) && stripStart(date, todayIso()) && (
        <FareStrip days={curFares ? curFares.days : null} selected={date} onSelect={onDate} />
      )}
      {!cur && <p className="text-sm text-on-surface-variant">Teklifler aranıyor...</p>}
      {cur?.error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{cur.error}</p>}
      {cur?.partial && <p className="text-xs text-on-surface-variant" data-testid="partial-notice">{PARTIAL_TEXT}</p>}
      {cur && !cur.error && cur.offers.length === 0 && <p className="text-sm text-on-surface-variant">Bu tarihte uygun uçuş bulunamadı</p>}
      {cur && cur.offers.length > 0 && visible.length === 0 && <p className="text-sm text-on-surface-variant">Bu filtrelerle sonuç yok.</p>}
      {visible.map(o => <OfferCard key={o.offerId} o={o} adults={adults} back={back} inCart={inCart.includes(o)} />)}
      <PriceAlertButton request={alertRequestFromFlightSearch({ from, to, date, adults })} />
    </section>
  );
}

function FlightsContent() {
  const rules = usePlatformPolicies();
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
  const urlReturn = returnDateOf(params.get('trip'), params.get('returnDate'));
  const [round, setRound] = useState(urlReturn !== null);
  const [returnDate, setReturnDate] = useState(urlReturn ?? '');
  const returnId = useId();
  const cart = useCartItems();
  const [outOffers, setOutOffers] = useState<FlightOffer[]>([]);
  const [backOffers, setBackOffers] = useState<FlightOffer[]>([]);
  const [offers, setOffers] = useState<FlightOffer[] | null>(null);
  const [partial, setPartial] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [fares, setFares] = useState<FareDay[] | null>(null);
  const [faresLoading, setFaresLoading] = useState(false);
  const recent = useRecentSearches('flight');
  // Only the search part of the URL reloads offers; sort and filters (section 25) re-render the loaded day.
  const searchKey = new URLSearchParams(['from', 'to', 'date', 'adults', 'trip', 'returnDate']
    .flatMap(k => (params.get(k) !== null ? [[k, params.get(k) ?? '']] : []))).toString();
  const paramsText = params.toString();
  const filters = useMemo(() => decodeFilters('flight', new URLSearchParams(paramsText)), [paramsText]);
  const setFilters = (next: ResultFilters) =>
    router.replace(`/flights?${encodeFilters('flight', new URLSearchParams(paramsText), next)}`, { scroll: false });
  /** Results link of another day that keeps the sort and filters. */
  const withFilters = (q: URLSearchParams) => encodeFilters('flight', q, filters).toString();

  async function run(f: string, t: string, d: string, n: number) {
    setLoading(true);
    setError('');
    try {
      const res = await searchFlightOffers({ from: f, to: t, date: d, adults: n });
      setOffers(res.data);
      setPartial(res.partial);
    } catch (cause) {
      setOffers(null);
      setPartial(false);
      setError(flightErrorMessage((cause as ApiError).code, 'Uçuş araması yapılamadı.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(searchKey);
    const f = params.get('from'), t = params.get('to'), d = params.get('date');
    if (returnDateOf(params.get('trip'), params.get('returnDate'))) return; // round trip legs load themselves
    if (f && t && d) void Promise.resolve().then(() => run(f, t, d, parseAdults(params.get('adults'))));
  }, [searchKey]);

  useEffect(() => {
    const params = new URLSearchParams(searchKey);
    const f = params.get('from'), t = params.get('to'), d = params.get('date');
    const start = d ? stripStart(d, todayIso()) : null;
    if (returnDateOf(params.get('trip'), params.get('returnDate'))) return;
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
  }, [searchKey]);

  function swap() {
    setFromText(toText); setToText(fromText);
    setFromSel(toSel); setToSel(fromSel);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const [fromPick, toPick] = await Promise.all([resolvePlace(fromText, fromSel, fetchFlightPlaceOptions), resolvePlace(toText, toSel, fetchFlightPlaceOptions)]);
    const from = fromPick?.value ?? '', to = toPick?.value ?? '';
    if (!from || !to || !date) { setError('Kalkış, varış ve tarih seçin.'); return; }
    if (from === to) { setError('Kalkış ve varış aynı olamaz.'); return; }
    const ret = round ? returnDate : null;
    if (round) {
      const err = returnDateError(date, returnDate, todayIso());
      if (err) { setError(err); return; }
    }
    setError('');
    recent.save({ from, to, fromLabel: fromPick?.label ?? from, toLabel: toPick?.label ?? to, date, adults, ...(ret ? { returnDate: ret } : {}) });
    router.push(`/flights?${searchQuery(from, to, date, adults, ret)}`);
  }

  function pickRecent(e: FlightRecent) {
    setFromText(e.fromLabel); setToText(e.toLabel);
    setFromSel({ key: e.from, label: e.fromLabel, value: e.from });
    setToSel({ key: e.to, label: e.toLabel, value: e.to });
    setDate(e.date);
    const n = flightRecentAdults(e);
    setAdults(n);
    const ret = flightRecentReturn(e);
    setRound(ret !== null);
    setReturnDate(ret ?? '');
    recent.save({ ...e, adults: n });
    router.push(`/flights?${searchQuery(e.from, e.to, e.date, n, ret)}`);
  }

  const sameFrom = params.get('from') ?? '';
  const sameTo = params.get('to') ?? '';
  const urlDate = params.get('date') ?? '';
  const roundView = urlReturn !== null && !!sameFrom && !!sameTo && !!urlDate;
  const backHref = `/flights?${params.toString()}`;
  const summary = roundView ? bothInCartText(cart, outOffers, backOffers) : null;
  // One bar for the day: the one-way offers, or both legs of a round trip together. Fare strips and alerts stay unfiltered.
  const dayOffers = roundView ? [...outOffers, ...backOffers] : (offers ?? []);
  const shownOffers = applyFilters(dayOffers, filters, flightRow);
  const visibleOneWay = roundView ? [] : applyFilters(offers ?? [], filters, flightRow);
  const filterBar = dayOffers.length > 0 && (
    <ResultFilterBar kind="flight" value={filters} onChange={setFilters} companies={companyCounts(dayOffers, flightRow)}
      cabins={cabinOptions(dayOffers, flightRow)} total={dayOffers.length} shown={shownOffers.length} />
  );

  return (
    <div className="space-y-space-md">
      <h2 className="text-xl font-semibold text-on-surface tracking-tight">Uçuş Ara</h2>
      <div role="radiogroup" aria-label="Yolculuk türü" className="inline-flex rounded-lg border border-outline-variant p-0.5">
        {([['oneway', 'Tek yön'], ['round', 'Gidiş-dönüş']] as const).map(([key, label]) => {
          const on = (key === 'round') === round;
          return (
            <button key={key} type="button" role="radio" aria-checked={on} data-testid={`trip-${key}`}
              onClick={() => { setRound(key === 'round'); if (key === 'round' && !returnDate) setReturnDate(addDaysIso(date || todayIso(), 3)); }}
              className={`min-h-11 rounded-md px-4 text-sm font-medium ${on ? 'bg-primary text-on-primary' : 'text-on-surface'}`}>{label}</button>
          );
        })}
      </div>
      <form onSubmit={submit} className={`grid gap-3 rounded-xl bg-surface-container-lowest p-4 shadow-sm ${round ? 'md:grid-cols-[1fr_auto_1fr_1fr_1fr_auto_auto]' : 'md:grid-cols-[1fr_auto_1fr_1fr_auto_auto]'}`}>
        <PlaceTypeahead label="Nereden" text={fromText} onTextChange={setFromText} onSelect={setFromSel} fetchOptions={fetchFlightPlaceOptions} placeholder="Havalimanı veya şehir" />
        <SwapPlacesButton onClick={swap} />
        <PlaceTypeahead label="Nereye" text={toText} onTextChange={setToText} onSelect={setToSel} fetchOptions={fetchFlightPlaceOptions} placeholder="Havalimanı veya şehir" />
        <div>
          <DateField label={round ? 'Gidiş' : 'Tarih'} id={dateId} value={date} onChange={d => { setDate(d); if (round && returnDate && returnDate < d) setReturnDate(clampReturn(d, returnDate)); }} min={todayIso()} />
        </div>
        {round && (
          <div>
            <DateField label="Dönüş" id={returnId} value={returnDate} onChange={setReturnDate} min={date || todayIso()} />
          </div>
        )}
        <div>
          <label htmlFor={adultsId} className="mb-1 block text-xs font-medium text-on-surface-variant">Yolcu</label>
          <select id={adultsId} value={adults} onChange={e => setAdults(parseAdults(e.target.value))}
            className="w-full rounded-lg bg-surface-container px-3 py-2 text-sm">
            {Array.from({ length: MAX_FLIGHT_ADULTS }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <div className="flex items-end">
          <button className="w-full min-h-11 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-container">Uçuş Ara</button>
        </div>
      </form>
      <RecentSearches kind="flight" items={recent.items} onPick={pickRecent} onClear={recent.clear} />
      {error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      {!roundView && !loading && partial && <p className="text-xs text-on-surface-variant" data-testid="partial-notice">{PARTIAL_TEXT}</p>}
      {roundView && urlReturn && (
        <div className="space-y-space-md" data-testid="round-results">
          {filterBar}
          <RoundLeg leg="out" from={sameFrom} to={sameTo} date={urlDate} adults={urlAdults} back={backHref} cart={cart} filters={filters}
            onDate={d => router.push(`/flights?${withFilters(searchQuery(sameFrom, sameTo, d, urlAdults, clampReturn(d, urlReturn)))}`)} onOffers={setOutOffers} />
          <RoundLeg leg="back" from={sameTo} to={sameFrom} date={urlReturn} adults={urlAdults} back={backHref} cart={cart} filters={filters}
            onDate={d => { if (d >= urlDate) router.push(`/flights?${withFilters(searchQuery(sameFrom, sameTo, urlDate, urlAdults, d))}`); }} onOffers={setBackOffers} />
          {summary && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-primary-container px-4 py-3 text-on-primary-container" data-testid="round-summary">
              <p className="text-sm font-semibold">{summary}</p>
              <Link href="/cart" className="flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-medium text-on-primary">Sepete git</Link>
            </div>
          )}
        </div>
      )}
      {!roundView && initialFrom && initialTo && date && (faresLoading || fares) && (
        <FareStrip days={faresLoading ? null : fares} selected={params.get('date') ?? ''}
          onSelect={d => router.push(`/flights?${withFilters(searchQuery(initialFrom, initialTo, d, urlAdults))}`)} />
      )}
      {!roundView && !loading && filterBar}
      {roundView ? null : loading ? (
        <p className="py-12 text-center text-sm text-on-surface-variant">Teklifler aranıyor...</p>
      ) : offers && offers.length === 0 ? (
        <div className="py-12 text-center">
          <span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl mb-3 block">flight_takeoff</span>
          <p className="text-sm text-on-surface-variant">Bu tarihte uygun uçuş bulunamadı</p>
          {initialFrom && initialTo && date && (
            <button type="button" onClick={() => router.push(`/flights?${withFilters(searchQuery(initialFrom, initialTo, addDaysIso(date, 1), urlAdults))}`)}
              className="mt-3 rounded-lg border border-outline-variant px-4 py-2 text-sm font-medium text-primary">
              Sonraki gün ara
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-space-sm">
          {visibleOneWay.map(o => (
            <div key={o.offerId} className="rounded-xl bg-surface-container-lowest p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-lg font-bold text-on-surface">{o.flightNumber}</span>
                  <span className="ml-1.5 text-xs text-on-surface-variant">{o.airline} · {CABIN_LABEL[o.cabin] ?? o.cabin}</span>
                </div>
                <div className="text-right">
                  <p className="num-strong text-lg text-primary">{money(o.totalAmount, o.currency)}</p>
                  <p className="text-xs text-on-surface-variant">kişi başı</p>
                  {o.adults > 1 && <p className="num text-xs text-on-surface">{groupTotalText(o.adults, o.groupTotal, o.currency)}</p>}
                </div>
              </div>
              <DuffelCardHead o={o} />
              <div className="mt-3 flex items-center justify-between">
                <div><p className="num-strong text-xl text-on-surface">{time(o.departureTime)}</p><p className="text-sm font-bold text-on-surface">{o.departureAirport}</p></div>
                <div className="mx-4 flex-1 text-center">
                  <div className="h-px bg-primary-fixed" />
                  <p className="num mt-1 text-xs text-on-surface-variant">{offerMiddleText(o)}</p>
                </div>
                <div className="text-right"><p className="num-strong text-xl text-on-surface">{time(o.arrivalTime)}{arrivalDayOffset(o.departureTime, o.arrivalTime) > 0 && <sup title="ertesi gün" aria-label="ertesi gün" className="ml-0.5 text-xs font-semibold text-error">+{arrivalDayOffset(o.departureTime, o.arrivalTime)}</sup>}</p><p className="text-sm font-bold text-on-surface">{o.arrivalAirport}</p></div>
              </div>
              {isDuffelOffer(o) ? <DuffelCardRules o={o} rule={platformPolicyText('FLIGHT', rules.FLIGHT_DUFFEL, o.departureTime)} /> : <p className="mt-3 text-xs text-on-surface-variant" data-testid="flight-cancel-rule">{platformPolicyText('FLIGHT', rules.FLIGHT, o.departureTime)}</p>}
              <div className="mt-3 flex items-center justify-between">
                {isDuffelOffer(o) ? <span /> : <p className="text-xs text-on-surface-variant">{o.availableSeats} koltuk kaldı</p>}
                <Link href={offerHref(o.offerId, urlAdults, backHref)} className="rounded-lg bg-tertiary px-4 py-2 text-sm font-medium text-on-tertiary">Seç</Link>
              </div>
            </div>
          ))}
        </div>
      )}
      {!roundView && !loading && offers && params.get('from') && params.get('to') && params.get('date') && (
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
