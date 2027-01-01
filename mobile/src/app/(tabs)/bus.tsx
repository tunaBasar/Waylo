import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { LocalTimeNote } from '@/components/LocalTimeNote';
import { SpecialRequestField } from '@/components/SpecialRequestField';
import type { SpecialDraft } from '@/features/specialRequests/specialRequests';
import { ACCESS_ASK_TEXT, ACCESS_FILTER_LABEL, ACCESS_NOT_STATED_TEXT, ACCESS_SOURCE_TEXT, accessLine, hasWheelchairSpace } from '@/features/bus/access';
import { CompanyPetRule } from '@/features/pets/PetRule';
import { AccessibilityInfo, findNodeHandle, ScrollView, StyleSheet, Switch, Text, useWindowDimensions, View } from 'react-native';
import { withPetSentence } from '@/features/pets/petRules';
import { subHeading } from '@/components/a11y';
import { TermHelp } from '@/components/TermHelp';
import { Pressable } from '@/components/Tap';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useBackToForm } from '@/features/nav/useBackToForm';
import { busRoundOf, outboundBusTravellers, USE_OUTBOUND_TRAVELLERS_TEXT } from '@/features/plan/busRound';
import type { Gender, SeatMap, TripOffer } from '@/api';
import { busApi } from '@/features/bus/api';
import { busCartRequest, busErrorMessage, conflictSeats, contactErrors, contactReady, nameComplete, GENDER_LABEL, MAX_SEATS, newPassenger, NO_WITHDRAWAL_NOTE, passengersReady, saleInfoLines, SEAT_GENDER_CONFLICT_TEXT, seatPlaceText, seatRows, seatRuleText, type BusContact, type Picked } from '@/features/bus/seats';
import { usePlatformPolicies } from '@/features/platformPolicies';
import { ContactFields } from '@/features/bus/ContactFields';
import { arrivalDayOffset, durationText, travelMinutes } from '@/features/travelTime';
import { routeRowLabel, routeRows, showRoute, terminalLine } from '@/features/bus/route';
import { IdentityFields } from '@/features/bus/IdentityFields';
import { useT } from '@/i18n/LanguageContext';
import { GuardianFields } from '@/features/bus/GuardianFields';
import { departureDay, guardianErrors, guardianMissing, GENDER_FIRST_TEXT } from '@/features/bus/guardian';
import { duplicateIdentityIndex, identityError } from '@/features/bus/identity';
import { busBuyMissing } from '@/features/bus/buyGate';
import { announceLegalMissing } from '@/features/legal/payGate';
import { dropBusDraft, saveBusDraft, takeBusDraft } from '@/features/bus/draft';
import { buildBusReturn, busReturnSignature, busTripKey, parseBusReturn } from '@/features/returnState';
import { useAuth } from '@/features/auth/AuthContext';
import { passengerPrefill, planGuestNames } from '@/features/auth/prefill';
import { setReturnTo } from '@/features/auth/gate';
import { activeStay, usePlan } from '@/features/plan/PlanContext';
import { addedToast, ADD_FAILED_TEXT, afterTransportAdd } from '@/features/plan/flow';
import { useToast } from '@/components/Toast';
import { tripDetail } from '@/features/cart/display';
import { outboundTravellers } from '@/features/plan/travellers';
import { useCart } from '@/features/cart/CartContext';
import { useAsync } from '@/features/useAsync';
import { DateChangeBar } from '@/features/orders/DateChangeFlow';
import { AsyncView, Button, Card, ErrorBanner, Field, Muted, Screen } from '@/components/ui';
import { PlaceField, PlacePair } from '@/components/PlaceField';
import { busCitySuggestions } from '@/features/places/api';
import { NoBusCityNote } from '@/features/bus/NoBusCityNote';
import { withAliases } from '@/features/places/placeAliases';
import { resolvePlace, type Suggestion } from '@/features/places/fold';
import { AppHeader } from '@/components/AppHeader';
import { SearchCard, SearchHeader } from '@/components/SearchHeader';
import { FareStrip } from '@/components/FareStrip';
import { stripStart, FARE_STRIP_DAYS } from '@/features/flights/fareStrip';
import { RecentSearches } from '@/components/RecentSearches';
import { chipLabel, chipText, type BusRecent } from '@/features/recent/helpers';
import { useRecent } from '@/features/recent/useRecent';
import { PlanReturnBanner } from '@/features/plan/PlanReturnBanner';
import { arrivesAfterCheckIn, BUS_NEXT_DAY_TEXT, busDateLabel, busPartyHint, NO_BUS_TEXT, outboundBusPhone, parseBusParty } from '@/features/plan/plan';
import { NoBusAlternatives } from '@/components/NoBusAlternatives';
import { ResultFilterBar, ResultSummary } from '@/components/ResultFilterBar';
import { applyFilters, busRow, companyCounts, DEFAULT_FILTERS, type ResultFilters } from '@/features/results/filters';
import { Price } from '@/components/Price';
import { StickyActionBar, STICKY_ACTION_BAR_HEIGHT } from '@/components/StickyActionBar';
import { PriceAlertButton } from '@/features/priceAlerts/PriceAlertButton';
import { busAlertRequest } from '@/features/priceAlerts/helpers';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { DateField } from '@/components/DateField';
import { addDays, isoDate, istanbulToday, istanbulTodayIso, parseIsoDate } from '@/features/dates';
import { fmtLocal, money, platformPolicyText } from '@/features/format';
import { planApi } from '@/features/plan/api';
import { useTrip, useTripPrefill } from '@/features/trip/TripContext';
import { BUS_NO_DATE_TEXT, BUS_NO_ROUTE_TEXT, busCityMatch, busEmptyDecision, busPrefill, nearestBusText } from '@/features/trip/trip';
import { TripHint } from '@/features/trip/TripHint';
import { SaveTravellerCheck, TravellerChips, useSavedTravellers } from '@/features/travellers/TravellerChips';
import { afterOrderAction, cardChanged, fillCard, usedElsewhere, type CardFields, type Traveller } from '@/features/travellers/helpers';
import { busPassengerKey, setPending } from '@/features/travellers/pending';
import { GroupLimitLink } from '@/features/group/GroupLimitLink';
import { DISABLED_TICK_HINT } from '@/features/specialRequests/specialRequests';

/** Bus seat gender is locked to the seat: a saved traveller never changes it. */
const BUS_SKIP: (keyof CardFields)[] = ['gender'];
type SaveState = { chip: Traveller | null; ticked: boolean };

/** The terminal city spelling of a town (exact folded match), or null; lookup failures count as no match. */
async function busCity(city: string | undefined): Promise<string | null> {
  if (!city) return null;
  try { return busCityMatch(await planApi.terminals(city), city); } catch { return null; }
}

const GENDERS: Gender[] = ['FEMALE', 'MALE'];

type Bar = { amount: number; currency: string; ready: boolean; count: number };
type TripQ = { from: string; to: string; date: string };

