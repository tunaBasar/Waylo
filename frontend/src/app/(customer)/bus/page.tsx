'use client';

import { dayMonthYearText } from '@/lib/short-date';
import { pageLocale } from '@/lib/page-locale';

import { UrlKeyed } from '@/components/UrlKeyed';
import { LocalTimeNote } from '@/components/LocalTimeNote';
import { perPersonText } from '@/lib/per-person';
import { CompanyPetRule } from '@/components/PetRule';
import { withPetSentence } from '@/lib/pet-rules';
import { DateField } from '@/components/calendar/DateField';

import { currentLoginUrl } from '@/lib/surface';
import { usePageShown } from '@/lib/use-page-shown';
import { dropFormDraft, formDraftKey, formDraftUserChanged, saveFormDraft, takeFormDraft } from '@/lib/form-draft';
import { FormEvent, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCartItems, usePlan } from '../plan/usePlan';
import { arrivesAfterCheckIn, busDateLabel, busPlanHint, BUS_NEXT_DAY_TEXT, outboundBusPhone, parseBusParty, planBusParams } from '@/lib/plan';
import { cartWhen } from '@/lib/trip-timeline';
import { useAuth } from '@/lib/auth';
import { passengerPrefill, planGuestNames } from '@/lib/passenger-prefill';
import { busRoundOf, outboundBusTravellers, USE_OUTBOUND_TRAVELLERS_TEXT } from '@/lib/bus-round';
import { ApiError } from '@/lib/api';
import { todayIso } from '@/lib/hotel-stay';
import { PlaceTypeahead, SwapPlacesButton } from '@/components/PlaceTypeahead';
import { fetchBusCityOptions, resolvePlace } from '@/lib/places';
import { withAliases } from '@/lib/place-aliases';
import type { PlaceOption } from '@/lib/places';
import {
  NATIONALITIES, duplicateIdentityIndex, filterNationalities, identityError, identityPayload, type IdentityType,
} from '@/lib/identity';
import { RecentSearches, useRecentSearches } from '@/components/RecentSearches';
import type { BusRecent } from '@/lib/recent-searches';
import { FareStrip } from '@/components/FareStrip';
import { FARE_STRIP_DAYS, stripStart } from '@/lib/flight-fares';
import type { FareDay } from '@/lib/flight-fares';
import { AddToCartButton, OUTLINE_BUTTON, PRIMARY_BUTTON } from '@/components/AddToCartButton';
import { nextAfterAdd } from '@/lib/cart-add';
import { PriceAlertButton } from '@/components/PriceAlertButton';
import { alertRequestFromBusSearch } from '@/lib/price-alerts';
import { durationText, travelMinutes } from '@/lib/travel-time';
import { PromoCodeField } from '@/components/PromoCodeField';
import { SpecialRequestField } from '@/components/SpecialRequestField';
import { DISABLED_TICK_HINT, cleanDraft, draftProblem, sendSpecialRequests, SPECIAL_SAVE_FAILED, specialTargets, type SpecialDraft } from '@/lib/special-requests';
import { NoBusAlternatives } from '@/components/NoBusAlternatives';
import { NoBusCityNote } from '@/components/NoBusCityNote';
import { noBusLinks, noBusText } from '@/lib/no-bus';
import { busEmptyDecision, busPrefill, hasPrefill, istanbulToday, nearestBusText } from '@/lib/trip-context';
import { busCitiesOf, saveTrip, useTripPrefill } from '@/lib/use-trip-context';
import { TripPrefillHint } from '@/components/TripPrefillHint';
import { normalizePromoCode, promoErrorMessage } from '@/lib/pricing';
import {
  customerBusApi, busErrorMessage, seatRows, seatBlockedByGender, formatClock, formatMoney,
  GENDER_LABEL, LAYOUT_LABEL, BUS_PRIVACY_PATH, SEAT_GENDER_CONFLICT_TEXT, contactErrors, nameComplete,
  passengerFullName, seatRuleText, seatPlaceText, saleInfoLines, NO_WITHDRAWAL_NOTE,
  type Gender, type SeatMap, type TripOffer,
} from '@/lib/bus';
import { BusFront, BusBack } from '@/components/bus/BusEnds';
import { TermHelp } from '@/components/TermHelp';
import { busBuyMissing } from '@/lib/bus-buy-gate';
import { ACCESS_ASK_TEXT, ACCESS_FILTER_LABEL, ACCESS_NOT_STATED_TEXT, ACCESS_SOURCE_TEXT, accessLine, hasWheelchairSpace } from '@/lib/bus-access';
import { ResultFilterBar } from '@/components/ResultFilterBar';
import { FilterFold, SEARCH_BUTTON, SearchSummaryButton, useSearchFold } from '@/components/search/SearchFold';
import { formatDmy } from '@/components/calendar/calendar-utils';
import { usePlatformPolicies } from '@/lib/use-platform-policies';
import { platformPolicyText } from '@/lib/cancellation';
import { BusRoute } from '@/components/BusRoute';
import { terminalsLine } from '@/lib/bus-route';
import { applyFilters, companyCounts, decodeFilters, encodeFilters, type ResultFilters, type ResultRow } from '@/lib/result-filters';
import { SaveTravellerCheck, TravellerChips, useSavedTravellers } from '@/components/TravellerChips';
import { useToast } from '@/components/Toast';
import {
  afterOrderAction, busPassengerKey, cardChanged, fillCard, setPending, usedElsewhere, SAVE_FAILED_TEXT, type CardFields, type Traveller,
} from '@/lib/travellers';
import { runAfterOrder } from '@/lib/travellers-api';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import { useT } from '@/lib/i18n-context';
import { BUS_PASSENGER_NOTICE_TEXT } from '@/lib/legal-texts';
import { ApproxForeign } from '@/components/i18n/ForeignPrice';
import { departureDay, guardianErrors, guardianMissing, guardianPayload, GENDER_FIRST_TEXT } from '@/lib/bus-guardian';
import { BusGuardianFields } from '@/components/bus/BusGuardianFields';
import { GroupLimitLink } from '@/components/group/GroupLimitLink';

/** Bus seat gender is locked to the seat: a saved traveller never changes it (D114). */
const BUS_SKIP: (keyof CardFields)[] = ['gender'];
type SaveState = { chip: Traveller | null; ticked: boolean };

/** A bus trip as a sortable row (SEARCH-DISCOVERY-CONTRACT.md section 25). */
const busRow = (o: TripOffer): ResultRow => ({
  company: o.companyName ?? 'Otobüs firması', departure: o.departureAt, arrival: o.arrivalAt, price: o.price,
});

/** Identity values are personal data: component state only, never persisted. */
interface Picked {
  seatNo: number; firstName: string; lastName: string; gender: Gender; disabled: boolean;
  identityType: IdentityType; identityNumber: string; nationality: string; nationalityQuery: string;
  /** DECISIONS-3112 3.1 (lib/bus-guardian) */
  birthDate: string; guardianSeatNo: number | null; guardianName: string; guardianPhone: string;
}

