import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { FlightCardBody, FlightGroupCard } from '@/components/FlightGroupCard';
import { groupA11yText, groupOffers, sameNumberOtherTime, seatsLeftText } from '@/features/flights/group';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { Pressable } from '@/components/Tap';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useRouter, type Href } from 'expo-router';
import type { AirportSuggestion, FlightOffer, Terminal } from '@/api';
import { flightsApi } from '@/features/flights/api';
import { effectiveFee } from '@/features/flights/serviceFee';
import { busApi } from '@/features/bus/api';
import { istanbulTodayIso } from '@/features/dates';
import { stripStart, FARE_STRIP_DAYS } from '@/features/flights/fareStrip';
import { FareStrip } from '@/components/FareStrip';
import { airportTitle, airportToSuggestion, busCitySuggestions, flightPlaceSuggestions } from '@/features/places/api';
import { withAliases } from '@/features/places/placeAliases';
import type { Suggestion } from '@/features/places/fold';
import { buildBusReturn } from '@/features/returnState';
import { useCart } from '@/features/cart/CartContext';
import { useAsync } from '@/features/useAsync';
import { activeStay, usePlan, type PlanLeg, type PlanTransport } from '@/features/plan/PlanContext';
import { busLegInCart, outboundSummary, RETURN_LATER_TEXT, RETURN_TITLE } from '@/features/plan/flow';
import { cabinLabel } from '@/features/results/filters';
import { planApi } from '@/features/plan/api';
import { resolveCityAirports } from '@/features/plan/airports';
import { busCityFor, busFallbackNote, ddMM, fallbackPlace, flightLegOfferHref, flightQuery, itemLeg, nightsBetween, noBusOnDate, NO_BUS_CITY_TEXT, NO_BUS_TEXT, shiftDate } from '@/features/plan/plan';
import { useTrip } from '@/features/trip/TripContext';
import { NoBusAlternatives } from '@/components/NoBusAlternatives';
import { PlanLegNotes } from '@/components/PlanLegNotes';
import { legTotalsText, planLegAges, planPartyText } from '@/features/plan/planParty';
import { planFlightLimitNote } from '@/features/flights/passengers';
import { legInCart, offerInCart } from '@/features/plan/legCart';
import { fmtLocal } from '@/features/format';
import { travelMinutes } from '@/features/travelTime';
import { PlaceField } from '@/components/PlaceField';
import { PlanSteps } from '@/components/PlanSteps';
import { PackageBadge, PackagePlanBanner } from '@/components/packages/PackagePlanBanner';
import { presetOriginAirport, skipCar, skipTransport } from '@/features/packages/packagePlan';
import { AppHeader } from '@/components/AppHeader';
import { AsyncView, Button, Muted } from '@/components/ui';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { minutesText } from '@/features/flights/duffel';
import { trT, type TFn } from '@/i18n/i18n';

const t: TFn = trT;

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
const OPTIONS: { key: PlanTransport; label: string; icon: IconName }[] = [
  { key: 'FLIGHT', label: t('Uçak'), icon: 'airplane' },
  { key: 'BUS', label: t('Otobüs'), icon: 'bus' },
  { key: 'CAR', label: t('Araç kirala'), icon: 'car' },
  { key: 'SELF', label: t('Kendim gideceğim'), icon: 'map-marker-path' },
];

