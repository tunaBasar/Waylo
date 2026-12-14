import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { setReturnTo } from '@/features/auth/gate';
import { FLIGHT_FACE_PADDING, FlightCardBody, FlightGroupCard, fromPrice } from '@/components/FlightGroupCard';
import { groupA11yText, groupOffers, oneOfferPerFlight, seatsLeftText } from '@/features/flights/group';
import type { FlightOffer } from '@/api';
import { flightsApi, noOffers } from '@/features/flights/api';
import type { FlightSearchResult } from '@/features/flights/api';
import { useAsync, type AsyncState } from '@/features/useAsync';
import { useCart } from '@/features/cart/CartContext';
import { AsyncView, Button, ErrorBanner, Muted, Screen } from '@/components/ui';
import { PlaceField, PlacePair } from '@/components/PlaceField';
import { airportToSuggestion, flightPlaceSuggestions } from '@/features/places/api';
import { resolvePlace, type Suggestion } from '@/features/places/fold';
import { arrivalDayOffset, durationText, travelMinutes } from '@/features/travelTime';
import { DuffelOfferHead, DuffelOfferRules, offerMiddleText } from '@/components/DuffelOffer';
import { isDuffelOffer, PARTIAL_TEXT } from '@/features/flights/duffel';
import { SearchCard, SearchHeader } from '@/components/SearchHeader';
import { Pressable as CardPress, Tap } from '@/components/Tap';
import { DateField } from '@/components/DateField';
import { addDays, isoDate, istanbulToday, istanbulTodayIso, parseIsoDate } from '@/features/dates';
import { fmtLocal, platformPolicyText } from '@/features/format';
import { usePlatformPolicies } from '@/features/platformPolicies';
import { FareStrip } from '@/components/FareStrip';
import { stripStart, FARE_STRIP_DAYS } from '@/features/flights/fareStrip';
import { clampAdults, MAX_FLIGHT_PASSENGERS, totalsText } from '@/features/flights/passengers';
import { bothInCartText, clampReturn, legTitle, returnDateError, type TripMode } from '@/features/flights/roundTrip';
import { legInCart, offerInCart } from '@/features/plan/legCart';
import { PassengerStepper } from '@/components/PassengerStepper';
import { ResultFilterBar, ResultSummary } from '@/components/ResultFilterBar';
import { applyFilters, cabinOptions, companyCounts, DEFAULT_FILTERS, flightRow, type ResultFilters } from '@/features/results/filters';
import { cabinText, SEARCH_CABINS, type SearchCabin } from '@/features/flights/extras';
import { RecentSearches } from '@/components/RecentSearches';
import { chipLabel, chipText, type FlightRecent } from '@/features/recent/helpers';
import { useRecent } from '@/features/recent/useRecent';
import { PriceAlertButton } from '@/features/priceAlerts/PriceAlertButton';
import { flightAlertRequest } from '@/features/priceAlerts/helpers';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useTrip, useTripPrefill } from '@/features/trip/TripContext';
import { flightPrefill, singleAirport, type TripAirport } from '@/features/trip/trip';
import { TripHint } from '@/features/trip/TripHint';
import { resolveCityAirports } from '@/features/plan/airports';

/** A trip context airport as the place field's selected suggestion. */
const airportSel = (a: TripAirport): Suggestion => ({ key: a.code, title: a.title, value: a.code });
/** Airport of a town via the planner's resolution: exactly one airport, else nothing. */
async function cityAirport(city: string): Promise<Suggestion | null> {
  try {
    const one = singleAirport((await resolveCityAirports(city)).list);
    return one ? airportToSuggestion(one) : null;
  } catch { return null; }
}

type Q = { from: string; to: string; date: string; adults: number; returnDate?: string; cabin?: SearchCabin };