/** A guest's bus form kept through the sign-in (lib/form-draft, memory only). */
interface BusFormDraft {
  picked: Picked[]; saveState: Record<number, SaveState>; contactPhone: string | null; contactEmail: string | null;
  kvkkConsent: boolean; defaultGender: Gender | null;
}

function BusContent() {
  const router = useRouter();
  const { t, lang } = useT();
  const busFetch = useMemo(() => withAliases(fetchBusCityOptions, lang), [lang]);

  const { plan } = usePlan();
  const params = useSearchParams();
  const recent = useRecentSearches('bus');
  const saveRecent = recent.save;
  const ranKey = useRef('');
  const { user, loading: authLoading } = useAuth();
  const policies = usePlatformPolicies();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [fromText, setFromText] = useState('');
  const [toText, setToText] = useState('');
  const [fromSel, setFromSel] = useState<PlaceOption | null>(null);
  const [toSel, setToSel] = useState<PlaceOption | null>(null);
  const [date, setDate] = useState('');
  const [offers, setOffers] = useState<TripOffer[] | null>(null);
  const [searching, setSearching] = useState(false);
  const { error, attempt, setError } = useFormError();
  // i5: missing search fields are marked invalid, FormError focuses the first one
  const [missing, setMissing] = useState<{ from?: boolean; to?: boolean; date?: boolean }>({});
  const searchFormRef = useRef<HTMLFormElement>(null);
  const [promoCode, setPromoCode] = useState('');
  const [special, setSpecial] = useState<SpecialDraft>({ text: '' });
  // y2: only buses whose company states a wheelchair place
  const [wheelchairOnly, setWheelchairOnly] = useState(false);
  const [selected, setSelected] = useState<TripOffer | null>(null);
  const [seatMap, setSeatMap] = useState<SeatMap | null>(null);
  const [picked, setPicked] = useState<Picked[]>([]);
  // 3.1: nobody is preselected, the gender is chosen before the first seat
  const [defaultGender, setDefaultGender] = useState<Gender | null>(null);
  // i5-3: a seat pressed before the gender: the alert only speaks, the focus goes to the gender choice itself
  const genderRef = useRef<HTMLInputElement | null>(null);
  // y5: the seat map opens under the chosen trip; its head takes the focus and scrolls into view
  const seatHeadRef = useRef<HTMLHeadingElement | null>(null);
  const seatTripKey = seatMap && selected ? `${selected.tripId}-${selected.fromSeq}-${selected.toSeq}` : '';
  useEffect(() => {
    if (!seatTripKey) return;
    seatHeadRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    seatHeadRef.current?.focus({ preventScroll: true });
  }, [seatTripKey]);
  const [genderMsg, setGenderMsg] = useState<string | null>(null);
  useEffect(() => { if (focusResults.current && offers) { focusResults.current = false; resultsRef.current?.focus(); } }, [offers]);
  // i5-3: after "Sefer ara" the focus moves to the result heading ("3 sefer") instead of staying on the body
  const resultsRef = useRef<HTMLHeadingElement | null>(null);
  const focusResults = useRef(false);
  // booking contact and KVKK consent (BUS-COMPLIANCE section 3); e-mail prefilled from the account
  const [contactPhoneTyped, setContactPhone] = useState<string | null>(null);
  const [contactEmail, setContactEmail] = useState<string | null>(null);
  const [kvkkConsent, setKvkkConsent] = useState(false);
  const [buying, setBuying] = useState(false);
  // Back from the order: the bought seats are gone, the trip list stays and the seat choice starts again.
  const [ordered, setOrdered] = useState(false);
  usePageShown(() => { if (ordered) { setOrdered(false); setSelected(null); setSeatMap(null); setPicked([]); } });
  const [fares, setFares] = useState<FareDay[] | null>(null);
  const [faresLoading, setFaresLoading] = useState(false);
  const [searched, setSearched] = useState<{ from: string; to: string; date: string } | null>(null);
  const faresSeq = useRef(0);
  // D114 saved travellers: chips and the save checkbox for signed-in customers only (null for guests).
  const saved = useSavedTravellers();
  const toast = useToast();
  const [saveState, setSaveState] = useState<Record<number, SaveState>>({});
  const stateOf = (seatNo: number): SaveState => saveState[seatNo] ?? { chip: null, ticked: false };
  const chipIds = picked.map(p => stateOf(p.seatNo).chip?.id ?? null);
  function pickTraveller(p: Picked, tr: Traveller) {
    if (stateOf(p.seatNo).chip?.id === tr.id) { setSaveState(s => ({ ...s, [p.seatNo]: { chip: null, ticked: false } })); return; }
    const patch = fillCard(p, tr, BUS_SKIP);
    const natName = patch.identityType === 'PASSPORT' ? NATIONALITIES.find(n => n.code === patch.nationality)?.name : undefined;
    const nat = natName ? t(natName) : '';
    setPassenger(p.seatNo, { ...patch, nationalityQuery: nat });
    setSaveState(s => ({ ...s, [p.seatNo]: { chip: tr, ticked: false } }));
  }
  /** Checkbox under a card: save when not chip-filled, update when the chip's fields were changed, else none. */
  function checkMode(p: Picked): 'save' | 'update' | null {
    const chip = stateOf(p.seatNo).chip;
    if (!saved) return null;
    if (!chip) return 'save';
    return cardChanged(p, chip, BUS_SKIP) ? 'update' : null;
  }
  const afterOrderActions = () => picked.map(p => afterOrderAction(p, stateOf(p.seatNo).chip, stateOf(p.seatNo).ticked, BUS_SKIP));

  useEffect(() => {
    let alive = true;
    customerBusApi.salesStatus()
      .then(res => {
        if (!alive) return;
        setEnabled(res.data.enabled);
      })
      .catch(() => { if (alive) { setEnabled(false); setError('Otobüs servisine ulaşılamadı.'); } });
    return () => { alive = false; };
  }, [setError]);

  const minDate = useMemo(() => todayIso(), []);

  // Trip context (TRIP-CONTEXT-CONTRACT 3): only without a search in the URL; never searches by itself.
  const noUrlSearch = !params.get('from') && !params.get('to') && !params.get('date');
  const trip = useTripPrefill(noUrlSearch, async ctx => {
    const [toCities, fromCities] = await Promise.all([busCitiesOf(ctx.city), busCitiesOf(ctx.origin?.city)]);
    const p = busPrefill(ctx, istanbulToday(), toCities, fromCities);
    if (!hasPrefill({ ...p, adults: undefined })) return null;
    return () => {
      if (p.to) { setToText(p.to); setToSel(null); }
      if (p.from) { setFromText(p.from); setFromSel(null); }
      if (p.date) setDate(p.date);
    };
  });
  const touch = trip.touch;
  function clearTrip() {
    touch();
    setFromText(''); setToText(''); setFromSel(null); setToSel(null); setDate('');
  }

  function swap() {
    touch();
    setFromText(toText); setToText(fromText);
    setFromSel(toSel); setToSel(fromSel);
  }

  const runSearch = useCallback(async (fText: string, tText: string, day: string, fSel: PlaceOption | null, tSel: PlaceOption | null, fromUrl = false, keepFilters = false) => {
    setError(''); setMissing({}); setSelected(null); setSeatMap(null); setPicked([]); setSaveState({});
    const [fromPick, toPick] = await Promise.all([resolvePlace(fText, fSel, busFetch), resolvePlace(tText, tSel, busFetch)]);
    const fromCity = fromPick?.value ?? '', toCity = toPick?.value ?? '';
    if (!fromCity || !toCity || fromCity === toCity || !day) {
      setMissing({ from: !fromCity, to: !toCity || fromCity === toCity, date: !day });
      setError('Kalkış, varış ve tarih seçin.');
      return false;
    }
    // Search state in the URL (SEARCH-DISCOVERY-CONTRACT.md section 14); a run that came from the URL does not push again.
    const key = `${fromCity}|${toCity}|${day}`;
    const urlAdults = Number(new URLSearchParams(window.location.search).get('adults') ?? '');
    saveTrip({ origin: { city: fromCity }, city: toCity, start: day, ...(urlAdults >= 1 ? { adults: urlAdults } : {}) }, 'BUS');
    if (!fromUrl) {
      saveRecent({ fromCity, toCity, date: day });
      if (key !== ranKey.current) {
        ranKey.current = key;
        const current = new URLSearchParams(window.location.search);
        const next = new URLSearchParams({ from: fromCity, to: toCity, date: day, ...planBusParams(k => current.get(k)) });
        // Changing the day on the fare strip keeps the sort and filters (section 25); a new search starts clean.
        router.push(`/bus?${keepFilters ? encodeFilters('bus', next, decodeFilters('bus', current)) : next}`);
      }
    }
    setSearching(true);
    // Low-fare strip (SEARCH-DISCOVERY-CONTRACT.md section 11): loads in parallel with the trips, hidden on error.
    const seq = ++faresSeq.current;
    const start = stripStart(day, todayIso());
    setSearched({ from: fromCity, to: toCity, date: day });
    setFares(null);
    if (start) {
      setFaresLoading(true);
      customerBusApi.calendar(fromCity, toCity, start, FARE_STRIP_DAYS)
        .then(r => { if (seq === faresSeq.current) setFares(r.data); })
        .catch(() => { if (seq === faresSeq.current) setFares(null); })
        .finally(() => { if (seq === faresSeq.current) setFaresLoading(false); });
    } else setFaresLoading(false);
    try {
      const res = await customerBusApi.search(fromCity, toCity, day);
      setOffers(res.data ?? []);
      focusResults.current = true;
    } catch (err) {
      setError(busErrorMessage(err, 'Seferler yüklenemedi.'));
    } finally {
      setSearching(false);
    }
    return true;
  }, [router, saveRecent, setError]);

  function search(e: FormEvent) {
    e.preventDefault();
    void runSearch(fromText, toText, date, fromSel, toSel).then(ok => { if (ok) searchFold.fold(); });
  }

  // The URL holds the search (?from=&to=&date=, also used by the planner): prefill and search when sales are open,
  // on load, on back/forward and after the login return.
  const paramsText = params.toString();
  // Phones (hog 31.12): the search in the address as one line, read from the address so nothing jumps while loading
  const urlFrom = params.get('from'), urlTo = params.get('to'), urlDay = params.get('date');
  const urlAdults = Number(params.get('adults') ?? '1');
  // i3: two seats chosen are two passengers, whatever the search said
  const partyCount = picked.length > 0 ? picked.length : (urlAdults >= 1 ? urlAdults : 1);
  const urlSummary = urlFrom && urlTo && urlDay && /^\d{4}-\d{2}-\d{2}$/.test(urlDay)
    ? `${urlFrom} - ${urlTo} · ${formatDmy(urlDay, t)} · ${t('{count} yolcu', { count: partyCount })}`
    : null;
  const searchFold = useSearchFold(urlSummary, 'bus-results', 'bus-search-form');
  const filters = useMemo(() => decodeFilters('bus', new URLSearchParams(paramsText)), [paramsText]);
  const setFilters = (next: ResultFilters) =>
    router.replace(`/bus?${encodeFilters('bus', new URLSearchParams(paramsText), next)}`, { scroll: false });
  useEffect(() => {
    if (enabled !== true) return;
    const q = new URLSearchParams(paramsText);
    const f = (q.get('from') ?? '').trim(), t = (q.get('to') ?? '').trim(), d = (q.get('date') ?? '').trim();
    if (!f && !t && !d) return;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';
    const key = `${f}|${t}|${day}`;
    if (key === ranKey.current) return;
    ranKey.current = key;
    queueMicrotask(() => {
      setFromText(f); setToText(t); setDate(day); setFromSel(null); setToSel(null);
      if (f && t && day) void runSearch(f, t, day, null, null, true);
    });
  }, [enabled, paramsText, runSearch]);

  function pickRecent(e: BusRecent) {
    touch();
    setFromText(e.fromCity); setToText(e.toCity); setDate(e.date); setFromSel(null); setToSel(null);
    void runSearch(e.fromCity, e.toCity, e.date, null, null);
  }

  async function choose(o: TripOffer, restore?: BusFormDraft) {
    setSelected(o); setPicked([]); setSaveState({}); setError('');
    try {
      const res = await customerBusApi.seats(o.tripId, o.fromSeq, o.toSeq);
      setSeatMap(res.data);
      if (restore) {
        setPicked(restore.picked); setSaveState(restore.saveState); setContactPhone(restore.contactPhone);
        setContactEmail(restore.contactEmail); setKvkkConsent(restore.kvkkConsent); setDefaultGender(restore.defaultGender);
      }
    } catch (err) {
      setError(busErrorMessage(err, 'Koltuk haritası yüklenemedi.'));
    }
  }

  // Live 31.12: a guest's picked seats and passenger cards survive the sign-in (memory only, lib/form-draft).
  const busDraftKey = (o: TripOffer) => formDraftKey('bus', `${o.tripId}:${o.fromSeq}:${o.toSeq}`, params.get('adults') ?? '');
  function keepDraft() {
    if (!selected || !picked.length) return;
    saveFormDraft(busDraftKey(selected), { picked, saveState, contactPhone: contactPhoneTyped, contactEmail, kvkkConsent, defaultGender } satisfies BusFormDraft);
  }
  const userId = user ? String(user.id) : null;
  useEffect(() => { formDraftUserChanged(userId); }, [userId]);
  useEffect(() => {
    if (!offers || !userId) return;
    for (const o of offers) {
      const d = takeFormDraft<BusFormDraft>(busDraftKey(o), userId);
      if (d) { void choose(o, d); return; }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per result list and user; choose/busDraftKey are per render
  }, [offers, userId]);

  function toggleSeat(seatNo: number) {
    setError('');
    setPicked(p => {
      if (p.some(x => x.seatNo === seatNo)) {
        setSaveState(s => { const { [seatNo]: _drop, ...rest } = s; void _drop; return rest; });
        return p.filter(x => x.seatNo !== seatNo);
      }
      if (p.length >= 5) { setError('Tek seferde en fazla 5 koltuk seçilebilir.'); return p; }
      if (!defaultGender) { setGenderMsg(GENDER_FIRST_TEXT); setTimeout(() => genderRef.current?.focus(), 0); return p; }
      // i2: seat 2.. take the further guests typed on the hotel page of the same plan (names only)
      const pre = p.length === 0 ? passengerPrefill(user, authLoading) : planGuestNames(cart, user)[p.length - 1] ?? null;
      return [...p, { seatNo, firstName: pre?.firstName ?? '', lastName: pre?.lastName ?? '', gender: defaultGender, disabled: false, identityType: 'TCKN', identityNumber: '', nationality: '', nationalityQuery: '',
        birthDate: '', guardianSeatNo: null, guardianName: '', guardianPhone: '' }];
    });
  }

  function setPassenger(seatNo: number, patch: Partial<Picked>) {
    setPicked(p => p.map(x => (x.seatNo === seatNo ? { ...x, ...patch } : x)));
  }

  const conflicts = useMemo(() => {
    if (!seatMap) return new Set<number>();
    const nos = picked.map(p => p.seatNo);
    return new Set(picked.filter(p => seatBlockedByGender(seatMap.layout, seatMap.seats, p.seatNo, p.gender, nos,
      seatMap.allowMixedGenderNeighbours)).map(p => p.seatNo));
  }, [picked, seatMap]);

  const email = contactEmail ?? user?.email ?? '';
  // PERSONA-FIXES 12.9: the return search of the planner starts with the phone typed for the outbound bus.
  const cart = useCartItems();
  const contactPhone = contactPhoneTyped ?? (params.get('leg') === 'return' ? outboundBusPhone(cart, plan) : '');
  const contactErr = contactErrors(contactPhone, email);
  // z4: the return seat page takes the outbound travellers (names, gender, birth dates; identity numbers only while
  // this visit's cart memory has them, never from storage)
  const outbound = selected ? outboundBusTravellers(cart, selected.fromCity ?? '', selected.toCity ?? '') : [];
  const fillFromOutbound = () => setPicked(list => list.map((x, i) => {
    const o = outbound[i];
    if (!o) return x;
    return { ...x, firstName: o.firstName, lastName: o.lastName, ...(o.gender === 'MALE' || o.gender === 'FEMALE' ? { gender: o.gender } : {}),
      birthDate: o.birthDate ?? x.birthDate, identityType: o.identityType, identityNumber: o.identityNumber || x.identityNumber,
      nationality: o.nationality || x.nationality };
  }));
  const tripDay = departureDay(selected?.departureAt);
  const identities = picked.map(p => ({ identityType: p.identityType, identityNumber: p.identityNumber, nationality: p.nationality }));
  const duplicateAt = duplicateIdentityIndex(identities);
  const ready = picked.length > 0 && picked.every(p => nameComplete(p.firstName, p.lastName)) && conflicts.size === 0
    && identities.every(i => identityError(i) === null) && duplicateAt < 0
    && !contactErr.phone && !contactErr.email && kvkkConsent
    && picked.every(p => Object.keys(guardianErrors(p, picked, tripDay)).length === 0);
  // o3: the buttons stay pressable; a press names the first missing thing and moves the focus there
  const [buyMissing, setBuyMissing] = useState<string | null>(null);
  const buyGate = (): boolean => {
    const miss = busBuyMissing({
      passengers: picked.map(p => ({ seatNo: p.seatNo, nameOk: nameComplete(p.firstName, p.lastName), identityType: p.identityType,
        identityError: identityError(p), genderConflict: conflicts.has(p.seatNo),
        birthError: guardianErrors(p, picked, tripDay).birthDate ?? null })),
      duplicateSeatNo: duplicateAt >= 0 ? picked[duplicateAt]?.seatNo ?? null : null,
      guardian: guardianMissing(picked, tripDay), phoneError: contactErr.phone ?? null, emailError: contactErr.email ?? null, consent: kvkkConsent, ready,
    }, t);
    setBuyMissing(miss?.text ?? null);
    if (miss?.focus) (document.querySelector(miss.focus) as HTMLElement | null)?.focus();
    return miss === null;
  };
  useEffect(() => { if (ready) setBuyMissing(null); }, [ready]);
  const passengersPayload = () => picked.map(p => ({
    seatNo: p.seatNo, name: passengerFullName(p.firstName, p.lastName), gender: p.gender, ...identityPayload(p),
    ...(p.disabled ? { disabled: true } : {}), ...guardianPayload(p, tripDay),
  }));
  const contactPayload = () => ({ contactPhone: contactPhone.trim(), contactEmail: email.trim(), kvkkConsent });

  async function buy() {
    if (!selected || !buyGate() || !ready) return;
    if (authLoading) return; // F78: session not read yet, never bounce a member through /login
    if (!user) { keepDraft(); router.push(currentLoginUrl()); return; }
    if (draftProblem(special, t)) { setError(draftProblem(special, t)!); return; }
    setBuying(true); setError('');
    try {
      const res = await customerBusApi.order({
        tripId: selected.tripId, fromSeq: selected.fromSeq, toSeq: selected.toSeq,
        passengers: passengersPayload(), ...contactPayload(),
        ...(promoCode.trim() ? { promoCode: normalizePromoCode(promoCode) } : {}),
      });
      // D129: the special request follows the order (SPECIAL-REQUESTS-CONTRACT 2), a failure never blocks it
      if (!(await sendSpecialRequests(res.data.id, specialTargets([{ vertical: 'BUS', special }], (res.data as { items?: { id: string; vertical: string }[] }).items)))) toast.error(t(SPECIAL_SAVE_FAILED));
      // D114: save / update / mark the saved travellers after the order (201); a failure never blocks the order.
      const actions = afterOrderActions();
      void runAfterOrder(actions).then(ok => { if (!ok) toast.info(t(SAVE_FAILED_TEXT)); });
      setOrdered(true);
      router.push(`/orders?created=${encodeURIComponent(res.data.id)}`);
    } catch (err) {
      setError(promoErrorMessage(err instanceof ApiError ? err.code : null) ?? busErrorMessage(err, 'Bilet alınamadı.'));
      if (selected) void choose(selected);
    } finally {
      setBuying(false);
    }
  }

  if (enabled === null) return <p className="text-sm text-on-surface-variant">{t('Yükleniyor')}</p>;
  if (!enabled) {
    return (
      <div className="text-center py-16 space-y-2">
        <span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl block">directions_bus</span>
        <h1 className="text-lg font-semibold text-on-surface">{t('Otobüs bileti yakında')}</h1>
        <p className="text-sm text-on-surface-variant">{t('Otobüs bileti satışı henüz açık değil.')}</p>
        {error && <p className="text-sm text-error">{t(error)}</p>}
      </div>
    );
  }

  const total = selected ? picked.length * selected.price : 0;
  const planHint = busPlanHint(k => params.get(k), t);
  // PERSONA-FIXES 12.3: opened from the planner, a trip arriving after the check-in day says the first night is on the road.
  const fromPlanner = !!parseBusParty(k => params.get(k));
  // D108: route vs date from the loaded low-fare strip (unknown while it loads or after a failure).
  const busEmpty = !searched || faresLoading ? { kind: 'unknown' as const } : busEmptyDecision(fares, searched.date);
  const nearestDay = busEmpty.kind === 'date' ? busEmpty.nearest : null;
  const shownOffers = offers ? applyFilters(offers, filters, busRow).filter(o => !wheelchairOnly || hasWheelchairSpace(o)) : [];
  const chosen = selected && seatMap ? shownOffers.find(o => o.tripId === selected.tripId && o.fromSeq === selected.fromSeq && o.toSeq === selected.toSeq) ?? null : null;
  const others = chosen ? shownOffers.filter(o => o !== chosen) : [];
  const card = (o: TripOffer) => (
          <div key={`${o.tripId}-${o.fromSeq}-${o.toSeq}`}
            className={`bg-surface-container-lowest rounded-xl shadow-sm p-4 flex flex-wrap items-center gap-4 ${selected?.tripId === o.tripId ? 'ring-2 ring-primary' : ''}`}>
            <div className="flex-1 min-w-[180px]">
              <p className="font-semibold text-on-surface">{o.companyName ?? t('Otobüs firması')}</p>
              <p className="text-xs text-on-surface-variant">{o.busBrand} {o.busModel}, {LAYOUT_LABEL[o.layout]}</p>
              {accessLine(o, t) && <p className="text-xs text-on-surface-variant" data-testid="bus-access">{accessLine(o, t)}</p>}
              <CompanyPetRule kind="bus" organizationId={o.organizationId} className="text-xs text-on-surface-variant" />
            </div>
            <div>
              <p className="num text-sm text-on-surface">{tripSpan(o.departureAt, o.arrivalAt)} · {durationText(travelMinutes(o.departureAt, o.arrivalAt), t)}</p>
              {terminalsLine(o) && <p className="text-xs text-on-surface-variant" data-testid="bus-terminals">{terminalsLine(o, t)}</p>}
            </div>
            <p className="text-xs text-on-surface-variant">{t('{count} boş koltuk', { count: o.availableSeats })}</p>
            {fromPlanner && arrivesAfterCheckIn(plan?.checkIn, o.departureAt, o.arrivalAt) && <p className="text-xs font-semibold text-error" data-testid="bus-next-day-night">{t(BUS_NEXT_DAY_TEXT)}</p>}
            <p className="num-strong text-on-surface">{formatMoney(o.price, o.currency, lang)} <ApproxForeign amount={o.currency === 'TRY' ? o.price : null} /></p>
            <button type="button" onClick={() => choose(o)} className={PRIMARY_BUTTON}
              aria-label={`${t('Koltuk seç')}: ${o.companyName ?? t('Otobüs firması')}, ${formatClock(o.departureAt)} - ${formatClock(o.arrivalAt)}, ${formatMoney(o.price, o.currency, lang)}`}>{t('Koltuk seç')}</button>
            <BusRoute stops={o.stops} fromSeq={o.fromSeq} toSeq={o.toSeq} />
          </div>);

  return (
    <div className="space-y-space-lg">
      <h1 id="bus-results" className="text-xl font-semibold text-on-surface tracking-tight outline-none">{t('Otobüs bileti')}</h1>
      {planHint && <p className="text-sm text-on-surface-variant">{planHint}</p>}
      <SearchSummaryButton summary={urlSummary} folded={searchFold.folded} onExpand={searchFold.expand} controls="bus-search-form" />
      <div id="bus-search-form" className={`space-y-space-md ${searchFold.folded ? 'hidden lg:block' : ''}`}>
      {/* the same grid as the flight form: one field per row on a phone, swap button between the two places */}
      <form ref={searchFormRef} onSubmit={search} noValidate className="grid min-w-0 grid-cols-1 gap-3 rounded-xl bg-surface-container-lowest p-4 shadow-sm md:grid-cols-[1fr_auto_1fr_1fr_auto]">
        <PlaceTypeahead label={t('Nereden')} error={missing.from ? t('Kalkış yerini seçin.') : null} text={fromText} onTextChange={v => { touch(); setFromText(v); setMissing(m => ({ ...m, from: false })); }} onSelect={setFromSel} fetchOptions={busFetch} placeholder={t('Şehir')} />
        <SwapPlacesButton onClick={swap} />
        <PlaceTypeahead label={t('Nereye')} error={missing.to ? t('Varış yerini seçin.') : null} text={toText} onTextChange={v => { touch(); setToText(v); setMissing(m => ({ ...m, to: false })); }} onSelect={setToSel} fetchOptions={busFetch} placeholder={t('Şehir')} />
        <NoBusCityNote text={fromSel ? toText : fromText} chosen={!!fromSel && !!toSel} other={fromSel ? fromText : toText} date={date} />
        <div>
          <DateField kind="travel" label={busDateLabel(k => params.get(k), t)} min={minDate} value={date} invalid={missing.date} onChange={d => { touch(); setDate(d); setMissing(m => ({ ...m, date: false })); }} />
        </div>
        {trip.filled && <TripPrefillHint onClear={clearTrip} className="md:col-span-full" />}
        <div className="flex items-end">
          <button type="submit" disabled={searching} className={SEARCH_BUTTON}>
            {searching ? t('Aranıyor') : t('Sefer ara')}</button>
        </div>
      </form>
      <RecentSearches kind="bus" items={recent.items} onPick={pickRecent} onClear={recent.clear} />
      </div>
      <FormError message={error ? t(error) : error} attempt={attempt} scope={searchFormRef} className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container" />
      {picked.length >= 5 && <GroupLimitLink />}

      {searched && (faresLoading || fares) && (
        <FareStrip days={faresLoading ? null : fares} selected={searched.date} emptyText={t('Sefer yok')}
          onSelect={d => { setDate(d); void runSearch(searched.from, searched.to, d, null, null, false, true); }} />
      )}
      {offers && offers.length > 0 && !searching && (
        <FilterFold activeCount={(filters.sort !== 'price' ? 1 : 0) + filters.companies.length + filters.slots.length}>
          <ResultFilterBar kind="bus" value={filters} onChange={setFilters} companies={companyCounts(offers, busRow)}
            total={offers.length} shown={applyFilters(offers, filters, busRow).length} />
        </FilterFold>
      )}
      {searched && offers && offers.length === 0 && !searching && (
        <div className="space-y-2">
          <NoBusAlternatives text={noBusText(busEmpty.kind)} flights={{ href: noBusLinks(searched.from, searched.to, searched.date).flights }} cars={{ href: noBusLinks(searched.from, searched.to, searched.date).cars }} />
          {nearestDay && (
            <button type="button" data-testid="bus-nearest-day"
              onClick={() => { setDate(nearestDay); void runSearch(searched.from, searched.to, nearestDay, null, null, false, true); }}
              className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-medium text-on-primary hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
              {nearestBusText(nearestDay, t)}
            </button>
          )}
        </div>
      )}
      <h2 ref={resultsRef} tabIndex={-1} className="sr-only focus:not-sr-only focus:block focus:text-sm focus:font-semibold focus:text-on-surface" data-testid="bus-results-heading">
        {offers ? t('{count} sefer', { count: offers.length }) : ''}
      </h2>
      {offers && offers.length > 0 && (
        <label className="flex min-h-11 items-center gap-2 text-sm text-on-surface">
          <input type="checkbox" checked={wheelchairOnly} onChange={e => setWheelchairOnly(e.target.checked)} data-testid="bus-wheelchair-filter" />
          {t(ACCESS_FILTER_LABEL)}
        </label>
      )}
      <div className="space-y-2">
        {offers && wheelchairOnly && applyFilters(offers, filters, busRow).filter(hasWheelchairSpace).length === 0 && (
          <p role="status" className="text-sm text-on-surface-variant" data-testid="bus-wheelchair-none">{t('Bu seferlerde hiçbir firma tekerlekli sandalye yeri belirtmedi. Filtreyi kaldırıp firmaya özel istekle sorabilirsiniz.')}</p>
        )}
        {(chosen ? [chosen] : shownOffers).map(o => card(o))}
      </div>
      {searched && offers && !searching && (
        <PriceAlertButton request={alertRequestFromBusSearch({ fromCity: searched.from, toCity: searched.to, date: searched.date })} context={`${searched.from} - ${searched.to}, ${dayMonthYearText(searched.date, pageLocale())}`} />
      )}

      {/* y5: the seat map stands directly under the chosen trip and names it; the other trips fold below */}
      {selected && seatMap && (
        <h3 ref={seatHeadRef} tabIndex={-1} className="scroll-mt-24 text-base font-semibold text-on-surface focus:outline-none" data-testid="bus-seat-head">
          {t('Koltuk seçimi: {company}, {day} {time}, {route}', { company: selected.companyName ?? t('Otobüs firması'), day: selected.departureAt.slice(0, 10).split('-').reverse().join(lang === 'en' ? '/' : '.'), time: formatClock(selected.departureAt), route: `${selected.fromCity} - ${selected.toCity}` })}
        </h3>
      )}
      {selected && seatMap && <LocalTimeNote />}
      {selected && seatMap && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="bg-surface-container-lowest rounded-xl shadow-sm p-4 space-y-3">
            <div className="flex items-center gap-3 text-xs text-on-surface-variant">
              <span id="bus-gender-label">{t('Koltuk seçmeden önce cinsiyet:')}</span>
              {(['MALE', 'FEMALE'] as Gender[]).map((g, k) => (
                <label key={g} className="flex min-h-11 items-center gap-1">
                  <input ref={k === 0 ? genderRef : undefined} type="radio" name="g" checked={defaultGender === g}
                    aria-describedby={genderMsg ? 'bus-gender-msg' : undefined}
                    onChange={() => { setDefaultGender(g); setGenderMsg(null); }} />{t(GENDER_LABEL[g])}
                </label>
              ))}
            </div>
            {genderMsg && <p id="bus-gender-msg" role="alert" className="text-sm font-medium text-error">{t(genderMsg)}</p>}
            <div className="space-y-1.5">
              <BusFront t={t} />
              {seatRows(seatMap.layout, seatMap.seats).map((row, i) => (
                <div key={i} className="flex items-center gap-6 justify-center">
                  {row.map((block, k) => (
                    <div key={k} className="flex gap-1.5">
                      {block.map(s => {
                        const isPicked = picked.some(p => p.seatNo === s.seatNo);
                        const color = !s.available
                          ? (s.occupantGender === 'FEMALE' ? 'bg-tertiary-container text-on-tertiary-container' : 'bg-secondary-container text-on-secondary-container') + ' opacity-60 cursor-not-allowed'
                          : isPicked ? 'bg-primary text-on-primary' : 'bg-surface-container hover:bg-surface-container-high text-on-surface';
                        return (
                          <button key={s.seatNo} disabled={!s.available} onClick={() => toggleSeat(s.seatNo)}
                            aria-label={(!s.available ? t(s.occupantGender === 'FEMALE' ? 'Koltuk {seat}, dolu, kadın' : s.occupantGender === 'MALE' ? 'Koltuk {seat}, dolu, erkek' : 'Koltuk {seat}, dolu', { seat: s.seatNo })
                              : t('Koltuk {seat}, boş', { seat: s.seatNo })) + `, ${seatPlaceText(seatMap.layout, s.seatNo, seatMap.seats.length, t)}`} aria-pressed={isPicked}
                            className={`w-9 h-9 rounded-md text-xs font-medium ${color} ${conflicts.has(s.seatNo) ? 'ring-2 ring-error' : ''}`}>
                            {s.seatNo}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <BusBack t={t} />
            <p className="text-[11px] text-on-surface-variant">{t('Dolu koltuklar: pembe kadın, mavi erkek.')}</p>
            <p className="text-[11px] text-on-surface-variant" data-testid="bus-seat-rule">{t(seatRuleText(seatMap.allowMixedGenderNeighbours))}</p>
          </div>

          <div className="bg-surface-container-lowest rounded-xl shadow-sm p-4 space-y-3">
            <h2 className="font-semibold text-on-surface">{t('Yolcular')}</h2>
            {picked.length === 0 && <p className="text-sm text-on-surface-variant">{t('Haritadan koltuk seçin.')}</p>}
            {picked.length > 0 && outbound.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={fillFromOutbound} data-testid="bus-use-outbound"
                  className="min-h-11 rounded-xl border border-outline-variant px-3 text-sm font-medium text-primary">{t(USE_OUTBOUND_TRAVELLERS_TEXT)}</button>
                {outbound.length > picked.length && <span className="text-xs text-on-surface-variant">{t('Gidişte {count} yolcu var, her yolcu için bir koltuk seçin.', { count: outbound.length })}</span>}
              </div>
            )}
            {picked.map((p, idx) => {
              const idErr = p.identityNumber.trim() ? identityError(p) : null;
              return (
              <div key={p.seatNo} className="flex flex-wrap items-center gap-2">
                <TravellerChips travellers={saved} selectedId={stateOf(p.seatNo).chip?.id ?? null} disabledIds={usedElsewhere(chipIds, idx)}
                  onPick={tr => pickTraveller(p, tr)} label={t('Koltuk {seat}', { seat: p.seatNo })} />
                <span className="num w-20 text-sm text-on-surface">{t('Koltuk {seat}', { seat: p.seatNo })}</span>
                <input value={p.firstName} onChange={e => setPassenger(p.seatNo, { firstName: e.target.value })} placeholder={t('Ad')} aria-label={t('Koltuk {seat} ad', { seat: p.seatNo })} maxLength={74}
                  className="flex-1 min-w-[110px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
                <input value={p.lastName} onChange={e => setPassenger(p.seatNo, { lastName: e.target.value })} placeholder={t('Soyad')} aria-label={t('Koltuk {seat} soyad', { seat: p.seatNo })} maxLength={74}
                  className="flex-1 min-w-[110px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
                {/* gender comes from the seat choice and stays locked; to change it, drop the seat and pick it again */}
                <span className="text-sm text-on-surface-variant" aria-label={t('Koltuk {seat} cinsiyet', { seat: p.seatNo })}>{t(GENDER_LABEL[p.gender])}</span>
                {conflicts.has(p.seatNo) && <span className="w-full pl-16 text-xs text-error">{t(SEAT_GENDER_CONFLICT_TEXT)}</span>}
                <div className="w-full flex flex-wrap items-center gap-2 pl-16">
                  {p.identityType === 'TCKN' ? (
                    <input value={p.identityNumber} inputMode="numeric" autoComplete="off" maxLength={11} placeholder={t('T.C. Kimlik No')}
                      aria-label={t('Koltuk {seat} T.C. Kimlik No', { seat: p.seatNo })} {...fieldErrorProps(`bus-id-err-${p.seatNo}`, idErr)}
                      onChange={e => setPassenger(p.seatNo, { identityNumber: e.target.value.replace(/\D/g, '') })}
                      className="min-w-[160px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
                  ) : (
                    <>
                      <input value={p.identityNumber} autoComplete="off" maxLength={20} placeholder={t('Pasaport No')}
                        aria-label={t('Koltuk {seat} Pasaport No', { seat: p.seatNo })} {...fieldErrorProps(`bus-id-err-${p.seatNo}`, idErr)}
                        onChange={e => setPassenger(p.seatNo, { identityNumber: e.target.value })}
                        className="min-w-[140px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
                      <input value={p.nationalityQuery} list={`nat-${p.seatNo}`} placeholder={t('Uyruk ara')} autoComplete="off"
                        aria-label={t('Koltuk {seat} Uyruk', { seat: p.seatNo })}
                        onChange={e => {
                          const q = e.target.value;
                          // the list shows t(name): match the shown name (English) or the Turkish one
                          const want = q.trim().toLocaleLowerCase(lang);
                          const hit = NATIONALITIES.find(n => t(n.name).toLocaleLowerCase(lang) === want || n.name.toLocaleLowerCase('tr') === want);
                          setPassenger(p.seatNo, { nationalityQuery: q, nationality: hit ? hit.code : '' });
                        }}
                        className="min-w-[160px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
                      <datalist id={`nat-${p.seatNo}`}>
                        {(p.nationalityQuery ? filterNationalities(p.nationalityQuery, t) : NATIONALITIES).map(n => <option key={n.code} value={t(n.name)} />)}
                      </datalist>
                    </>
                  )}
                  <label className="flex items-center gap-1 text-xs text-on-surface-variant">
                    <input type="checkbox" checked={p.identityType === 'PASSPORT'} aria-label={t('Koltuk {seat}: T.C. vatandaşı değilim', { seat: p.seatNo })}
                      onChange={e => setPassenger(p.seatNo, { identityType: e.target.checked ? 'PASSPORT' : 'TCKN', identityNumber: '', nationality: '', nationalityQuery: '' })} />
                    {t('T.C. vatandaşı değilim')}
                  </label>
                  <label className="flex items-center gap-1 text-xs text-on-surface-variant">
                    <input type="checkbox" checked={p.disabled} aria-label={t('Koltuk {seat}: Engelli yolcu', { seat: p.seatNo })} aria-describedby={`bus-disabled-hint-${p.seatNo}`} onChange={e => setPassenger(p.seatNo, { disabled: e.target.checked })} />
                    {t('Engelli yolcu')}
                  </label>
                  {p.disabled && <p id={`bus-disabled-hint-${p.seatNo}`} className="w-full text-xs text-on-surface-variant">{t(DISABLED_TICK_HINT)}</p>}
                </div>
                {idErr && <p id={`bus-id-err-${p.seatNo}`} role="alert" className="w-full pl-16 text-xs text-error">{t(idErr)}</p>}
                <BusGuardianFields p={p} all={picked} day={tripDay} showErrors={false} onChange={patch => setPassenger(p.seatNo, patch)} />
                {duplicateAt === idx && <p className="w-full pl-16 text-xs text-error">{t('Aynı kimlik bilgisi başka bir yolcuda var.')}</p>}
                {checkMode(p) && (
                  <div className="w-full pl-16">
                    <SaveTravellerCheck mode={checkMode(p) ?? 'save'} checked={stateOf(p.seatNo).ticked} label={t('Koltuk {seat}', { seat: p.seatNo })}
                      onChange={on => setSaveState(s => ({ ...s, [p.seatNo]: { ...(s[p.seatNo] ?? { chip: null, ticked: false }), ticked: on } }))} />
                  </div>
                )}
              </div>
              );
            })}
            {picked.length > 0 && (
              <div className="space-y-2 border-t border-outline-variant pt-3">
                <h3 className="text-sm font-semibold text-on-surface">{t('İletişim bilgileri')}</h3>
                <div className="flex flex-wrap gap-2">
                  <input value={contactPhone} onChange={e => setContactPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel"
                    placeholder={t('Telefon')} aria-label={t('İletişim telefonu')} maxLength={30}
                    className="flex-1 min-w-[160px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
                  <input value={email} onChange={e => setContactEmail(e.target.value)} type="email" autoComplete="email"
                    placeholder={t('E-posta')} aria-label={t('İletişim e-postası')} maxLength={200}
                    className="flex-1 min-w-[180px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
                </div>
                {contactPhone.trim() && contactErr.phone && <p role="alert" className="text-xs text-error">{t(contactErr.phone)}</p>}
                {email.trim() && contactErr.email && <p role="alert" className="text-xs text-error">{t(contactErr.email)}</p>}
                <label className="flex items-start gap-2 text-sm text-on-surface-variant">
                  <input id="bus-kvkk" type="checkbox" className="mt-0.5" checked={kvkkConsent} onChange={e => setKvkkConsent(e.target.checked)} />
                  <span>{t(BUS_PASSENGER_NOTICE_TEXT)}{' '}
                    <Link href={BUS_PRIVACY_PATH} target="_blank" className="text-primary underline">{t('Yolcu aydınlatma metni')}</Link>
                  </span>
                </label>
              </div>
            )}
            <PromoCodeField vertical="OTOBÜS" supplierOrganizationId={selected.organizationId} grossAmount={total}
              currency={selected.currency} code={promoCode} onCodeChange={setPromoCode} />
            {/* y2: the company's statement on the seat page; not stated = ask with a prefilled request */}
            <div className="rounded-lg bg-surface-container px-3 py-2 text-sm text-on-surface" data-testid="bus-access-seat">
              {accessLine(selected ?? {}, t) ? <p>{accessLine(selected ?? {}, t)} <span className="text-on-surface-variant">{t(ACCESS_SOURCE_TEXT)}</span></p> : (
                <p>{t('Tekerlekli sandalye yeri, rampa ya da lift:')} {t(ACCESS_NOT_STATED_TEXT)}{' '}
                  <button type="button" className="font-medium text-primary underline" data-testid="bus-access-ask"
                    onClick={() => setSpecial(d => ({ ...d, text: d.text.trim() ? `${d.text.trim()} ${t(ACCESS_ASK_TEXT)}` : t(ACCESS_ASK_TEXT) }))}>{t('Firmaya sor')}</button></p>
              )}
              <CompanyPetRule kind="bus" organizationId={selected.organizationId} className="mt-1" onAsk={() => setSpecial(d => ({ ...d, text: withPetSentence(d.text, t) }))} />
            </div>
            <SpecialRequestField vertical="BUS" value={special} onChange={setSpecial} compact />
            {picked.length > 0 && (
              <div className="rounded-lg bg-surface-container px-3 py-2 text-sm text-on-surface-variant space-y-1" data-testid="bus-pre-contract">
                {saleInfoLines(seatMap.saleInfo, t).map(l => <p key={l}>{l}</p>)}
                {seatMap.saleInfo && <p data-testid="sale-info-terms"><TermHelp term="Taşıyıcı" showWord /><TermHelp term="Yetki belgesi" showWord /><TermHelp term="MERSİS" showWord /></p>}
                <p>{t('Bilet fiyatlarına vergiler dahildir.')}</p>
                {platformPolicyText('BUS', policies.BUS, `${selected.departureAt}+03:00`, new Date(), t) && <p>{platformPolicyText('BUS', policies.BUS, `${selected.departureAt}+03:00`, new Date(), t)}</p>}
                <p>{t(NO_WITHDRAWAL_NOTE)}</p>
              </div>
            )}
            {guardianMissing(picked, tripDay) && (
              <p id="bus-guardian-missing" data-testid="bus-guardian-missing" className="text-sm font-medium text-error">
                {t('Koltuk {seatNo}: {text}', { seatNo: guardianMissing(picked, tripDay)!.seatNo, text: t(guardianMissing(picked, tripDay)!.text) })}
              </p>
            )}
            {buyMissing && <p id="bus-buy-missing" role="alert" data-testid="bus-buy-missing" className="text-sm font-medium text-error">{buyMissing}</p>}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <span className="num-strong text-on-surface">{formatMoney(total, selected.currency, lang)} <ApproxForeign amount={selected.currency === 'TRY' ? total : null} />
                {picked.length >= 2 && <span className="ml-1 text-xs font-normal text-on-surface-variant" data-testid="bus-per-person">({perPersonText(total, picked.length, selected.currency, t)})</span>}</span>
              <div className="flex flex-wrap items-center gap-2">
              <AddToCartButton disabled={buying} onGuest={keepDraft} onAdded={() => {
                dropFormDraft(busDraftKey(selected));
                // D114: the cart order (201) saves / updates / marks these travellers later (memory only).
                const req = { tripId: selected.tripId, fromSeq: selected.fromSeq, toSeq: selected.toSeq };
                const actions = afterOrderActions();
                picked.forEach((p, i) => setPending(busPassengerKey(req, p.seatNo), actions[i]));
              }} next={nextAfterAdd(plan, 'BUS', { departureDay: selected.departureAt.slice(0, 10), arrivalDay: selected.arrivalAt.slice(0, 10) })} build={() => (!buyGate() || !ready ? null : {
                vertical: 'BUS', label: `${selected.fromCity ?? ''} - ${selected.toCity ?? ''} koltuk ${picked.map(p => p.seatNo).join(', ')}`,
                amount: total, currency: selected.currency,
                ...(selected.companyName ? { place: selected.companyName } : {}),
                when: cartWhen(selected.departureAt, selected.arrivalAt, selected.fromCity, selected.toCity),
                ...(cleanDraft(special) ? { special: cleanDraft(special)! } : {}),
                ...(() => {
                  const party = parseBusParty(k => params.get(k)) ?? { adults: picked.length, children: 0, infants: 0 };
                  const r = params.get('leg') === 'return' ? null
                    : busRoundOf(plan, { departureDay: selected.departureAt.slice(0, 10), from: selected.fromCity ?? '', to: selected.toCity ?? '' }, party);
                  return r ? { busRound: r } : {};
                })(),
                request: {
                  tripId: selected.tripId, fromSeq: selected.fromSeq, toSeq: selected.toSeq,
                  passengers: passengersPayload(), ...contactPayload(),
                },
              })} />
              <button onClick={buy} disabled={buying} className={OUTLINE_BUTTON}
                aria-describedby={buyMissing ? 'bus-buy-missing' : guardianMissing(picked, tripDay) ? 'bus-guardian-missing' : undefined}>
                {buying ? t('İşleniyor') : t('Satın al')}</button>
              </div>
            </div>
          </div>
        </div>
      )}
      {chosen && others.length > 0 && (
        <details className="rounded-xl bg-surface-container-lowest p-3 shadow-sm" data-testid="bus-other-trips">
          <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-primary">{t('Diğer seferler ({n})', { n: others.length })}</summary>
          <div className="mt-2 space-y-2">{others.map(o => card(o))}</div>
        </details>
      )}
    </div>
  );
}

/** i6-2: departure and arrival with their days ("31.01 22:00 - 01.02 09:00"), the place's wall clock as the trip writes it. */
function tripSpan(dep: string, arr: string | null | undefined): string {
  const dm = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
  if (!arr) return `${dm(dep)} ${formatClock(dep)}`;
  return `${dm(dep)} ${formatClock(dep)} - ${dm(arr)} ${formatClock(arr)}`;
}

/** y3-isitme-engelli-2: the address parameters that are the truth for this page (dates, places, party). */
const BUS_URL_STATE = ['from', 'to', 'date', 'adults', 'leg'];

export default function BusPage() {
  return <Suspense fallback={null}><UrlKeyed names={BUS_URL_STATE}><BusContent /></UrlKeyed></Suspense>;
}
