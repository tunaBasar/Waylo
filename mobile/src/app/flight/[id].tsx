import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '@/features/auth/AuthContext';
import { passengerPrefill } from '@/features/auth/prefill';
import { setReturnTo } from '@/features/auth/gate';
import type { FlightOffer } from '@/api';
import { flightsApi } from '@/features/flights/api';
import { useAsync } from '@/features/useAsync';
import { useCart } from '@/features/cart/CartContext';
import { tripOf } from '@/features/plan/legCart';
import { AsyncView, Button, Card, Field, Muted, Screen } from '@/components/ui';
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
  const offerFlight = state.data?.flightNumber ?? '';
  // Seats load once after the offer; a failure just means no seat choice (no error banner).
  const seatState = useAsync(() => flightsApi.seats(offerFlight), [offerFlight], offerFlight !== '');
  const [seatPick, setSeatPick] = useState<string[]>([]);
  const seatList = seatState.data ?? [];
  const pre = passengerPrefill(user);
  const [typed, setTyped] = useState<PassengerDraft[]>([]);
  const drafts = draftsFor(adults, typed);
  const forms = passengerForms(drafts, pre);
  const update = (idx: number, patch: Partial<PassengerDraft>) => setTyped((cur) => draftsFor(adults, cur).map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  const chosenSeats = seatsFor(adults, seatPick);
  const pickSeat = (idx: number, seat: string) => setSeatPick((cur) => seatsFor(adults, cur).map((v, i) => (i === idx ? seat : v)));
  const dupIdx = duplicatePassengerIndex(forms);
  const valid = passengersValid(forms);
  const [msg, setMsg] = useState<string | null>(null);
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
              <Text style={s.muted}>{`${durationText(travelMinutes(o.departureTime, o.arrivalTime))} · Aktarmasız`}</Text>
              <Text style={s.muted}>{`${cabinLabel(o.cabin)} · ${o.availableSeats} boş koltuk · kişi başı fiyat`}</Text>
              {carrierAgentLines(o.airline).map((l) => <Text key={l} style={s.muted}>{l}</Text>)}
              {platformPolicyText('FLIGHT', rules.FLIGHT, o.departureTime) ? <Text style={s.muted}>{`${platformPolicyText('FLIGHT', rules.FLIGHT, o.departureTime)}${feePerPax > 0 ? ` ${SERVICE_FEE_NOT_REFUNDED}` : ''}`}</Text> : null}
              {totalsText(o, adults) ? <Text style={s.title}>{totalsText(o, adults)}</Text> : null}
            </Card>
            {forms.map((p, idx) => {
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
            <Card>
              {dupIdx >= 0 ? <Text accessibilityRole="alert" style={s.error}>{DUPLICATE_IDENTITY_TEXT}</Text> : null}
              {feePerPax > 0 ? <Text style={s.muted}>{`${serviceFeeLabel(feePerPax)}: ${money(serviceFeeTotal(feePerPax, adults), o.currency)}`}</Text> : null}
              {adults > 1 || feePerPax > 0 ? (
                <Text style={s.title}>{`${feePerPax > 0 ? SERVICE_FEE_TOTAL_LABEL : 'Toplam'}: ${money(offerGroupTotal(o, adults) + serviceFeeTotal(feePerPax, adults), o.currency)}`}</Text>
              ) : null}
              <Button title="Sepete ekle" disabled={!valid} onPress={() => {
                if (!user) { setReturnTo(`/flight/${id}?adults=${adults}`); router.navigate('/(auth)/login'); return; }
                const trip = tripOf(o, adults);
                const ok = cart.add({
                  vertical: 'FLIGHT', label: flightCartLabel(o, adults), amount: offerGroupTotal(o, adults), currency: o.currency,
                  request: { offerId: o.offerId, flightPassengers: flightPassengersRequest(forms, chosenSeats) },
                  ...(trip ? { trip } : {}),
                });
                setMsg(ok ? 'Sepete eklendi' : 'Zaten sepette veya sepet dolu');
              }} />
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
  seatBlock: { gap: space.xs },
  seatRow: { gap: space.sm, paddingVertical: space.xs },
  chip: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceContainer, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: color.primary, borderColor: color.primary },
  chipOff: { opacity: 0.4 },
  chipText: { ...type.titleMd, color: color.onSurface },
  chipTextOn: { color: color.onPrimary },
  chipPrice: { ...type.bodyMd, color: color.onSurfaceVariant },
});