export default function Flights() {
  const router = useRouter();
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { items } = useCart();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [fromSel, setFromSel] = useState<Suggestion | null>(null);
  const [toSel, setToSel] = useState<Suggestion | null>(null);
  const [fromError, setFromError] = useState<string | undefined>(undefined);
  const [toError, setToError] = useState<string | undefined>(undefined);
  const [mode, setMode] = useState<TripMode>('oneway');
  const recent = useRecent('flight');
  const { writeTrip } = useTrip();
  const swap = () => { edit(); setFrom(to); setTo(from); setFromSel(toSel); setToSel(fromSel); setFromError(undefined); setToError(undefined); };
  const search = async () => {
    const [f, t] = await Promise.all([resolvePlace(from, fromSel, flightPlaceSuggestions), resolvePlace(to, toSel, flightPlaceSuggestions)]);
    setFromError(f ? undefined : 'Havalimanı seçin'); setToError(t ? undefined : 'Havalimanı seçin');
    if (!f || !t) return;
    setFromSel(f); setToSel(t);
    if (f.value === t.value) { setFormError('Kalkış ve varış aynı olamaz.'); return; }
    const dep = isoDate(date);
    const ret = isoDate(retDate);
    if (mode === 'round') {
      const err = returnDateError(dep, ret, istanbulTodayIso());
      if (err) { setFormError(err); return; }
    }
    setFormError(null);
    const returnDate = mode === 'round' ? ret : undefined;
    writeTrip({
      source: 'FLIGHT',
      origin: { airport: { code: f.value, title: f.title }, ...(f.subtitle ? { city: f.subtitle } : {}) },
      airport: { code: t.value, title: t.title }, ...(t.subtitle ? { city: t.subtitle } : {}),
      start: dep, end: returnDate ?? null, adults,
    });
    setFilters(DEFAULT_FILTERS);
    setQ({ from: f.value, to: t.value, date: dep, adults, ...(returnDate ? { returnDate } : {}), cabin });
    recent.add({ from: f.value, to: t.value, fromLabel: f.title, toLabel: t.title, date: dep, ...(adults > 1 ? { adults } : {}), ...(returnDate ? { returnDate } : {}) });
  };
  const pickRecent = (e: FlightRecent) => {
    const d = parseIsoDate(e.date);
    if (!d) return;
    edit();
    setFrom(e.fromLabel); setTo(e.toLabel); setDate(d);
    setFromSel({ key: e.from, title: e.fromLabel, value: e.from }); setToSel({ key: e.to, title: e.toLabel, value: e.to });
    setFromError(undefined); setToError(undefined); setFormError(null);
    const n = clampAdults(e.adults);
    setAdults(n);
    const r = e.returnDate ? parseIsoDate(e.returnDate) : null;
    if (r) { setRetDate(r); setMode('round'); } else setMode('oneway');
    setFilters(DEFAULT_FILTERS);
    setQ({ from: e.from, to: e.to, date: e.date, adults: n, ...(r && e.returnDate ? { returnDate: e.returnDate } : {}), cabin });
    recent.add(e);
  };
  const [date, setDate] = useState(() => addDays(istanbulToday(), 7));
  const [retDate, setRetDate] = useState(() => addDays(istanbulToday(), 10));
  const [formError, setFormError] = useState<string | null>(null);
  const [adults, setAdults] = useState(1);
  const [cabin, setCabin] = useState<SearchCabin>('ECONOMY');
  const [q, setQ] = useState<Q | null>(null);
  // Trip context prefill (TRIP-CONTEXT-CONTRACT 3): untouched form only, the city goes through the planner's airport
  // resolution (exactly one airport is used, several or none leave the field empty). Never searches by itself.
  const prefill = useTripPrefill(async (t, alive) => {
    const p = flightPrefill(t, istanbulTodayIso(), MAX_FLIGHT_PASSENGERS);
    const [toS, fromS] = await Promise.all([
      p.to ? airportSel(p.to) : p.toCity ? cityAirport(p.toCity) : null,
      p.from ? airportSel(p.from) : p.fromCity ? cityAirport(p.fromCity) : null,
    ]);
    if (!alive()) return false;
    let any = false;
    if (toS) { setTo(toS.title); setToSel(toS); setToError(undefined); any = true; }
    if (fromS) { setFrom(fromS.title); setFromSel(fromS); setFromError(undefined); any = true; }
    const d = p.date ? parseIsoDate(p.date) : null;
    if (d) {
      setDate(d);
      const r = p.returnDate ? parseIsoDate(p.returnDate) : null;
      if (r) { setRetDate(r); setMode('round'); } else setMode('oneway');
      any = true;
    }
    if (p.adults) { setAdults(p.adults); any = true; }
    return any;
  }, false, 'FLIGHT');
  const edit = prefill.touch;
  const clearPrefill = () => {
    edit();
    setFrom(''); setTo(''); setFromSel(null); setToSel(null); setFromError(undefined); setToError(undefined);
    setDate(addDays(istanbulToday(), 7)); setRetDate(addDays(istanbulToday(), 10)); setMode('oneway'); setAdults(1); setCabin('ECONOMY'); setFormError(null);
  };
  // Sort and filters (section 25): screen state, one value for both round-trip legs, kept across fare strip days.
  const [filters, setFilters] = useState<ResultFilters>(DEFAULT_FILTERS);
  const clearFilters = () => setFilters({ ...DEFAULT_FILTERS, sort: filters.sort });
  const qAdults = q ? q.adults : 1;
  const round = !!q?.returnDate;
  const state = useAsync(() => (q ? flightsApi.searchMeta({ from: q.from, to: q.to, date: q.date, adults: q.adults, cabin: q.cabin }) : Promise.resolve(noOffers())), [q?.from, q?.to, q?.date, q?.adults, q?.cabin], q !== null);
  const backState = useAsync(
    () => (q?.returnDate ? flightsApi.searchMeta({ from: q.to, to: q.from, date: q.returnDate, adults: q.adults, cabin: q.cabin }) : Promise.resolve(noOffers())),
    [q?.from, q?.to, q?.returnDate, q?.adults, q?.cabin], !!q?.returnDate);
  const strip = useAsync(() => {
    const start = q ? stripStart(q.date, istanbulTodayIso()) : null;
    return q && start ? flightsApi.calendar({ from: q.from, to: q.to, start, days: FARE_STRIP_DAYS, adults: q.adults, cabin: q.cabin }) : Promise.resolve(null);
  }, [q?.from, q?.to, q?.date, q?.adults, q?.cabin], q !== null);
  const pickDay = (iso: string) => {
    const d = parseIsoDate(iso);
    if (!q || !d) return;
    setDate(d);
    const returnDate = q.returnDate ? clampReturn(iso, q.returnDate) : undefined;
    if (returnDate) { const r = parseIsoDate(returnDate); if (r) setRetDate(r); }
    setQ({ ...q, date: iso, ...(returnDate ? { returnDate } : {}) });
  };
  const pickReturnDay = (iso: string) => {
    const d = parseIsoDate(iso);
    if (!q || !d || iso < q.date) return;
    setRetDate(d); setQ({ ...q, returnDate: iso });
  };
  const summary = round ? bothInCartText(items, state.data ?? [], backState.data ?? []) : null;
  // Round trip: once the outbound flight lands in the cart (and the return is not), scroll to the return list.
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const returnY = useRef<number | null>(null);
  const outIn = round && !!legInCart(items, state.data ?? []) && !legInCart(items, backState.data ?? []);
  const outInBefore = useRef(outIn);
  useEffect(() => {
    if (outIn && !outInBefore.current && returnY.current !== null) scrollRef.current?.scrollTo({ y: Math.max(returnY.current - space.md, 0), animated: true });
    outInBefore.current = outIn;
  }, [outIn]);
  const dayOffers = [...(state.data ?? []), ...(round ? backState.data ?? [] : [])];
  const toRow = (o: FlightOffer) => flightRow(o, qAdults);
  const filterBar = dayOffers.length > 0 ? (
    <ResultFilterBar value={filters} onChange={setFilters} companies={companyCounts(oneOfferPerFlight(dayOffers), toRow)} cabins={cabinOptions(dayOffers, toRow)} />
  ) : null;
  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <SearchHeader active="flights" onLogin={() => { setReturnTo('/flights'); router.navigate('/(auth)/login'); }} />
      <Screen scrollRef={scrollRef}>
        <SearchCard>
          <View style={s.switchRow} accessibilityRole="radiogroup">
            {([['oneway', 'Tek yön'], ['round', 'Gidiş-dönüş']] as const).map(([key, label]) => (
              <Tap key={key} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ selected: mode === key }}
                onPress={() => { edit(); setMode(key); }} style={[s.switchOpt, mode === key && s.switchOn]}>
                <Text numberOfLines={1} style={[s.switchText, mode === key && { color: color.onPrimary }]}>{label}</Text>
              </Tap>
            ))}
          </View>
          <PlacePair onSwap={swap} first={
          <PlaceField recentKind="airport" inFrame label="Nereden" placeholder="Şehir veya havalimanı" required value={from} selected={fromSel} error={fromError}
            fetchSuggestions={flightPlaceSuggestions}
            onChangeText={(v) => { edit(); setFrom(v); setFromSel(null); setFromError(undefined); }}
            onSelect={(sg) => { edit(); setFrom(sg.title); setFromSel(sg); setFromError(undefined); }} />} second={
          <PlaceField recentKind="airport" inFrame label="Nereye" placeholder="Şehir veya havalimanı" required value={to} selected={toSel} error={toError}
            fetchSuggestions={flightPlaceSuggestions}
            onChangeText={(v) => { edit(); setTo(v); setToSel(null); setToError(undefined); }}
            onSelect={(sg) => { edit(); setTo(sg.title); setToSel(sg); setToError(undefined); }} />} />
          <DateField label="Gidiş tarihi" value={date} minimumDate={istanbulToday()}
            onChange={(d) => { edit(); setDate(d); if (isoDate(retDate) < isoDate(d)) setRetDate(d); }} />
          {mode === 'round' ? <DateField label="Dönüş tarihi" value={retDate} minimumDate={date} onChange={(d) => { edit(); setRetDate(d); }} /> : null}
          <PassengerStepper value={adults} onChange={(n) => { edit(); setAdults(n); }} />
          <View style={s.cabinRow}>
            <Text style={s.cabinLabel} nativeID="flight-cabin-label">Kabin</Text>
            <View style={[s.switchRow, s.cabinSwitch]} accessibilityRole="radiogroup" accessibilityLabelledBy="flight-cabin-label">
              {SEARCH_CABINS.map(({ key, label }) => (
                <Tap key={key} accessibilityRole="radio" accessibilityLabel={`Kabin: ${label}`} accessibilityState={{ selected: cabin === key }}
                  onPress={() => { edit(); setCabin(key); }} style={[s.switchOpt, cabin === key && s.switchOn]}>
                  <Text numberOfLines={1} style={[s.switchText, cabin === key && { color: color.onPrimary }]}>{label}</Text>
                </Tap>
              ))}
            </View>
          </View>
          <ErrorBanner message={formError} />
          <TripHint visible={prefill.filled} onClear={clearPrefill} />
          <Button title="Ara" disabled={!from.trim() || !to.trim()} onPress={search} />
        </SearchCard>
        <RecentSearches items={recent.items} text={(e) => chipText('flight', e)} label={(e) => chipLabel('flight', e)} onPick={pickRecent} onClear={recent.clear} />
        {q && !round ? (
          <>
            {!strip.error && (strip.loading || strip.data) ? <FareStrip days={strip.loading ? null : strip.data} selected={q.date} onSelect={pickDay} /> : null}
            {filterBar}
            <OfferList state={state} adults={qAdults} filters={filters} onClear={clearFilters} />
            <PriceAlertButton request={flightAlertRequest(q)} returnPath="/flights" />
          </>
        ) : null}
        {q && q.returnDate ? (
          <>
            {filterBar}
            <Text accessibilityRole="header" style={s.heading}>{legTitle('out', q.from, q.to, q.date)}</Text>
            {!strip.error && (strip.loading || strip.data) ? <FareStrip days={strip.loading ? null : strip.data} selected={q.date} onSelect={pickDay} /> : null}
            <OfferList state={state} adults={qAdults} filters={filters} onClear={clearFilters} />
            <PriceAlertButton request={flightAlertRequest({ from: q.from, to: q.to, date: q.date, adults: q.adults })} returnPath="/flights" />
            <ReturnSection q={q} state={backState} onPick={pickReturnDay} filters={filters} onClear={clearFilters} onHeadingY={(y) => { returnY.current = y; }} />
            {summary ? (
              <View style={s.summary} accessibilityRole="summary">
                <Text style={s.summaryText}>{summary}</Text>
                <Button title="Sepete git" onPress={() => router.push('/cart')} />
              </View>
            ) : null}
          </>
        ) : null}
      </Screen>
    </View>
  );
}

