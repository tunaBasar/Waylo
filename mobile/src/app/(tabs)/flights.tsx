import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { setReturnTo } from '@/features/auth/gate';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { FlightOffer } from '@/api';
import { flightsApi } from '@/features/flights/api';
import { useAsync } from '@/features/useAsync';
import { useAuth } from '@/features/auth/AuthContext';
import { AsyncView, Button, Card, ErrorBanner, Screen } from '@/components/ui';
import { PlaceField, SwapButton } from '@/components/PlaceField';
import { airportSuggestions } from '@/features/places/api';
import { resolvePlace, type Suggestion } from '@/features/places/fold';
import { arrivalDayOffset, durationText, travelMinutes } from '@/features/travelTime';
import { AppHeader } from '@/components/AppHeader';
import { ModeTabs } from '@/components/ModeTabs';
import { Price } from '@/components/Price';
import { DateField } from '@/components/DateField';
import { addDays, isoDate, istanbulToday, istanbulTodayIso, parseIsoDate } from '@/features/dates';
import { fmtLocal } from '@/features/format';
import { FareStrip } from '@/components/FareStrip';
import { stripStart, FARE_STRIP_DAYS } from '@/features/flights/fareStrip';
import { clampAdults, totalsText } from '@/features/flights/passengers';
import { PassengerStepper } from '@/components/PassengerStepper';
import { RecentSearches } from '@/components/RecentSearches';
import { chipLabel, chipText, type FlightRecent } from '@/features/recent/helpers';
import { useRecent } from '@/features/recent/useRecent';
import { GuestLoginPill } from '@/components/GuestLoginPill';
import { PriceAlertButton } from '@/features/priceAlerts/PriceAlertButton';
import { flightAlertRequest } from '@/features/priceAlerts/helpers';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

