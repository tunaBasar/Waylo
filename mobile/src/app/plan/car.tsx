import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useRouter, type Href } from 'expo-router';
import type { Branch, CarOffer, CarUnavailable } from '@/api';
import { useAuth } from '@/features/auth/AuthContext';
import { setReturnTo } from '@/features/auth/gate';
import { useCart } from '@/features/cart/CartContext';
import { carsApi } from '@/features/cars/api';
import { freeWindow, unavailableNote } from '@/features/cars/unavailable';
import { carErrorMessage, PICKUP_LEAD_HINT, pickupLeadError } from '@/features/cars/lead';
import { addDays, isoLocalDateTime, validateRentalTimes } from '@/features/dates';
import { fold } from '@/features/places/fold';
import { useAsync } from '@/features/useAsync';
import { activeStay, usePlan } from '@/features/plan/PlanContext';
import { planApi } from '@/features/plan/api';
import { carInCart, carTimes, ddMM } from '@/features/plan/plan';
import { AppHeader } from '@/components/AppHeader';
import { DateField } from '@/components/DateField';
import { Price } from '@/components/Price';
import { AsyncView, Button, ErrorBanner, Field, Muted } from '@/components/ui';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

type Q = { pickupBranchId: string; returnBranchId: string; pickupAt: string; returnAt: string; driverAge: number };

