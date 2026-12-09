import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useAuth } from '@/features/auth/AuthContext';
import { passengerPrefill } from '@/features/auth/prefill';
import { setReturnTo } from '@/features/auth/gate';
import { activeStay, usePlan } from '@/features/plan/PlanContext';
import { addedToast, ADD_FAILED_TEXT, afterTransportAdd } from '@/features/plan/flow';
import { useToast } from '@/components/Toast';
import { tripDetail } from '@/features/cart/display';
import { outboundTravellers } from '@/features/plan/travellers';
import type { FlightOffer } from '@/api';
import { flightsApi } from '@/features/flights/api';
import { useAsync } from '@/features/useAsync';
import { useCart } from '@/features/cart/CartContext';
import { localDayTime, tripOf } from '@/features/plan/legCart';
import { AsyncView, Button, Card, Field, FieldError, Muted, Screen } from '@/components/ui';
import { IdentityFields } from '@/features/bus/IdentityFields';
import {
  DUPLICATE_IDENTITY_TEXT, draftsFor, duplicatePassengerIndex, flightCartLabel, flightPassengersRequest, clampAdults, offerGroupTotal,
  passengerForms, passengersValid, totalsText, type PassengerDraft,
} from '@/features/flights/passengers';
import { allowedSeats, seatChipLabel, seatsFor, seatTakenByOther, type AvailableSeat } from '@/features/flights/seats';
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
  KVKK_LINK_TEXT, KVKK_TRANSFER_TEXT, needsField, PASSPORT_VALIDITY_NOTE, PRIVACY_ROUTE, ticketNameText,
  type DuffelPassengerInput, type DuffelSegment, type PassengerGender,
} from '@/features/flights/duffel';
import { carrierAgentLines, effectiveFee, SERVICE_FEE_NOT_REFUNDED, SERVICE_FEE_TOTAL_LABEL, serviceFeeLabel, serviceFeeTotal } from '@/features/flights/serviceFee';

interface SeatChoiceProps {
  seats: AvailableSeat[];
  chosen: string[];
  index: number;
  passengers: number;
  currency: string;
  onPick: (seat: string) => void;
}

