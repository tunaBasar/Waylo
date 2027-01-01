import { useEffect, useMemo, useRef, useState } from 'react';
import { UNDER_18_DRIVER_TEXT } from '@/features/cars/party';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { Pressable } from '@/components/Tap';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useRouter, type Href } from 'expo-router';
import type { Branch, CarOffer, CarUnavailable } from '@/api';
import { useAuth } from '@/features/auth/AuthContext';
import { setReturnTo } from '@/features/auth/gate';
import { useCart } from '@/features/cart/CartContext';
import { carsApi, type CityCarOffer } from '@/features/cars/api';
import {
  ALL_BRANCHES, applyCarFilters, carCompanyCounts, carSpecLine, categoryOptions, CITY_MODE_NOTE, cityEmptyText, companyBranchLine,
  DEFAULT_CAR_FILTERS, fuelOptions, transmissionOptions, type CarFilters,
} from '@/features/cars/filters';
import { CarFilterBar, ResultSummary } from '@/components/ResultFilterBar';
import { freeWindow, unavailableNote } from '@/features/cars/unavailable';
import { fitCarTimes, fixButtonText, hoursLine, hoursWindow, timeFix, timeText } from '@/features/cars/hours';
import { carErrorMessage, PICKUP_LEAD_HINT, pickupLeadError } from '@/features/cars/lead';
import { extraDayNote } from '@/features/cars/rentalDays';
import { addDays, isoLocalDateTime, validateRentalTimes } from '@/features/dates';
import { fold } from '@/features/places/fold';
import { useAsync } from '@/features/useAsync';
import { carSplitText } from '@/features/car/carGroup';
import { activeStay, usePlan } from '@/features/plan/PlanContext';
import { planApi } from '@/features/plan/api';
import { carInCart, carTimes, ddMM } from '@/features/plan/plan';
import { addedToast, ADD_FAILED_TEXT } from '@/features/plan/flow';
import { PlanSteps } from '@/components/PlanSteps';
import { useToast } from '@/components/Toast';
import { carModelText, rentalDetail } from '@/features/cart/display';
import { arrivalBranch, arrivalFirst, DEFAULT_TIMES_NOTE, hasUntimedLeg, tripCarTimes, tripTimesNote } from '@/features/plan/tripTimes';
import { AppHeader } from '@/components/AppHeader';
import { PackageBadge, PackagePlanBanner } from '@/components/packages/PackagePlanBanner';
import { skipCar } from '@/features/packages/packagePlan';
import { DateField } from '@/components/DateField';
import { Price } from '@/components/Price';
import { AsyncView, Button, Field, FieldError, FieldHint, Muted } from '@/components/ui';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { CarLicenceOrderNote } from '@/features/licence/CarLicenceNotes';
import { useT } from '@/i18n/LanguageContext';
import { ApproxForeign } from '@/i18n/ForeignPrice';
import { CarPriceLines } from '@/features/cars/CarPriceLines';
import { hasSeasonLines } from '@/features/cars/carPriceLines';

/** pickupBranchId null = city mode (section 26.1): every branch of the hotel city, return at the pickup branch. */
type Q = { pickupBranchId: string | null; pickupAt: string; returnAt: string; driverAge: number };
type Shown = CarOffer & Partial<Pick<CityCarOffer, 'companyName' | 'branchName'>>;