/** Planner step 4: how the traveller gets to the hotel city and back. */
export default function PlanTransportScreen() {
  const router = useRouter();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { t } = useT();
  const { plan, setTransport } = usePlan();
  const stay = activeStay(plan);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/plan' as Href));
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const flightPartY = useRef(0);
  const preset = plan?.curatedPackage;
  // D118: a package without transport skips this step (and the car step too when it has no car).
  useEffect(() => {
    if (skipTransport(preset)) router.replace((skipCar(preset) ? '/cart' : '/plan/car') as Href);
  }, [preset, router]);

  if (!stay) {
    return (
      <View style={s.root}>
        <Stack.Screen options={{ headerShown: false }} />
        <AppHeader title={t('Ulaşım')} onBack={back} />
        <View style={s.content}>
          <Muted>{t('Önce bir otel ve tarih seçin.')}</Muted>
          <Button title={t('Tatil planına başla')} onPress={() => router.replace('/plan' as Href)} />
        </View>
      </View>
    );
  }
  const choose = (t: PlanTransport) => {
    setTransport(t);
    if (t === 'CAR' || t === 'SELF') router.push('/plan/car' as Href);
  };

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title={t('Ulaşım')} subtitle={`${stay.hotel.name} · ${ddMM(stay.checkIn)} - ${ddMM(stay.checkOut)}`} onBack={back} />
      <ScrollView ref={scrollRef} style={s.root} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <PlanSteps current="TRANSPORT" />
        <PackagePlanBanner />
        <View style={s.card}>
          <Text style={[type.titleMd, { color: color.onSurface }]}>{stay.hotel.name}</Text>
          <Text style={[type.monoMd, { color: color.onSurfaceVariant }]}>
            {`${stay.hotel.city} · ${ddMM(stay.checkIn)} - ${ddMM(stay.checkOut)} · ${t('{count} gece', { count: nightsBetween(stay.checkIn, stay.checkOut) })} · ${planPartyText(stay.adults, stay, t)}`}
          </Text>
        </View>
        <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface }]}>{t('Ne ile yolculuk yapmak istersiniz?')}</Text>
        <View style={s.options}>
          {OPTIONS.map((o) => {
            const on = plan?.transport === o.key;
            return (
              <Pressable key={o.key} accessibilityRole="button" accessibilityLabel={t(o.label)} accessibilityState={{ selected: on }} onPress={() => choose(o.key)}
                style={[s.option, on && s.optionOn]}>
                <MaterialCommunityIcons name={o.icon} size={28} color={on ? color.onPrimary : color.primary} accessibilityElementsHidden importantForAccessibility="no" />
                <Text style={[type.labelLg, { color: on ? color.onPrimary : color.onSurface, textAlign: 'center' }]}>{t(o.label)}</Text>
                {preset && preset.transportMode === o.key ? <PackageBadge /> : null}
              </Pressable>
            );
          })}
        </View>
        {plan?.transport === 'FLIGHT' ? (
          <View onLayout={(e) => { flightPartY.current = e.nativeEvent.layout.y; }}>
            <FlightPart city={stay.hotel.city} checkIn={stay.checkIn} checkOut={stay.checkOut} adults={stay.adults}
              onReturnShown={(y) => scrollRef.current?.scrollTo({ y: Math.max(flightPartY.current + y - space.md, 0), animated: true })} />
          </View>
        ) : null}
        {plan?.transport === 'BUS' ? <BusPart city={stay.hotel.city} checkIn={stay.checkIn} checkOut={stay.checkOut} adults={stay.adults}
          onFlights={() => choose('FLIGHT')} onCars={() => choose('CAR')} /> : null}
        <Button kind="secondary" title={t('Ulaşımı atla, araç adımına geç')} onPress={() => router.push('/plan/car' as Href)} />
      </ScrollView>
    </View>
  );
}

/** "Dönüşü sonra seçerim": skips the return leg and opens the car step. */
function ReturnLaterLink() {
  const router = useRouter();
  const { color, type } = useTheme();
  const { t } = useT();
  return (
    <Pressable accessibilityRole="link" hitSlop={8} onPress={() => router.push('/plan/car' as Href)} style={{ minHeight: MIN_TOUCH, justifyContent: 'center' }}>
      <Text style={[type.labelLg, { color: color.primary, textAlign: 'center', textDecorationLine: 'underline' }]}>{t(RETURN_LATER_TEXT)}</Text>
    </Pressable>
  );
}

