import { useEffect, useState, type ReactNode } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useAuth } from '@/features/auth/AuthContext';
import { passengerPrefill } from '@/features/auth/prefill';
import { setReturnTo } from '@/features/auth/gate';
import { dropFormDraft, formDraftKey, formDraftUserChanged, saveFormDraft, takeFormDraft } from '@/features/formDraft';
import { activeStay, usePlan } from '@/features/plan/PlanContext';
import { addedToast, ADD_FAILED_TEXT, afterTransportAdd } from '@/features/plan/flow';
import { useToast } from '@/components/Toast';
import { tripDetail } from '@/features/cart/display';
import { outboundTravellers } from '@/features/plan/travellers';
import type { FlightOffer } from '@/api';
import { ADD_AND_PICK_RETURN_TEXT, ONLY_OUTBOUND_BUY_TEXT, onlyOutboundText, returnDateParam, returnLegInCart } from '@/features/flights/roundTrip';
import { flightsApi } from '@/features/flights/api';
import { useAsync } from '@/features/useAsync';
import { useCart } from '@/features/cart/CartContext';
import { localDayTime, tripOf } from '@/features/plan/legCart';
import { AsyncView, Button, Card, Field, FieldError, Muted, Screen } from '@/components/ui';
import { IdentityFields } from '@/features/bus/IdentityFields';
import type { IdentityType } from '@/features/bus/identity';
import { SaveTravellerCheck, TravellerChips, useSavedTravellers } from '@/features/travellers/TravellerChips';
import { afterOrderAction, cardChanged, fillCard, travellersForCard, usedElsewhere, type CardFields, type Traveller } from '@/features/travellers/helpers';
import { flightPassengerKey, setPending } from '@/features/travellers/pending';
import {
  DUPLICATE_IDENTITY_TEXT, draftsFor, duplicatePassengerIndex, flightCartLabel, flightPassengersRequest, clampAdults, offerGroupTotal,
  passengerForms, passengersValid, priceNoteText, totalsText, withServiceFee, type PassengerDraft,
} from '@/features/flights/passengers';
import { allowedSeats, seatsFor } from '@/features/flights/seats';
import { OfferSeatMapSection, SeatMap } from '@/components/flights/SeatMap';
import { dropBarredExitSeats, exitRowBarred, exitSeatKeys, seatsForPassengers, seatsLineText, seatsRequest, seatsTotal, type ChosenOfferSeat } from '@/features/flights/seatMap';
import { bagsLineText, bagsRequest, bagsTotal, duffelPassengersPayload, passengerTitle, type ChosenBag } from '@/features/flights/extras';
import { BagsSection } from '@/components/flights/BagsSection';
import { Price } from '@/components/Price';
import { fmtLocal, money, platformPolicyText } from '@/features/format';
import { usePlatformPolicies } from '@/features/platformPolicies';
import { durationText, travelMinutes } from '@/features/travelTime';
import { AppHeader } from '@/components/AppHeader';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { cabinLabel } from '@/features/results/filters';
import { CountdownBanner } from '@/components/CountdownBanner';
import { DuffelOfferHead, DuffelOfferRules, offerMiddleText } from '@/components/DuffelOffer';
import {
  AIRLINE_RULES_NOTICE_PLAIN, duffelPassengerError, duffelPassengerPayload, emptyDuffelPassenger, fxNote, GENDER_LABEL, isDuffelOffer,
  KVKK_LINK_TEXT, KVKK_TRANSFER_TEXT, needsField, normalizePhone, PASSPORT_VALIDITY_NOTE, PRIVACY_ROUTE, ticketNameText,
  type DuffelPassengerInput, type DuffelSegment, type PassengerGender,
} from '@/features/flights/duffel';
import { carrierAgentLines, effectiveFee, SERVICE_FEE_NOT_REFUNDED, SERVICE_FEE_TOTAL_LABEL, serviceFeeLabel, serviceFeeTotal } from '@/features/flights/serviceFee';
import {
  defaultInfantOf, isMixedParty, LAP_ADULT_LABEL, lapAdultChoices, partyForText, partyFromParams, partyQuery, partyText, passengerTypes,
  seatedCount, typedBirthDateError, typedPassengerTitle, typedPassengersPayload, ageToType, partyAges, withPassenger, type PassengerType,
} from '@/features/flights/party';

