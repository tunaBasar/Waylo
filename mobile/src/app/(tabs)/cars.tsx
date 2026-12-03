import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import type { Branch, CarOffer, CarUnavailable } from '@/api';
import { useAuth } from '@/features/auth/AuthContext';
import { setReturnTo } from '@/features/auth/gate';
import { carsApi } from '@/features/cars/api';
import { freeWindow, unavailableNote } from '@/features/cars/unavailable';
import { useAsync } from '@/features/useAsync';
import { useLicence } from '@/features/licence/useLicence';
import { precheckText } from '@/features/licence/rules';
import { useCart } from '@/features/cart/CartContext';
import { AsyncView, Button, Card, ErrorBanner, Field, Muted, Screen } from '@/components/ui';
import { AppHeader } from '@/components/AppHeader';
import { ModeTabs } from '@/components/ModeTabs';
import { Price } from '@/components/Price';
import { GuestLoginPill } from '@/components/GuestLoginPill';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { DateField } from '@/components/DateField';
import { addDays, isoLocalDateTime, validateRentalTimes } from '@/features/dates';
import { carErrorMessage, defaultPickup, PICKUP_LEAD_HINT, pickupLeadError } from '@/features/cars/lead';
import { RecentSearches } from '@/components/RecentSearches';
import { chipLabel, chipText, type CarRecent } from '@/features/recent/helpers';
import { useRecent } from '@/features/recent/useRecent';
import { buildCarsReturn, carsReturnSignature, parseCarsReturn } from '@/features/returnState';

type Q = { pickupBranchId: string; returnBranchId: string; pickupAt: string; returnAt: string; driverAge: number };