/** Planner step 5: an optional rental car in the hotel city for the stay, then the cart. */
export default function PlanCar() {
  const { t } = useT();
  const router = useRouter();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { user } = useAuth();
  const { plan } = usePlan();
  const stay = activeStay(plan);
  const [wants, setWants] = useState(plan?.transport === 'CAR' || !!plan?.curatedPackage?.carBranchId);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/plan' as Href));
  const goCart = () => { if (user) router.push('/cart'); else { setReturnTo('/cart'); router.navigate('/(auth)/login'); } };
  const preset = plan?.curatedPackage;
  // D118: a package without a car skips this step.
  useEffect(() => {
    if (stay && skipCar(preset)) { if (user) router.replace('/cart'); else { setReturnTo('/cart'); router.navigate('/(auth)/login'); } }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset]);

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title={t('Araç kiralama')} subtitle={stay ? `${stay.hotel.city} · ${ddMM(stay.checkIn)} - ${ddMM(stay.checkOut)}` : undefined} onBack={back} />
      <ScrollView style={s.root} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <PlanSteps current="CAR" />
        <PackagePlanBanner />
        {!stay ? (
          <>
            <Muted>{t('Önce bir otel ve tarih seçin.')}</Muted>
            <Button title={t('Tatil planına başla')} onPress={() => router.replace('/plan' as Href)} />
          </>
        ) : (
          <>
            <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface }]}>{t('Araç kiralamak ister misiniz?')}</Text>
            <View style={s.row}>
              <View style={{ flex: 1 }}><Button title={t('Evet')} kind={wants ? 'primary' : 'secondary'} onPress={() => setWants(true)} /></View>
              <View style={{ flex: 1 }}><Button title={t('Araç istemiyorum')} kind="secondary" onPress={goCart} /></View>
            </View>
            {wants ? <CarPart city={stay.hotel.city} checkIn={stay.checkIn} checkOut={stay.checkOut} onAdded={goCart} /> : null}
            {wants ? <Button kind="secondary" title={t('Araç istemiyorum, sepete git')} onPress={goCart} /> : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const nowMs = (): number => Date.now();

function CarPart({ city, checkIn, checkOut, onAdded }: { city: string; checkIn: string; checkOut: string; onAdded: () => void }) {
  const { t } = useT();
  const toast = useToast();
  const router = useRouter();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { user } = useAuth();
  const cart = useCart();
  const { plan } = usePlan();
  const presetBranch = plan?.curatedPackage?.carBranchId ?? undefined;
  const presetCategory = plan?.curatedPackage?.carCategory ?? null;
  const branches = useAsync(() => planApi.branches(city).then((list) => list.filter((b) => fold(b.city) === fold(city))), [city]);
  /** undefined = not chosen yet (the arrival branch of the trip, else the whole city). D118: the package branch first. */
  const [picked, setPicked] = useState<string | null | undefined>(presetBranch);
  const [timesEdited, setTimesEdited] = useState(false);
  const list = useMemo(() => branches.data ?? [], [branches.data]);
  // Planner trip with flights/buses in the cart: the car follows them (arrival + 45 min, return departure - 2 h / 1 h).
  const [trip] = useState(() => tripCarTimes(cart.items, { checkIn, checkOut }));
  const [times] = useState(() => (trip ? { pickupAt: trip.pickupAt, returnAt: trip.returnAt } : carTimes({ checkIn, checkOut })));
  const arrival = useMemo(() => (trip ? arrivalBranch(list, trip.mode, trip.arrivalPlace) : null), [trip, list]);
  const branchId = picked === undefined ? arrival?.id ?? null : picked;
  const [filters, setFilters] = useState<CarFilters>(() => (presetCategory ? { ...DEFAULT_CAR_FILTERS, categories: [presetCategory] } : DEFAULT_CAR_FILTERS));
  /** Opening window of the chosen branch, or the widest one of the city; null while unknown. */
  const win = useMemo(() => hoursWindow(branchId ? list.filter((b) => b.id === branchId) : list), [list, branchId]);
  /** Set once the user edits a time: the branch hours then never move it. */
  const touched = useRef(false);
  const [pAt, setPAt] = useState(() => times?.pickupAt ?? new Date());
  const [rAt, setRAt] = useState(() => times?.returnAt ?? addDays(new Date(), 1));
  const [age, setAge] = useState('25');
  const [formError, setFormError] = useState<string | null>(null);
  // The automatic first search: city mode with the stay's car times and the default age.
  // Starts once the branches (and so their hours) are known, with the default times squeezed into them.
  const [q, setQ] = useState<Q | null>(null);
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStarted.current || !times || !branches.data) return;
    autoStarted.current = true;
    const fit = fitCarTimes(times, win, win);
    if (!touched.current) { setPAt(fit.pickupAt); setRAt(fit.returnAt); }
    setQ({ pickupBranchId: arrival?.id ?? null, pickupAt: isoLocalDateTime(fit.pickupAt), returnAt: isoLocalDateTime(fit.returnAt), driverAge: 25 });
  }, [times, branches.data, win, arrival]);
  // Untouched defaults follow the chosen branch's hours.
  useEffect(() => {
    if (touched.current || !times || !autoStarted.current) return;
    const fit = fitCarTimes(times, win, win);
    setPAt(fit.pickupAt); setRAt(fit.returnAt);
  }, [times, win]);
  const [msg, setMsg] = useState<string | null>(null);
  const offers = useAsync<Shown[]>(() => {
    if (!q) return Promise.resolve([]);
    const t = { pickupAt: q.pickupAt, returnAt: q.returnAt, driverAge: q.driverAge };
    const call: Promise<Shown[]> = q.pickupBranchId
      ? carsApi.offers({ pickupBranchId: q.pickupBranchId, returnBranchId: q.pickupBranchId, ...t })
      : carsApi.cityOffers({ city, ...t });
    return call.catch((e: unknown) => { throw new Error(carErrorMessage(e)); });
  }, [q], q !== null);
  const done = carInCart(cart.items, { checkIn, checkOut });
  const branchMode = q !== null && q.pickupBranchId !== null;
  const notOffered = useAsync(() => (q && q.pickupBranchId
    ? carsApi.unavailable({ pickupBranchId: q.pickupBranchId, returnBranchId: q.pickupBranchId, pickupAt: q.pickupAt, returnAt: q.returnAt, driverAge: q.driverAge })
    : Promise.resolve([] as CarUnavailable[])), [q], branchMode);
  const unavailableList = branchMode ? (notOffered.data ?? []) : [];

  const pickupFix = timeFix(pAt, win);
  const returnFix = timeFix(rAt, win);
  const showHours = !!q && !offers.loading && !!win && (pickupFix !== null || returnFix !== null) && (offers.error !== null || (offers.data?.length === 0));
  /** One tap: move the closed time(s) to the nearest valid slot and search again. */
  function applyFix() {
    const pd = pickupFix ?? pAt;
    const rd = returnFix ?? rAt;
    touched.current = true;
    setPAt(pd); setRAt(rd); setFormError(null);
    run({ pickupBranchId: q?.pickupBranchId ?? branchId, pickupAt: isoLocalDateTime(pd), returnAt: isoLocalDateTime(rd), driverAge: parseInt(age, 10) || 25 });
  }

  function run(next: Q) { setQ(next); setFilters(DEFAULT_CAR_FILTERS); }

  /** "Bu tarihleri ara": search the free stretch the backend named. */
  function searchFree(from: string, until: string) {
    const pd = new Date(from);
    const rd = new Date(until);
    if (Number.isNaN(pd.getTime()) || Number.isNaN(rd.getTime())) return;
    const ageN = parseInt(age, 10) || 0;
    setPAt(pd); setRAt(rd); setMsg(null);
    const err = pickupLeadError(pd, nowMs(), t) ?? validateRentalTimes(pd, rd);
    setFormError(err ? t(err) : ageN < 18 ? t(UNDER_18_DRIVER_TEXT) : null);
    if (err || ageN < 18) return;
    run({ pickupBranchId: q?.pickupBranchId ?? branchId, pickupAt: isoLocalDateTime(pd), returnAt: isoLocalDateTime(rd), driverAge: ageN });
  }

  function search() {
    const err = pickupLeadError(pAt, nowMs(), t) ?? validateRentalTimes(pAt, rAt);
    const ageN = parseInt(age, 10) || 0;
    setFormError(err ? t(err) : ageN < 18 ? t(UNDER_18_DRIVER_TEXT) : null);
    if (err || ageN < 18) return;
    setMsg(null);
    run({ pickupBranchId: branchId, pickupAt: isoLocalDateTime(pAt), returnAt: isoLocalDateTime(rAt), driverAge: ageN });
  }

  return (
    <View style={s.card}>
      {done ? <Text style={[type.labelLg, { color: color.success }]}>{t('Bu konaklama için araç sepette')}</Text> : null}
      {trip && !timesEdited ? <FieldHint>{tripTimesNote({ pickupAt: pAt, returnAt: rAt, mode: trip.mode })}</FieldHint> : null}
      {!trip && !timesEdited && hasUntimedLeg(cart.items) ? <Muted>{DEFAULT_TIMES_NOTE}</Muted> : null}
      <AsyncView<Branch[]> state={branches} isEmpty={(d) => d.length === 0} emptyText={t('Bu şehirde kiralama şubesi yok.')}>
        {(found) => (
          <>
            <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{t('Alış ve teslim şubesi')}</Text>
            {[{ id: null, text: `${t(ALL_BRANCHES)} · ${city}` }, ...arrivalFirst(found, arrival).map((b) => ({ id: b.id as string | null, text: `${b.name} · ${b.city}` }))].map((row) => {
              const on = branchId === row.id;
              return (
                <Pressable key={row.id ?? 'all'} accessibilityRole="radio" accessibilityLabel={row.text.replace(/ · /g, ', ')} accessibilityState={{ selected: on, checked: on }} onPress={() => setPicked(row.id)}
                  style={[s.branch, on && s.branchOn]}>
                  <MaterialCommunityIcons name={on ? 'radiobox-marked' : 'radiobox-blank'} size={20} color={on ? color.primary : color.outline} accessibilityElementsHidden importantForAccessibility="no" />
                  <Text style={[type.bodyLg, { color: color.onSurface, flex: 1 }]}>{row.text}</Text>
                  {row.id && row.id === presetBranch ? <PackageBadge /> : null}
                </Pressable>
              );
            })}
            {branchId === null ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t(CITY_MODE_NOTE)}</Text> : null}
          </>
        )}
      </AsyncView>
      {list.length > 0 ? (
        <>
          <DateField label={t('Alış')} mode="datetime" value={pAt} minimumDate={new Date()} onChange={(d) => { touched.current = true; setTimesEdited(true); setPAt(d); if (rAt <= d) setRAt(addDays(d, 1)); }} />
          <DateField label={t('Teslim')} mode="datetime" value={rAt} minimumDate={pAt} onChange={(d) => { touched.current = true; setTimesEdited(true); setRAt(d); }} />
          {extraDayNote(pAt, rAt, t) ? <FieldHint>{extraDayNote(pAt, rAt, t)}</FieldHint> : null}
          {formError ? null : <FieldHint>{t(PICKUP_LEAD_HINT)}</FieldHint>}
          <Field label={t('Sürücü yaşı')} value={age} onChangeText={setAge} keyboardType="number-pad" />
          <FieldError message={formError} />
          <Button title={t('Araçları göster')} onPress={search} />
        </>
      ) : null}
      {showHours ? (
        <View style={s.offer} accessibilityRole="alert">
          <Text style={[type.titleMd, { color: color.onSurface }]}>{t('Seçtiğiniz saatte şube kapalı')}</Text>
          <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{hoursLine(win, t)}</Text>
          <Button kind="secondary" title={pickupFix && returnFix && timeText(pickupFix) !== timeText(returnFix)
            ? t('Alış {pickup}, teslim {time} olarak değiştir', { pickup: timeText(pickupFix), time: timeText(returnFix) })
            : fixButtonText(timeText((pickupFix ?? returnFix) as Date), t)} onPress={applyFix} />
        </View>
      ) : null}
      {q ? <CarLicenceOrderNote pickups={[q.pickupAt]} /> : null}
      {q ? (
        <AsyncView<Shown[]> state={offers} isEmpty={(d) => d.length === 0 && unavailableList.length === 0}
          emptyText={q.pickupBranchId ? t('Bu tarihlerde araç bulunamadı.') : cityEmptyText(city, t)}>
          {(found) => {
            const shown = applyCarFilters(found, filters);
            return (<>
            {found.length === 0 ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t('Bu tarihlerde müsait araç yok. Aşağıda nedenleri ve en yakın müsait tarihler var.')}</Text> : null}
            {found.length > 0 ? (
              <>
                <CarFilterBar value={filters} onChange={setFilters} companies={carCompanyCounts(found)}
                  transmissions={transmissionOptions(found)} fuels={fuelOptions(found)} categories={categoryOptions(found)} />
                <ResultSummary kind="car" total={found.length} shown={shown.length} onClear={() => setFilters({ ...DEFAULT_CAR_FILTERS, sort: filters.sort })} />
              </>
            ) : null}
            {(() => {
              const text = plan && carSplitText(plan.adults + (plan.childAges?.length ?? 0) + (plan.infantAges?.length ?? 0), shown.map((o) => o.seatCount), t);
              return text ? <Muted>{text}</Muted> : null;
            })()}
            {shown.map((o, i) => {
              const where = companyBranchLine(o);
              return (
            <View key={`${o.pickupBranchId}-${o.category}-${o.transmission}-${i}`} style={s.offer}>
              {where ? <Text style={[type.labelLg, { color: color.primary }]}>{where}</Text> : null}
              <Text style={[type.titleMd, { color: color.onSurface }]}>{carModelText(o.exampleModel)}</Text>
              <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{carSpecLine(o, t)}</Text>
              <View style={s.rowBetween}>
                <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{hasSeasonLines(o.priceLines) ? t('Günlük ortalama') : t('{count} gün ×', { count: o.chargeableDays })}{' '}</Text>
                <Price amount={o.dailyRate} currency={o.currency} size="sm" />
              </View>
              <CarPriceLines lines={o.priceLines} currency={o.currency} withAverage={false} style={[type.bodyMd, { color: color.onSurfaceVariant }]} />
              <View style={s.rowBetween}>
                <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t('Toplam')}</Text>
                <Price amount={o.totalAmount} currency={o.currency} />
              </View>
              {o.currency === 'TRY' ? <ApproxForeign amount={o.totalAmount} /> : null}
              <View style={s.rowBetween}>
                <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t('Depozito')}</Text>
                <Price amount={o.depositAmount} currency={o.currency} size="sm" />
              </View>
              <Button title={t('Aracı ekle')} onPress={() => {
                if (!user) { setReturnTo('/plan/car'); router.navigate('/(auth)/login'); return; }
                const ok = cart.add({
                  vertical: 'CAR', label: carModelText(o.exampleModel), detail: rentalDetail(q.pickupAt, q.returnAt, o.branchName ?? null), amount: o.totalAmount, currency: o.currency,
                  ...(hasSeasonLines(o.priceLines) ? { carPrice: { dailyRate: o.dailyRate, priceLines: [...o.priceLines] } } : {}),
                  request: { pickupBranchId: o.pickupBranchId, returnBranchId: o.returnBranchId, category: o.category, transmission: o.transmission, pickupAt: q.pickupAt, returnAt: q.returnAt, driverAge: q.driverAge },
                });
                if (!ok) { toast.show(ADD_FAILED_TEXT); return; }
                toast.show(addedToast(carModelText(o.exampleModel), t));
                onAdded();
              }} />
            </View>
              );
            })}
            {unavailableList.length > 0 ? (
              <>
                {found.length > 0 ? <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>{t('Bu tarihlerde dolu olanlar')}</Text> : null}
                {unavailableList.map((u) => {
                  const w = freeWindow(u);
                  return (
                    <View key={`na-${u.category}-${u.transmission}`} style={s.offer}>
                      <Text style={[type.titleMd, { color: color.onSurface }]}>{carModelText(u.exampleModel)}</Text>
                      <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{carSpecLine(u, t)}</Text>
                      <View style={s.rowBetween}>
                        <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t('Günlük')}</Text>
                        <Price amount={u.dailyRate} currency={u.currency} size="sm" />
                      </View>
                      <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{unavailableNote(u, t)}</Text>
                      {w ? <Button kind="secondary" title={t('Bu tarihleri ara')} onPress={() => searchFree(w.pickupAt, w.returnAt)} /> : null}
                    </View>
                  );
                })}
              </>
            ) : null}
          </>);
          }}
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