/** Planner step 5: an optional rental car in the hotel city for the stay, then the cart. */
export default function PlanCar() {
  const router = useRouter();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { user } = useAuth();
  const { plan } = usePlan();
  const stay = activeStay(plan);
  const [wants, setWants] = useState(plan?.transport === 'CAR');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/plan' as Href));
  const goCart = () => { if (user) router.push('/cart'); else { setReturnTo('/cart'); router.navigate('/(auth)/login'); } };

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title="Araç kiralama" subtitle={stay ? `${stay.hotel.city} · ${ddMM(stay.checkIn)} - ${ddMM(stay.checkOut)}` : undefined} onBack={back} />
      <ScrollView style={s.root} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        {!stay ? (
          <>
            <Muted>Önce bir otel ve tarih seçin.</Muted>
            <Button title="Tatil planına başla" onPress={() => router.replace('/plan' as Href)} />
          </>
        ) : (
          <>
            <Text accessibilityRole="header" style={[type.headlineMd, { color: color.onSurface }]}>Araç kiralamak ister misiniz?</Text>
            <View style={s.row}>
              <View style={{ flex: 1 }}><Button title="Evet" kind={wants ? 'primary' : 'secondary'} onPress={() => setWants(true)} /></View>
              <View style={{ flex: 1 }}><Button title="Hayır, sepete git" kind="secondary" onPress={goCart} /></View>
            </View>
            {wants ? <CarPart city={stay.hotel.city} checkIn={stay.checkIn} checkOut={stay.checkOut} /> : null}
            {wants ? <Button title="Sepete git" onPress={goCart} /> : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const nowMs = (): number => Date.now();

function CarPart({ city, checkIn, checkOut }: { city: string; checkIn: string; checkOut: string }) {
  const router = useRouter();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { user } = useAuth();
  const cart = useCart();
  const branches = useAsync(() => planApi.branches(city).then((list) => list.filter((b) => fold(b.city) === fold(city))), [city]);
  const [picked, setPicked] = useState<string | null>(null);
  const list = branches.data ?? [];
  const branchId = list.length === 1 ? list[0].id : picked;
  const [times] = useState(() => carTimes({ checkIn, checkOut }));
  const [pAt, setPAt] = useState(() => times?.pickupAt ?? new Date());
  const [rAt, setRAt] = useState(() => times?.returnAt ?? addDays(new Date(), 1));
  const [age, setAge] = useState('30');
  const [formError, setFormError] = useState<string | null>(null);
  const [q, setQ] = useState<Q | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const offers = useAsync(() => (q ? carsApi.offers(q) : Promise.resolve([] as CarOffer[])).catch((e: unknown) => { throw new Error(carErrorMessage(e)); }), [q], q !== null);
  const done = carInCart(cart.items, { checkIn, checkOut });
  const notOffered = useAsync(() => (q ? carsApi.unavailable(q) : Promise.resolve([] as CarUnavailable[])), [q], q !== null);

  /** "Bu tarihleri ara": search the free stretch the backend named. */
  function searchFree(from: string, until: string) {
    if (!branchId) return;
    const pd = new Date(from);
    const rd = new Date(until);
    if (Number.isNaN(pd.getTime()) || Number.isNaN(rd.getTime())) return;
    const ageN = parseInt(age, 10) || 0;
    setPAt(pd); setRAt(rd); setMsg(null);
    const err = pickupLeadError(pd, nowMs()) ?? validateRentalTimes(pd, rd);
    setFormError(err ?? (ageN < 18 ? 'Sürücü yaşı en az 18 olmalı.' : null));
    if (err || ageN < 18) return;
    setQ({ pickupBranchId: branchId, returnBranchId: branchId, pickupAt: isoLocalDateTime(pd), returnAt: isoLocalDateTime(rd), driverAge: ageN });
  }

  function search() {
    const err = pickupLeadError(pAt, nowMs()) ?? validateRentalTimes(pAt, rAt);
    const ageN = parseInt(age, 10) || 0;
    setFormError(err ?? (ageN < 18 ? 'Sürücü yaşı en az 18 olmalı.' : null));
    if (err || ageN < 18 || !branchId) return;
    setMsg(null);
    setQ({ pickupBranchId: branchId, returnBranchId: branchId, pickupAt: isoLocalDateTime(pAt), returnAt: isoLocalDateTime(rAt), driverAge: ageN });
  }

  return (
    <View style={s.card}>
      {done ? <Text style={[type.labelLg, { color: color.success }]}>Bu konaklama için araç sepette</Text> : null}
      <AsyncView<Branch[]> state={branches} isEmpty={(d) => d.length === 0} emptyText="Bu şehirde kiralama şubesi yok.">
        {(found) => found.length === 1 ? (
          <Text style={[type.bodyMd, { color: color.onSurface }]}>{`Şube: ${found[0].name} · ${found[0].city}`}</Text>
        ) : (
          <>
            <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>Alış ve teslim şubesi</Text>
            {found.map((b) => {
              const on = picked === b.id;
              return (
                <Pressable key={b.id} accessibilityRole="button" accessibilityLabel={`${b.name}, ${b.city}`} accessibilityState={{ selected: on }} onPress={() => setPicked(b.id)}
                  style={[s.branch, on && s.branchOn]}>
                  <MaterialCommunityIcons name={on ? 'radiobox-marked' : 'radiobox-blank'} size={20} color={on ? color.primary : color.outline} accessibilityElementsHidden importantForAccessibility="no" />
                  <Text style={[type.bodyLg, { color: color.onSurface, flex: 1 }]}>{`${b.name} · ${b.city}`}</Text>
                </Pressable>
              );
            })}
          </>
        )}
      </AsyncView>
      {list.length > 0 ? (
        <>
          <DateField label="Alış" mode="datetime" value={pAt} minimumDate={new Date()} onChange={(d) => { setPAt(d); if (rAt <= d) setRAt(addDays(d, 1)); }} />
          <DateField label="Teslim" mode="datetime" value={rAt} minimumDate={pAt} onChange={setRAt} />
          {formError ? null : <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{PICKUP_LEAD_HINT}</Text>}
          <Field label="Sürücü yaşı" value={age} onChangeText={setAge} keyboardType="number-pad" />
          <ErrorBanner message={formError} />
          <Button title="Araçları göster" disabled={!branchId} onPress={search} />
        </>
      ) : null}
      {q ? (
        <AsyncView<CarOffer[]> state={offers} isEmpty={(d) => d.length === 0 && (notOffered.data?.length ?? 0) === 0} emptyText="Bu tarihlerde araç bulunamadı.">
          {(found) => (<>
            {found.length === 0 ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>Bu tarihlerde müsait araç yok. Aşağıda nedenleri ve en yakın müsait tarihler var.</Text> : null}
            {found.map((o, i) => (
            <View key={`${o.category}-${o.transmission}-${i}`} style={s.offer}>
              <Text style={[type.titleMd, { color: color.onSurface }]}>{`${o.exampleModel} ve benzeri`}</Text>
              <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{`${o.category} · ${o.transmission} · ${o.fuelType} · ${o.seatCount} koltuk`}</Text>
              <View style={s.rowBetween}>
                <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{`${o.chargeableDays} gün × `}</Text>
                <Price amount={o.dailyRate} currency={o.currency} size="sm" />
              </View>
              <View style={s.rowBetween}>
                <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>Toplam</Text>
                <Price amount={o.totalAmount} currency={o.currency} />
              </View>
              <View style={s.rowBetween}>
                <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>Depozito</Text>
                <Price amount={o.depositAmount} currency={o.currency} size="sm" />
              </View>
              <Button kind="secondary" title="Sepete ekle" onPress={() => {
                if (!user) { setReturnTo('/plan/car'); router.navigate('/(auth)/login'); return; }
                const ok = cart.add({
                  vertical: 'CAR', label: `${o.exampleModel}, ${q.pickupAt.slice(0, 16)}`, amount: o.totalAmount, currency: o.currency,
                  request: { pickupBranchId: o.pickupBranchId, returnBranchId: o.returnBranchId, category: o.category, transmission: o.transmission, pickupAt: q.pickupAt, returnAt: q.returnAt, driverAge: q.driverAge },
                });
                setMsg(ok ? 'Sepete eklendi' : 'Zaten sepette veya sepet dolu');
              }} />
            </View>
            ))}
            {(notOffered.data?.length ?? 0) > 0 ? (
              <>
                {found.length > 0 ? <Text accessibilityRole="header" style={[type.titleMd, { color: color.onSurface }]}>Bu tarihlerde dolu olanlar</Text> : null}
                {(notOffered.data ?? []).map((u) => {
                  const w = freeWindow(u);
                  return (
                    <View key={`na-${u.category}-${u.transmission}`} style={s.offer}>
                      <Text style={[type.titleMd, { color: color.onSurface }]}>{`${u.exampleModel} ve benzeri`}</Text>
                      <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{`${u.category} · ${u.transmission} · ${u.fuelType} · ${u.seatCount} koltuk`}</Text>
                      <View style={s.rowBetween}>
                        <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>Günlük</Text>
                        <Price amount={u.dailyRate} currency={u.currency} size="sm" />
                      </View>
                      <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{unavailableNote(u)}</Text>
                      {w ? <Button kind="secondary" title="Bu tarihleri ara" onPress={() => searchFree(w.pickupAt, w.returnAt)} /> : null}
                    </View>
                  );
                })}
              </>
            ) : null}
          </>)}
        </AsyncView>
      ) : null}
      {msg ? <Text accessibilityRole="alert" style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{msg}</Text> : null}
    </View>
  );
}

const makeStyles = ({ color, radius, card }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.xl, gap: space.md },
  row: { flexDirection: 'row', gap: space.md },
  card: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  offer: { gap: space.sm, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  branch: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest },
  branchOn: { borderWidth: 2, borderColor: color.primary, backgroundColor: color.surfaceLow },
});