export default function Flights() {
  const router = useRouter();
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  const { user } = useAuth();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [fromSel, setFromSel] = useState<Suggestion | null>(null);
  const [toSel, setToSel] = useState<Suggestion | null>(null);
  const [fromError, setFromError] = useState<string | undefined>(undefined);
  const [toError, setToError] = useState<string | undefined>(undefined);
  const recent = useRecent('flight');
  const swap = () => { setFrom(to); setTo(from); setFromSel(toSel); setToSel(fromSel); setFromError(undefined); setToError(undefined); };
  const search = async () => {
    const [f, t] = await Promise.all([resolvePlace(from, fromSel, airportSuggestions), resolvePlace(to, toSel, airportSuggestions)]);
    setFromError(f ? undefined : 'Havalimanı seçin'); setToError(t ? undefined : 'Havalimanı seçin');
    if (!f || !t) return;
    setFromSel(f); setToSel(t);
    if (f.value === t.value) { setFormError('Kalkış ve varış aynı olamaz.'); return; }
    setFormError(null); setQ({ from: f.value, to: t.value, date: isoDate(date), adults });
    recent.add({ from: f.value, to: t.value, fromLabel: f.title, toLabel: t.title, date: isoDate(date), ...(adults > 1 ? { adults } : {}) });
  };
  const pickRecent = (e: FlightRecent) => {
    const d = parseIsoDate(e.date);
    if (!d) return;
    setFrom(e.fromLabel); setTo(e.toLabel); setDate(d);
    setFromSel({ key: e.from, title: e.fromLabel, value: e.from }); setToSel({ key: e.to, title: e.toLabel, value: e.to });
    setFromError(undefined); setToError(undefined); setFormError(null);
    const n = clampAdults(e.adults);
    setAdults(n);
    setQ({ from: e.from, to: e.to, date: e.date, adults: n });
    recent.add(e);
  };
  const [date, setDate] = useState(() => addDays(istanbulToday(), 7));
  const [formError, setFormError] = useState<string | null>(null);
  const [adults, setAdults] = useState(1);
  const [q, setQ] = useState<{ from: string; to: string; date: string; adults: number } | null>(null);
  const qAdults = q ? q.adults : 1;
  const state = useAsync(() => (q ? flightsApi.search(q) : Promise.resolve([] as FlightOffer[])), [q], q !== null);
  const strip = useAsync(() => {
    const start = q ? stripStart(q.date, istanbulTodayIso()) : null;
    return q && start ? flightsApi.calendar({ from: q.from, to: q.to, start, days: FARE_STRIP_DAYS, adults: q.adults }) : Promise.resolve(null);
  }, [q], q !== null);
  const pickDay = (iso: string) => {
    const d = parseIsoDate(iso);
    if (!q || !d) return;
    setDate(d); setQ({ ...q, date: iso });
  };
  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title="Waylo" right={user ? undefined : <GuestLoginPill onPress={() => { setReturnTo('/flights'); router.navigate('/(auth)/login'); }} />} />
      <ModeTabs active="flights" />
      <Screen>
        <Card>
          <PlaceField label="Nereden" placeholder="Şehir veya havalimanı" required value={from} selected={fromSel} error={fromError}
            fetchSuggestions={airportSuggestions}
            onChangeText={(v) => { setFrom(v); setFromSel(null); setFromError(undefined); }}
            onSelect={(sg) => { setFrom(sg.title); setFromSel(sg); setFromError(undefined); }} />
          <SwapButton onPress={swap} />
          <PlaceField label="Nereye" placeholder="Şehir veya havalimanı" required value={to} selected={toSel} error={toError}
            fetchSuggestions={airportSuggestions}
            onChangeText={(v) => { setTo(v); setToSel(null); setToError(undefined); }}
            onSelect={(sg) => { setTo(sg.title); setToSel(sg); setToError(undefined); }} />
          <DateField label="Tarih" value={date} minimumDate={istanbulToday()} onChange={setDate} />
          <PassengerStepper value={adults} onChange={setAdults} />
          <ErrorBanner message={formError} />
          <Button title="Ara" disabled={!from.trim() || !to.trim()} onPress={search} />
        </Card>
        <RecentSearches items={recent.items} text={(e) => chipText('flight', e)} label={(e) => chipLabel('flight', e)} onPick={pickRecent} onClear={recent.clear} />
        {q && !strip.error && (strip.loading || strip.data) ? <FareStrip days={strip.loading ? null : strip.data} selected={q.date} onSelect={pickDay} /> : null}
        {q && (
          <AsyncView<FlightOffer[]> state={state} isEmpty={(d) => d.length === 0} emptyText="Bu tarih için uçuş bulunamadı.">
            {(offers) => offers.map((o) => (
              <Pressable key={o.offerId} accessibilityRole="button" accessibilityLabel={`${o.airline} ${o.flightNumber}, ${o.departureAirport} ${fmtLocal(o.departureTime)} ${o.arrivalAirport} ${fmtLocal(o.arrivalTime)}${arrivalDayOffset(o.departureTime, o.arrivalTime) > 0 ? ' (ertesi gün varış)' : ''}, ${durationText(travelMinutes(o.departureTime, o.arrivalTime))}, Aktarmasız`} onPress={() => router.push(`/flight/${o.offerId}?adults=${qAdults}`)}>
                <Card>
                  <View style={s.rowBetween}>
                    <Text style={s.title}>{`${o.airline} ${o.flightNumber}`}</Text>
                    <Price amount={o.totalAmount} currency={o.currency} />
                  </View>
                  <View style={s.route}>
                    <Text style={s.mono}>{`${o.departureAirport} ${fmtLocal(o.departureTime)}`}</Text>
                    <MaterialCommunityIcons name="arrow-right" size={16} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
                    <Text style={s.mono}>{`${o.arrivalAirport} ${fmtLocal(o.arrivalTime)}${arrivalDayOffset(o.departureTime, o.arrivalTime) > 0 ? ' +1' : ''}`}</Text>
                  </View>
                  <Text style={s.muted}>{`${durationText(travelMinutes(o.departureTime, o.arrivalTime))} · Aktarmasız`}</Text>
                  <Text style={s.muted}>{`${o.cabin} · ${o.availableSeats} boş koltuk · kişi başı fiyat`}</Text>
                  {totalsText(o, qAdults) ? <Text style={s.title}>{totalsText(o, qAdults)}</Text> : null}
                </Card>
              </Pressable>
            ))}
          </AsyncView>
        )}
        {q ? <PriceAlertButton request={flightAlertRequest(q)} returnPath="/flights" /> : null}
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
});