/** Optional seat of one passenger: "Otomatik" (default) or one of the allowed seats. */
function SeatChoice({ seats, chosen, index, passengers, currency, onPick }: SeatChoiceProps) {
  const s = useStyles(makeStyles);
  const mine = chosen[index] ?? '';
  const prefix = passengers > 1 ? `${index + 1}. yolcu ` : '';
  return (
    <View style={s.seatBlock}>
      <Text style={s.muted}>Koltuk (isteğe bağlı)</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.seatRow}>
        <Pressable accessibilityRole="radio" accessibilityLabel={`${prefix}koltuk otomatik`} accessibilityState={{ selected: mine === '' }}
          onPress={() => onPick('')} style={[s.chip, mine === '' && s.chipOn]}>
          <Text style={[s.chipText, mine === '' && s.chipTextOn]}>Otomatik</Text>
        </Pressable>
        {seats.map((seat) => {
          const taken = seatTakenByOther(chosen, index, seat.seatNumber);
          const on = mine === seat.seatNumber;
          const price = money(seat.price, currency);
          return (
            <Pressable key={seat.seatNumber} accessibilityRole="radio" accessibilityLabel={seatChipLabel(seat.seatNumber, price, index, passengers)}
              accessibilityState={{ selected: on, disabled: taken }} disabled={taken} onPress={() => onPick(seat.seatNumber)}
              style={[s.chip, on && s.chipOn, taken && s.chipOff]}>
              <Text style={[s.chipText, on && s.chipTextOn]}>{seat.seatNumber}</Text>
              <Text style={[s.chipPrice, on && s.chipTextOn]}>{price}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Passenger form of a Duffel offer: name as on the ID, title, birth date, e-mail, phone and, when asked, the passport. */
function DuffelPassengerCard({ first, last, dp, fields, onNames, onChange }: {
  first: string; last: string; dp: DuffelPassengerInput; fields: string[] | null | undefined;
  onNames: (patch: { first?: string; last?: string }) => void; onChange: (patch: Partial<DuffelPassengerInput>) => void;
}) {
  const s = useStyles(makeStyles);
  const nameLine = ticketNameText(first, last);
  return (
    <Card>
      <Text accessibilityRole="header" style={s.title}>Yolcu</Text>
      <Field label="Yolcu adı" value={first} onChangeText={(t) => onNames({ first: t })} autoCapitalize="words" />
      <Field label="Yolcu soyadı" value={last} onChangeText={(t) => onNames({ last: t })} autoCapitalize="words" />
      {nameLine ? <Text style={s.muted}>{nameLine}</Text> : null}
      <Text style={s.muted}>Unvan</Text>
      <View style={s.seatRow} accessibilityRole="radiogroup">
        {(['MALE', 'FEMALE'] as PassengerGender[]).map((g) => {
          const on = dp.gender === g;
          return (
            <Pressable key={g} accessibilityRole="radio" accessibilityLabel={GENDER_LABEL[g]} accessibilityState={{ selected: on }} onPress={() => onChange({ gender: g })} style={[s.chip, on && s.chipOn]}>
              <Text style={[s.chipText, on && s.chipTextOn]}>{GENDER_LABEL[g]}</Text>
            </Pressable>
          );
        })}
      </View>
      <Field label="Doğum tarihi (YYYY-AA-GG)" value={dp.birthDate} onChangeText={(t) => onChange({ birthDate: t.trim() })} keyboardType="numbers-and-punctuation" placeholder="1990-05-21" maxLength={10} />
      <Field label="E-posta (yolcunun kendi adresi)" value={dp.email} onChangeText={(t) => onChange({ email: t })} keyboardType="email-address" autoComplete="email" />
      <Field label="Telefon" value={dp.phone} onChangeText={(t) => onChange({ phone: t })} keyboardType="phone-pad" autoComplete="tel" />
      {needsField(fields, 'PASSPORT') ? (
        <>
          <Field label="Pasaport numarası" value={dp.passportNumber} onChangeText={(t) => onChange({ passportNumber: t })} autoComplete="off" maxLength={20} />
          <Field label="Pasaportu veren ülke (iki harfli kod)" value={dp.passportCountry} onChangeText={(t) => onChange({ passportCountry: t.toUpperCase() })} autoCapitalize="characters" maxLength={2} placeholder="TR" />
          <Field label="Pasaport son geçerlilik tarihi (YYYY-AA-GG)" value={dp.passportExpiry} onChangeText={(t) => onChange({ passportExpiry: t.trim() })} keyboardType="numbers-and-punctuation" placeholder="2031-05-21" maxLength={10} />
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

export default function FlightOfferScreen() {
  const rules = usePlatformPolicies();
  const { id, adults: adultsParam } = useLocalSearchParams<{ id: string; adults?: string }>();
  const adults = clampAdults(adultsParam);
  const cart = useCart();
  const router = useRouter();
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { user } = useAuth();
  const state = useAsync(() => flightsApi.offer(id, adults), [id, adults]);
  const feeState = useAsync(() => flightsApi.serviceFee(), []);
  const feePerPax = effectiveFee(feeState.data);
  const offerFlight = state.data && !isDuffelOffer(state.data) ? state.data.flightNumber : '';
  // Seats load once after the offer; a failure just means no seat choice (no error banner).
  const seatState = useAsync(() => flightsApi.seats(offerFlight), [offerFlight], offerFlight !== '');
  const [seatPick, setSeatPick] = useState<string[]>([]);
  const seatList = seatState.data ?? [];
  const pre = passengerPrefill(user);
  const planCtx = usePlan();
  // Planner return leg: the outbound travellers fill the form (seats excluded); the customer can still change them.
  const [typed, setTyped] = useState<PassengerDraft[]>(() => (planCtx.plan?.leg === 'RETURN' && planCtx.plan.transport === 'FLIGHT'
    ? outboundTravellers(cart.items, 'FLIGHT').map((t) => ({ first: t.firstName, last: t.lastName, identity: { identityType: t.identityType, identityNumber: t.identityNumber, nationality: t.nationality } }))
    : []));
  const drafts = draftsFor(adults, typed);
  const forms = passengerForms(drafts, pre);
  const update = (idx: number, patch: Partial<PassengerDraft>) => setTyped((cur) => draftsFor(adults, cur).map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  const chosenSeats = seatsFor(adults, seatPick);
  const pickSeat = (idx: number, seat: string) => setSeatPick((cur) => seatsFor(adults, cur).map((v, i) => (i === idx ? seat : v)));
  const dupIdx = duplicatePassengerIndex(forms);
  const valid = passengersValid(forms);
  const [dpEdit, setDpEdit] = useState<Partial<DuffelPassengerInput>>({});
  const dp: DuffelPassengerInput = { ...emptyDuffelPassenger(user?.email ?? ''), ...dpEdit };
  /** First problem of a Duffel offer's passenger form, or null. Passport data only goes into the request. */
  const duffelProblem = (o: FlightOffer): string | null => {
    if (!forms[0].firstName.trim() || !forms[0].lastName.trim()) return 'Ad ve soyadı kimlikteki gibi girin.';
    return duffelPassengerError(dp, o.departureTime.slice(0, 10), o.passengerFields);
  };
  const [msg, setMsg] = useState<string | null>(null);
  const toast = useToast();
  const { plan, setLeg } = usePlan();
  const inPlan = !!activeStay(plan) && plan?.transport === 'FLIGHT';
  const back = () => (router.canGoBack() ? router.back() : router.replace('/hotels'));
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
                <Price amount={o.totalAmount} currency={o.currency} />
              </View>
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
              {isDuffelOffer(o) ? null : <Text style={s.muted}>{`${cabinLabel(o.cabin)} · ${o.availableSeats} boş koltuk · kişi başı fiyat`}</Text>}
              {isDuffelOffer(o) ? null : carrierAgentLines(o.airline).map((l) => <Text key={l} style={s.muted}>{l}</Text>)}
              {isDuffelOffer(o) ? (feePerPax > 0 ? <Text style={s.muted}>{SERVICE_FEE_NOT_REFUNDED}</Text> : null)
                : platformPolicyText('FLIGHT', rules.FLIGHT, o.departureTime) ? <Text style={s.muted}>{`${platformPolicyText('FLIGHT', rules.FLIGHT, o.departureTime)}${feePerPax > 0 ? ` ${SERVICE_FEE_NOT_REFUNDED}` : ''}`}</Text> : null}
              {totalsText(o, adults) ? <Text style={s.title}>{totalsText(o, adults)}</Text> : null}
            </Card>
            {isDuffelOffer(o) ? <CountdownBanner until={o.expiresAt} label="Teklif için kalan süre" /> : null}
            {isDuffelOffer(o) ? (
              <DuffelPassengerCard first={forms[0].firstName} last={forms[0].lastName} dp={dp} fields={o.passengerFields}
                onNames={(patch) => update(0, patch)} onChange={(patch) => setDpEdit((prev) => ({ ...prev, ...patch }))} />
            ) : forms.map((p, idx) => {
              const offered = allowedSeats(seatList, o.cabin, o.totalAmount);
              return (
              <Card key={idx}>
                <Text accessibilityRole="header" style={s.title}>{`${idx + 1}. yolcu`}</Text>
                <Field label="Yolcu adı" accessibilityLabel={forms.length > 1 ? `${idx + 1}. yolcu adı` : 'Yolcu adı'} value={p.firstName} onChangeText={(t) => update(idx, { first: t })} autoCapitalize="words" />
                <Field label="Yolcu soyadı" accessibilityLabel={forms.length > 1 ? `${idx + 1}. yolcu soyadı` : 'Yolcu soyadı'} value={p.lastName} onChangeText={(t) => update(idx, { last: t })} autoCapitalize="words" />
                <IdentityFields a11yPrefix={forms.length > 1 ? `${idx + 1}. yolcu` : undefined} value={drafts[idx].identity} duplicate={dupIdx === idx}
                  onChange={(patch) => update(idx, { identity: { ...drafts[idx].identity, ...patch } })} />
                {offered.length > 0 ? (
                  <SeatChoice seats={offered} chosen={chosenSeats} index={idx} passengers={forms.length} currency={o.currency} onPick={(seat) => pickSeat(idx, seat)} />
                ) : null}
              </Card>
              );
            })}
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
              {feePerPax > 0 ? <Text style={s.muted}>{`${serviceFeeLabel(feePerPax)}: ${money(serviceFeeTotal(feePerPax, adults), o.currency)}`}</Text> : null}
              {adults > 1 || feePerPax > 0 ? (
                <Text style={s.title}>{`${feePerPax > 0 ? SERVICE_FEE_TOTAL_LABEL : 'Toplam'}: ${money(offerGroupTotal(o, adults) + serviceFeeTotal(feePerPax, adults), o.currency)}`}</Text>
              ) : null}
              <Button title="Sepete ekle" disabled={isDuffelOffer(o) ? duffelProblem(o) !== null : !valid} onPress={() => {
                if (!user) { setReturnTo(`/flight/${id}?adults=${adults}`); router.navigate('/(auth)/login'); return; }
                const trip = tripOf(o, adults);
                const ok = cart.add({
                  vertical: 'FLIGHT', label: flightCartLabel(o, adults), detail: tripDetail(localIso(o.departureTime), localIso(o.arrivalTime)),
                  when: { departAt: localIso(o.departureTime), arriveAt: localIso(o.arrivalTime), from: o.departureAirport, to: o.arrivalAirport }, amount: offerGroupTotal(o, adults), currency: o.currency,
                  request: isDuffelOffer(o)
                    ? { offerId: o.offerId, flightPassengers: [{ firstName: forms[0].firstName.trim(), lastName: forms[0].lastName.trim() }], ...duffelPassengerPayload(dp, o.passengerFields) }
                    : { offerId: o.offerId, flightPassengers: flightPassengersRequest(forms, chosenSeats) },
                  ...(trip ? { trip } : {}),
                  ...(o.testMode ? { testMode: true } : {}),
                });
                if (!ok) { toast.show(ADD_FAILED_TEXT); return; }
                setMsg(null);
                const next = afterTransportAdd(inPlan, plan?.leg);
                toast.show(addedToast(`${o.airline} ${o.flightNumber}`));
                if (next.nextLeg) setLeg(next.nextLeg);
                if (next.route === '/plan/transport') router.navigate(next.route as Href); else router.push(next.route as Href);
              }} />
              {isDuffelOffer(o) && duffelProblem(o) ? <Muted>{duffelProblem(o)}</Muted> : null}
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
  seatBlock: { gap: space.xs },
  seatRow: { gap: space.sm, paddingVertical: space.xs },
  chip: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceContainer, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: color.primary, borderColor: color.primary },
  chipOff: { opacity: 0.4 },
  chipText: { ...type.titleMd, color: color.onSurface },
  chipTextOn: { color: color.onPrimary },
  chipPrice: { ...type.bodyMd, color: color.onSurfaceVariant },
});
