import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
import { Price } from '@/components/Price';
import { fmtLocal, money } from '@/features/format';
import { AppHeader } from '@/components/AppHeader';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

export default function FlightOfferScreen() {
  const { id, adults: adultsParam } = useLocalSearchParams<{ id: string; adults?: string }>();
  const adults = clampAdults(adultsParam);
  const cart = useCart();
  const router = useRouter();
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { user } = useAuth();
  const state = useAsync(() => flightsApi.offer(id, adults), [id, adults]);
  const pre = passengerPrefill(user);
  const [typed, setTyped] = useState<PassengerDraft[]>([]);
  const drafts = draftsFor(adults, typed);
  const forms = passengerForms(drafts, pre);
  const update = (idx: number, patch: Partial<PassengerDraft>) => setTyped((cur) => draftsFor(adults, cur).map((d, i) => (i === idx ? { ...d, ...patch } : d)));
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
              <Text style={s.muted}>{`${o.cabin} · ${o.availableSeats} boş koltuk · kişi başı fiyat`}</Text>
              {totalsText(o, adults) ? <Text style={s.title}>{totalsText(o, adults)}</Text> : null}
            </Card>
            {forms.map((p, idx) => (
              <Card key={idx}>
                <Text accessibilityRole="header" style={s.title}>{`${idx + 1}. yolcu`}</Text>
                <Field label="Yolcu adı" accessibilityLabel={forms.length > 1 ? `${idx + 1}. yolcu adı` : 'Yolcu adı'} value={p.firstName} onChangeText={(t) => update(idx, { first: t })} autoCapitalize="words" />
                <Field label="Yolcu soyadı" accessibilityLabel={forms.length > 1 ? `${idx + 1}. yolcu soyadı` : 'Yolcu soyadı'} value={p.lastName} onChangeText={(t) => update(idx, { last: t })} autoCapitalize="words" />
                <IdentityFields a11yPrefix={forms.length > 1 ? `${idx + 1}. yolcu` : undefined} value={drafts[idx].identity} duplicate={dupIdx === idx}
                  onChange={(patch) => update(idx, { identity: { ...drafts[idx].identity, ...patch } })} />
              </Card>
            ))}
            <Card>
              {dupIdx >= 0 ? <Text accessibilityRole="alert" style={s.error}>{DUPLICATE_IDENTITY_TEXT}</Text> : null}
              {adults > 1 ? <Text style={s.title}>{`Toplam: ${money(offerGroupTotal(o, adults), o.currency)}`}</Text> : null}
              <Button title="Sepete ekle" disabled={!valid} onPress={() => {
                if (!user) { setReturnTo(`/flight/${id}?adults=${adults}`); router.navigate('/(auth)/login'); return; }
                const trip = tripOf(o, adults);
                const ok = cart.add({
                  vertical: 'FLIGHT', label: flightCartLabel(o, adults), amount: offerGroupTotal(o, adults), currency: o.currency,
                  request: { offerId: o.offerId, flightPassengers: flightPassengersRequest(forms) },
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

const makeStyles = ({ color, type }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  route: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { ...type.titleMd, color: color.onSurface, flex: 1 },
  mono: { ...type.monoMd, color: color.onSurface },
  muted: { ...type.bodyMd, color: color.onSurfaceVariant },
  error: { ...type.bodyMd, color: color.error },
});