export default function Cars() {
  const cart = useCart();
  const s = useStyles(makeStyles);
  const router = useRouter();
  const { user } = useAuth();
  const branches = useAsync(() => carsApi.branches(), []);
  const licence = useLicence(!!user);
  const licenceNote = user ? precheckText(licence.data, !licence.loading && !licence.error) : null;
  const params = useLocalSearchParams<{ pickup?: string; ret?: string; pickupAt?: string; returnAt?: string; age?: string }>();
  // State restored after the login detour (see features/returnState.ts): on mount, and again below for a later push.
  const [restored] = useState(() => parseCarsReturn(params));
  const [pickup, setPickup] = useState<string | null>(restored?.pickupBranchId ?? null);
  const [ret, setRet] = useState<string | null>(restored?.returnBranchId ?? null);
  const [pAt, setPAt] = useState(() => restored?.pickupAt ?? defaultPickup(new Date()));
  const [rAt, setRAt] = useState(() => restored?.returnAt ?? (restored?.pickupAt ? addDays(restored.pickupAt, 1) : (() => { const d = addDays(new Date(), 10); d.setHours(10, 0, 0, 0); return d; })()));
  const [age, setAge] = useState(restored?.driverAge ? String(restored.driverAge) : '30');
  const [q, setQ] = useState<Q | null>(() => (restored?.pickupAt && restored.returnAt && restored.driverAge
    ? { pickupBranchId: restored.pickupBranchId, returnBranchId: restored.returnBranchId, pickupAt: isoLocalDateTime(restored.pickupAt), returnAt: isoLocalDateTime(restored.returnAt), driverAge: restored.driverAge } : null));
  // The tab screen is re-created around login and the return target is pushed after mount: apply a NEW valid return
  // state once per push (adjust-state-during-render keyed by its signature, so no loop and no override of later edits).
  const paramSig = carsReturnSignature(params);
  const [appliedSig, setAppliedSig] = useState(paramSig);
  if (paramSig !== null && paramSig !== appliedSig) {
    setAppliedSig(paramSig);
    const r = parseCarsReturn(params);
    if (r) {
      setPickup(r.pickupBranchId); setRet(r.returnBranchId);
      if (r.pickupAt) { setPAt(r.pickupAt); setRAt(r.returnAt ?? addDays(r.pickupAt, 1)); }
      if (r.driverAge) setAge(String(r.driverAge));
      setQ(r.pickupAt && r.returnAt && r.driverAge
        ? { pickupBranchId: r.pickupBranchId, returnBranchId: r.returnBranchId, pickupAt: isoLocalDateTime(r.pickupAt), returnAt: isoLocalDateTime(r.returnAt), driverAge: r.driverAge } : null);
    }
  }
  const [msg, setMsg] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const offers = useAsync(() => (q ? carsApi.offers(q) : Promise.resolve([] as CarOffer[])).catch((e: unknown) => { throw new Error(carErrorMessage(e)); }), [q], q !== null);
  const returnId = ret ?? pickup;
  const notOffered = useAsync(() => (q ? carsApi.unavailable(q) : Promise.resolve([] as CarUnavailable[])), [q], q !== null);
  const recent = useRecent('car');
  const branchName = (id: string) => branches.data?.find((b) => b.id === id)?.name ?? '';

  function search() {
    const err = pickupLeadError(pAt, Date.now()) ?? validateRentalTimes(pAt, rAt);
    const ageN = parseInt(age, 10) || 0;
    setFormError(err ?? (ageN < 18 ? 'Sürücü yaşı en az 18 olmalı.' : null));
    if (err || ageN < 18) return;
    if (!pickup || !returnId) return;
    setQ({ pickupBranchId: pickup, returnBranchId: returnId, pickupAt: isoLocalDateTime(pAt), returnAt: isoLocalDateTime(rAt), driverAge: ageN });
    const pl = branchName(pickup);
    const rl = branchName(returnId);
    if (pl && rl) recent.add({ pickupBranchId: pickup, returnBranchId: returnId, pickupLabel: pl, returnLabel: rl, pickupAt: isoLocalDateTime(pAt), returnAt: isoLocalDateTime(rAt) });
  }

  function pickRecent(e: CarRecent) {
    const pd = new Date(e.pickupAt);
    const rd = new Date(e.returnAt);
    if (Number.isNaN(pd.getTime()) || Number.isNaN(rd.getTime())) return;
    setPickup(e.pickupBranchId); setRet(e.returnBranchId); setPAt(pd); setRAt(rd);
    const err = pickupLeadError(pd, Date.now()) ?? validateRentalTimes(pd, rd);
    const ageN = parseInt(age, 10) || 0;
    setFormError(err ?? (ageN < 18 ? 'Sürücü yaşı en az 18 olmalı.' : null));
    if (err || ageN < 18) return;
    setQ({ pickupBranchId: e.pickupBranchId, returnBranchId: e.returnBranchId, pickupAt: isoLocalDateTime(pd), returnAt: isoLocalDateTime(rd), driverAge: ageN });
    recent.add(e);
  }

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title="Waylo" right={user ? undefined : <GuestLoginPill onPress={() => { setReturnTo(q ? buildCarsReturn({ pickupBranchId: q.pickupBranchId, returnBranchId: q.returnBranchId, pickupAt: new Date(q.pickupAt), returnAt: new Date(q.returnAt), driverAge: q.driverAge }) : '/cars'); router.navigate('/(auth)/login'); }} />} />
      <ModeTabs active="cars" />
      <Screen>
        <Card>
          <AsyncView<Branch[]> state={branches} isEmpty={(d) => d.length === 0} emptyText="Şu an kiralama şubesi yok.">
            {(list) => (
              <>
                <Text style={s.label}>Alış şubesi</Text>
                {list.map((b) => <BranchRow key={b.id} b={b} on={pickup === b.id} onPress={() => setPickup(b.id)} />)}
                <Text style={s.label}>Teslim şubesi</Text>
                <Muted>Farklı şube seçerseniz tek yön kiralama olur, ek ücret olabilir.</Muted>
                {list.map((b) => <BranchRow key={`r-${b.id}`} b={b} on={returnId === b.id} onPress={() => setRet(b.id)} />)}
              </>
            )}
          </AsyncView>
          <DateField label="Alış" mode="datetime" value={pAt} minimumDate={new Date()} onChange={(d) => { setPAt(d); if (rAt <= d) setRAt(addDays(d, 1)); }} />
          <DateField label="Teslim" mode="datetime" value={rAt} minimumDate={pAt} onChange={setRAt} />
          {formError ? null : <Text style={s.hint}>{PICKUP_LEAD_HINT}</Text>}
          <Field label="Sürücü yaşı" value={age} onChangeText={setAge} keyboardType="number-pad" />
          <ErrorBanner message={formError} />
          <Button title="Ara" disabled={!pickup || !returnId} onPress={search} />
        </Card>
        <RecentSearches items={recent.items} text={(e) => chipText('car', e)} label={(e) => chipLabel('car', e)} onPick={pickRecent} onClear={recent.clear} />
        {q && (
          <AsyncView<CarOffer[]> state={offers} isEmpty={(d) => d.length === 0 && (notOffered.data?.length ?? 0) === 0} emptyText="Bu tarihlerde araç bulunamadı.">
            {(list) => (<>
              {list.length === 0 ? <Muted>Bu tarihlerde müsait araç yok. Aşağıda nedenleri ve en yakın müsait tarihler var.</Muted> : null}
              {list.map((o, i) => (
              <Card key={`${o.category}-${o.transmission}-${i}`}>
                <Text style={s.title}>{`${o.exampleModel} ve benzeri`}</Text>
                <Text style={s.muted}>{`${o.category} · ${o.transmission} · ${o.fuelType} · ${o.seatCount} koltuk`}</Text>
                <View style={s.rowBetween}>
                  <Text style={s.muted}>{`${o.chargeableDays} gün × `}</Text>
                  <Price amount={o.dailyRate} currency={o.currency} size="sm" />
                </View>
                <View style={s.rowBetween}>
                  <Text style={s.muted}>Toplam</Text>
                  <Price amount={o.totalAmount} currency={o.currency} />
                </View>
                <View style={s.rowBetween}>
                  <Text style={s.muted}>Depozito</Text>
                  <Price amount={o.depositAmount} currency={o.currency} size="sm" />
                </View>
                {licenceNote ? (
                  <>
                    <Text style={s.muted}>{licenceNote}</Text>
                    <Button kind="secondary" title="Ehliyetimi yükle" onPress={() => router.push('/licence' as Href)} />
                  </>
                ) : null}
                <Button kind="secondary" title="Sepete ekle" onPress={() => {
                  if (!user) { setReturnTo(buildCarsReturn({ pickupBranchId: q.pickupBranchId, returnBranchId: q.returnBranchId, pickupAt: new Date(q.pickupAt), returnAt: new Date(q.returnAt), driverAge: q.driverAge })); router.navigate('/(auth)/login'); return; }
                  const ok = cart.add({
                    vertical: 'CAR', label: `${o.exampleModel}, ${q.pickupAt.slice(0, 16)}`, amount: o.totalAmount, currency: o.currency,
                    request: { pickupBranchId: o.pickupBranchId, returnBranchId: o.returnBranchId, category: o.category, transmission: o.transmission, pickupAt: q.pickupAt, returnAt: q.returnAt, driverAge: q.driverAge },
                  });
                  setMsg(ok ? 'Sepete eklendi' : 'Zaten sepette veya sepet dolu');
                }} />
              </Card>
              ))}
              {(notOffered.data?.length ?? 0) > 0 ? (
                <>
                  {list.length > 0 ? <Text accessibilityRole="header" style={s.title}>Bu tarihlerde dolu olanlar</Text> : null}
                  {(notOffered.data ?? []).map((u) => {
                    const w = freeWindow(u);
                    return (
                      <Card key={`na-${u.category}-${u.transmission}`}>
                        <Text style={s.title}>{`${u.exampleModel} ve benzeri`}</Text>
                        <Text style={s.muted}>{`${u.category} · ${u.transmission} · ${u.fuelType} · ${u.seatCount} koltuk`}</Text>
                        <View style={s.rowBetween}>
                          <Text style={s.muted}>Günlük</Text>
                          <Price amount={u.dailyRate} currency={u.currency} size="sm" />
                        </View>
                        <Text style={s.muted}>{unavailableNote(u)}</Text>
                        {w ? <Button kind="secondary" title="Bu tarihleri ara" onPress={() => pickRecent({
                          pickupBranchId: q.pickupBranchId, returnBranchId: q.returnBranchId,
                          pickupLabel: branchName(q.pickupBranchId), returnLabel: branchName(q.returnBranchId),
                          pickupAt: w.pickupAt, returnAt: w.returnAt,
                        })} /> : null}
                      </Card>
                    );
                  })}
                </>
              ) : null}
            </>)}
          </AsyncView>
        )}
        {msg ? <Muted>{msg}</Muted> : null}
      </Screen>
    </View>
  );
}

function BranchRow({ b, on, onPress }: { b: Branch; on: boolean; onPress: () => void }) {
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${b.name}, ${b.city}`} accessibilityState={{ selected: on }} onPress={onPress}
      style={[s.branch, on && s.branchOn]}>
      <MaterialCommunityIcons name={on ? 'radiobox-marked' : 'radiobox-blank'} size={20} color={on ? color.primary : color.outline} accessibilityElementsHidden importantForAccessibility="no" />
      <Text style={s.branchText}>{`${b.name} · ${b.city}`}</Text>
    </Pressable>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  label: { ...type.labelSm, color: color.onSurfaceVariant },
  hint: { ...type.labelSm, color: color.onSurfaceVariant },
  title: { ...type.titleMd, color: color.onSurface },
  muted: { ...type.bodyMd, color: color.onSurfaceVariant },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  branch: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest },
  branchOn: { borderWidth: 2, borderColor: color.primary, backgroundColor: color.surfaceLow },
  branchText: { ...type.bodyLg, color: color.onSurface, flex: 1 },
});