function FlightPart({ city, checkIn, checkOut, adults, onReturnShown }: {
  city: string; checkIn: string; checkOut: string; adults: number;
  /** Called with the return header's y (inside this card) once the outbound list has collapsed. */
  onReturnShown: (y: number) => void;
}) {
  const { color, type } = useTheme();
  const { t } = useT();
  const { plan, setRoute } = usePlan();
  const returning = plan?.leg === 'RETURN';
  const s = useStyles(makeStyles);
  // After the outbound collapses the return header moves up: scroll to it on its next layout.
  const scrollPending = useRef(false);
  // The departure (and a picked arrival airport) survive the trip to the flight screen: the return leg starts by itself.
  const saved = plan?.route?.mode === 'FLIGHT' ? plan.route : null;
  // D118: the package's departure city is written in; the traveller picks the airport from the suggestions.
  const presetOrigin = plan?.curatedPackage?.transportMode === 'FLIGHT' ? plan.curatedPackage.originCity : null;
  const [origin, setOrigin] = useState(saved?.origin.title ?? presetOrigin ?? '');
  const [originSel, setOriginSel] = useState<Suggestion | null>(saved?.origin ?? null);
  const [destText, setDestText] = useState(saved?.dest ?? '');
  const [destSel, setDestSel] = useState<Suggestion | null>(saved?.dest ? { key: saved.dest, title: saved.dest, value: saved.dest } : null);
  const [destCode, setDestCode] = useState<string | null>(saved?.dest ?? null);
  useEffect(() => {
    if (originSel) setRoute({ mode: 'FLIGHT', origin: { key: originSel.key, title: originSel.title, value: originSel.value }, dest: destCode ?? destSel?.value ?? null });
  }, [originSel, destCode, destSel, setRoute]);
  const airports = useAsync(() => resolveCityAirports(city, t), [city, t]);
  // D118: the package's departure city resolves to its airports; exactly one is preselected, several become quick choices.
  const originAirports = useAsync(
    () => (presetOrigin ? resolveCityAirports(presetOrigin) : Promise.resolve({ list: [] as AirportSuggestion[], note: null as string | null })),
    [presetOrigin], !!presetOrigin && !saved,
  );
  const originChoices = !saved && presetOrigin && !originSel ? (originAirports.data?.list ?? []) : [];
  useEffect(() => {
    const one = presetOriginAirport(originAirports.data?.list);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one preselect once the airports are known
    if (one && !saved) { setOrigin(airportTitle(one)); setOriginSel(airportToSuggestion(one)); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [originAirports.data]);
  const list = airports.data?.list ?? [];
  const airportNote = airports.data?.note ?? null;
  const dest = list.length === 1 ? list[0].iataCode : list.length > 1 ? destCode : destSel?.value ?? null;
  const from = originSel?.value ?? null;
  const limitNote = planFlightLimitNote(adults, t);
  return (
    <View style={s.card}>
      {limitNote ? <Muted>{limitNote}</Muted> : null}
      <PlaceField recentKind="airport" label={t('Nereden?')} placeholder={t('Şehir veya havalimanı')} required value={origin} selected={originSel}
        fetchSuggestions={(q) => flightPlaceSuggestions(q, t)}
        onChangeText={(t) => { setOrigin(t); setOriginSel(null); }}
        onSelect={(sg) => { setOrigin(sg.title); setOriginSel(sg); }} />
      {originChoices.length > 1 ? (
        <View style={s.chips}>
          {originChoices.map((a) => (
            <Pressable key={a.iataCode} accessibilityRole="button" accessibilityLabel={t('Nereden: {place}', { place: airportTitle(a) })}
              onPress={() => { setOrigin(airportTitle(a)); setOriginSel(airportToSuggestion(a)); }} style={s.chip}>
              <Text style={[type.labelLg, { color: color.onSurface }]}>{airportTitle(a)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <AsyncView<{ list: AirportSuggestion[]; note: string | null }> state={airports} emptyText={t('Havalimanı bilgisi alınamadı.')}>
        {({ list: found }) => found.length === 1 ? (
          <>
            <Text style={[type.bodyMd, { color: color.onSurface }]}>{t('Nereye: {place}', { place: airportTitle(found[0]) })}</Text>
            {airportNote ? <Muted>{airportNote}</Muted> : null}
          </>
        ) : found.length > 1 ? (
          <>
            {airportNote ? <Muted>{airportNote}</Muted> : null}
            <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{t('Nereye?')}</Text>
            <View style={s.chips}>
              {found.map((a) => {
                const on = destCode === a.iataCode;
                return (
                  <Pressable key={a.iataCode} accessibilityRole="button" accessibilityLabel={airportTitle(a)} accessibilityState={{ selected: on }}
                    onPress={() => setDestCode(a.iataCode)} style={[s.chip, on && s.chipOn]}>
                    <Text style={[type.labelLg, { color: on ? color.onPrimary : color.onSurface }]}>{airportTitle(a)}</Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : (
          <PlaceField recentKind="airport" label={t('Nereye?')} placeholder={t('Şehir veya havalimanı')} required value={destText} selected={destSel}
            fetchSuggestions={(q) => flightPlaceSuggestions(q, t)}
            onChangeText={(t) => { setDestText(t); setDestSel(null); }}
            onSelect={(sg) => { setDestText(sg.title); setDestSel(sg); }} />
        )}
      </AsyncView>
      {from && dest ? (
        <>
          <FlightSection title={t('Gidiş')} leg="OUT" from={from} to={dest} initialDate={checkIn} adults={adults} onCollapsed={() => { scrollPending.current = true; }} />
          {returning ? (
            <>
              <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface }]}
                onLayout={(e) => { if (scrollPending.current) { scrollPending.current = false; onReturnShown(e.nativeEvent.layout.y); } }}>{t(RETURN_TITLE)}</Text>
              <FlightSection title={t('Dönüş')} leg="RETURN" from={dest} to={from} initialDate={checkOut} adults={adults} />
              <ReturnLaterLink />
            </>
          ) : null}
        </>
      ) : <Muted>{t('Uçuşları görmek için kalkış ve varış havalimanını seçin.')}</Muted>}
    </View>
  );
}

function FlightSection({ title, leg, from, to, initialDate, adults, onCollapsed }: {
  title: string; leg: PlanLeg; from: string; to: string; initialDate: string; adults: number; onCollapsed?: () => void;
}) {
  const router = useRouter();
  const { plan, setLeg } = usePlan();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { t } = useT();
  const { items } = useCart();
  const [date, setDate] = useState(initialDate);
  // FLIGHT-CHILDREN-CONTRACT 5: the plan's (else the trip's) children and infants fly along with the plan's adults.
  const { trip } = useTrip();
  const ages = planLegAges(plan, trip, flightQuery(from, to, date, adults).adults);
  const query = flightQuery(from, to, date, adults, ages);
  const agesKey = `${(query.childAges ?? []).join(',')}|${(query.infantAges ?? []).join(',')}`;
  const flights = useAsync(() => flightsApi.search(query), [from, to, date, query.adults, agesKey]);
  const prev = shiftDate(date, -1);
  // PERSONA-FIXES-CONTRACT 7.7: the strip prices carry the service fee per passenger, like the list and the cart
  const stripFee = effectiveFee(useAsync(() => flightsApi.serviceFee(), []).data);
  // Low-fare strip (SEARCH-DISCOVERY-CONTRACT.md section 10), centred on this leg's date, hidden on error.
  const strip = useAsync(() => {
    const start = stripStart(date, istanbulTodayIso());
    return start ? flightsApi.calendar({ from, to, start, days: FARE_STRIP_DAYS, adults: query.adults, childAges: query.childAges, infantAges: query.infantAges }) : Promise.resolve(null);
  }, [from, to, date, query.adults, agesKey]);
  const inCart = legInCart(items, flights.data ?? [], t);
  const summary = leg === 'OUT' ? outboundSummary(inCart?.text, plan?.leg === 'RETURN', t) : null;
  const collapsed = !!summary;
  const onCollapsedRef = useRef(onCollapsed);
  useEffect(() => { onCollapsedRef.current = onCollapsed; });
  useEffect(() => { if (collapsed) onCollapsedRef.current?.(); }, [collapsed]);
  if (summary) return <View style={{ gap: space.sm }}><LegSummary text={summary} onChange={() => setLeg('OUT')} /><LegNotesFor vertical="FLIGHT" leg={leg} /></View>;
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ gap: space.xs }}>
        <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>{`${title} · ${ddMM(date)}`}</Text>
        {inCart ? <Text accessibilityLabel={inCart.text} style={[type.labelLg, { color: color.success }]}>{`✓ ${inCart.text}`}</Text> : null}
      </View>
      <LegNotesFor vertical="FLIGHT" leg={leg} />
      {!strip.error && (strip.loading || strip.data) ? <FareStrip days={strip.loading ? null : strip.data} selected={date} onSelect={setDate} feePerPax={stripFee} /> : null}
      <View style={s.rowBetween}>
        <View style={{ flex: 1 }}><Button kind="secondary" title={t('Önceki gün')} disabled={!prev} onPress={() => { if (prev) setDate(prev); }} /></View>
        <View style={{ flex: 1 }}><Button kind="secondary" title={t('Sonraki gün')} onPress={() => { const n = shiftDate(date, 1); if (n) setDate(n); }} /></View>
      </View>
      <AsyncView<FlightOffer[]> state={flights} isEmpty={(d) => d.length === 0} emptyText={t('Bu tarihte uçuş bulunamadı.')}>
        {(list) => groupOffers(list).map((group) => (
          <FlightGroupCard key={group[0].offerId} group={group} sameNumber={sameNumberOtherTime(groupOffers(list)).has(group[0].offerId)} feePerPax={stripFee} optionNote={(g) => legTotalsText(g, query, t, stripFee)} onSelect={(o) => { setLeg(leg); router.push(flightLegOfferHref(o.offerId, query) as Href); }}>
            {({ head: o, multi, open, press }) => {
          const here = group.some((g) => offerInCart(items, g));
          return (
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: multi ? open : undefined }}
              accessibilityLabel={`${o.airline} ${o.flightNumber}${multi ? `, ${groupA11yText(group, t, null, stripFee)}` : o.cabin ? `, ${t(cabinLabel(o.cabin))}` : ''}, ${o.departureAirport} ${fmtLocal(o.departureTime)} ${o.arrivalAirport} ${fmtLocal(o.arrivalTime)}, ${minutesText(travelMinutes(o.departureTime, o.arrivalTime), t)}${here ? `, ${t('sepette')}` : ''}`}
              onPress={press} style={s.flight}>
              <View style={{ flex: 1 }}>
                <FlightCardBody o={o} multi={multi} feePerPax={stripFee} options={{ count: group.length, open }} footer={[seatsLeftText(o, t), here, legTotalsText(o, query, t, stripFee) && !multi].some(Boolean) ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
                    {seatsLeftText(o, t) ? <Text style={[type.labelSm, { color: color.warning }]}>{seatsLeftText(o, t)}</Text> : null}
                    {here ? <Text style={[type.labelSm, { color: color.success }]}>{t('Sepette')}</Text> : null}
                    {!multi && legTotalsText(o, query, t, stripFee) ? <Text style={[type.labelSm, { color: color.onSurfaceVariant, fontVariant: ['tabular-nums'] }]}>{legTotalsText(o, query, t, stripFee)}</Text> : null}
                  </View>
                ) : null} />
              </View>
            </Pressable>
          );
            }}
          </FlightGroupCard>
        ))}
      </AsyncView>
    </View>
  );
}

/** Collapsed outbound leg: "Gidiş: …" with a change link that opens the outbound list again. */
function LegSummary({ text, onChange }: { text: string; onChange: () => void }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { t } = useT();
  return (
    <View style={s.rowBetween}>
      <Text style={[type.labelLg, { color: color.success, flex: 1 }]}>{`✓ ${text}`}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Gidişi değiştir')} hitSlop={8} onPress={onChange} style={{ minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: space.sm }}>
        <Text style={[type.labelLg, { color: color.primary, textDecorationLine: 'underline' }]}>{t('Değiştir')}</Text>
      </Pressable>
    </View>
  );
}

function BusPart({ city, checkIn, checkOut, adults, onFlights, onCars }: { city: string; checkIn: string; checkOut: string; adults: number; onFlights: () => void; onCars: () => void }) {
  const s = useStyles(makeStyles);
  const { color, type } = useTheme();
  const { t } = useT();
  const { plan, setRoute } = usePlan();
  const returning = plan?.leg === 'RETURN';
  const saved = plan?.route?.mode === 'BUS' ? plan.route : null;
  // D118: the package's departure city is preselected (bus places are city names).
  const presetOrigin = plan?.curatedPackage?.transportMode === 'BUS' && plan.curatedPackage.originCity
    ? { key: plan.curatedPackage.originCity, title: plan.curatedPackage.originCity, value: plan.curatedPackage.originCity } : null;
  const [origin, setOrigin] = useState(saved?.origin.title ?? presetOrigin?.title ?? '');
  const [originSel, setOriginSel] = useState<Suggestion | null>(saved?.origin ?? presetOrigin);
  useEffect(() => {
    if (originSel) setRoute({ mode: 'BUS', origin: { key: originSel.key, title: originSel.title, value: originSel.value } });
  }, [originSel, setRoute]);
  const terminals = useAsync(async () => {
    const list = await planApi.terminals(city);
    if (busCityFor(list, city)) return { list, province: null as string | null };
    try {
      const province = fallbackPlace(city, (await planApi.area(city)).province);
      if (province) {
        const second = await planApi.terminals(province);
        if (busCityFor(second, province)) return { list: second, province };
      }
    } catch { /* silent: no fallback */ }
    return { list, province: null as string | null };
  }, [city]);
  const from = originSel?.value ?? null;
  return (
    <View style={s.card}>
      <AsyncView<{ list: Terminal[]; province: string | null }> state={terminals} emptyText={t(NO_BUS_CITY_TEXT)}>
        {({ list, province }) => {
          const to = busCityFor(list, province ?? city);
          if (!to) return <NoBusAlternatives text={t(NO_BUS_CITY_TEXT)} onFlights={onFlights} onCars={onCars} />;
          return (
            <>
              <PlaceField recentKind="busCity" label={t('Nereden?')} placeholder={t('Şehir yazın, örn. Ankara')} required value={origin} selected={originSel}
                fetchSuggestions={withAliases((q) => busCitySuggestions(q, t))}
                onChangeText={(t) => { setOrigin(t); setOriginSel(null); }}
                onSelect={(sg) => { setOrigin(sg.title); setOriginSel(sg); }} />
              <Muted>{t('Nereye: {place}', { place: to })}</Muted>
              {province ? <Muted>{busFallbackNote(city, province, t)}</Muted> : null}
              <BusLeg title={t('Gidiş')} leg="OUT" from={from} to={to} initialDate={checkIn} adults={adults} primary={!returning} onFlights={onFlights} onCars={onCars} />
              {returning ? (
                <>
                  <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface }]}>{t(RETURN_TITLE)}</Text>
                  <BusLeg title={t('Dönüş')} leg="RETURN" from={to} to={from} initialDate={checkOut} adults={adults} primary onFlights={onFlights} onCars={onCars} />
                  <ReturnLaterLink />
                </>
              ) : null}
            </>
          );
        }}
      </AsyncView>
    </View>
  );
}

/** One bus leg: low-fare strip (section 11) above a button that opens the bus search for the chosen day. */
function BusLeg({ title, leg, from, to, initialDate, adults, primary, onFlights, onCars }: { title: string; leg: PlanLeg; from: string | null; to: string | null; initialDate: string; adults: number; primary?: boolean; onFlights: () => void; onCars: () => void }) {
  const router = useRouter();
  const { plan, setLeg } = usePlan();
  const { t } = useT();
  const { items } = useCart();
  const [date, setDate] = useState(initialDate);
  const strip = useAsync(() => {
    const start = stripStart(date, istanbulTodayIso());
    return from && to && start ? busApi.calendar(from, to, start, FARE_STRIP_DAYS) : Promise.resolve(null);
  }, [from, to, date]);
  const summary = leg === 'OUT' && from && to ? outboundSummary(busLegInCart(items, from, to), plan?.leg === 'RETURN', t) : null;
  if (summary) return <View style={{ gap: space.sm }}><LegSummary text={summary} onChange={() => setLeg('OUT')} /><LegNotesFor vertical="BUS" leg={leg} /></View>;
  return (
    <View style={{ gap: space.sm }}>
      <LegNotesFor vertical="BUS" leg={leg} />
      {from && to && !strip.error && (strip.loading || strip.data) ? <FareStrip days={strip.loading ? null : strip.data} selected={date} onSelect={setDate} emptyText={t('Sefer yok')} /> : null}
      <Button kind={primary ? undefined : 'secondary'} title={`${title} · ${ddMM(date)}`} disabled={!from || !to} onPress={() => { if (from && to) { setLeg(leg); router.navigate(buildBusReturn({ from, to, date, adults, children: plan?.childAges?.length, infants: plan?.infantAges?.length }) as Href); } }} />
      {from && to && noBusOnDate(strip.data, date) ? <NoBusAlternatives text={t(NO_BUS_TEXT)} onFlights={onFlights} onCars={onCars} /> : null}
    </View>
  );
}

/** Hints of the planned legs of this kind in the cart (PERSONA-FIXES 12.2, 12.3). */
function LegNotesFor({ vertical, leg }: { vertical: 'FLIGHT' | 'BUS'; leg: PlanLeg }) {
  const { plan } = usePlan();
  const { items } = useCart();
  const stay = activeStay(plan);
  return <>{items.filter((i) => i.vertical === vertical && itemLeg(i, stay) === leg).map((i) => <PlanLegNotes key={i.id} item={i} plan={stay} />)}</>;
}

const makeStyles = ({ color, radius, card }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.xl, gap: space.md },
  card: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  option: { flexBasis: '47%', flexGrow: 1, minHeight: 88, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', gap: space.xs, padding: space.md, backgroundColor: card.backgroundColor, borderWidth: card.borderWidth || 1, borderColor: card.borderColor },
  optionOn: { backgroundColor: color.primary, borderColor: color.primary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minHeight: MIN_TOUCH, paddingHorizontal: space.md, borderRadius: radius.full, justifyContent: 'center', backgroundColor: color.surfaceContainer, borderWidth: 1, borderColor: color.outlineVariant },
  chipOn: { backgroundColor: color.primary, borderColor: color.primary },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  flight: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.lg },
});