/** The return leg: own title, own 7-day strip, own offers and price alert. */
function ReturnSection({ q, state, onPick, filters, onClear, onHeadingY }: {
  q: Q; state: AsyncState<FlightOffer[]>; onPick: (iso: string) => void; filters: ResultFilters; onClear: () => void; onHeadingY: (y: number) => void;
}) {
  const s = useStyles(makeStyles);
  const ret = q.returnDate ?? q.date;
  const strip = useAsync(() => {
    const start = stripStart(ret, istanbulTodayIso());
    return start ? flightsApi.calendar({ from: q.to, to: q.from, start, days: FARE_STRIP_DAYS, adults: q.adults, cabin: q.cabin }) : Promise.resolve(null);
  }, [q.from, q.to, ret, q.adults, q.cabin]);
  return (
    <>
      <Text accessibilityRole="header" onLayout={(e) => onHeadingY(e.nativeEvent.layout.y)} style={s.heading}>{legTitle('back', q.to, q.from, ret)}</Text>
      {!strip.error && (strip.loading || strip.data) ? <FareStrip days={strip.loading ? null : strip.data} selected={ret} onSelect={onPick} /> : null}
      <OfferList state={state} adults={q.adults} filters={filters} onClear={onClear} />
      <PriceAlertButton request={flightAlertRequest({ from: q.to, to: q.from, date: ret, adults: q.adults })} returnPath="/flights" />
    </>
  );
}

