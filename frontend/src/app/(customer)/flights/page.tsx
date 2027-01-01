'use client';

import { dayMonthYearText } from '@/lib/short-date';
import { pageLocale } from '@/lib/page-locale';

import { UrlKeyed } from '@/components/UrlKeyed';
import { DateField } from '@/components/calendar/DateField';

import { addDaysIso, todayIso } from '@/lib/hotel-stay';
import { FormEvent, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import { FormError, useFormError } from '@/lib/form-errors';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { PlaceTypeahead, SwapPlacesButton } from '@/components/PlaceTypeahead';
import { flightPlaceFetcher, resolvePlace } from '@/lib/places';
import type { PlaceOption } from '@/lib/places';
import { RecentSearches, useRecentSearches } from '@/components/RecentSearches';
import { flightRecentAgesField, flightRecentParty, flightRecentReturn, type FlightRecent } from '@/lib/recent-searches';
import { FareStrip } from '@/components/FareStrip';
import { FARE_STRIP_DAYS, stripStart } from '@/lib/flight-fares';
import type { FareDay } from '@/lib/flight-fares';
import { flightErrorMessage, getFlightCalendar, MAX_FLIGHT_ADULTS, parseAdults, searchFlightOffers } from '@/lib/flight';
import { searchCabin, SEARCH_CABINS, type SearchCabin } from '@/lib/flight-extras';
import type { FlightOffer } from '@/lib/flight';
import { PriceAlertButton } from '@/components/PriceAlertButton';
import { alertRequestFromFlightSearch } from '@/lib/price-alerts';
import { PARTIAL_TEXT } from '@/lib/flight-duffel';
import { offersInCart } from '@/lib/plan';
import { PICK_RETURN_TEXT } from '@/lib/flight-pick-return';
import { bothInCartText, clampReturn, flightsQuery, legTitle, offerHref, returnDateError, returnDateOf } from '@/lib/flight-round';
import { useCartItems } from '../plan/usePlan';
import type { CartItem } from '@/lib/cart';
import { ResultFilterBar } from '@/components/ResultFilterBar';
import { FilterFold, SEARCH_BUTTON, SearchSummaryButton, useSearchFold } from '@/components/search/SearchFold';
import { formatDmy } from '@/components/calendar/calendar-utils';
import { FlightGroupCard } from '@/components/FlightGroupCard';
import { groupFlights, oneOfEach, sameNumberOtherTime } from '@/lib/offer-groups';
import { serviceFeeApi } from '@/lib/pricing';
import { effectiveFee } from '@/lib/service-fee';
import { sortRows, applyFilters, cabinOptions, companyCounts, decodeFilters, encodeFilters, type ResultFilters, type ResultRow } from '@/lib/result-filters';
import { flightPrefill, hasPrefill, istanbulToday } from '@/lib/trip-context';
import { airportsOf, saveFlightTrip, useTripPrefill } from '@/lib/use-trip-context';
import { TripPrefillHint } from '@/components/TripPrefillHint';
import { PassengerPartyPicker } from '@/components/flights/PassengerPartyPicker';
import { adultParty, MAX_PASSENGERS_TEXT, overPassengerLimit, partyError, partyFromParams, partyValid, type Party } from '@/lib/flight-party';
import type { PartyAges } from '@/lib/flight';
import { GroupLimitLink } from '@/components/group/GroupLimitLink';
import { useT } from '@/lib/i18n-context';

/** PERSONA-FIXES-CONTRACT 7.7: the flight service fee per passenger for the list prices (0 when off or unknown). */
function useFlightFee(): number {
  const [fee, setFee] = useState(0);
  useEffect(() => {
    let alive = true;
    serviceFeeApi.publicFlight().then(f => { if (alive) setFee(effectiveFee(f)); }).catch(() => { /* prices without the fee note */ });
    return () => { alive = false; };
  }, []);
  return fee;
}

/** A flight offer as a sortable row (SEARCH-DISCOVERY-CONTRACT.md section 25): group price for groups and mixed parties. */
const flightRow = (o: FlightOffer): ResultRow => ({
  company: o.airline, departure: o.departureTime, arrival: o.arrivalTime,
  price: o.adults > 1 || (o.children ?? 0) + (o.infants ?? 0) > 0 ? o.groupTotal : o.totalAmount, cabin: o.cabin,
});

/** Picked ages of a checked party (FLIGHT-CHILDREN-CONTRACT 5). */
const agesOf = (p: Party): PartyAges => ({
  childAges: p.childAges.filter((a): a is number => a !== null), infantAges: p.infantAges.filter((a): a is number => a !== null),
});

/** Results query; the URL carries the cabin only for Business (a missing one reads as ECONOMY, which the API calls always send). */
const searchQuery = (from: string, to: string, date: string, adults: number, returnDate: string | null = null, cabin: SearchCabin = 'ECONOMY', ages: PartyAges = {}) => {
  const q = flightsQuery({ from, to, date, adults, returnDate, ...ages });
  if (cabin !== 'ECONOMY') q.set('cabin', cabin);
  return q;
};

/** Groups the filtered offers into one card per flight, sorted by the cheapest option. */
const groupedRows = (offers: FlightOffer[], filters: ResultFilters) =>
  sortRows(groupFlights(applyFilters(offers, filters, flightRow)), filters.sort, g => flightRow(g.offers[0]));

/** One leg of a round trip: own title, own 7-day fare strip, own offers and price alert. Reports its offers upward. */
function RoundLeg({ leg, from, to, date, adults, ages, cabin, back, cart, filters, nonce, onDate, onOffers }: {
  leg: 'out' | 'back'; from: string; to: string; date: string; adults: number; ages: PartyAges; cabin: SearchCabin; back: string; cart: CartItem[]; filters: ResultFilters; nonce: number;
  onDate: (iso: string) => void; onOffers: (offers: FlightOffer[]) => void;
}) {
  const { t } = useT();
  const agesKey = `${(ages.childAges ?? []).join(',')}|${(ages.infantAges ?? []).join(',')}`;
  const key = `${from}|${to}|${date}|${adults}|${cabin}|${agesKey}|${nonce}`;
  const [res, setRes] = useState<{ key: string; offers: FlightOffer[]; error: string; partial: boolean } | null>(null);
  const [fares, setFares] = useState<{ key: string; days: FareDay[] | null } | null>(null);
  useEffect(() => {
    let alive = true;
    searchFlightOffers({ from, to, date, adults, cabin, ...ages })
      .then(r => { if (alive) { setRes({ key, offers: r.data ?? [], error: '', partial: r.partial }); onOffers(r.data ?? []); } })
      .catch((cause: unknown) => { if (alive) { setRes({ key, offers: [], error: flightErrorMessage(cause, t('Uçuş araması yapılamadı.'), t), partial: false }); onOffers([]); } });
    return () => { alive = false; };
  }, [from, to, date, adults, cabin, key, onOffers]); // eslint-disable-line react-hooks/exhaustive-deps -- ages are part of key
  useEffect(() => {
    const start = stripStart(date, todayIso());
    if (!start) return;
    let alive = true;
    getFlightCalendar({ from, to, start, days: FARE_STRIP_DAYS, adults, cabin, ...ages })
      .then(r => { if (alive) setFares({ key, days: r.data }); })
      .catch(() => { if (alive) setFares({ key, days: null }); });
    return () => { alive = false; };
  }, [from, to, date, adults, cabin, key]); // eslint-disable-line react-hooks/exhaustive-deps -- ages are part of key
  const cur = res && res.key === key ? res : null;
  const curFares = fares && fares.key === key ? fares : null;
  const inCart = cur ? offersInCart(cart, cur.offers) : [];
  const feePerPax = useFlightFee();
  const groups = cur ? groupedRows(cur.offers, filters) : [];
  const visible = groups;
  // persona y1: after "Sepete ekle ve dönüşü seç" the return list was below the fold and nobody said so
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [pickReturn, setPickReturn] = useState(false);
  const loaded = !!cur;
  useEffect(() => {
    if (leg !== 'back' || !loaded || typeof window === 'undefined' || window.location.hash !== '#leg-back') return;
    setPickReturn(true); // eslint-disable-line react-hooks/set-state-in-effect
    titleRef.current?.scrollIntoView({ block: 'start' });
    titleRef.current?.focus();
  }, [leg, loaded]);
  return (
    <section id={`leg-${leg}`} className="scroll-mt-20 space-y-space-sm" aria-label={legTitle(leg, from, to, date, t)}>
      {pickReturn && <p className="rounded-lg bg-primary-container px-3 py-2 text-sm font-semibold text-on-primary-container" data-testid="pick-return">{t(PICK_RETURN_TEXT)}</p>}
      <h3 ref={titleRef} tabIndex={-1} className="text-base font-semibold text-on-surface outline-none" data-testid={`leg-title-${leg}`}>{legTitle(leg, from, to, date, t)}</h3>
      {(!curFares || curFares.days) && stripStart(date, todayIso()) && (
        <FareStrip days={curFares ? curFares.days : null} selected={date} onSelect={onDate} feePerPax={feePerPax} />
      )}
      {!cur && <p className="text-sm text-on-surface-variant">{t('Teklifler aranıyor...')}</p>}
      {cur?.error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{cur.error}</p>}
      {cur?.partial && <p className="text-xs text-on-surface-variant" data-testid="partial-notice">{t(PARTIAL_TEXT)}</p>}
      {cur && !cur.error && cur.offers.length === 0 && <p className="text-sm text-on-surface-variant">{t('Bu tarihte uygun uçuş bulunamadı')}</p>}
      {cur && cur.offers.length > 0 && visible.length === 0 && <p className="text-sm text-on-surface-variant">{t('Bu filtrelerle sonuç yok.')}</p>}
      {groups.map(g => <FlightGroupCard key={g.key} group={g} sameNumber={sameNumberOtherTime(groups).has(g.key)} feePerPax={feePerPax} inCart={o => inCart.includes(o)} selectHref={o => offerHref(o.offerId, adults, back, ages)} />)}
      <PriceAlertButton request={alertRequestFromFlightSearch({ from, to, date, adults })} context={`${from} - ${to}, ${dayMonthYearText(date, pageLocale())}`} />
    </section>
  );
}

function FlightsContent() {
  const { t, locale } = useT();
  const fetchFlightPlaceOptions = useMemo(() => flightPlaceFetcher(t), [t]);
  const dateId = useId();
  const params = useSearchParams();
  const router = useRouter();
  const urlAdults = parseAdults(params.get('adults'));
  // PERSONA-FIXES-CONTRACT 7.6: a link with more than 9 adults keeps 9 and says so (never lowered silently)
  const urlOverLimit = overPassengerLimit(params.get('adults'));
  const feePerPax = useFlightFee();
  // FLIGHT-CHILDREN-CONTRACT 5: the party of the URL (an invalid mix falls back to the adults alone).
  const urlParty = partyFromParams(urlAdults, params.get('childAges'), params.get('infantAges'));
  const urlAges = agesOf(urlParty);
  const [party, setParty] = useState<Party>(urlParty);
  const adults = party.adults;
  const urlCabin = searchCabin(params.get('cabin'));
  const [cabin, setCabin] = useState<SearchCabin>(urlCabin);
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
  const { error, attempt, setError } = useFormError();
  // i5: which search fields are missing, marked invalid and focused on submit
  const [missing, setMissing] = useState<{ from?: boolean; to?: boolean; date?: boolean }>({});
  const formRef = useRef<HTMLFormElement>(null);
  const resultsRef = useRef<HTMLHeadingElement>(null);
  // i5-3: the heading exists only after loading ends (the list replaces the spinner), so the focus waits for that render;
  // a timeout right after setOffers ran while `loading` was still true and found no heading (35-a11y-round2)
  const focusResults = useRef(false);
  useEffect(() => {
    if (loading || !focusResults.current || !resultsRef.current) return;
    focusResults.current = false;
    resultsRef.current.focus();
  }, [loading, offers]);
  const errorId = useId();
  const [fares, setFares] = useState<FareDay[] | null>(null);
  const [faresLoading, setFaresLoading] = useState(false);
  const recent = useRecentSearches('flight');
  // Only the search part of the URL reloads offers; sort and filters (section 25) re-render the loaded day.
  const searchKey = new URLSearchParams(['from', 'to', 'date', 'adults', 'childAges', 'infantAges', 'trip', 'returnDate', 'cabin']
    .flatMap(k => (params.get(k) !== null ? [[k, params.get(k) ?? '']] : []))).toString();
  // The same search pressed again (a failed one) runs again: the address does not change, so this counter does.
  const [searchNonce, setSearchNonce] = useState(0);
  const paramsText = params.toString();
  const filters = useMemo(() => decodeFilters('flight', new URLSearchParams(paramsText)), [paramsText]);
  const setFilters = (next: ResultFilters) =>
    router.replace(`/flights?${encodeFilters('flight', new URLSearchParams(paramsText), next)}`, { scroll: false });
  /** Results link of another day that keeps the sort and filters. */
  const withFilters = (q: URLSearchParams) => encodeFilters('flight', q, filters).toString();

  // Trip context (TRIP-CONTEXT-CONTRACT 3): only when the URL carries no search; never searches by itself.
  const noUrlSearch = !params.get('from') && !params.get('to') && !params.get('date');
  const trip = useTripPrefill(noUrlSearch, async ctx => {
    const [toList, fromList] = await Promise.all([
      ctx.airport ? null : airportsOf(ctx.city),
      ctx.origin?.airport ? null : airportsOf(ctx.origin?.city),
    ]);
    const p = flightPrefill(ctx, istanbulToday(), toList, fromList, MAX_FLIGHT_ADULTS);
    if (!hasPrefill(p)) return null;
    return () => {
      if (p.to) { setToText(p.to.title); setToSel({ key: p.to.code, label: p.to.title, value: p.to.code }); }
      if (p.from) { setFromText(p.from.title); setFromSel({ key: p.from.code, label: p.from.title, value: p.from.code }); }
      if (p.date) setDate(p.date);
      setRound(p.round);
      setReturnDate(p.returnDate ?? '');
      if (p.adults || p.childAges || p.infantAges) {
        const next: Party = { adults: p.adults ?? 1, childAges: p.childAges ?? [], infantAges: p.infantAges ?? [] };
        setParty(partyValid(next) ? next : adultParty(next.adults));
      }
    };
  });
  const touch = trip.touch;
  function clearTrip() {
    touch();
    setFromText(''); setToText(''); setFromSel(null); setToSel(null);
    setDate(''); setRound(false); setReturnDate(''); setParty(urlParty); setCabin(urlCabin);
  }

  async function run(f: string, to: string, d: string, n: number, c: SearchCabin, ages: PartyAges) {
    setLoading(true);
    setError('');
    try {
      const res = await searchFlightOffers({ from: f, to, date: d, adults: n, cabin: c, ...ages });
      setOffers(res.data);
      setPartial(res.partial);
      focusResults.current = true;
    } catch (cause) {
      setOffers(null);
      setPartial(false);
      setError(flightErrorMessage(cause, t('Uçuş araması yapılamadı.'), t));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(searchKey);
    const f = params.get('from'), t = params.get('to'), d = params.get('date');
    if (returnDateOf(params.get('trip'), params.get('returnDate'))) return; // round trip legs load themselves
    const p = partyFromParams(parseAdults(params.get('adults')), params.get('childAges'), params.get('infantAges'));
    if (f && t && d) void Promise.resolve().then(() => run(f, t, d, p.adults, searchCabin(params.get('cabin')), agesOf(p)));
  }, [searchKey, searchNonce]); // eslint-disable-line react-hooks/exhaustive-deps -- runs once per search key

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
      const c = searchCabin(params.get('cabin'));
      const p = partyFromParams(parseAdults(params.get('adults')), params.get('childAges'), params.get('infantAges'));
      return getFlightCalendar({ from: f, to: t, start, days: FARE_STRIP_DAYS, adults: p.adults, cabin: c, ...agesOf(p) })
        .then(res => { if (alive) setFares(res.data); })
        .catch(() => { if (alive) setFares(null); })
        .finally(() => { if (alive) setFaresLoading(false); });
    });
    return () => { alive = false; };
  }, [searchKey]);

  function swap() {
    touch();
    setFromText(toText); setToText(fromText);
    setFromSel(toSel); setToSel(fromSel);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const [fromPick, toPick] = await Promise.all([resolvePlace(fromText, fromSel, fetchFlightPlaceOptions), resolvePlace(toText, toSel, fetchFlightPlaceOptions)]);
    const from = fromPick?.value ?? '', to = toPick?.value ?? '';
    if (!from || !to || !date) {
      setMissing({ from: !from, to: !to, date: !date });
      setError(t('Kalkış, varış ve tarih seçin.'));
      return;
    }
    setMissing({});
    if (from === to) { setError(t('Kalkış ve varış aynı olamaz.')); return; }
    const partyErr = partyError(party, t);
    if (partyErr) { setError(partyErr); return; }
    const ret = round ? returnDate : null;
    if (round) {
      const err = returnDateError(date, returnDate, todayIso(), t);
      if (err) { setError(err); return; }
    }
    setError('');
    const ages = agesOf(party);
    recent.save({ from, to, fromLabel: fromPick?.label ?? from, toLabel: toPick?.label ?? to, date, adults, ...(ret ? { returnDate: ret } : {}), ...flightRecentAgesField(ages) });
    saveFlightTrip({ from, fromLabel: fromPick?.label ?? from, to, toLabel: toPick?.label ?? to, date, returnDate: ret, adults, ...ages });
    const nextQuery = searchQuery(from, to, date, adults, ret, cabin, agesOf(party));
    const nextKey = new URLSearchParams(['from', 'to', 'date', 'adults', 'childAges', 'infantAges', 'trip', 'returnDate', 'cabin']
      .flatMap(k => (nextQuery.get(k) !== null ? [[k, nextQuery.get(k) ?? '']] : []))).toString();
    if (nextKey === searchKey) setSearchNonce(n => n + 1);
    router.push(`/flights?${nextQuery}`);
    searchFold.fold();
  }

  function pickRecent(e: FlightRecent) {
    touch();
    setFromText(e.fromLabel); setToText(e.toLabel);
    setFromSel({ key: e.from, label: e.fromLabel, value: e.from });
    setToSel({ key: e.to, label: e.toLabel, value: e.to });
    setDate(e.date);
    // FLIGHT-CHILDREN-CONTRACT 5: the chip replays its whole party; old entries are the adults alone.
    const p = flightRecentParty(e);
    const n = p.adults;
    setParty(p);
    const ret = flightRecentReturn(e);
    setRound(ret !== null);
    setReturnDate(ret ?? '');
    recent.save({ from: e.from, to: e.to, fromLabel: e.fromLabel, toLabel: e.toLabel, date: e.date, adults: n, ...(ret ? { returnDate: ret } : {}), ...flightRecentAgesField(p) });
    router.push(`/flights?${searchQuery(e.from, e.to, e.date, n, ret, cabin, agesOf(p))}`);
  }

  const sameFrom = params.get('from') ?? '';
  const sameTo = params.get('to') ?? '';
  const urlDate = params.get('date') ?? '';
  const roundView = urlReturn !== null && !!sameFrom && !!sameTo && !!urlDate;
  const backHref = `/flights?${params.toString()}`;
  const summary = roundView ? bothInCartText(cart, outOffers, backOffers, t, locale) : null;
  // One bar for the day: the one-way offers, or both legs of a round trip together. Fare strips and alerts stay unfiltered.
  const dayOffers = roundView ? [...outOffers, ...backOffers] : (offers ?? []);
  const shownOffers = applyFilters(dayOffers, filters, flightRow);
  const visibleOneWay = roundView ? [] : groupedRows(offers ?? [], filters);
  const filterBar = dayOffers.length > 0 && (
    <FilterFold activeCount={(filters.sort !== 'price' ? 1 : 0) + filters.companies.length + filters.slots.length + (filters.cabin ? 1 : 0)}>
      <ResultFilterBar kind="flight" value={filters} onChange={setFilters} companies={companyCounts(oneOfEach(dayOffers), flightRow)}
        cabins={cabinOptions(dayOffers, flightRow)} total={groupFlights(dayOffers).length} shown={groupFlights(shownOffers).length} />
    </FilterFold>
  );
  // Phones (hog 31.12): the search in the address as one line, read from the address so nothing jumps while loading
  const people = urlParty.adults + urlParty.childAges.length + urlParty.infantAges.length;
  const urlSummary = sameFrom && sameTo && urlDate
    ? `${sameFrom} - ${sameTo} · ${formatDmy(urlDate, t)}${urlReturn ? ` - ${formatDmy(urlReturn, t)}` : ''} · ${t('{count} yolcu', { count: people })}`
    : null;
  const searchFold = useSearchFold(urlSummary, `${dateId}-results`, `${dateId}-form`);

  return (
    <div className="min-w-0 space-y-space-md">
      <h2 id={`${dateId}-results`} className="text-xl font-semibold text-on-surface tracking-tight outline-none">{t('Uçuş Ara')}</h2>
      <SearchSummaryButton summary={urlSummary} folded={searchFold.folded} onExpand={searchFold.expand} controls={`${dateId}-form`} />
      <div id={`${dateId}-form`} className={`space-y-space-md ${searchFold.folded ? 'hidden lg:block' : ''}`}>
      <div role="radiogroup" aria-label={t('Yolculuk türü')} className="inline-flex rounded-lg border border-outline-variant p-0.5">
        {([['oneway', 'Tek yön'], ['round', 'Gidiş-dönüş']] as const).map(([key, label]) => {
          const on = (key === 'round') === round;
          return (
            <button key={key} type="button" role="radio" aria-checked={on} data-testid={`trip-${key}`}
              onClick={() => { setRound(key === 'round'); if (key === 'round' && !returnDate) setReturnDate(addDaysIso(date || todayIso(), 3)); }}
              onClickCapture={touch}
              className={`min-h-11 rounded-md px-4 text-sm font-medium ${on ? 'bg-primary text-on-primary' : 'text-on-surface'}`}>{t(label)}</button>
          );
        })}
      </div>
      <form ref={formRef} onSubmit={submit} noValidate aria-describedby={error ? errorId : undefined} className={`grid min-w-0 grid-cols-1 gap-3 rounded-xl bg-surface-container-lowest p-4 shadow-sm ${round ? 'md:grid-cols-[1fr_auto_1fr_1fr_1fr_auto_auto_auto]' : 'md:grid-cols-[1fr_auto_1fr_1fr_auto_auto_auto]'}`}>
        <PlaceTypeahead label={t('Nereden')} error={missing.from ? t('Kalkış yerini seçin.') : null} text={fromText} onTextChange={v => { touch(); setFromText(v); setMissing(m => ({ ...m, from: false })); }} onSelect={setFromSel} fetchOptions={fetchFlightPlaceOptions} placeholder={t('Havalimanı veya şehir')} />
        <SwapPlacesButton onClick={swap} />
        <PlaceTypeahead label={t('Nereye')} error={missing.to ? t('Varış yerini seçin.') : null} text={toText} onTextChange={v => { touch(); setToText(v); setMissing(m => ({ ...m, to: false })); }} onSelect={setToSel} fetchOptions={fetchFlightPlaceOptions} placeholder={t('Havalimanı veya şehir')} />
        <div>
          <DateField kind="travel" label={round ? t('Gidiş') : t('Tarih')} id={dateId} invalid={missing.date} errorId={errorId} value={date} onChange={d => { touch(); setDate(d); setMissing(m => ({ ...m, date: false })); if (round && returnDate && returnDate < d) setReturnDate(clampReturn(d, returnDate)); }} min={todayIso()} />
        </div>
        {round && (
          <div>
            <DateField kind="travel" label={t('Dönüş')} id={returnId} value={returnDate} onChange={d => { touch(); setReturnDate(d); }} min={date || todayIso()} />
          </div>
        )}
        <div>
          <PassengerPartyPicker value={party} onChange={p => { touch(); setParty(p); setError(''); }} />
          {urlOverLimit && <p className="mt-1 text-xs text-on-surface-variant" data-testid="party-over-limit">{t(MAX_PASSENGERS_TEXT)} <GroupLimitLink /></p>}
        </div>
        <div role="radiogroup" aria-label={t('Kabin')}>
          <span className="mb-1 block text-xs font-medium text-on-surface-variant" aria-hidden="true">{t('Kabin')}</span>
          {/* PERSONA-FIXES-CONTRACT 7.8: the cabin choices wrap on a 360 px screen instead of widening the page */}
          <div className="inline-flex max-w-full flex-wrap rounded-lg border border-outline-variant p-0.5">
            {SEARCH_CABINS.map(({ key, label }) => {
              const on = cabin === key;
              return (
                <button key={key} type="button" role="radio" aria-checked={on} data-testid={`cabin-${key}`}
                  onClick={() => { touch(); setCabin(key); }}
                  className={`min-h-10 rounded-md px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-primary ${on ? 'bg-primary text-on-primary' : 'text-on-surface hover:bg-surface-container'}`}>{t(label)}</button>
              );
            })}
          </div>
        </div>
        {trip.filled && <TripPrefillHint onClear={clearTrip} className="md:col-span-full" />}
        <div className="flex items-end">
          <button className={SEARCH_BUTTON}>{t('Uçuş Ara')}</button>
        </div>
      </form>
      <RecentSearches kind="flight" items={recent.items} onPick={pickRecent} onClear={recent.clear} />
      </div>
      <FormError message={error} attempt={attempt} id={errorId} scope={formRef} className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container" />
      {!roundView && !loading && partial && <p className="text-xs text-on-surface-variant" data-testid="partial-notice">{t(PARTIAL_TEXT)}</p>}
      {roundView && urlReturn && (
        <div className="space-y-space-md" data-testid="round-results">
          {filterBar}
          <RoundLeg leg="out" from={sameFrom} to={sameTo} date={urlDate} adults={urlAdults} ages={urlAges} cabin={urlCabin} back={backHref} cart={cart} filters={filters} nonce={searchNonce}
            onDate={d => router.push(`/flights?${withFilters(searchQuery(sameFrom, sameTo, d, urlAdults, clampReturn(d, urlReturn), urlCabin, urlAges))}`)} onOffers={setOutOffers} />
          <RoundLeg leg="back" from={sameTo} to={sameFrom} date={urlReturn} adults={urlAdults} ages={urlAges} cabin={urlCabin} back={backHref} cart={cart} filters={filters} nonce={searchNonce}
            onDate={d => { if (d >= urlDate) router.push(`/flights?${withFilters(searchQuery(sameFrom, sameTo, urlDate, urlAdults, d, urlCabin, urlAges))}`); }} onOffers={setBackOffers} />
          {summary && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-primary-container px-4 py-3 text-on-primary-container" data-testid="round-summary">
              <p className="text-sm font-semibold">{summary}</p>
              <Link href="/cart" className="flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-medium text-on-primary">{t('Sepete git')}</Link>
            </div>
          )}
        </div>
      )}
      {!roundView && initialFrom && initialTo && date && (faresLoading || fares) && (
        <FareStrip days={faresLoading ? null : fares} selected={params.get('date') ?? ''} feePerPax={feePerPax}
          onSelect={d => router.push(`/flights?${withFilters(searchQuery(initialFrom, initialTo, d, urlAdults, null, urlCabin, urlAges))}`)} />
      )}
      {!roundView && !loading && filterBar}
      {roundView ? null : loading ? (
        <p className="py-12 text-center text-sm text-on-surface-variant">{t('Teklifler aranıyor...')}</p>
      ) : offers && offers.length === 0 ? (
        <div className="py-12 text-center">
          <span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl mb-3 block">flight_takeoff</span>
          <p className="text-sm text-on-surface-variant">{t('Bu tarihte uygun uçuş bulunamadı')}</p>
          {initialFrom && initialTo && date && (
            <button type="button" onClick={() => router.push(`/flights?${withFilters(searchQuery(initialFrom, initialTo, addDaysIso(date, 1), urlAdults, null, urlCabin, urlAges))}`)}
              className="mt-3 rounded-lg border border-outline-variant px-4 py-2 text-sm font-medium text-primary">
              {t('Sonraki gün ara')}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-space-sm">
          {/* i5-3: the focus lands here after a search instead of on the body */}
          <h2 ref={resultsRef} tabIndex={-1} className="sr-only focus:not-sr-only focus:block focus:text-sm focus:font-semibold focus:text-on-surface" data-testid="flight-results-heading">
            {t('{count} uçuş', { count: visibleOneWay.length })}
          </h2>
          {visibleOneWay.map(g => <FlightGroupCard key={g.key} group={g} sameNumber={sameNumberOtherTime(visibleOneWay).has(g.key)} feePerPax={feePerPax} inCart={() => false} selectHref={o => offerHref(o.offerId, urlAdults, backHref, urlAges)} />)}
        </div>
      )}
      {!roundView && !loading && offers && params.get('from') && params.get('to') && params.get('date') && (
        <PriceAlertButton request={alertRequestFromFlightSearch({
          from: params.get('from') ?? '', to: params.get('to') ?? '', date: params.get('date') ?? '', adults: urlAdults,
        })} context={`${params.get('from')} - ${params.get('to')}, ${dayMonthYearText((params.get('date') ?? ''), pageLocale())}`} />
      )}
    </div>
  );
}

/** y3-isitme-engelli-2: the address parameters that are the truth for this page (dates, places, party). */
const FLIGHTS_URL_STATE = ['from', 'to', 'date', 'returnDate', 'trip', 'adults', 'childAges', 'infantAges', 'cabin'];

export default function FlightsPage() {
  return <Suspense fallback={null}><UrlKeyed names={FLIGHTS_URL_STATE}><FlightsContent /></UrlKeyed></Suspense>;
}
