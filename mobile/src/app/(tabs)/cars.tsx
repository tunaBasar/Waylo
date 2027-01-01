import type { CartItem } from '@/api';
import { UNDER_18_DRIVER_TEXT } from '@/features/cars/party';
import { useEffect, useState } from 'react';
import { licenceState, licenceStateLine } from '@/features/licence/wait';
import { addCarsText, carsNeeded, MAX_CARS_AT_ONCE, partySize, seatPartyText } from '@/features/cars/party';
import { CAR_DEPOSIT_HELP_LINK } from '@/features/cars/depositHelp';
import { branchLabel, CITY_PICK_BRANCH_TEXT, keepReturn, returnOptionText, SAME_BRANCH_ONLY_TEXT, type ReturnOptions } from '@/features/cars/returns';
import { CompanyPetRule } from '@/features/pets/PetRule';
import { StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { Pressable } from '@/components/Tap';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import type { Branch, CarOffer, CarUnavailable } from '@/api';
import { useAuth } from '@/features/auth/AuthContext';
import { setReturnTo } from '@/features/auth/gate';
import { addedToast, ADD_FAILED_TEXT } from '@/features/plan/flow';
import { useToast } from '@/components/Toast';
import { carModelText, rentalDetail } from '@/features/cart/display';
import { carPlaces, carsApi, placeOf, type CityCarOffer } from '@/features/cars/api';
import { clampDate, hoursNote, hoursWindow, timeText } from '@/features/cars/hours';
import { branchCitySuggestions, branchesOfCity, resolveBranchCity } from '@/features/cars/city';
import {
  ALL_BRANCHES, applyCarFilters, carCompanyCounts, carSpecLine, categoryOptions, CITY_MODE_NOTE, cityEmptyText, companyBranchLine,
  DEFAULT_CAR_FILTERS, fuelOptions, transmissionOptions, type CarFilters,
} from '@/features/cars/filters';
import type { Suggestion } from '@/features/places/fold';
import { PlaceField } from '@/components/PlaceField';
import { CarFilterBar, ResultSummary } from '@/components/ResultFilterBar';
import { freeWindow, unavailableNote } from '@/features/cars/unavailable';
import { useAsync } from '@/features/useAsync';
import { DateChangeBar } from '@/features/orders/DateChangeFlow';
import { useLicence } from '@/features/licence/useLicence';
import { licenceOrderNote } from '@/features/licence/wait';
import { useT } from '@/i18n/LanguageContext';
import { ApproxForeign } from '@/i18n/ForeignPrice';
import { useCart } from '@/features/cart/CartContext';
import { AsyncView, Button, Card, Field, FieldError, FieldHint, Muted, Screen } from '@/components/ui';
import { SearchCard, SearchHeader } from '@/components/SearchHeader';
import { Price } from '@/components/Price';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { DateField } from '@/components/DateField';
import { addDays, isoDate, isoLocalDateTime, istanbulTodayIso, validateRentalTimes } from '@/features/dates';
import { carErrorMessage, defaultPickup, MIN_PICKUP_LEAD_MS, PICKUP_LEAD_HINT, pickupLeadError } from '@/features/cars/lead';
import { extraDayNote } from '@/features/cars/rentalDays';
import { RecentSearches } from '@/components/RecentSearches';
import { chipLabel, chipText, type CarRecent } from '@/features/recent/helpers';
import { useRecent } from '@/features/recent/useRecent';
import { buildCarsReturn, carsReturnSignature, parseCarsReturn, type CarsReturn } from '@/features/returnState';
import { money, platformPolicyText } from '@/features/format';
import { usePlatformPolicies } from '@/features/platformPolicies';
import { useTrip, useTripPrefill } from '@/features/trip/TripContext';
import { arrivalPickup, carPrefill } from '@/features/trip/trip';
import { TripHint } from '@/features/trip/TripHint';
import { LegalNotice } from '@/features/legal/LegalUi';
import { CarPriceLines } from '@/features/cars/CarPriceLines';
import { hasSeasonLines } from '@/features/cars/carPriceLines';

/** The form's own default return: 10 days after the pickup, at the pickup hour (8.8: whole 24-hour days). */
const defaultReturn = (pickupAt: Date) => addDays(pickupAt, 10);

/** Branch mode: pickupBranchId set. City mode (section 26, "Tüm şubeler"): pickupBranchId null, city set. */
type Q = { city: string | null; pickupBranchId: string | null; returnBranchId: string | null; pickupAt: string; returnAt: string; driverAge: number };
/** A result card: branch offers have no company/branch, city offers do. */
type Shown = CarOffer & Partial<Pick<CityCarOffer, 'companyName' | 'branchName' | 'organizationId'>>;

function queryOf(r: CarsReturn | null): Q | null {
  if (!r?.pickupAt || !r.returnAt || !r.driverAge || (!r.pickupBranchId && !r.city)) return null;
  return { city: r.city ?? null, pickupBranchId: r.pickupBranchId, returnBranchId: r.returnBranchId, pickupAt: isoLocalDateTime(r.pickupAt), returnAt: isoLocalDateTime(r.returnAt), driverAge: r.driverAge };
}

const returnUrl = (q: Q | null): string => (q ? buildCarsReturn({ pickupBranchId: q.pickupBranchId, returnBranchId: q.returnBranchId, city: q.city, pickupAt: new Date(q.pickupAt), returnAt: new Date(q.returnAt), driverAge: q.driverAge }) : '/cars');

export default function Cars() {
  const { t } = useT();
  const rules = usePlatformPolicies();
  const cart = useCart();
  const s = useStyles(makeStyles);
  const { color, type } = useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const branches = useAsync(() => carsApi.branches(), []);
  const licence = useLicence(!!user);
  // DECISIONS-3112 2.1 and 2.4: a pending licence may order more than 24 h before pickup; the note names the deadline
  const licenceNote = (pickupAt: string | null | undefined) =>
    (user && !licence.loading && !licence.error ? licenceOrderNote(licence.data, pickupAt, undefined, t) : null);
  const params = useLocalSearchParams<{ pickup?: string; ret?: string; city?: string; pickupAt?: string; returnAt?: string; age?: string }>();
  // State restored after the login detour (see features/returnState.ts): on mount, and again below for a later push.
  const [restored] = useState(() => parseCarsReturn(params));
  const [cityText, setCityText] = useState(restored?.city ?? '');
  const [citySel, setCitySel] = useState<Suggestion | null>(null);
  const [cityError, setCityError] = useState<string | undefined>(undefined);
  const [filters, setFilters] = useState<CarFilters>(DEFAULT_CAR_FILTERS);
  const [pickup, setPickup] = useState<string | null>(restored?.pickupBranchId ?? null);
  const [ret, setRet] = useState<string | null>(restored?.returnBranchId ?? null);
  const [pAt, setPAt] = useState(() => restored?.pickupAt ?? defaultPickup(new Date()));
  const [rAt, setRAt] = useState(() => restored?.returnAt ?? (restored?.pickupAt ? addDays(restored.pickupAt, 1) : defaultReturn(pAt)));
  const [age, setAge] = useState(restored?.driverAge ? String(restored.driverAge) : '25');
  const [q, setQ] = useState<Q | null>(() => queryOf(restored));
  const { writeTrip, trip } = useTrip();
  // y4: people of the trip (children and babies count)
  const party = partySize(trip);
  // Trip context prefill (TRIP-CONTEXT-CONTRACT 3): the restored login state wins; the city only when it has branches,
  // the times are the planner's car times (carTimes). Never searches by itself.
  const prefill = useTripPrefill(async (t, alive) => {
    let list: Branch[] = [];
    try { list = await carsApi.branches(); } catch { /* no city then */ }
    if (!alive()) return false;
    const p = carPrefill(t, new Date(), istanbulTodayIso(), list, MIN_PICKUP_LEAD_MS);
    // i6-2: a bus or flight in the cart sets the pick-up to its arrival day, an hour after the arrival (device-local Date
    // with the place's wall clock, as the rest of this form)
    const arrival = arrivalPickup(cart.items ?? [], p.city ?? t?.city);
    if (arrival) {
      const [y, m, d] = arrival.date.split('-').map(Number);
      const at = new Date(y, m - 1, d, Number(arrival.time.slice(0, 2)), 0);
      if (at.getTime() >= Date.now() + MIN_PICKUP_LEAD_MS) {
        p.pickupAt = at;
        if (!p.returnAt || p.returnAt.getTime() <= at.getTime()) p.returnAt = new Date(y, m - 1, d + 3, 10, 0);
      }
    }
    let any = false;
    if (p.city) { setCityText(p.city); setCitySel({ key: p.city, title: p.city, value: p.city }); setCityError(undefined); setPickup(null); setRet(null); any = true; }
    if (p.pickupAt && p.returnAt) { setPAt(p.pickupAt); setRAt(p.returnAt); any = true; }
    return any;
  }, restored !== null, 'CAR');
  const edit = prefill.touch;
  const clearPrefill = () => {
    edit();
    setCityText(''); setCitySel(null); setCityError(undefined); setPickup(null); setRet(null);
    const p0 = defaultPickup(new Date());
    setPAt(p0); setRAt(defaultReturn(p0)); setFormError(null); setHoursMsg(null);
  };
  // The tab screen is re-created around login and the return target is pushed after mount: apply a NEW valid return
  // state once per push (adjust-state-during-render keyed by its signature, so no loop and no override of later edits).
  const paramSig = carsReturnSignature(params);
  const [appliedSig, setAppliedSig] = useState(paramSig);
  if (paramSig !== null && paramSig !== appliedSig) {
    setAppliedSig(paramSig);
    edit();
    const r = parseCarsReturn(params);
    if (r) {
      setPickup(r.pickupBranchId); setRet(r.returnBranchId);
      setCityText(r.city ?? ''); setCitySel(null); setCityError(undefined);
      if (r.pickupAt) { setPAt(r.pickupAt); setRAt(r.returnAt ?? addDays(r.pickupAt, 1)); }
      if (r.driverAge) setAge(String(r.driverAge));
      setQ(queryOf(r)); setFilters(DEFAULT_CAR_FILTERS);
    }
  }
  // Old links and old recent entries carry a branch but no city: show that branch's city once the branches are loaded.
  const restoredBranch = !cityText && pickup ? branches.data?.find((b) => b.id === pickup) : undefined;
  if (restoredBranch) { setCityText(restoredBranch.city); setCitySel({ key: restoredBranch.city, title: restoredBranch.city, value: restoredBranch.city }); }
  const [msg, setMsg] = useState<string | null>(null);
  const toast = useToast();
  const [hoursMsg, setHoursMsg] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  // i6-2: every desk of the chosen place (several companies); the return is the same place or the chosen branch
  const placeIds = (qq: Q) => {
    const places = carPlaces(branches.data ?? [], branchLabel);
    const pick = qq.pickupBranchId as string;
    const ret = qq.returnBranchId ?? pick;
    const pp = placeOf(places, pick);
    const rp = ret === pick ? pp : placeOf(places, ret);
    return { pickupBranchId: pick, returnBranchId: ret, pickupIds: pp?.ids, returnIds: rp?.ids };
  };
  const offers = useAsync<Shown[]>(() => {
    if (!q) return Promise.resolve([]);
    const times = { pickupAt: q.pickupAt, returnAt: q.returnAt, driverAge: q.driverAge };
    const call: Promise<Shown[]> = q.pickupBranchId
      ? carsApi.offers({ ...placeIds(q), ...times })
      : carsApi.cityOffers({ city: q.city ?? '', ...times });
    return call.catch((e: unknown) => { throw new Error(carErrorMessage(e)); });
  }, [q], q !== null);
  // i6: one-way routes of the pickup branch (asked per pickup); a return branch not offered falls back to the pickup
  const [returnOptions, setReturnOptions] = useState<ReturnOptions | null>(null);
  useEffect(() => {
    if (!pickup) return;
    let live = true;
    carsApi.returns(pickup).then((r) => { if (live) setReturnOptions(r); }, () => { if (live) setReturnOptions({ pickupBranchId: pickup, oneWay: [] }); });
    return () => { live = false; };
  }, [pickup]);
  const shownReturns = pickup && returnOptions && returnOptions.pickupBranchId === pickup ? returnOptions.oneWay : null;
  const returnId = pickup ? keepReturn(pickup, ret, returnOptions) : ret;
  const branchMode = q !== null && q.pickupBranchId !== null;
  // Reasons and nearest free dates (UX-FIXES 8) exist per branch only: city mode asks the customer to pick a branch.
  const notOffered = useAsync(() => (q && q.pickupBranchId
    ? carsApi.unavailable({ ...placeIds(q), pickupAt: q.pickupAt, returnAt: q.returnAt, driverAge: q.driverAge })
    : Promise.resolve([] as CarUnavailable[])), [q], branchMode);
  const unavailableList = branchMode ? (notOffered.data ?? []) : [];
  const recent = useRecent('car');
  const allBranches = branches.data ?? [];
  const branchName = (id: string) => allBranches.find((b) => b.id === id)?.name ?? '';
  const resolvedCity = citySel?.value ?? resolveBranchCity(allBranches, cityText);
  const cityBranches = resolvedCity ? branchesOfCity(allBranches, resolvedCity) : [];

  function run(next: Q) { setQ(next); setFilters(DEFAULT_CAR_FILTERS); }

  function changeCity(text: string, sel: Suggestion | null) {
    edit();
    setCityText(text); setCitySel(sel); setCityError(undefined); setPickup(null); setRet(null);
  }

  function search() {
    // Move the times into the chosen branches' opening hours first (the picker is a free clock).
    const pickBranches = pickup ? allBranches.filter((b) => b.id === pickup) : cityBranches;
    const retBranches = returnId ? allBranches.filter((b) => b.id === returnId) : cityBranches;
    const pw = hoursWindow(pickBranches);
    const rw = pickup ? hoursWindow(retBranches) : pw;
    const pc = clampDate(pAt, pw);
    const rc = clampDate(rAt, rw);
    if (pc.changed) setPAt(pc.date);
    if (rc.changed) setRAt(rc.date);
    setHoursMsg(pc.changed && pw ? hoursNote(pw, timeText(pc.date), t) : rc.changed && rw ? hoursNote(rw, timeText(rc.date), t) : null);
    const pAt2 = pc.date;
    const rAt2 = rc.date;
    const err = pickupLeadError(pAt2, Date.now(), t) ?? validateRentalTimes(pAt2, rAt2);
    const ageN = parseInt(age, 10) || 0;
    setFormError(err ? t(err) : ageN < 18 ? t(UNDER_18_DRIVER_TEXT) : null);
    const city = resolvedCity;
    setCityError(city ? undefined : t('Şubesi olan bir şehir seçin.'));
    if (err || ageN < 18 || !city) return;
    const times = { pickupAt: isoLocalDateTime(pAt2), returnAt: isoLocalDateTime(rAt2) };
    writeTrip({ source: 'CAR', city, start: isoDate(pAt2), end: isoDate(rAt2) });
    if (!pickup || !returnId) {
      run({ city, pickupBranchId: null, returnBranchId: null, ...times, driverAge: ageN });
      recent.add({ city, pickupBranchId: '', returnBranchId: '', pickupLabel: city, returnLabel: city, ...times });
      return;
    }
    run({ city, pickupBranchId: pickup, returnBranchId: returnId, ...times, driverAge: ageN });
    const pl = branchName(pickup);
    const rl = branchName(returnId);
    if (pl && rl) recent.add({ city, pickupBranchId: pickup, returnBranchId: returnId, pickupLabel: pl, returnLabel: rl, ...times });
  }

  function pickRecent(e: CarRecent) {
    const pd = new Date(e.pickupAt);
    const rd = new Date(e.returnAt);
    if (Number.isNaN(pd.getTime()) || Number.isNaN(rd.getTime())) return;
    // Old entries have no city: take it from the pickup branch (empty until the branches are loaded).
    const city = e.city ?? allBranches.find((b) => b.id === e.pickupBranchId)?.city ?? '';
    const pickupId = e.pickupBranchId || null;
    if (!pickupId && !city) return;
    edit();
    setCityText(city); setCitySel(city ? { key: city, title: city, value: city } : null); setCityError(undefined);
    setPickup(pickupId); setRet(e.returnBranchId || null); setPAt(pd); setRAt(rd);
    const err = pickupLeadError(pd, Date.now(), t) ?? validateRentalTimes(pd, rd);
    const ageN = parseInt(age, 10) || 0;
    setFormError(err ? t(err) : ageN < 18 ? t(UNDER_18_DRIVER_TEXT) : null);
    if (err || ageN < 18) return;
    if (city) writeTrip({ source: 'CAR', city, start: isoDate(pd), end: isoDate(rd) });
    run({ city: city || null, pickupBranchId: pickupId, returnBranchId: pickupId ? (e.returnBranchId || pickupId) : null, pickupAt: isoLocalDateTime(pd), returnAt: isoLocalDateTime(rd), driverAge: ageN });
    recent.add(e);
  }

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <SearchHeader active="cars" onLogin={() => { setReturnTo(returnUrl(q)); router.navigate('/(auth)/login'); }} />
      <Screen>
        <DateChangeBar />
        <SearchCard>
          <AsyncView<Branch[]> state={branches} isEmpty={(d) => d.length === 0} emptyText={t('Şu an kiralama şubesi yok.')}>
            {(list) => (
              <>
                <PlaceField recentKind="carCity" label={t('Şehir')} placeholder={t('Şehir yazın, örn. Antalya')} required value={cityText} selected={citySel} error={cityError}
                  fetchSuggestions={(text) => Promise.resolve(branchCitySuggestions(list, text, t))}
                  onChangeText={(v) => changeCity(v, null)}
                  onSelect={(sg) => changeCity(sg.title, sg)} />
                {resolvedCity ? (
                  <>
                    <Text style={s.label}>{t('Alış şubesi')}</Text>
                    <BranchRow text={`${t(ALL_BRANCHES)} · ${resolvedCity}`} on={pickup === null} onPress={() => { edit(); setPickup(null); setRet(null); }} />
                    {/* i6-2: one line per place, with the number of companies that have a desk there */}
                    {carPlaces(cityBranches, branchLabel).map((pl) => <BranchRow key={pl.key} text={pl.companies > 1 ? `${pl.label} · ${t('{count} firma', { count: pl.companies })}` : pl.label}
                      on={!!pickup && pl.ids.includes(pickup)} onPress={() => { edit(); setPickup(pl.ids[0]); setRet(pl.ids[0]); }} />)}
                    {pickup === null ? (
                      <>
                        {/* i6-2: the return field is there from the start, closed with its reason */}
                        <Text style={s.label}>{t('Teslim şubesi')}</Text>
                        <Muted>{`${t(CITY_MODE_NOTE)} ${t(CITY_PICK_BRANCH_TEXT)}`}</Muted>
                      </>
                    ) : (
                      <>
                        <Text style={s.label}>{t('Teslim şubesi')}</Text>
                        {/* i6: the pickup branch and the company's one-way routes from it, with the fee */}
                        {shownReturns !== null && shownReturns.length === 0 ? <Muted>{t(SAME_BRANCH_ONLY_TEXT)}</Muted> : null}
                        {(() => { const b = list.find((x) => x.id === pickup); return b ? <BranchRow text={t('{branch} (aldığınız şube)', { branch: branchLabel(b) })} on={returnId === b.id} onPress={() => { edit(); setRet(b.id); }} /> : null; })()}
                        {(shownReturns ?? []).map((o) => <BranchRow key={`r-${o.branch.id}`} text={returnOptionText(o, (a, c) => money(a, c), t)} on={returnId === o.branch.id} onPress={() => { edit(); setRet(o.branch.id); }} />)}
                      </>
                    )}
                  </>
                ) : null}
              </>
            )}
          </AsyncView>
          <DateField label={t('Alış tarihi')} mode="datetime" value={pAt} minimumDate={new Date()} onChange={(d) => { edit(); setPAt(d); if (rAt <= d) setRAt(addDays(d, 1)); }} />
          <DateField label={t('Teslim tarihi')} mode="datetime" value={rAt} minimumDate={pAt} onChange={(d) => { edit(); setRAt(d); }} />
          {extraDayNote(pAt, rAt, t) ? <Text style={s.muted}>{extraDayNote(pAt, rAt, t)}</Text> : null}
          {formError ? <FieldError message={formError} /> : <FieldHint>{t(PICKUP_LEAD_HINT)}</FieldHint>}
          <Field label={t('Sürücü yaşı')} value={age} onChangeText={(v) => { edit(); setAge(v); }} keyboardType="number-pad" />
          {hoursMsg ? <FieldHint>{hoursMsg}</FieldHint> : null}
          <TripHint visible={prefill.filled} onClear={clearPrefill} />
          <Button title={t('Ara')} disabled={!cityText.trim()} onPress={search} loading={!!q && offers.loading} busyTitle={t('Aranıyor...')} />
          <LegalNotice kind="search" />
        </SearchCard>
        <RecentSearches items={recent.items} text={(e) => chipText('car', e, t)} label={(e) => chipLabel('car', e, t)} onPick={pickRecent} onClear={recent.clear} />
        {q && (
          <AsyncView<Shown[]> state={offers} isEmpty={(d) => d.length === 0 && unavailableList.length === 0}
            emptyText={q.pickupBranchId ? t('Bu tarihlerde araç bulunamadı.') : cityEmptyText(q.city ?? '', t)}>
            {(list) => {
              const shown = applyCarFilters(list, filters);
              return (<>
              {list.length === 0 ? <Muted>{t('Bu tarihlerde müsait araç yok. Aşağıda nedenleri ve en yakın müsait tarihler var.')}</Muted> : null}
              {list.length > 0 ? (
                <>
                  <CarFilterBar value={filters} onChange={setFilters} companies={carCompanyCounts(list)}
                    transmissions={transmissionOptions(list)} fuels={fuelOptions(list)} categories={categoryOptions(list)} />
                  <ResultSummary kind="car" total={list.length} shown={shown.length} onClear={() => setFilters({ ...DEFAULT_CAR_FILTERS, sort: filters.sort })} />
                </>
              ) : null}
              {shown.map((o, i) => {
                const where = companyBranchLine(o);
                return (
              <Card key={`${o.pickupBranchId}-${o.category}-${o.transmission}-${i}`}>
                {where ? <Text style={s.where}>{where}</Text> : null}
                <Text style={s.title}>{carModelText(o.exampleModel)}</Text>
                <Text style={s.muted}>{carSpecLine(o, t)}</Text>
                <View style={s.rowBetween}>
                  <Text style={s.muted}>{hasSeasonLines(o.priceLines) ? t('Günlük ortalama') : t('{count} gün ×', { count: o.chargeableDays })}{' '}</Text>
                  <Price amount={o.dailyRate} currency={o.currency} size="sm" />
                </View>
                <CarPriceLines lines={o.priceLines} currency={o.currency} withAverage={false} style={s.muted} />
                <CompanyPetRule kind="car" organizationId={o.organizationId} />
                <View style={s.rowBetween}>
                  <Text style={s.muted}>{t('Toplam')}</Text>
                  <Price amount={o.totalAmount} currency={o.currency} />
                </View>
                {o.currency === 'TRY' ? <ApproxForeign amount={o.totalAmount} /> : null}
                <View style={s.rowBetween}>
                  <Text style={s.muted}>{t('Depozito')}</Text>
                  <Price amount={o.depositAmount} currency={o.currency} size="sm" />
                </View>
                {o.currency === 'TRY' && o.depositAmount != null ? <ApproxForeign amount={o.depositAmount} /> : null}
                <Pressable accessibilityRole="link" onPress={() => router.push('/arac-hasar-depozito' as never)} style={{ minHeight: 44, justifyContent: 'center' }} testID="car-deposit-help"><Text style={{ color: color.primary, textDecorationLine: 'underline' }}>{t(CAR_DEPOSIT_HELP_LINK)}</Text></Pressable>
                {platformPolicyText('CAR', rules.CAR, q?.pickupAt ? `${q.pickupAt}+03:00` : null, undefined, t) ? <Text style={s.muted}>{platformPolicyText('CAR', rules.CAR, q?.pickupAt ? `${q.pickupAt}+03:00` : null, undefined, t)}</Text> : null}
                {/* y4: the licence before any press: what is needed, its state and until when */}
                {licenceStateLine(licenceState(!!user, user && !licence.loading && !licence.error ? licence.data : user ? undefined : null), q?.pickupAt, t) ? (
                  <Text testID="car-licence-state" style={[type.bodyMd, { color: color.onSurface }]}>{licenceStateLine(licenceState(!!user, user && !licence.loading && !licence.error ? licence.data : user ? undefined : null), q?.pickupAt, t)}</Text>
                ) : null}
                {!user || (!licence.loading && !licence.data) ? <Button kind="secondary" title={t('Ehliyeti şimdi yükle')} onPress={() => router.push('/licence' as Href)} /> : null}
                {licenceNote(q?.pickupAt) ? (
                  <>
                    <Text style={s.muted}>{licenceNote(q?.pickupAt)?.text}</Text>
                    {licence.data?.status !== 'PENDING' ? <Button kind="secondary" title={t('Ehliyetimi yükle')} onPress={() => router.push('/licence' as Href)} /> : null}
                  </>
                ) : null}
                {seatPartyText(o.seatCount, party, t) ? <Text testID="car-seat-party" style={[type.bodyMd, { color: color.onSurface }]}>{seatPartyText(o.seatCount, party, t)}</Text> : null}
                {(() => {
                  const add = (copies: number) => {
                    if (!user) { setReturnTo(returnUrl(q)); router.navigate('/(auth)/login'); return; }
                    const item: Omit<CartItem, 'id'> = {
                    vertical: 'CAR', label: carModelText(o.exampleModel), detail: rentalDetail(q.pickupAt, q.returnAt, o.branchName), amount: o.totalAmount, currency: o.currency,
                    ...(hasSeasonLines(o.priceLines) ? { carPrice: { dailyRate: o.dailyRate, priceLines: [...o.priceLines] } } : {}),
                    // City mode: the offer's own branch (pickupBranchId == returnBranchId), never the search's.
                    request: { pickupBranchId: o.pickupBranchId, returnBranchId: o.returnBranchId, category: o.category, transmission: o.transmission, pickupAt: q.pickupAt, returnAt: q.returnAt, driverAge: q.driverAge },
                  };
                    const ok = cart.add(item);
                    if (!ok) { toast.show(ADD_FAILED_TEXT); return; }
                    // y4: a large party adds the same car again, marked as copy 1, 2 (the duplicate check lets it in)
                    for (let c = 1; c < copies; c++) cart.add({ ...item, copy: c });
                    setMsg(null);
                    toast.show(addedToast(carModelText(o.exampleModel), t));
                    router.push('/cart');
                  };
                  const need = carsNeeded(o.seatCount, party);
                  return (
                    <>
                      <Button title={t('Sepete ekle')} onPress={() => add(1)} />
                      {need > 1 && need <= MAX_CARS_AT_ONCE ? <Button kind="secondary" title={addCarsText(need, t)} onPress={() => add(need)} /> : null}
                    </>
                  );
                })()}
              </Card>
                );
              })}
              {unavailableList.length > 0 ? (
                <>
                  {list.length > 0 ? <Text {...subHeading} style={s.title}>{t('Bu tarihlerde dolu olanlar')}</Text> : null}
                  {unavailableList.map((u) => {
                    const w = freeWindow(u);
                    return (
                      <Card key={`na-${u.category}-${u.transmission}`}>
                        <Text style={s.title}>{carModelText(u.exampleModel)}</Text>
                        <Text style={s.muted}>{carSpecLine(u, t)}</Text>
                        <View style={s.rowBetween}>
                          <Text style={s.muted}>{t('Günlük')}</Text>
                          <Price amount={u.dailyRate} currency={u.currency} size="sm" />
                        </View>
                        <Text style={s.muted}>{unavailableNote(u, t)}</Text>
                        {w ? <Button kind="secondary" title={t('Bu tarihleri ara')} onPress={() => pickRecent({
                          ...(q.city ? { city: q.city } : {}),
                          pickupBranchId: q.pickupBranchId ?? '', returnBranchId: q.returnBranchId ?? '',
                          pickupLabel: branchName(q.pickupBranchId ?? ''), returnLabel: branchName(q.returnBranchId ?? ''),
                          pickupAt: w.pickupAt, returnAt: w.returnAt,
                        })} /> : null}
                      </Card>
                    );
                  })}
                </>
              ) : null}
            </>);
            }}
          </AsyncView>
        )}
        {msg ? <Muted>{msg}</Muted> : null}
      </Screen>
    </View>
  );
}

function BranchRow({ text, on, onPress }: { text: string; on: boolean; onPress: () => void }) {
  const { color } = useTheme();
  const s = useStyles(makeStyles);
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={text.replace(/ · /g, ', ')} accessibilityState={{ selected: on, checked: on }} onPress={onPress}
      style={[s.branch, on && s.branchOn]}>
      <MaterialCommunityIcons name={on ? 'radiobox-marked' : 'radiobox-blank'} size={20} color={on ? color.primary : color.outline} accessibilityElementsHidden importantForAccessibility="no" />
      <Text style={s.branchText}>{text}</Text>
    </Pressable>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  label: { ...type.labelSm, color: color.onSurfaceVariant },
  hint: { ...type.labelSm, color: color.onSurfaceVariant },
  title: { ...type.titleMd, color: color.onSurface },
  where: { ...type.labelLg, color: color.primary },
  muted: { ...type.bodyMd, color: color.onSurfaceVariant },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  branch: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest },
  branchOn: { borderWidth: 2, borderColor: color.primary, backgroundColor: color.surfaceLow },
  branchText: { ...type.bodyLg, color: color.onSurface, flex: 1 },
});