function OfferList({ state, adults, filters, onClear }: { state: AsyncState<FlightOffer[]>; adults: number; filters: ResultFilters; onClear: () => void }) {
  const rules = usePlatformPolicies();
  const router = useRouter();
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { items } = useCart();
  const inCart = legInCart(items, state.data ?? []);
  return (
    <>
      {inCart ? <Muted>{`\u2713 ${inCart.text}`}</Muted> : null}
      {(state.data as FlightSearchResult | null)?.partial ? <Muted>{PARTIAL_TEXT}</Muted> : null}
      <AsyncView<FlightOffer[]> state={state} isEmpty={(d) => d.length === 0} emptyText="Bu tarih için uçuş bulunamadı.">
        {(all) => {
          const offers = applyFilters(all, (o) => flightRow(o, adults), filters);
          return (
          <>
          <ResultSummary kind="flight" total={groupOffers(all).length} shown={groupOffers(offers).length} onClear={onClear} />
          {groupOffers(offers).map((group) => (
            <FlightGroupCard key={group[0].offerId} group={group} onSelect={(o) => router.push(`/flight/${o.offerId}?adults=${adults}`)}>
              {({ head: o, multi, open, press }) => {
          const here = group.some((g) => offerInCart(items, g));
          return (
            <CardPress accessibilityRole="button" accessibilityState={{ expanded: multi ? open : undefined }} accessibilityLabel={`${o.airline} ${o.flightNumber}, ${o.departureAirport} ${fmtLocal(o.departureTime)} ${o.arrivalAirport} ${fmtLocal(o.arrivalTime)}${arrivalDayOffset(o.departureTime, o.arrivalTime) > 0 ? ' (ertesi gün varış)' : ''}, ${isDuffelOffer(o) ? offerMiddleText(o) : `${durationText(travelMinutes(o.departureTime, o.arrivalTime))}, Aktarmasız`}, ${multi ? groupA11yText(group) : fromPrice(o, multi)}${here ? ', sepette' : ''}`} onPress={press} style={{ padding: FLIGHT_FACE_PADDING, gap: space.sm }}>
              <View style={{ gap: space.sm }}>
                <DuffelOfferHead o={o} />
                <FlightCardBody o={o} multi={multi} options={{ count: group.length, open }} footer={(
                  <>
                    {[seatsLeftText(o), here ? 'Sepette' : null, totalsText(o, adults) && !multi ? totalsText(o, adults) : null].some(Boolean) ? (
                      <View style={s.route}>
                        {seatsLeftText(o) ? <Text style={[s.muted, { color: color.warning }]}>{seatsLeftText(o)}</Text> : null}
                        {here ? <Text style={[s.muted, { color: color.success }]}>Sepette</Text> : null}
                        {totalsText(o, adults) && !multi ? <Text style={[s.muted, { fontVariant: ['tabular-nums'] }]}>{totalsText(o, adults)}</Text> : null}
                      </View>
                    ) : null}
                    {!multi ? <Text style={s.muted}>{cabinText(o.cabin)}</Text> : null}
                    {isDuffelOffer(o) ? <DuffelOfferRules o={o} rule={platformPolicyText('FLIGHT', rules.FLIGHT_DUFFEL, o.departureTime)} /> : (
                      <>
                        {platformPolicyText('FLIGHT', rules.FLIGHT, o.departureTime) ? <Text style={s.muted}>{platformPolicyText('FLIGHT', rules.FLIGHT, o.departureTime)}</Text> : null}
                      </>
                    )}
                  </>
                )} />
              </View>
            </CardPress>
          );
              }}
            </FlightGroupCard>
          ))}
          </>
          );
        }}
      </AsyncView>
    </>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  route: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { ...type.titleMd, color: color.onSurface, flex: 1 },
  mono: { ...type.monoMd, color: color.onSurface },
  muted: { ...type.bodyMd, color: color.onSurfaceVariant },
  heading: { ...type.titleMd, color: color.onSurface },
  switchRow: { flexDirection: 'row', gap: space.sm },
  switchOpt: { flex: 1, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceContainer },
  switchOn: { backgroundColor: color.primary, borderColor: color.primary },
  switchText: { ...type.labelLg, color: color.onSurface },
  cabinRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  cabinLabel: { ...type.labelLg, color: color.onSurface },
  cabinSwitch: { flex: 1, maxWidth: 260 },
  summary: { gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: color.surfaceContainer },
  summaryText: { ...type.titleMd, color: color.onSurface },
});