/** "Kucağında seyahat edeceği yetişkin": one radio chip per adult without an infant (plus this infant's own adult). */
function LapAdultPicker({ choices, value, onPick }: { choices: number[]; value: number; onPick: (adult: number) => void }) {
  const s = useStyles(makeStyles);
  return (
    <>
      <Text style={s.muted}>{LAP_ADULT_LABEL}</Text>
      <View style={[s.seatRow, s.wrapRow]} accessibilityRole="radiogroup" accessibilityLabel={LAP_ADULT_LABEL}>
        {choices.map((a) => {
          const on = a === value;
          return (
            <Pressable key={a} accessibilityRole="radio" accessibilityLabel={`${LAP_ADULT_LABEL}: ${passengerTitle(a)}`} accessibilityState={{ selected: on, checked: on }} onPress={() => onPick(a)} style={[s.chip, on && s.chipOn]}>
              <Text style={[s.chipText, on && s.chipTextOn]}>{passengerTitle(a)}</Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

/**
 * Passenger form of a Duffel offer: name as on the ID, title, birth date and, when asked, the passport. The lead
 * passenger (index 0) also gives the e-mail and phone once for everyone (DUFFEL-PASSENGERS-BAGS-CONTRACT 3, 4).
 */
function DuffelPassengerCard({ index, count, first, last, dp, fields, onNames, onChange, type, lap, age }: {
  index: number; count: number; first: string; last: string; dp: DuffelPassengerInput; fields: string[] | null | undefined;
  onNames: (patch: { first?: string; last?: string }) => void; onChange: (patch: Partial<DuffelPassengerInput>) => void;
  /** D115: set for mixed parties ("3. yolcu · Çocuk"); the infant card gets its lap adult choice. */
  type?: PassengerType; lap?: ReactNode;
  /** PERSONA-FIXES-CONTRACT 7.5: the age typed in the search (children and infants). */
  age?: number | null;
}) {
  const s = useStyles(makeStyles);
  const nameLine = ticketNameText(first, last);
  const lead = index === 0;
  const who = type ? typedPassengerTitle(index, type, age) : count > 1 ? passengerTitle(index) : 'Yolcu';
  const a11y = (label: string) => (count > 1 ? `${who}, ${label.toLocaleLowerCase('tr-TR')}` : label);
  return (
    <Card>
      <Text accessibilityRole="header" style={s.title}>{who}</Text>
      <Field label="Yolcu adı" accessibilityLabel={a11y('Yolcu adı')} value={first} onChangeText={(t) => onNames({ first: t })} autoCapitalize="words" />
      <Field label="Yolcu soyadı" accessibilityLabel={a11y('Yolcu soyadı')} value={last} onChangeText={(t) => onNames({ last: t })} autoCapitalize="words" />
      {nameLine ? <Text style={s.muted}>{nameLine}</Text> : null}
      <Text style={s.muted}>Unvan</Text>
      <View style={s.seatRow} accessibilityRole="radiogroup">
        {(['MALE', 'FEMALE'] as PassengerGender[]).map((g) => {
          const on = dp.gender === g;
          return (
            <Pressable key={g} accessibilityRole="radio" accessibilityLabel={a11y(GENDER_LABEL[g])} accessibilityState={{ selected: on }} onPress={() => onChange({ gender: g })} style={[s.chip, on && s.chipOn]}>
              <Text style={[s.chipText, on && s.chipTextOn]}>{GENDER_LABEL[g]}</Text>
            </Pressable>
          );
        })}
      </View>
      <Field label="Doğum tarihi (YYYY-AA-GG)" accessibilityLabel={a11y('Doğum tarihi')} value={dp.birthDate} onChangeText={(t) => onChange({ birthDate: t.trim() })} keyboardType="numbers-and-punctuation" placeholder="1990-05-21" maxLength={10} />
      {lap}
      {lead ? (
        <>
          <Field label={count > 1 ? 'E-posta (tüm yolcular için)' : 'E-posta (yolcunun kendi adresi)'} value={dp.email} onChangeText={(t) => onChange({ email: t })} keyboardType="email-address" autoComplete="email" />
          <Field label={count > 1 ? 'Telefon (tüm yolcular için)' : 'Telefon'} value={dp.phone} onChangeText={(t) => onChange({ phone: t })} keyboardType="phone-pad" autoComplete="tel" />
        </>
      ) : null}
      {needsField(fields, 'PASSPORT') ? (
        <>
          <Field label="Pasaport numarası" accessibilityLabel={a11y('Pasaport numarası')} value={dp.passportNumber} onChangeText={(t) => onChange({ passportNumber: t })} autoComplete="off" maxLength={20} />
          <Field label="Pasaportu veren ülke (iki harfli kod)" accessibilityLabel={a11y('Pasaportu veren ülke')} value={dp.passportCountry} onChangeText={(t) => onChange({ passportCountry: t.toUpperCase() })} autoCapitalize="characters" maxLength={2} placeholder="TR" />
          <Field label="Pasaport son geçerlilik tarihi (YYYY-AA-GG)" accessibilityLabel={a11y('Pasaport son geçerlilik tarihi')} value={dp.passportExpiry} onChangeText={(t) => onChange({ passportExpiry: t.trim() })} keyboardType="numbers-and-punctuation" placeholder="2031-05-21" maxLength={10} />
          <Text style={s.muted}>{PASSPORT_VALIDITY_NOTE}</Text>
        </>
      ) : null}
    </Card>
  );
}

/** Segments of a Duffel offer, one line per flight. */
function DuffelSegments({ segments }: { segments: DuffelSegment[] | null | undefined }) {
  const s = useStyles(makeStyles);
  if (!segments || segments.length === 0) return null;
  return (
    <>
      {segments.map((g) => (
        <Text key={`${g.flightNumber}-${g.departureTime}`} style={s.muted}>
          {`${g.carrierName ? `${g.carrierName} ` : ''}${g.flightNumber}: ${g.departureAirport} ${fmtLocal(g.departureTime)} - ${g.arrivalAirport} ${fmtLocal(g.arrivalTime)}`}
        </Text>
      ))}
    </>
  );
}

/** Local "yyyy-MM-ddTHH:mm" of an offer time as the customer sees it (fmtLocal), the raw value when unknown. */
const localIso = (iso: string): string => { const d = localDayTime(iso); return d ? `${d.day}T${d.time}` : iso; };

/** A guest's offer form kept through the sign-in (features/formDraft, memory only). */
interface FlightFormDraft {
  typed: PassengerDraft[]; births: string[]; lapPick: (number | null)[]; dpEdits: Partial<DuffelPassengerInput>[]; bagPick: ChosenBag[];
  seatPick: string[]; offerSeatPick: ChosenOfferSeat[]; chips: (Traveller | null)[]; ticks: boolean[];
}

export default function FlightOfferScreen() {
  const rules = usePlatformPolicies();
  const { id, adults: adultsParam, childAges: childParam, infantAges: infantParam, returnDate: returnDateRaw } = useLocalSearchParams<{ id: string; adults?: string; childAges?: string; infantAges?: string; returnDate?: string }>();
  const adults = clampAdults(adultsParam);
  // FLIGHT-CHILDREN-CONTRACT 5: the party of the search; passengers are adults, then children, then lap infants.
  const party = partyFromParams(adults, childParam, infantParam);
  const mixed = isMixedParty(party);
  const types = passengerTypes(party);
  const ages = partyAges(party);
  const total = types.length;
  const seated = seatedCount(party);
  const agesKey = `${party.childAges.join(',')}|${party.infantAges.join(',')}`;
  const partyQs = new URLSearchParams(partyQuery(party)).toString();
  const cart = useCart();
  const router = useRouter();
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { user } = useAuth();
  const state = useAsync(() => flightsApi.offer(id, adults, { childAges: party.childAges as number[], infantAges: party.infantAges as number[] }), [id, adults, agesKey]);
  const feeState = useAsync(() => flightsApi.serviceFee(), []);
  const feePerPax = effectiveFee(feeState.data);
  const offerFlight = state.data && !isDuffelOffer(state.data) ? state.data.flightNumber : '';
  // Seats load once after the offer; a failure just means no seat choice (no error banner).
  // D107: the full list (occupied seats too) feeds the cabin map; allowedSeats still decides what this fare may take.
  const seatState = useAsync(() => flightsApi.allSeats(offerFlight), [offerFlight], offerFlight !== '');
  const [seatPick, setSeatPick] = useState<string[]>([]);
  // D110: Duffel offers read Duffel's seat map; one optional seat per segment. A failure = no map, booking goes on.
  const duffelOfferId = state.data && isDuffelOffer(state.data) ? state.data.offerId : '';
  const offerSeats = useAsync(() => flightsApi.offerSeatMap(duffelOfferId), [duffelOfferId], duffelOfferId !== '');
  const [offerSeatPick, setOfferSeatPick] = useState<ChosenOfferSeat[]>([]);
  const seatList = seatState.data ?? [];
  const pre = passengerPrefill(user);
  const planCtx = usePlan();
  // Planner return leg: the outbound travellers fill the form (seats excluded); the customer can still change them.
  const [typed, setTyped] = useState<PassengerDraft[]>(() => (planCtx.plan?.leg === 'RETURN' && planCtx.plan.transport === 'FLIGHT'
    ? outboundTravellers(cart.items, 'FLIGHT').map((t) => ({ first: t.firstName, last: t.lastName, identity: { identityType: t.identityType, identityNumber: t.identityNumber, nationality: t.nationality } }))
    : []));
  const drafts = draftsFor(total, typed);
  const forms = passengerForms(drafts, pre);
  const update = (idx: number, patch: Partial<PassengerDraft>) => setTyped((cur) => draftsFor(total, cur).map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  // Seats only for adults and children (the first `seated` passengers); a lap infant takes none.
  const chosenSeats = seatsFor(seated, seatPick);
  // INTERNAL children and infants give a birth date on their card.
  const [births, setBirths] = useState<string[]>([]);
  const setBirth = (idx: number, v: string) => setBirths((cur) => Array.from({ length: Math.max(cur.length, idx + 1) }, (_, i) => (i === idx ? v : cur[i] ?? '')));
  // Infant k sits on the lap of adult infantOf[k]; default: first adult without an infant.
  const [lapPick, setLapPick] = useState<(number | null)[]>([]);
  const infantOf = defaultInfantOf(types, lapPick);
  const pickLap = (k: number, adult: number) => setLapPick(() => infantOf.map((a, j) => (j === k ? adult : a)));
  const infantNo = (idx: number) => types.slice(0, idx).filter((t) => t === 'INFANT').length;
  const dupIdx = duplicatePassengerIndex(forms);
  const day = state.data ? state.data.departureTime.slice(0, 10) : '';
  const internalBirthProblem = (): string | null => {
    for (let i = 0; i < total; i++) {
      if (types[i] === 'ADULT') continue;
      const err = typedBirthDateError(types[i], births[i] ?? '', day, { index: i, age: ages[i] });
      if (err) return withPassenger(`${passengerTitle(i)}: `, i, err);
    }
    return null;
  };
  const valid = passengersValid(forms) && internalBirthProblem() === null;
  const [dpEdits, setDpEdits] = useState<Partial<DuffelPassengerInput>[]>([]);
  const lead: DuffelPassengerInput = { ...emptyDuffelPassenger(user?.email ?? ''), ...(dpEdits[0] ?? {}) };
  // D112: one Duffel passenger per traveller; e-mail and phone are the lead's, given once.
  const dps: DuffelPassengerInput[] = Array.from({ length: total }, (_, i) => (i === 0 ? lead
    : { ...emptyDuffelPassenger(), ...(dpEdits[i] ?? {}), email: lead.email, phone: lead.phone }));
  const editDp = (idx: number, patch: Partial<DuffelPassengerInput>) =>
    setDpEdits((cur) => Array.from({ length: Math.max(cur.length, idx + 1) }, (_, i) => (i === idx ? { ...(cur[i] ?? {}), ...patch } : cur[i] ?? {})));
  // D114 saved travellers: chips above each card and the save checkbox under it (signed-in customers only).
  const saved = useSavedTravellers();
  const [chips, setChips] = useState<(Traveller | null)[]>([]);
  const [ticks, setTicks] = useState<boolean[]>([]);
  const chipOf = (idx: number) => chips[idx] ?? null;
  const setAt = <T,>(arr: T[], idx: number, v: T, empty: T) => Array.from({ length: Math.max(arr.length, idx + 1) }, (_, i) => (i === idx ? v : arr[i] ?? empty));
  /** The fields the card at idx has (INTERNAL: name, identity and a child / infant birth date; Duffel: name, gender, birth date, passport). */
  const cardOf = (idx: number, duffel: boolean): CardFields => (duffel
    ? { firstName: forms[idx].firstName, lastName: forms[idx].lastName, gender: dps[idx].gender, birthDate: dps[idx].birthDate,
      passportNumber: dps[idx].passportNumber, passportCountry: dps[idx].passportCountry, passportExpiry: dps[idx].passportExpiry }
    : { firstName: forms[idx].firstName, lastName: forms[idx].lastName, identityType: forms[idx].identityType, identityNumber: forms[idx].identityNumber,
      nationality: forms[idx].nationality, ...(types[idx] !== 'ADULT' ? { birthDate: births[idx] ?? '' } : {}) });
  function pickTraveller(idx: number, duffel: boolean, t: Traveller) {
    if (chipOf(idx)?.id === t.id) { setChips((c) => setAt(c, idx, null, null)); setTicks((c) => setAt(c, idx, false, false)); return; }
    const p = fillCard(cardOf(idx, duffel), t);
    const names = { ...(p.firstName !== undefined ? { first: p.firstName } : {}), ...(p.lastName !== undefined ? { last: p.lastName } : {}) };
    if (duffel) {
      update(idx, names);
      const { firstName: _f, lastName: _l, ...rest } = p; void _f; void _l;
      editDp(idx, rest as Partial<DuffelPassengerInput>);
    } else {
      const identity = p.identityType ? { identityType: p.identityType as IdentityType, identityNumber: p.identityNumber ?? '', nationality: p.nationality ?? '' } : null;
      update(idx, { ...names, ...(identity ? { identity } : {}) });
      if (p.birthDate !== undefined) setBirth(idx, p.birthDate);
    }
    setChips((c) => setAt(c, idx, t, null));
    setTicks((c) => setAt(c, idx, false, false));
  }
  const checkMode = (idx: number, duffel: boolean): 'save' | 'update' | null => {
    if (!saved) return null;
    const chip = chipOf(idx);
    if (!chip) return 'save';
    return cardChanged(cardOf(idx, duffel), chip) ? 'update' : null;
  };
  /** Chips + checkbox around one card; the card itself stays the D115 one. */
  const chipRow = (idx: number) => (
    <TravellerChips travellers={travellersForCard(saved, types[idx], day, ageToType)} selectedId={chipOf(idx)?.id ?? null}
      disabledIds={usedElsewhere(forms.map((_, i) => chipOf(i)?.id ?? null), idx)} onPick={(t) => pickTraveller(idx, isDuffelOffer(state.data as FlightOffer), t)}
      a11yPrefix={`${idx + 1}. yolcu`} />
  );
  const saveRow = (idx: number, duffel: boolean) => {
    const mode = checkMode(idx, duffel);
    return mode ? <SaveTravellerCheck mode={mode} checked={ticks[idx] ?? false} a11yPrefix={`${idx + 1}. yolcu`} onChange={(on) => setTicks((c) => setAt(c, idx, on, false))} /> : null;
  };
  const rememberTravellers = (o: FlightOffer) => {
    const duffel = isDuffelOffer(o);
    forms.forEach((_, i) => setPending(flightPassengerKey(o.offerId, i), afterOrderAction(cardOf(i, duffel), chipOf(i), ticks[i] ?? false)));
  };
  /** First problem of a Duffel offer's passenger forms, or null; "2. yolcu: ..." for a group. Passport data only goes into the request. */
  const duffelProblem = (o: FlightOffer): string | null => {
    for (let i = 0; i < total; i++) {
      const prefix = total > 1 ? `${passengerTitle(i)}: ` : '';
      if (!forms[i].firstName.trim() || !forms[i].lastName.trim()) return `${prefix}Ad ve soyadı kimlikteki gibi girin.`;
      const dayOf = o.departureTime.slice(0, 10);
      const err = duffelPassengerError(dps[i], dayOf, o.passengerFields, mixed ? (b) => typedBirthDateError(types[i], b, dayOf, { index: i, age: ages[i] }) : undefined);
      if (err) return withPassenger(prefix, i, err);
    }
    return null;
  };
  // D112: extra bags of a Duffel offer; a failure or `bags: []` = no section.
  const extras = useAsync(() => flightsApi.offerExtras(duffelOfferId), [duffelOfferId], duffelOfferId !== '');
  const offerBags = extras.error ? [] : extras.data?.bags ?? [];
  const [bagPick, setBagPick] = useState<ChosenBag[]>([]);
  // Live 31.12: a guest's typed form survives the sign-in (memory only, features/formDraft; twin of the web offer page).
  const draftKey = formDraftKey('flight', id, `${adults}|${agesKey}`);
  const keepDraft = () => saveFormDraft(draftKey, { typed, births, lapPick, dpEdits, bagPick, seatPick, offerSeatPick, chips, ticks } satisfies FlightFormDraft, null);
  const userId = user?.id ?? null;
  useEffect(() => {
    formDraftUserChanged(userId);
    const d = takeFormDraft<FlightFormDraft>(draftKey, userId);
    if (!d) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one restore after the sign-in, not a render loop
    setTyped(d.typed); setBirths(d.births); setLapPick(d.lapPick); setDpEdits(d.dpEdits); setBagPick(d.bagPick);
    setSeatPick(d.seatPick); setOfferSeatPick(d.offerSeatPick); setChips(d.chips); setTicks(d.ticks);
  }, [draftKey, userId]);
  // PERSONA-FIXES-CONTRACT 7.4: exit rows only for adults of 18 and older without a lap infant (twin of the web offer page)
  const exitBarred = exitRowBarred(types.slice(0, seated), infantOf, dps.map((p) => p.birthDate), state.data ? state.data.departureTime.slice(0, 10) : '');
  const seatsPicked = dropBarredExitSeats(seatsForPassengers(offerSeatPick, seated), exitSeatKeys(offerSeats.data), exitBarred);
  const extrasTotal = seatsTotal(seatsPicked) + bagsTotal(bagPick);
  /** Order request passengers with type and infantOf (contract 2); one-type parties keep today's payload. */
  const typed2 = <T extends Record<string, unknown>>(list: T[]): T[] => (mixed ? typedPassengersPayload(list, types, infantOf) : list);
  const cartLabel = (o: FlightOffer) => (mixed ? `${o.flightNumber} ${o.departureAirport} → ${o.arrivalAirport}, ${partyText(party)}` : flightCartLabel(o, adults));
  const [msg, setMsg] = useState<string | null>(null);
  const toast = useToast();
  const { plan, setLeg } = usePlan();
  const inPlan = !!activeStay(plan) && plan?.transport === 'FLIGHT';
  const back = () => (router.canGoBack() ? router.back() : router.replace('/hotels'));
  // PERSONA-FIXES-CONTRACT 7.9: the outbound leg of a round trip search while its return is not in the cart
  const linkReturn = returnDateParam(returnDateRaw);
  const pendingReturn = linkReturn && !returnLegInCart(cart.items, linkReturn) ? linkReturn : null;
  /** Adds this offer to the cart; `withRound` marks the outbound leg and goes back to the return list. */
  const addFlight = (o: FlightOffer, withRound: boolean) => {
    if (!user) { keepDraft(); setReturnTo(`/flight/${id}?${partyQs}`); router.navigate('/(auth)/login'); return; }
    const trip = tripOf(o, total);
    const ok = cart.add({
      vertical: 'FLIGHT', label: cartLabel(o), detail: tripDetail(localIso(o.departureTime), localIso(o.arrivalTime)),
      when: { departAt: localIso(o.departureTime), arriveAt: localIso(o.arrivalTime), from: o.departureAirport, to: o.arrivalAirport }, amount: offerGroupTotal(o, adults) + (isDuffelOffer(o) ? extrasTotal : 0), currency: o.currency,
      ...(isDuffelOffer(o) && seatsPicked.length > 0 ? { seats: seatsPicked } : {}),
      ...(isDuffelOffer(o) && bagsRequest(bagPick).length > 0 ? { bags: bagPick } : {}),
      request: isDuffelOffer(o)
        ? {
          offerId: o.offerId,
          ...(total > 1
            ? { flightPassengers: typed2(duffelPassengersPayload(forms.map((f, i) => ({ ...dps[i], firstName: f.firstName, lastName: f.lastName })), { email: lead.email, phone: normalizePhone(lead.phone) ?? lead.phone.trim() }, needsField(o.passengerFields, 'PASSPORT'))) }
            : { flightPassengers: [{ firstName: forms[0].firstName.trim(), lastName: forms[0].lastName.trim() }], ...duffelPassengerPayload(lead, o.passengerFields) }),
          ...(seatsPicked.length > 0 ? { seats: seatsRequest(seatsPicked) } : {}),
          ...(bagsRequest(bagPick).length > 0 ? { bags: bagsRequest(bagPick) } : {}),
        }
        : { offerId: o.offerId, flightPassengers: typed2(flightPassengersRequest(forms, chosenSeats).map((r, i) => (types[i] !== 'ADULT' && births[i] ? { ...r, birthDate: births[i] } : r))) },
      ...(trip ? { trip } : {}),
      ...(o.testMode ? { testMode: true } : {}),
      ...(withRound && pendingReturn ? { round: { returnDate: pendingReturn } } : {}),
    });
    if (!ok) { toast.show(ADD_FAILED_TEXT); return; }
    dropFormDraft(draftKey);
    rememberTravellers(o);
    setMsg(null);
    toast.show(addedToast(`${o.airline} ${o.flightNumber}`));
    // 7.9: back to the round trip results, which scroll to the return list once the outbound is in the cart
    if (withRound && pendingReturn && router.canGoBack()) { router.back(); return; }
    const next = afterTransportAdd(inPlan, plan?.leg);
    if (next.nextLeg) setLeg(next.nextLeg);
    if (next.route === '/plan/transport') router.navigate(next.route as Href); else router.push(next.route as Href);
  };
  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      {state.data ? (
        <AppHeader title={state.data.flightNumber} subtitle={`${state.data.departureAirport} → ${state.data.arrivalAirport} · ${fmtLocal(state.data.departureTime)}`} onBack={back} />
      ) : <AppHeader title="Uçuş" onBack={back} />}
      <Screen>
      <AsyncView<FlightOffer> state={state} emptyText="Teklif bulunamadı veya süresi doldu.">
        {(o) => (
          <>
            <Card>
              <View style={s.rowBetween}>
                <Text style={s.title}>{`${o.airline} ${o.flightNumber}`}</Text>
                <Price amount={withServiceFee(mixed ? offerGroupTotal(o, adults) : o.totalAmount, feePerPax, mixed ? seated : 1, o.currency)} currency={o.currency} />
              </View>
              {/* 7.7 (live 31.12): the offer header carries the fee like the list card */}
              <Text style={s.muted}>{priceNoteText(mixed ? partyForText(party) : 'kişi başı', feePerPax, o.currency)}</Text>
              <View style={s.route}>
                <Text style={s.mono}>{`${o.departureAirport} ${fmtLocal(o.departureTime)}`}</Text>
                <MaterialCommunityIcons name="arrow-right" size={16} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
                <Text style={s.mono}>{`${o.arrivalAirport} ${fmtLocal(o.arrivalTime)}`}</Text>
              </View>
              <Text style={s.muted}>{isDuffelOffer(o) ? offerMiddleText(o) : `${durationText(travelMinutes(o.departureTime, o.arrivalTime))} · Aktarmasız`}</Text>
              <DuffelOfferHead o={o} />
              {isDuffelOffer(o) ? <DuffelSegments segments={o.segments} /> : null}
              {isDuffelOffer(o) ? <DuffelOfferRules o={o} rule={platformPolicyText('FLIGHT', rules.FLIGHT_DUFFEL, o.departureTime)} /> : null}
              {isDuffelOffer(o) && fxNote(o) ? <Text style={s.muted}>{fxNote(o)}</Text> : null}
              {isDuffelOffer(o) ? null : <Text style={s.muted}>{`${cabinLabel(o.cabin)} · ${o.availableSeats} boş koltuk${mixed ? '' : ' · kişi başı fiyat'}`}</Text>}
              {isDuffelOffer(o) ? null : carrierAgentLines(o.airline).map((l) => <Text key={l} style={s.muted}>{l}</Text>)}
              {isDuffelOffer(o) ? (feePerPax > 0 ? <Text style={s.muted}>{SERVICE_FEE_NOT_REFUNDED}</Text> : null)
                : platformPolicyText('FLIGHT', rules.FLIGHT, o.departureTime) ? <Text style={s.muted}>{`${platformPolicyText('FLIGHT', rules.FLIGHT, o.departureTime)}${feePerPax > 0 ? ` ${SERVICE_FEE_NOT_REFUNDED}` : ''}`}</Text> : null}
              {!mixed && totalsText(o, adults, feePerPax) ? <Text style={s.title}>{totalsText(o, adults, feePerPax)}</Text> : null}
            </Card>
            {isDuffelOffer(o) ? <CountdownBanner until={o.expiresAt} label="Teklif için kalan süre" /> : null}
            {isDuffelOffer(o) ? forms.map((p, idx) => (
              <View key={idx} style={s.paxSlot}>
                {chipRow(idx)}
                <DuffelPassengerCard index={idx} count={total} first={p.firstName} last={p.lastName} dp={dps[idx]} fields={o.passengerFields}
                  type={mixed ? types[idx] : undefined} age={ages[idx]}
                  lap={types[idx] === 'INFANT' ? <LapAdultPicker choices={lapAdultChoices(types, infantOf, infantNo(idx))} value={infantOf[infantNo(idx)]} onPick={(a) => pickLap(infantNo(idx), a)} /> : null}
                  onNames={(patch) => update(idx, patch)} onChange={(patch) => editDp(idx, patch)} />
                {saveRow(idx, true)}
              </View>
            )) : forms.map((p, idx) => {
              const who = mixed ? typedPassengerTitle(idx, types[idx], ages[idx]) : `${idx + 1}. yolcu`;
              return (
              <View key={idx} style={s.paxSlot}>
              {chipRow(idx)}
              <Card>
                <Text accessibilityRole="header" style={s.title}>{who}</Text>
                <Field label="Yolcu adı" accessibilityLabel={forms.length > 1 ? `${idx + 1}. yolcu adı` : 'Yolcu adı'} value={p.firstName} onChangeText={(t) => update(idx, { first: t })} autoCapitalize="words" />
                <Field label="Yolcu soyadı" accessibilityLabel={forms.length > 1 ? `${idx + 1}. yolcu soyadı` : 'Yolcu soyadı'} value={p.lastName} onChangeText={(t) => update(idx, { last: t })} autoCapitalize="words" />
                <IdentityFields a11yPrefix={forms.length > 1 ? `${idx + 1}. yolcu` : undefined} value={drafts[idx].identity} duplicate={dupIdx === idx}
                  onChange={(patch) => update(idx, { identity: { ...drafts[idx].identity, ...patch } })} />
                {types[idx] !== 'ADULT' ? (
                  <>
                    <Field label="Doğum tarihi (YYYY-AA-GG)" accessibilityLabel={`${idx + 1}. yolcu doğum tarihi`} value={births[idx] ?? ''} onChangeText={(t) => setBirth(idx, t.trim())}
                      keyboardType="numbers-and-punctuation" placeholder="2018-05-21" maxLength={10} />
                    {(births[idx] ?? '') !== '' ? <FieldError message={typedBirthDateError(types[idx], births[idx] ?? '', day, { index: idx, age: ages[idx] })} /> : null}
                  </>
                ) : null}
                {types[idx] === 'INFANT' ? <LapAdultPicker choices={lapAdultChoices(types, infantOf, infantNo(idx))} value={infantOf[infantNo(idx)]} onPick={(a) => pickLap(infantNo(idx), a)} /> : null}
                {saveRow(idx, false)}
              </Card>
              </View>
              );
            })}
            {!isDuffelOffer(o) && allowedSeats(seatList, o.cabin, o.totalAmount).length > 0 ? (
              <SeatMap seats={seatList} allowed={new Set(allowedSeats(seatList, o.cabin, o.totalAmount).map((x) => x.seatNumber))}
                chosen={chosenSeats} currency={o.currency} onChange={(next) => setSeatPick(seatsFor(seated, next))} />
            ) : null}
            {isDuffelOffer(o) ? (
              <Card>
                <OfferSeatMapSection map={offerSeats.data} loading={offerSeats.loading} failed={offerSeats.error !== null}
                  chosen={seatsPicked} onChange={setOfferSeatPick} passengers={seated} exitBarred={exitBarred} />
              </Card>
            ) : null}
            {isDuffelOffer(o) && offerBags.length > 0 ? (
              <Card>
                <BagsSection bags={offerBags} passengers={total} segments={o.segments} chosen={bagPick} onChange={setBagPick} />
              </Card>
            ) : null}
            {isDuffelOffer(o) ? (
              <Card>
                <Text style={s.muted}>{AIRLINE_RULES_NOTICE_PLAIN}</Text>
                {o.conditionsOfCarriageUrl ? (
                  <Pressable accessibilityRole="link" accessibilityLabel="Taşıma Koşulları" onPress={() => { void Linking.openURL(o.conditionsOfCarriageUrl as string); }} style={s.link}>
                    <Text style={s.linkText}>Taşıma Koşulları</Text>
                  </Pressable>
                ) : null}
                <Text style={s.muted}>{KVKK_TRANSFER_TEXT}</Text>
                <Pressable accessibilityRole="link" accessibilityLabel={KVKK_LINK_TEXT} onPress={() => router.push(PRIVACY_ROUTE as Href)} style={s.link}>
                  <Text style={s.linkText}>{KVKK_LINK_TEXT}</Text>
                </Pressable>
              </Card>
            ) : null}
            <Card>
              {dupIdx >= 0 ? <FieldError message={DUPLICATE_IDENTITY_TEXT} /> : null}
              {feePerPax > 0 ? <Text style={s.muted}>{`${serviceFeeLabel(feePerPax)}: ${money(serviceFeeTotal(feePerPax, seated), o.currency)}`}</Text> : null}
              {isDuffelOffer(o) && seatsLineText(seatsPicked, (v) => money(v, o.currency)) ? <Text style={s.muted}>{seatsLineText(seatsPicked, (v) => money(v, o.currency))}</Text> : null}
              {isDuffelOffer(o) && bagsLineText(bagPick, (v) => money(v, o.currency)) ? <Text style={s.muted}>{bagsLineText(bagPick, (v) => money(v, o.currency))}</Text> : null}
              {total > 1 || feePerPax > 0 || (isDuffelOffer(o) && extrasTotal > 0) ? (
                <Text style={s.title}>{`${feePerPax > 0 ? SERVICE_FEE_TOTAL_LABEL : 'Toplam'}: ${money(offerGroupTotal(o, adults) + (isDuffelOffer(o) ? extrasTotal : 0) + serviceFeeTotal(feePerPax, seated), o.currency)}`}</Text>
              ) : null}
              {pendingReturn ? <Muted>{onlyOutboundText(pendingReturn)}</Muted> : null}
              <Button title={pendingReturn ? ADD_AND_PICK_RETURN_TEXT : 'Sepete ekle'} disabled={isDuffelOffer(o) ? duffelProblem(o) !== null : !valid} onPress={() => addFlight(o, pendingReturn !== null)} />
              {pendingReturn ? <Button kind="secondary" title={ONLY_OUTBOUND_BUY_TEXT} disabled={isDuffelOffer(o) ? duffelProblem(o) !== null : !valid} onPress={() => addFlight(o, false)} /> : null}
              {isDuffelOffer(o) && duffelProblem(o) ? <Muted>{duffelProblem(o)}</Muted> : null}
              {!isDuffelOffer(o) && internalBirthProblem() ? <Muted>{internalBirthProblem()}</Muted> : null}
              {msg ? <Muted>{msg}</Muted> : null}
            </Card>
          </>
        )}
      </AsyncView>
      </Screen>
    </View>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  route: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { ...type.titleMd, color: color.onSurface, flex: 1 },
  mono: { ...type.monoMd, color: color.onSurface },
  muted: { ...type.bodyMd, color: color.onSurfaceVariant },
  error: { ...type.bodyMd, color: color.error },
  link: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  linkText: { ...type.labelLg, color: color.primary },
  seatRow: { gap: space.sm, paddingVertical: space.xs },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap' },
  paxSlot: { gap: space.sm },
  chip: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceContainer, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: color.primary, borderColor: color.primary },
  chipText: { ...type.titleMd, color: color.onSurface },
  chipTextOn: { color: color.onPrimary },
});