const WEB_FRAME_MAX = 480;
/** Seat edge from the available width: 4 seats + aisle column (32) + gaps inside page (20x2) and card (16x2) paddings, min 44 pt touch target. */
const seatSize = (width: number) => Math.max(MIN_TOUCH, Math.min(52, Math.floor((Math.min(width, WEB_FRAME_MAX) - 72 - 32 - 2 * space.xs) / 4)));
const GENDER_WORD: Record<Gender, string> = { FEMALE: 'kadın', MALE: 'erkek' };
const hhmm = (iso: string) => fmtLocal(iso).slice(-5);
const dmy = (iso: string) => fmtLocal(iso).slice(0, 10);

function LegendItem({ children, label }: { children: React.ReactNode; label: string }) {
  const s = useStyles(makeStyles);
  return (
    <View style={s.legendItem}>
      {children}
      <Text style={s.legendText}>{label}</Text>
    </View>
  );
}

function SeatBox({ bg, fg, border, children }: { bg: string; fg: string; border?: string; children?: React.ReactNode }) {
  const s = useStyles(makeStyles);
  return <View style={[s.legendBox, { backgroundColor: bg, borderColor: border ?? bg }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Text style={[s.legendBoxText, { color: fg }]}>{children}</Text></View>;
}

function Legend() {
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { t: tx } = useT();
  const female = tx('Kadın').charAt(0);
  const male = tx('Erkek').charAt(0);
  return (
    <View accessible accessibilityLabel={tx('Açıklama: boş, seçili, kadın yolcu {female}, erkek yolcu {male}', { female, male })} style={s.legend}>
      <LegendItem label={tx('Boş')}><SeatBox bg={color.seatEmptyBg} fg={color.onSurface} border={color.seatEmptyBorder}>1</SeatBox></LegendItem>
      <LegendItem label={tx('Seçili')}>
        <View style={[s.legendBox, { backgroundColor: color.seatSelectedBg, borderColor: color.seatSelectedBg }]}>
          <MaterialCommunityIcons name="check" size={16} color={color.seatSelectedFg} accessibilityElementsHidden importantForAccessibility="no" />
        </View>
      </LegendItem>
      <LegendItem label={tx('Kadın dolu')}><SeatBox bg={color.seatFemaleBg} fg={color.seatFemaleFg}>{female}</SeatBox></LegendItem>
      <LegendItem label={tx('Erkek dolu')}><SeatBox bg={color.seatMaleBg} fg={color.seatMaleFg}>{male}</SeatBox></LegendItem>
    </View>
  );
}

function SeatPicker({ offer, search, onBar, register, scrollToView }: {
  offer: TripOffer; search: TripQ; onBar: (b: Bar | null) => void; register: (fn: (() => void) | null) => void;
  /** z8 #6: scrolls the screen to a field view (the first passenger card that misses something). */
  scrollToView?: (v: ComponentRef<typeof View> | null) => void;
}) {
  const router = useRouter();
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { user } = useAuth();
  const seat = seatSize(useWindowDimensions().width);
  const cart = useCart();
  const rules = usePlatformPolicies();
  const map = useAsync<SeatMap>(() => busApi.seats(offer.tripId, offer.fromSeq, offer.toSeq), [offer.tripId, offer.fromSeq, offer.toSeq]);
  const [picked, setPicked] = useState<Picked[]>(() => takeBusDraft(busTripKey(offer), user?.id ?? null) ?? []);
  // 3.1: nobody is preselected, the gender is chosen before the first seat
  const [defaultGender, setDefaultGender] = useState<Gender | null>(null);
  // i5-3: a seat pressed before the gender moves the screen reader to the gender choice itself
  const genderRef = useRef<ComponentRef<typeof Pressable> | null>(null);
  const toast = useToast();
  const cardRefs = useRef<Record<number, ComponentRef<typeof View> | null>>({});
  const [badSeat, setBadSeat] = useState<number | null>(null);
  const { t: tx } = useT();
  const { plan, setLeg } = usePlan();
  const inPlan = !!activeStay(plan) && plan?.transport === 'BUS';
  // booking contact and KVKK consent (BUS-COMPLIANCE section 3), e-mail prefilled from the account; the planner's
  // return leg starts with the phone typed for the outbound bus (PERSONA-FIXES 12.9)
  const [contact, setContact] = useState<BusContact>(() => ({
    phone: inPlan && plan?.leg === 'RETURN' ? outboundBusPhone(cart.items, activeStay(plan)) : '', email: user?.email ?? '', kvkkConsent: false,
  }));
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  // y10: the form toast goes once the passenger or contact fields change
  useEffect(() => { toast.clearForm(); }, [picked, contact, toast]);
  const [special, setSpecial] = useState<SpecialDraft>({ text: '' });
  const seatData = map.data;
  const conflicts = useMemo(() => (seatData ? conflictSeats(seatData.layout, seatData.seats, picked, seatData.allowMixedGenderNeighbours) : new Set<number>()), [seatData, picked]);
  const tripDay = departureDay(offer.departureAt);
  const ready = passengersReady(picked, conflicts, tripDay) && contactReady(contact);
  const total = picked.length * offer.price;
  // D114 saved travellers: chips and the save checkbox for signed-in customers only (null for guests).
  const saved = useSavedTravellers();
  const [saveState, setSaveState] = useState<Record<number, SaveState>>({});
  const stateOf = (seatNo: number): SaveState => saveState[seatNo] ?? { chip: null, ticked: false };
  const chipIds = picked.map((p) => stateOf(p.seatNo).chip?.id ?? null);
  function pickTraveller(p: Picked, t: Traveller) {
    const cur = stateOf(p.seatNo);
    if (cur.chip?.id === t.id) { setSaveState({ ...saveState, [p.seatNo]: { chip: null, ticked: false } }); return; }
    setPicked(picked.map((x) => (x.seatNo === p.seatNo ? { ...x, ...fillCard(x, t, BUS_SKIP) } : x)));
    setSaveState({ ...saveState, [p.seatNo]: { chip: t, ticked: false } });
  }
  /** Checkbox under a card: save when not chip-filled, update when the chip's fields were changed, else none. */
  function checkMode(p: Picked): 'save' | 'update' | null {
    const chip = stateOf(p.seatNo).chip;
    if (!saved) return null;
    if (!chip) return 'save';
    return cardChanged(p, chip, BUS_SKIP) ? 'update' : null;
  }

  function toggle(seatNo: number) {
    setErr(null); setMsg(null);
    if (picked.some((p) => p.seatNo === seatNo)) {
      setPicked(picked.filter((p) => p.seatNo !== seatNo));
      if (saveState[seatNo]) { const { [seatNo]: _drop, ...rest } = saveState; void _drop; setSaveState(rest); }
      return;
    }
    if (picked.length >= MAX_SEATS) { setErr('Tek seferde en fazla 5 koltuk seçilebilir.'); return; }
    if (!defaultGender) {
      setErr(GENDER_FIRST_TEXT);
      const node = genderRef.current ? findNodeHandle(genderRef.current) : null;
      if (node) setTimeout(() => AccessibilityInfo.setAccessibilityFocus(node), 50);
      return;
    }
    const fresh = newPassenger(seatNo, defaultGender);
    // Passenger 1 only, and only when its name is still empty: prefill from the account (name only, never identity).
    if (picked.length === 0) { const pre = passengerPrefill(user); fresh.firstName = pre.first; fresh.lastName = pre.last; }
    // i2: seat 2.. take the further guests typed on the hotel page of the same plan (names only)
    else { const g = planGuestNames(cart.items, user)[picked.length - 1]; if (g) { fresh.firstName = g.firstName; fresh.lastName = g.lastName; } }
    // Planner return leg: passenger N takes the outbound passenger N (name, identity, gender; never the seat).
    const back = inPlan && plan?.leg === 'RETURN' ? outboundTravellers(cart.items, 'BUS')[picked.length] : undefined;
    if (back) Object.assign(fresh, { firstName: back.firstName, lastName: back.lastName, identityType: back.identityType, identityNumber: back.identityNumber, nationality: back.nationality }, back.gender === 'MALE' || back.gender === 'FEMALE' ? { gender: back.gender } : {});
    setPicked([...picked, fresh]);
  }
  // z4: the return seat page takes the outbound travellers (names, gender, birth dates; identity numbers only while
  // this visit's cart memory has them, never from storage)
  const outbound = outboundBusTravellers(cart.items, offer.fromCity, offer.toCity);
  const fillFromOutbound = () => setPicked(picked.map((x, i) => {
    const o = outbound[i];
    if (!o) return x;
    return { ...x, firstName: o.firstName, lastName: o.lastName, ...(o.gender === 'MALE' || o.gender === 'FEMALE' ? { gender: o.gender } : {}),
      birthDate: o.birthDate ?? x.birthDate, identityType: o.identityType, identityNumber: o.identityNumber || x.identityNumber,
      nationality: o.nationality || x.nationality };
  }));
  const patch = (seatNo: number, d: Partial<Picked>) => setPicked(picked.map((p) => (p.seatNo === seatNo ? { ...p, ...d } : p)));

  function addToCart() {
    if (!ready) {
      // o3: the button stays pressable and names the first missing thing (like the pay gate)
      const dup = duplicateIdentityIndex(picked);
      const miss = busBuyMissing({
        passengers: picked.map((p) => ({ seatNo: p.seatNo, nameOk: nameComplete(p), identityType: p.identityType, identityError: identityError(p), genderConflict: conflicts.has(p.seatNo), birthError: guardianErrors(p, picked, tripDay).birthDate ?? null })),
        duplicateSeatNo: dup >= 0 ? picked[dup]?.seatNo ?? null : null, guardian: guardianMissing(picked, tripDay),
        phoneError: contactErrors(contact.phone, contact.email).phone ?? null, emailError: contactErrors(contact.phone, contact.email).email ?? null, consent: contact.kvkkConsent, ready,
      }, tx);
      if (miss) {
        setMsg(miss.text); announceLegalMissing(miss.text);
        // z8 #6: say it where it is seen (toast), mark the card and scroll to it
        toast.show(miss.text, { form: true });
        const bad = picked.find((p) => !nameComplete(p) || conflicts.has(p.seatNo) || !!guardianErrors(p, picked, tripDay).birthDate || !!identityError(p)
          || guardianMissing(picked, tripDay)?.seatNo === p.seatNo);
        setBadSeat(bad ? bad.seatNo : null);
        if (bad) scrollToView?.(cardRefs.current[bad.seatNo] ?? null);
      }
      return;
    }
    if (!user) { saveBusDraft(busTripKey(offer), picked); setReturnTo(buildBusReturn({ ...search, tripKey: busTripKey(offer) })); router.navigate('/(auth)/login'); return; }
    const ok = cart.add({
      vertical: 'BUS', label: `${offer.companyName ? `${offer.companyName} · ` : ''}${offer.fromCity} - ${offer.toCity}`,
      detail: `${tripDetail(offer.departureAt, offer.arrivalAt)} · koltuk ${picked.map((p) => p.seatNo).join(', ')}`,
      when: { departAt: offer.departureAt.slice(0, 16), arriveAt: offer.arrivalAt ? offer.arrivalAt.slice(0, 16) : null, from: offer.fromCity, to: offer.toCity },
      amount: total, currency: offer.currency, request: busCartRequest(offer, picked, contact),
      // parity with the web seat page: the special request typed here travels with the cart item (D129)
      ...(special.text.trim() ? { special: { text: special.text.trim() } } : {}),
      // z4: the outbound bus of a round trip plan keeps its return, the cart names it until a bus back is there
      ...(() => {
        const r = inPlan && plan?.leg !== 'RETURN'
          ? busRoundOf(plan, { departureDay: offer.departureAt.slice(0, 10), from: offer.fromCity, to: offer.toCity }, { adults: plan?.adults ?? picked.length, infants: plan?.infantAges?.length ?? 0, children: plan?.childAges?.length ?? 0 })
          : null;
        return r ? { busRound: r } : {};
      })(),
    });
    if (!ok) { toast.show(ADD_FAILED_TEXT); return; }
    dropBusDraft(busTripKey(offer));
    // After the order is created (cart checkout) these save / update / mark the saved travellers (memory only).
    const req = busCartRequest(offer, picked, contact);
    for (const p of picked) {
      const st = stateOf(p.seatNo);
      setPending(busPassengerKey(req, p.seatNo), afterOrderAction(p, st.chip, st.ticked, BUS_SKIP));
    }
    setMsg(null);
    // y10-3 #4: the seats now in the cart are no longer chosen in the form (the tab stays mounted), the map is read again
    setPicked([]);
    map.reload();
    const next = afterTransportAdd(inPlan, plan?.leg);
    toast.show(addedToast(tx('{from} - {to} otobüs bileti', { from: offer.fromCity, to: offer.toCity }), tx));
    if (next.nextLeg) setLeg(next.nextLeg);
    if (next.route === '/plan/transport') router.navigate(next.route as never); else router.push(next.route as never);
  }

  // The sticky bar lives outside the scroll view: publish its data and the latest action to the screen.
  const actionRef = useRef(addToCart);
  useEffect(() => { actionRef.current = addToCart; });
  useEffect(() => { register(() => actionRef.current()); return () => register(null); }, [register]);
  const barCount = picked.length;
  useEffect(() => {
    onBar(barCount > 0 ? { amount: total, currency: offer.currency, ready, count: barCount } : null);
  }, [barCount, total, ready, offer.currency, onBar]);
  useEffect(() => () => onBar(null), [onBar]);

  return (
    <AsyncView<SeatMap> state={map} emptyText={tx('Koltuk haritası alınamadı.')}>
      {(m) => (
        <>
          <View style={s.card}>
            <Legend />
          </View>
          <View style={s.infoBox}>
            <MaterialCommunityIcons name="information-outline" size={20} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
            <View style={s.infoText}>
              <Text style={s.body}>{tx(seatRuleText(m.allowMixedGenderNeighbours))}</Text>
              <Text style={s.label}>{tx('En fazla {count} koltuk seçebilirsiniz.', { count: MAX_SEATS })}</Text>
            </View>
          </View>
          <View style={s.card} testID="bus-access-seat">
            <Text style={s.body}>{accessLine(offer, tx) ? `${accessLine(offer, tx)} ${tx(ACCESS_SOURCE_TEXT)}` : `${tx('Tekerlekli sandalye yeri, rampa ya da lift:')} ${tx(ACCESS_NOT_STATED_TEXT)}`}</Text>
            {accessLine(offer, tx) ? null : (
              <Button kind="secondary" title={tx('Firmaya sor')} onPress={() => setSpecial((d) => ({ ...d, text: d.text.trim() ? `${d.text.trim()} ${tx(ACCESS_ASK_TEXT)}` : tx(ACCESS_ASK_TEXT) }))} />
            )}
            <CompanyPetRule kind="bus" organizationId={offer.organizationId} onAsk={() => setSpecial((d) => ({ ...d, text: withPetSentence(d.text, tx) }))} />
            <SpecialRequestField vertical="BUS" value={special} onChange={setSpecial} compact />
          </View>
          <View style={s.card}>
            <View style={s.mapHeader}>
              <Text style={s.label}>{tx('Ön · Şoför · Kapı')}</Text>
              <Text style={s.monoSm}>{tx('{layout} · {count} koltuk', { layout: m.layout === 'TWO_PLUS_TWO' ? '2+2' : '2+1', count: m.seats.length })}</Text>
            </View>
            <Text style={s.label}>{tx('Koltuk seçmeden önce cinsiyet:')}</Text>
            <GenderToggle value={defaultGender} onChange={setDefaultGender} firstRef={genderRef} />
            <View style={s.map}>
              {seatRows(m.layout, m.seats).map((row, i) => (
                <View key={i} style={s.mapRow}>
                  {row.map((block, k) => (
                    <View key={k} style={s.block}>
                      {k === 1 ? <Text style={s.rowNo}>{i + 1}</Text> : null}
                      <View style={[s.blockSeats, { minWidth: k === 0 ? 2 * seat + space.xs : seat }]}>
                        {block.map((st) => {
                          const isPicked = picked.some((p) => p.seatNo === st.seatNo);
                          const taken = !st.available;
                          const g = st.occupantGender;
                          const bg = taken ? (g === 'FEMALE' ? color.seatFemaleBg : g === 'MALE' ? color.seatMaleBg : color.surfaceHigh) : isPicked ? color.seatSelectedBg : color.seatEmptyBg;
                          const fg = taken ? (g === 'FEMALE' ? color.seatFemaleFg : g === 'MALE' ? color.seatMaleFg : color.onSurfaceVariant) : isPicked ? color.seatSelectedFg : color.onSurface;
                          const conflict = conflicts.has(st.seatNo);
                          const label = taken
                            ? (g ? tx('Koltuk {seat}, dolu, {gender} yolcu', { seat: st.seatNo, gender: tx(GENDER_WORD[g]) }) : tx('Koltuk {seat}, dolu', { seat: st.seatNo }))
                            : isPicked ? tx('Koltuk {seat}, seçili', { seat: st.seatNo }) : tx('Koltuk {seat}, boş', { seat: st.seatNo });
                          const placed = `${label}, ${seatPlaceText(m.layout, st.seatNo, m.seats.length, tx)}`;
                          return (
                            <Pressable key={st.seatNo} disabled={taken} onPress={() => toggle(st.seatNo)} accessibilityRole="button"
                              accessibilityLabel={placed} accessibilityState={{ selected: isPicked, disabled: taken }}
                              style={[s.seat, { width: seat, height: seat, backgroundColor: bg, borderWidth: conflict ? 2 : 1, borderColor: conflict ? color.error : taken ? bg : isPicked ? color.seatSelectedBg : color.seatEmptyBorder }]}>
                              {isPicked
                                ? <MaterialCommunityIcons name="check" size={20} color={fg} accessibilityElementsHidden importantForAccessibility="no" />
                                : (
                                  <>
                                    <Text style={[s.seatNo, { color: fg }]}>{st.seatNo}</Text>
                                    {taken && g ? <Text style={[s.seatLetter, { color: fg }]}>{tx(GENDER_LABEL[g]).charAt(0)}</Text> : null}
                                  </>
                                )}
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  ))}
                </View>
              ))}
            </View>
            <Text style={[s.label, { textAlign: 'center' }]}>{tx('Arka')}</Text>
          </View>
          <Text {...subHeading} style={s.section}>{tx('Yolcu bilgileri ({count} / {max} koltuk)', { count: picked.length, max: MAX_SEATS })}</Text>
          {picked.length === 0 ? <Muted>{tx('Haritadan koltuk seçin.')}</Muted> : null}
          {picked.length > 0 && outbound.length > 0 ? (
            <View style={{ gap: space.xs }}>
              <Button kind="secondary" title={tx(USE_OUTBOUND_TRAVELLERS_TEXT)} onPress={fillFromOutbound} />
              {outbound.length > picked.length ? <Muted>{tx('Gidişte {count} yolcu var, her yolcu için bir koltuk seçin.', { count: outbound.length })}</Muted> : null}
            </View>
          ) : null}
          {picked.map((p, idx) => (
            <View key={p.seatNo} ref={(v) => { cardRefs.current[p.seatNo] = v; }} style={[s.card, badSeat === p.seatNo && msg ? { borderColor: color.error, borderWidth: 2 } : null]}>
              {badSeat === p.seatNo && msg ? <Text accessibilityRole="alert" style={s.conflict}>{msg}</Text> : null}
              <View style={s.passHead}>
                <Text style={s.seatTitle}>{tx('Koltuk {seat}', { seat: p.seatNo })}</Text>
                <Text style={s.monoMd}>{money(offer.price, offer.currency)}</Text>
              </View>
              <TravellerChips travellers={saved} selectedId={stateOf(p.seatNo).chip?.id ?? null} disabledIds={usedElsewhere(chipIds, idx)}
                onPick={(tr) => pickTraveller(p, tr)} a11yPrefix={tx('Koltuk {seat}', { seat: p.seatNo })} />
              <Field label={tx('Ad')} value={p.firstName} onChangeText={(v) => patch(p.seatNo, { firstName: v })} maxLength={74} />
              <Field label={tx('Soyad')} value={p.lastName} onChangeText={(v) => patch(p.seatNo, { lastName: v })} maxLength={74} />
              {/* gender comes from the seat choice and stays locked: drop the seat and pick it again to change it */}
              <Text style={s.body} accessibilityLabel={tx('Koltuk {seat} cinsiyet {gender}', { seat: p.seatNo, gender: tx(GENDER_LABEL[p.gender]) })}>{tx('Cinsiyet: {gender}', { gender: tx(GENDER_LABEL[p.gender]) })}</Text>
              {conflicts.has(p.seatNo) ? <Text accessibilityRole="alert" style={s.conflict}>{tx(SEAT_GENDER_CONFLICT_TEXT)}</Text> : null}
              <IdentityFields value={p} onChange={(d) => patch(p.seatNo, d)} duplicate={duplicateIdentityIndex(picked) === idx} a11yPrefix={tx('Koltuk {seat}', { seat: p.seatNo })} />
              <GuardianFields p={p} all={picked} day={tripDay} onChange={(d) => patch(p.seatNo, d)} />
              <View style={s.switchRow}>
                <Text style={s.body}>{tx('Engelli yolcu')}</Text>
                <Switch value={p.disabled} accessibilityLabel={tx('Koltuk {seat} engelli yolcu', { seat: p.seatNo })} accessibilityRole="switch"
                  trackColor={{ true: color.primary }} onValueChange={(on) => patch(p.seatNo, { disabled: on })} />
              </View>
              {p.disabled ? <Text style={s.body}>{tx(DISABLED_TICK_HINT)}</Text> : null}
              {checkMode(p) ? (
                <SaveTravellerCheck mode={checkMode(p) ?? 'save'} checked={stateOf(p.seatNo).ticked} a11yPrefix={tx('Koltuk {seat}', { seat: p.seatNo })}
                  onChange={(on) => setSaveState({ ...saveState, [p.seatNo]: { ...stateOf(p.seatNo), ticked: on } })} />
              ) : null}
            </View>
          ))}
          {guardianMissing(picked, tripDay) ? (
            <Text accessibilityRole="alert" style={s.conflict}>
              {tx('Koltuk {seatNo}: {text}', { seatNo: guardianMissing(picked, tripDay)!.seatNo, text: tx(guardianMissing(picked, tripDay)!.text) })}
            </Text>
          ) : null}
          {picked.length > 0 ? <View style={s.card}><ContactFields value={contact} onChange={(d) => setContact({ ...contact, ...d })} /></View> : null}
          {picked.length > 0 ? (
            <View style={s.infoBox}>
              <View style={s.infoText}>
                {saleInfoLines(m.saleInfo, tx).map((l) => <Text key={l} style={s.label}>{l}</Text>)}
                {m.saleInfo ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}><TermHelp term="Taşıyıcı" showWord /><TermHelp term="Yetki belgesi" showWord /><TermHelp term="MERSİS" showWord /></View> : null}
                <Text style={s.label}>{tx('Bilet fiyatlarına vergiler dahildir.')}</Text>
                {platformPolicyText('BUS', rules.BUS, `${offer.departureAt}+03:00`, undefined, tx) ? <Text style={s.label}>{platformPolicyText('BUS', rules.BUS, `${offer.departureAt}+03:00`, undefined, tx)}</Text> : null}
                <Text style={s.label}>{tx(NO_WITHDRAWAL_NOTE)}</Text>
              </View>
            </View>
          ) : null}
          <ErrorBanner message={err ? tx(err) : err} />
          {picked.length >= MAX_SEATS ? <GroupLimitLink /> : null}
          {msg ? <Muted>{msg}</Muted> : null}
        </>
      )}
    </AsyncView>
  );
}

/** "Güzergah" (section 27): every stop with time, city and terminal; the passenger's ends marked, the rest muted. */
function RouteToggle({ trip }: { trip: TripOffer }) {
  const s = useStyles(makeStyles);
  const { color } = useTheme();
  const [open, setOpen] = useState(false);
  const { t: tx } = useT();
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={tx('Güzergah')} accessibilityState={{ expanded: open }} aria-expanded={open} onPress={() => setOpen(!open)} style={s.routeToggle}>
        <MaterialCommunityIcons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
        <Text style={s.routeToggleText}>{tx('Güzergah')}</Text>
      </Pressable>
      {open ? routeRows(trip).map((r) => (
        <View key={r.key} style={s.routeRow} accessible accessibilityLabel={routeRowLabel(r, tx)}>
          <Text style={[s.monoSm, !r.muted && { color: color.onSurface }]}>{r.time || '--:--'}</Text>
          <Text style={[r.muted ? s.muted : s.body, { flex: 1 }]}>{`${r.city} · ${r.terminal}`}</Text>
          {r.mark ? <Text style={s.routeMark}>{tx(r.mark)}</Text> : null}
        </View>
      )) : null}
    </View>
  );
}

function GenderToggle({ value, onChange, firstRef }: { value: Gender | null; onChange: (g: Gender) => void; firstRef?: RefObject<ComponentRef<typeof Pressable> | null> }) {
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { t: tx } = useT();
  return (
    <View style={s.toggleRow}>
      {GENDERS.map((g, k) => {
        const on = value === g;
        const bg = g === 'FEMALE' ? color.seatFemaleBg : color.seatMaleBg;
        const fg = g === 'FEMALE' ? color.seatFemaleFg : color.seatMaleFg;
        return (
          <Pressable key={g} ref={k === 0 ? firstRef : undefined} accessibilityRole="button" accessibilityLabel={tx(GENDER_LABEL[g])} accessibilityState={{ selected: on }} onPress={() => onChange(g)}
            style={[s.toggle, on ? { backgroundColor: bg, borderColor: fg } : null]}>
            {on ? <MaterialCommunityIcons name="check" size={16} color={fg} accessibilityElementsHidden importantForAccessibility="no" /> : null}
            <Text style={[s.toggleText, { color: on ? fg : color.onSurface }]}>{tx(GENDER_LABEL[g])}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** i6-2: departure and arrival with their days ("31.01 22:00 - 01.02 09:00"), the place's wall clock as the trip writes it. */
function tripSpan(dep: string, arr: string | null | undefined): string {
  const dm = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
  const hm = (iso: string) => /T(\d{2}:\d{2})/.exec(iso)?.[1] ?? '';
  return arr ? `${dm(dep)} ${hm(dep)} - ${dm(arr)} ${hm(arr)}` : `${dm(dep)} ${hm(dep)}`;
}

export default function Bus() {
  const screenRef = useRef<ComponentRef<typeof ScrollView>>(null);
  /** z8 #6: bring a view of the seat step into sight (measured against the scroll content; no-op when it cannot measure). */
  const scrollToView = useCallback((v: ComponentRef<typeof View> | null) => {
    const sv = screenRef.current as unknown as { getInnerViewNode?: () => unknown; scrollTo: (o: { y: number; animated: boolean }) => void } | null;
    if (!v || !sv) return;
    try {
      const inner = (sv.getInnerViewNode?.() ?? sv) as never;
      v.measureLayout(inner, (_x: number, y: number) => sv.scrollTo({ y: Math.max(0, y - 16), animated: true }), () => { /* cannot measure */ });
    } catch { /* cannot measure: the toast and the red card still show it */ }
  }, []);
  const router = useRouter();
  const s = useStyles(makeStyles);
  const { t: tx, lang } = useT();
  const insets = useSafeAreaInsets();
  const status = useAsync(() => busApi.salesStatus(), []);
  const params = useLocalSearchParams<{ from?: string; to?: string; date?: string; trip?: string; adults?: string; children?: string; infants?: string }>();
  // Planner trips carry the party (PERSONA-FIXES 12.2): a hint only, the seat count is not enforced.
  const planParty = parseBusParty(params);
  const planAdults = planParty?.adults ?? null;
  const partyLink = planParty ? { adults: planParty.adults, children: planParty.children, infants: planParty.infants } : {};
  const { plan: tripPlan } = usePlan();
  const planStay = planParty ? activeStay(tripPlan) : null;
  // State restored after the login detour (see features/returnState.ts): on mount, and again below for a later push.
  const [restored] = useState(() => parseBusReturn(params));
  const [from, setFrom] = useState(restored?.from ?? '');
  const [to, setTo] = useState(restored?.to ?? '');
  const [fromSel, setFromSel] = useState<Suggestion | null>(null);
  const [toSel, setToSel] = useState<Suggestion | null>(null);
  const [fromError, setFromError] = useState<string | undefined>(undefined);
  const [toError, setToError] = useState<string | undefined>(undefined);
  const recent = useRecent('bus');
  const { writeTrip } = useTrip();
  const swap = () => { edit(); setFrom(to); setTo(from); setFromSel(toSel); setToSel(fromSel); setFromError(undefined); setToError(undefined); };
  const searchTrips = async () => {
    const [f, t] = await Promise.all([resolvePlace(from, fromSel, withAliases(busCitySuggestions)), resolvePlace(to, toSel, withAliases(busCitySuggestions))]);
    setFromError(f ? undefined : 'Şehir seçin'); setToError(t ? undefined : 'Şehir seçin');
    if (!f || !t) return;
    setFromSel(f); setToSel(t);
    setSelected(null); setFilters(DEFAULT_FILTERS); setQ({ from: f.value, to: t.value, date: isoDate(date) });
    writeTrip({ source: 'BUS', origin: { city: f.value }, city: t.value, start: isoDate(date), ...(planAdults !== null ? { adults: planAdults } : {}) });
    recent.add({ fromCity: f.value, toCity: t.value, date: isoDate(date) });
  };
  const pickRecent = (e: BusRecent) => {
    const d = parseIsoDate(e.date);
    if (!d) return;
    edit();
    setFrom(e.fromCity); setTo(e.toCity); setDate(d);
    setFromSel({ key: e.fromCity, title: e.fromCity, value: e.fromCity }); setToSel({ key: e.toCity, title: e.toCity, value: e.toCity });
    setFromError(undefined); setToError(undefined);
    setSelected(null); setFilters(DEFAULT_FILTERS); setQ({ from: e.fromCity, to: e.toCity, date: e.date });
    recent.add(e);
  };
  const [date, setDate] = useState(() => (restored ? parseIsoDate(restored.date) : null) ?? addDays(istanbulToday(), 7));
  const [q, setQ] = useState<TripQ | null>(restored ? { from: restored.from, to: restored.to, date: restored.date } : null);
  // Trip context prefill (TRIP-CONTEXT-CONTRACT 3): route params and the restored login state win; only bus cities
  // (terminal city match) are filled. Never searches by itself.
  const prefill = useTripPrefill(async (t, alive) => {
    const p = busPrefill(t, istanbulTodayIso());
    const [toC, fromC] = await Promise.all([busCity(p.toCity), busCity(p.fromCity)]);
    if (!alive()) return false;
    let any = false;
    if (toC) { setTo(toC); setToSel({ key: toC, title: toC, value: toC }); setToError(undefined); any = true; }
    if (fromC) { setFrom(fromC); setFromSel({ key: fromC, title: fromC, value: fromC }); setFromError(undefined); any = true; }
    const d = p.date ? parseIsoDate(p.date) : null;
    if (d) { setDate(d); any = true; }
    return any;
  }, restored !== null || !!params.from || !!params.to, 'BUS');
  const edit = prefill.touch;
  const clearPrefill = () => {
    edit();
    setFrom(''); setTo(''); setFromSel(null); setToSel(null); setFromError(undefined); setToError(undefined);
    setDate(addDays(istanbulToday(), 7));
  };
  const [selected, setSelected] = useState<string | null>(restored?.trip ? busTripKey(restored.trip) : null);
  // Sort and filters (section 25): screen state, kept across fare strip days.
  const [filters, setFilters] = useState<ResultFilters>(DEFAULT_FILTERS);
  const clearFilters = () => setFilters({ ...DEFAULT_FILTERS, sort: filters.sort });
  const [bar, setBar] = useState<Bar | null>(null);
  // y2: only buses whose company states a wheelchair place
  const [wheelchairOnly, setWheelchairOnly] = useState(false);
  const [action, setAction] = useState<(() => void) | null>(null);
  const onBar = useCallback((b: Bar | null) => setBar((cur) => (cur && b && cur.amount === b.amount && cur.currency === b.currency && cur.ready === b.ready ? cur : b)), []);
  const register = useCallback((fn: (() => void) | null) => setAction(() => fn), []);
  // No `q!.x` inside the closure: the React Compiler (app.json reactCompiler) reads non-null access paths as memo
  // dependencies during render, and q is null until the first search (crashed the tab on Expo web, 27.11).
  const trips = useAsync(
    () => (q ? busApi.search(q.from, q.to, q.date) : Promise.resolve([] as TripOffer[]))
      .catch((e: unknown) => { throw new Error(busErrorMessage(e, 'Seferler yüklenemedi.')); }),
    [q], q !== null && status.data?.enabled === true);
  // Low-fare strip (SEARCH-DISCOVERY-CONTRACT.md section 11): loads in parallel with the trips, hidden on error.
  const strip = useAsync(() => {
    const start = q ? stripStart(q.date, istanbulTodayIso()) : null;
    return q && start ? busApi.calendar(q.from, q.to, start, FARE_STRIP_DAYS) : Promise.resolve(null);
  }, [q], q !== null && status.data?.enabled === true);
  // A chip re-runs the search for that day exactly like the form: same q state (login return state reads q).
  const pickDay = (iso: string) => {
    const d = parseIsoDate(iso);
    if (!q || !d) return;
    setDate(d); setSelected(null); setQ({ ...q, date: iso });
  };
  // The tab screen is re-created around login and the saved return target is pushed ~300 ms later, i.e. after mount:
  // apply a valid return state whenever the params carry a NEW one (adjust-state-during-render, no effect loop). The
  // applied signature is kept, so it runs once per return push and never overrides what the user types afterwards.
  // The seat/passenger draft (G6) is still restored by SeatPicker once `selected` opens that trip.
  const paramSig = busReturnSignature(params);
  const [appliedSig, setAppliedSig] = useState(paramSig);
  if (paramSig !== null && paramSig !== appliedSig) {
    setAppliedSig(paramSig);
    edit();
    const r = parseBusReturn(params);
    if (r) {
      setFrom(r.from); setTo(r.to); setFromSel(null); setToSel(null); setFromError(undefined); setToError(undefined);
      setDate(parseIsoDate(r.date) ?? addDays(istanbulToday(), 7));
      setFilters(DEFAULT_FILTERS);
      setQ({ from: r.from, to: r.to, date: r.date });
      setSelected(r.trip ? busTripKey(r.trip) : null);
    }
  }
  const showBar = bar !== null && selected !== null;
  const list = trips.data ?? [];
  const open = selected !== null && q ? list.find((t) => `${t.tripId}-${t.fromSeq}-${t.toSeq}` === selected) : undefined;
  useBackToForm(selected !== null, () => setSelected(null));
  // y5: the seat picker opens at its top, under the header that names company, day, hour and route
  const openKey = open ? `${open.tripId}-${open.fromSeq}-${open.toSeq}` : '';
  useEffect(() => {
    if (!openKey) return;
    (screenRef.current as unknown as { scrollTo?: (o: { y: number; animated: boolean }) => void } | null)?.scrollTo?.({ y: 0, animated: false });
    if (open) AccessibilityInfo.announceForAccessibility(`${tx('Koltuk seç')}: ${open.companyName ?? ''} ${open.fromCity} - ${open.toCity}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opened trip
  }, [openKey]);
  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      {open && q ? (
        <AppHeader title={`${open.fromCity} → ${open.toCity}`}
          subtitle={`${open.companyName ? `${open.companyName} · ` : ''}${open.departureAt.slice(0, 10).split('-').reverse().join(lang === 'en' ? '/' : '.')} ${tripSpan(open.departureAt, open.arrivalAt)} · ${money(open.price, open.currency)}`}
          onBack={() => setSelected(null)} />
      ) : (
        <>
          <SearchHeader active="bus" onLogin={() => { setReturnTo(q ? buildBusReturn({ from: q.from, to: q.to, date: q.date, ...partyLink }) : '/bus'); router.navigate('/(auth)/login'); }} />
          <PlanReturnBanner />
        </>
      )}
      <View style={{ flex: 1 }}>
        <Screen scrollRef={screenRef}>
          <DateChangeBar />
          {open && q ? (
            <><LocalTimeNote /><SeatPicker offer={open} search={{ from: q.from, to: q.to, date: q.date }} onBar={onBar} register={register} scrollToView={scrollToView} /></>
          ) : (
          <AsyncView<{ enabled: boolean }> state={status} emptyText={tx('Durum alınamadı.')}>
            {(st) => !st.enabled ? <Muted>{tx('Otobüs satışı şu an kapalı.')}</Muted> : (
              <>
                <SearchCard>
                  <PlacePair onSwap={swap} first={
                  <PlaceField recentKind="busCity" inFrame label={tx('Nereden')} placeholder={tx('Şehir yazın, örn. Ankara')} required value={from} selected={fromSel} error={fromError ? tx(fromError) : fromError}
                    fetchSuggestions={withAliases((q) => busCitySuggestions(q, tx))}
                    onChangeText={(v) => { edit(); setFrom(v); setFromSel(null); setFromError(undefined); }}
                    onSelect={(sg) => { edit(); setFrom(sg.title); setFromSel(sg); setFromError(undefined); }} />} second={
                  <PlaceField recentKind="busCity" inFrame label={tx('Nereye')} placeholder={tx('Şehir yazın, örn. İzmir')} required value={to} selected={toSel} error={toError ? tx(toError) : toError}
                    fetchSuggestions={withAliases((q) => busCitySuggestions(q, tx))}
                    onChangeText={(v) => { edit(); setTo(v); setToSel(null); setToError(undefined); }}
                    onSelect={(sg) => { edit(); setTo(sg.title); setToSel(sg); setToError(undefined); }} />} />
                  <NoBusCityNote text={fromSel ? to : from} chosen={!!fromSel && !!toSel} />
                  <DateField label={busDateLabel(!!planStay, tripPlan?.leg, tx)} value={date} minimumDate={istanbulToday()} onChange={(d) => { edit(); setDate(d); }} />
                  <View style={s.quickRow}>
                    {([['Bugün', 0], ['Yarın', 1]] as const).map(([key, n]) => {
                      const l = tx(key);
                      const on = isoDate(date) === isoDate(addDays(istanbulToday(), n));
                      return (
                        <Pressable key={l} accessibilityRole="button" accessibilityLabel={l} accessibilityState={{ selected: on }} onPress={() => { edit(); setDate(addDays(istanbulToday(), n)); }} style={[s.quick, on && s.quickOn]}>
                          <Text numberOfLines={1} style={[s.quickText, on && s.quickTextOn]}>{l}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {planParty ? <Muted>{busPartyHint(planParty)}</Muted> : null}
                  <TripHint visible={prefill.filled} onClear={clearPrefill} />
                  <Button title={tx('Ara')} disabled={!from.trim() || !to.trim()} onPress={searchTrips} loading={!!q && trips.loading} busyTitle={tx('Aranıyor...')} />
                </SearchCard>
                <RecentSearches items={recent.items} text={(e) => chipText('bus', e, tx)} label={(e) => chipLabel('bus', e, tx)} onPick={pickRecent} onClear={recent.clear} />
                {q && !strip.error && (strip.loading || strip.data) ? <FareStrip days={strip.loading ? null : strip.data} selected={q.date} onSelect={pickDay} emptyText={tx('Sefer yok')} /> : null}
                {q && trips.data && trips.data.length > 0 ? (
                  <ResultFilterBar value={filters} onChange={setFilters} companies={companyCounts(trips.data, busRow)} cabins={[]} />
                ) : null}
                {q && (
                  <AsyncView<TripOffer[]> state={trips} emptyText={NO_BUS_TEXT}>
                    {(all) => {
                      // Empty result: the dead end below tells route from date (contract 5).
                      if (all.length === 0) return null;
                      const items = applyFilters(all, busRow, filters).filter((x) => !wheelchairOnly || hasWheelchairSpace(x));
                      return (
                      <>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
                        <Switch value={wheelchairOnly} onValueChange={setWheelchairOnly} accessibilityLabel={tx(ACCESS_FILTER_LABEL)} testID="bus-wheelchair-filter" />
                        <Text style={s.body}>{tx(ACCESS_FILTER_LABEL)}</Text>
                      </View>
                      <ResultSummary kind="bus" total={all.length} shown={items.length} onClear={clearFilters} />
                      {items.map((t) => {
                      const key = `${t.tripId}-${t.fromSeq}-${t.toSeq}`;
                      return (
                        <Card key={key}>
                          <View style={s.rowBetween}>
                            <Text style={s.title}>{t.companyName ?? `${t.fromCity} → ${t.toCity}`}</Text>
                            <Price amount={t.price} currency={t.currency} />
                          </View>
                          <Text style={s.mono} accessibilityLabel={`${tx('{from} ile {to}', { from: hhmm(t.departureAt), to: hhmm(t.arrivalAt) })}${arrivalDayOffset(t.departureAt, t.arrivalAt, false) > 0 ? ` ${tx('ertesi gün varış')}` : ''}, ${durationText(travelMinutes(t.departureAt, t.arrivalAt), tx)}, ${dmy(t.departureAt)}`}>{`${tripSpan(t.departureAt, t.arrivalAt)} · ${durationText(travelMinutes(t.departureAt, t.arrivalAt), tx)}`}</Text>
                          {t.companyName ? <Text style={s.body}>{`${t.fromCity} → ${t.toCity}`}</Text> : null}
                          {terminalLine(t) ? <Text style={s.body}>{terminalLine(t, tx)}</Text> : null}
                          {showRoute(t) ? <RouteToggle trip={t} /> : null}
                          <Text style={s.muted}>{tx('{count} boş koltuk', { count: t.availableSeats })}</Text>
                          {accessLine(t, tx) ? <Text style={s.muted} testID="bus-access">{accessLine(t, tx)}</Text> : null}
                          <CompanyPetRule kind="bus" organizationId={t.organizationId} />
                          {planStay && arrivesAfterCheckIn(planStay.checkIn, t.departureAt, t.arrivalAt) ? <Text style={s.body}>{tx(BUS_NEXT_DAY_TEXT)}</Text> : null}
                          <Button kind="secondary" title={tx('Koltuk seç')} onPress={() => setSelected(key)} />
                        </Card>
                      );
                      })}
                      </>
                      );
                    }}
                  </AsyncView>
                )}
                {q && trips.data && trips.data.length === 0 ? (() => {
                  // D108: the loaded low-fare strip tells a missing route from a missing date (not loaded or failed: today's text).
                  const empty = !strip.loading && !strip.error ? busEmptyDecision(strip.data, q.date) : { kind: 'UNKNOWN' as const };
                  const onFlights = () => router.navigate('/flights');
                  const onCars = () => router.navigate('/cars');
                  if (empty.kind === 'ROUTE') return <NoBusAlternatives text={BUS_NO_ROUTE_TEXT} onFlights={onFlights} onCars={onCars} />;
                  if (empty.kind === 'DATE') {
                    return (
                      <View style={{ gap: space.sm }}>
                        <Muted>{BUS_NO_DATE_TEXT}</Muted>
                        {empty.nearest ? (
                          <Button kind="secondary" title={nearestBusText(empty.nearest)} onPress={() => { if (empty.nearest) pickDay(empty.nearest); }} />
                        ) : null}
                        <Button kind="secondary" title={tx('Uçak seçeneklerine bakın')} onPress={onFlights} />
                        <Button kind="secondary" title={tx('Araç kiralama seçeneklerine bakın')} onPress={onCars} />
                      </View>
                    );
                  }
                  return <NoBusAlternatives text={NO_BUS_TEXT} onFlights={onFlights} onCars={onCars} />;
                })() : null}
                {q ? <PriceAlertButton request={busAlertRequest({ fromCity: q.from, toCity: q.to, date: q.date })} returnPath={buildBusReturn({ from: q.from, to: q.to, date: q.date, ...partyLink })} /> : null}
              </>
            )}
          </AsyncView>
          )}
          {showBar ? <View style={{ height: STICKY_ACTION_BAR_HEIGHT + insets.bottom }} /> : null}
        </Screen>
      </View>
      {bar && selected !== null ? (
        <StickyActionBar totalLabel={tx('Toplam ({count} koltuk)', { count: bar.count })} amount={bar.amount} currency={bar.currency} actionLabel={tx('Sepete ekle')} disabled={false} onAction={() => { if (action) action(); }} />
      ) : null}
    </View>
  );
}

const makeStyles = ({ color, type, radius, card }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  quickRow: { flexDirection: 'row', gap: space.sm },
  quick: { minHeight: 44, paddingHorizontal: space.lg, borderRadius: radius.full, justifyContent: 'center', borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest },
  quickOn: { backgroundColor: color.primary, borderColor: color.primary },
  quickText: { ...type.labelLg, color: color.onSurface },
  quickTextOn: { color: color.onPrimary },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  title: { ...type.titleMd, color: color.onSurface, flex: 1 },
  mono: { ...type.monoMd, color: color.onSurface },
  monoMd: { ...type.monoMd, color: color.onSurface },
  monoSm: { ...type.monoSm, color: color.onSurfaceVariant },
  muted: { ...type.bodyMd, color: color.onSurfaceVariant },
  body: { ...type.bodyMd, color: color.onSurface },
  routeToggle: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start', paddingRight: space.sm },
  routeToggleText: { ...type.labelLg, color: color.primary },
  routeRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.xs },
  routeMark: { ...type.labelSm, color: color.primary },
  label: { ...type.labelSm, color: color.onSurfaceVariant },
  section: { ...type.titleMd, color: color.onSurface },
  card: { ...card, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  legend: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md },
  legendItem: { width: '50%', flexDirection: 'row', alignItems: 'center', gap: space.sm },
  legendText: { ...type.labelSm, color: color.onSurface },
  legendBox: { width: 28, height: 28, borderRadius: radius.sm, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  legendBoxText: { ...type.monoSm },
  infoBox: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: color.surfaceContainer },
  infoText: { flex: 1, gap: space.xs },
  mapHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  map: { gap: space.sm, alignItems: 'center', paddingVertical: space.sm },
  mapRow: { flexDirection: 'row', alignItems: 'center' },
  block: { flexDirection: 'row', alignItems: 'center' },
  blockSeats: { flexDirection: 'row', gap: space.xs },
  rowNo: { ...type.monoSm, color: color.onSurfaceVariant, width: 32, textAlign: 'center' },
  seat: { borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  seatNo: { ...type.monoSm },
  seatLetter: { ...type.labelSm, fontSize: 13, lineHeight: 16 },
  passHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  seatTitle: { ...type.titleMd, color: color.primary },
  conflict: { ...type.bodyMd, color: color.error },
  switchRow: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  toggleRow: { flexDirection: 'row', gap: space.sm },
  toggle: { flex: 1, minHeight: MIN_TOUCH, borderRadius: radius.md, flexDirection: 'row', gap: space.xs, alignItems: 'center', justifyContent: 'center', backgroundColor: color.surfaceLowest, borderWidth: 1, borderColor: color.outlineVariant },
  toggleText: { ...type.labelLg },
});
