'use client';

import { UrlKeyed } from '@/components/UrlKeyed';
import { UNDER_18_DRIVER_TEXT } from '@/lib/car-party';
import { FormError, useFormError } from '@/lib/form-errors';
import { CompanyPetRule } from '@/components/PetRule';
import { DateField } from '@/components/calendar/DateField';

import { AddToCartButton, OUTLINE_BUTTON } from '@/components/AddToCartButton';
import { carModelText } from '@/lib/cart-display';
import { currentLoginUrl } from '@/lib/surface';
import { FormEvent, Suspense, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { api, ApiError, connectionErrorText } from '@/lib/api';
import { branchLabel, CITY_PICK_BRANCH_TEXT, keepReturn, returnOptionText, SAME_BRANCH_ONLY_TEXT, type ReturnOptions } from '@/lib/car-returns';
import {
  carPlaces, placeOf, getCarBranches, getCarOffers, getCarUnavailable, getCityCarOffers, postCarOrder, errorToMessage, pickupLeadError,
  generateTimeSlots, offerPlaceName, toLocalDateTime, formatLocalDateTime,
  CATEGORY_LABEL, TRANSMISSION_LABEL, FUEL_LABEL,
} from '@/lib/car';
import type { Branch, CarOffer, CarUnavailable, CityCarOffer } from '@/lib/car';
import { CarFilterBar } from '@/components/CarFilterBar';
import { applyCarFilters, cityEmptyText, companyBranchLine, decodeCarFilters, encodeCarFilters, type CarFilters } from '@/lib/car-filters';
import { CarUnavailableCards } from '@/components/CarUnavailableCards';
import Link from 'next/link';
import { extraDayNote } from '@/lib/rental-days';
import { driverLicenceApi, isLicenceCode, licenceErrorMessage, licenceGateText, needsLicence, LICENCE_NEEDED_LINE, LICENCE_PATH, type DriverLicence } from '@/lib/licence';
import { licenceOrderNote } from '@/lib/licence-wait';
import { addCarToCartLabel, carActionName, companyOf, rentButtonLabel, rentConfirmText } from '@/lib/car-action';
import { RecentSearches, useRecentSearches } from '@/components/RecentSearches';
import type { CarRecent } from '@/lib/recent-searches';
import { PromoCodeField } from '@/components/PromoCodeField';
import { SpecialRequestField } from '@/components/SpecialRequestField';
import { draftProblem, sendSpecialRequests, SPECIAL_SAVE_FAILED, specialTargets, type SpecialDraft } from '@/lib/special-requests';
import { useToast } from '@/components/Toast';
import { platformPolicyText } from '@/lib/cancellation';
import { usePlatformPolicies } from '@/lib/use-platform-policies';
import { clampToWindow, closedReasonText, hoursNote, hoursWindow, promoForOffer, slotsWithin, type HoursWindow } from '@/lib/car-form';
import { normalizePromoCode, promoErrorMessage } from '@/lib/pricing';
import { licenceState, licenceStateLine } from '@/lib/licence-wait';
import { addDaysIso, arrivalPickup, carPrefill, foldCity, hasPrefill, istanbulToday, readTripContext } from '@/lib/trip-context';
import { addCarsText, carsNeeded, MAX_CARS_AT_ONCE, partySize, seatPartyText } from '@/lib/car-party';
import { addToCart, loadCart, type CartItem } from '@/lib/cart';
import { branchesOf, saveTrip, useTripPrefill } from '@/lib/use-trip-context';
import { TripPrefillHint } from '@/components/TripPrefillHint';
import { decodeCarSearch, encodeCarSearch, isCompleteCarSearch, licenceHrefFrom } from '@/lib/car-search';
import { FilterFold, SEARCH_BUTTON, SEARCH_FIELD, SEARCH_LABEL, SearchSummaryButton, useSearchFold } from '@/components/search/SearchFold';
import { formatDmy } from '@/components/calendar/calendar-utils';
import { LegalNotice } from '@/components/legal/LegalNotice';
import { useT } from '@/lib/i18n-context';
import { ApproxForeign } from '@/components/i18n/ForeignPrice';
import { CAR_DEPOSIT_HELP_LINK, CAR_DEPOSIT_HELP_PATH } from '@/lib/car-deposit-help';
import { CarPriceLines } from '@/components/CarPriceLines';
import { hasSeasonLines } from '@/lib/car-price-lines';

const TIME_SLOTS = generateTimeSlots();

/** Wall clock, read only inside event handlers (search), never while rendering. */
const clockNow = (): number => Date.now();
/** Pickup select value of the city mode (SEARCH-DISCOVERY-CONTRACT.md section 26); never sent as a branch id. */
const ALL_BRANCHES = 'all';

function VehiclesContent() {
  const { t, locale } = useT();
  const toast = useToast();
  const rules = usePlatformPolicies();
  const router = useRouter();
  const params = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loadingBranches, setLoadingBranches] = useState(true);

  // Search form state
  // 12.20: the whole search can be in the address (guest signs in, way back from the licence form).
  const [fromAddress] = useState(() => decodeCarSearch(params, istanbulToday()));
  const [city, setCity] = useState(fromAddress.city ?? '');
  const [pickupBranchId, setPickupBranchId] = useState(fromAddress.pickupBranchId ?? (fromAddress.city ? ALL_BRANCHES : ''));
  const [returnBranchId, setReturnBranchId] = useState(fromAddress.returnBranchId ?? '');
  const [pickupDate, setPickupDate] = useState(fromAddress.pickupDate ?? '');
  const [pickupTime, setPickupTime] = useState(fromAddress.pickupTime ?? '09:00');
  const [returnDate, setReturnDate] = useState(fromAddress.returnDate ?? '');
  const [returnTime, setReturnTime] = useState(fromAddress.returnTime ?? '09:00');
  const [driverAge, setDriverAge] = useState(fromAddress.driverAge ?? '25');
  const autoSearched = useRef(false);
  /** The offer whose promo code field is open (the code is asked once, for the offer being rented). */
  const [promoOpenKey, setPromoOpenKey] = useState<string | null>(null);
  /** Shown after a time was moved into the branch opening hours. */
  const [hoursMessage, setHoursMessage] = useState('');

  // Results
  const [offers, setOffers] = useState<CarOffer[]>([]);
  const [cityOffers, setCityOffers] = useState<CityCarOffer[]>([]);
  /** city of the last city-mode search, null when the shown results come from a branch search */
  const [resultCity, setResultCity] = useState<string | null>(null);
  const paramsText = params.toString();
  const filters = useMemo(() => decodeCarFilters(new URLSearchParams(paramsText)), [paramsText]);
  // Phones (hog 31.12): the search in the address as one line, read from the address so nothing jumps while loading
  const urlSearch = useMemo(() => decodeCarSearch(new URLSearchParams(paramsText), istanbulToday()), [paramsText]);
  const urlPlace = urlSearch.city ?? (urlSearch.pickupBranchId ? branches.find(b => b.id === urlSearch.pickupBranchId)?.name ?? t('Şube') : null);
  const urlSummary = urlPlace && urlSearch.pickupDate && urlSearch.returnDate
    ? `${urlPlace} · ${formatDmy(urlSearch.pickupDate, t)} ${urlSearch.pickupTime ?? ''} - ${formatDmy(urlSearch.returnDate, t)} ${urlSearch.returnTime ?? ''}`.replace(/ +/g, ' ').trim()
    : null;
  const searchFold = useSearchFold(urlSummary, 'car-results', 'car-search-form');
  const activeCarFilters = (filters.sort !== 'price' ? 1 : 0) + filters.companies.length + filters.transmissions.length + filters.fuels.length + filters.categories.length;
  const shownCityOffers = useMemo(() => applyCarFilters(cityOffers, filters), [cityOffers, filters]);
  const cityMode = pickupBranchId === ALL_BRANCHES;
  const [unavailable, setUnavailable] = useState<CarUnavailable[]>([]);
  const [loadingOffers, setLoadingOffers] = useState(false);
  const [searched, setSearched] = useState(false);
  const [minPickupDate] = useState(() => new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 10));
  const [message, setMessage] = useState('');
  const { error, attempt, setError } = useFormError();
  // i5: which search field is wrong, marked invalid; FormError focuses it and announces the message
  const [bad, setBad] = useState<'branch' | 'pickupDate' | 'returnDate' | 'age' | null>(null);
  const searchFormRef = useRef<HTMLFormElement>(null);
  // i5-3: after a search the focus goes to the result heading ("4 araç"), not back to the body
  const resultsRef = useRef<HTMLHeadingElement>(null);
  const focusResults = useRef(false);
  useEffect(() => { if (focusResults.current && !loadingOffers && searched) { focusResults.current = false; resultsRef.current?.focus(); } }, [loadingOffers, searched]);
  const [licenceErr, setLicenceErr] = useState(false);
  // PERSONA-FIXES 9.5: the signed-in person's licence (undefined = not known yet or not signed in), the card whose
  // "Kirala" opened the licence explanation, and an order error shown in the card that caused it.
  const [licence, setLicence] = useState<DriverLicence | null | undefined>(undefined);
  const [licenceAsk, setLicenceAsk] = useState<string | null>(null);
  const [cardError, setCardError] = useState<{ key: string; text: string; licence: boolean } | null>(null);
  useEffect(() => {
    if (!user) return;
    let alive = true;
    driverLicenceApi.get().then(l => { if (alive) setLicence(l); }).catch(() => { /* unknown: the server still decides */ });
    return () => { alive = false; };
  }, [user]);
  const blocked = !!user && needsLicence(licence);
  // DECISIONS-3112 2.1 and 2.4: a pending licence may order more than 24 h before pickup, with the deadline said first
  const licenceNote = user ? licenceOrderNote(licence, toLocalDateTime(pickupDate, pickupTime), undefined, t) : null;
  const licenceBlocked = blocked || !!licenceNote?.blocked;
  const [promoCode, setPromoCode] = useState('');
  const [special, setSpecial] = useState<{ key: string; d: SpecialDraft } | null>(null);
  const [renting, setRenting] = useState<string | null>(null);
  const recent = useRecentSearches('car');
  const fid = useId();

  // Load branches
  useEffect(() => {
    let alive = true;
    getCarBranches(city || undefined)
      .then(res => { if (alive) setBranches(res.data); })
      .catch((err: unknown) => { if (alive) setError(t(connectionErrorText(err) ?? 'Şubeler yüklenemedi.')); })
      .finally(() => { if (alive) setLoadingBranches(false); });
    return () => { alive = false; };
  }, [city]);

  // Derived cities
  const cities = useMemo(() => {
    const set = new Set(branches.map(b => b.city));
    return Array.from(set).sort();
  }, [branches]);

  // Pickup branches filtered by city
  const pickupBranches = useMemo(
    () => branches.filter(b => !city || b.city === city),
    [branches, city],
  );
  // i6-2: one line per place, with how many companies have a desk there
  const pickupPlaces = useMemo(() => carPlaces(pickupBranches, branchLabel), [pickupBranches]);
  const allPlaces = useMemo(() => carPlaces(branches, branchLabel), [branches]);

  // i6: return branches are the pickup branch and the company's one-way routes from it (with the fee), asked per pickup
  const [returnOptions, setReturnOptions] = useState<ReturnOptions | null>(null);
  const specificPickup = pickupBranchId && pickupBranchId !== ALL_BRANCHES ? pickupBranchId : '';
  useEffect(() => {
    if (!specificPickup) return;
    let live = true;
    // i6-2: a place with several companies lists the one-way returns of all of them (each company returns to its own desks)
    const ids = placeOf(allPlaces, specificPickup)?.ids ?? [specificPickup];
    Promise.all(ids.map(id => api.get<ReturnOptions>(`/api/car-branches/${encodeURIComponent(id)}/returns`).then(r => r.data.oneWay ?? [], () => [])))
      .then(lists => { if (live) setReturnOptions({ pickupBranchId: specificPickup, oneWay: lists.flat() }); });
    return () => { live = false; };
  }, [specificPickup, allPlaces]);
  const shownReturns = returnOptions && returnOptions.pickupBranchId === specificPickup ? returnOptions.oneWay : null;
  const shownReturnId = specificPickup ? keepReturn(specificPickup, returnBranchId, returnOptions) : returnBranchId;

  // Opening hours of the chosen branches: the time pickers only offer these (a city search spans its branches).
  const windowOf = (branchId: string, cityName: string): HoursWindow | null => {
    if (branchId === ALL_BRANCHES) return hoursWindow(branches.filter(b => !cityName || b.city === cityName));
    const b = branches.find(x => x.id === branchId);
    return b ? hoursWindow([b]) : null;
  };
  const pickupWindow = windowOf(pickupBranchId, city);
  const returnWindow = cityMode ? pickupWindow : windowOf(returnBranchId, city);
  /** Moves already chosen times into the new branch hours and tells the user once. */
  function fitTimes(pickupId: string, returnId: string, cityName: string) {
    const pw = windowOf(pickupId, cityName);
    const rw = pickupId === ALL_BRANCHES ? pw : windowOf(returnId, cityName);
    const p = clampToWindow(pickupTime, pw);
    const r = clampToWindow(returnTime, rw);
    if (p.changed) setPickupTime(p.time);
    if (r.changed) setReturnTime(r.time);
    setHoursMessage(p.changed && pw ? hoursNote(pw, p.time, t) : r.changed && rw ? hoursNote(rw, r.time, t) : '');
  }
  const searchErrorText = (err: ApiError) =>
    err.code === 'OUTSIDE_BRANCH_HOURS' ? closedReasonText(pickupWindow ?? returnWindow, t) : errorToMessage(err, t('Teklifler yüklenemedi.'), t);

  // Trip context (TRIP-CONTEXT-CONTRACT 3): pick-up city with all its branches, stay days at the planner times.
  const trip = useTripPrefill(!params.get('city') && !fromAddress.pickupDate, async ctx => {
    const found = await branchesOf(ctx.city);
    const p = carPrefill(ctx, istanbulToday(), found ? found.map(b => b.city) : null);
    // i6-2: a bus or flight in the cart sets the pick-up to its arrival day, an hour after the arrival
    const arrival = arrivalPickup(loadCart(), p.city ?? ctx.city);
    if (arrival && arrival.date >= istanbulToday()) {
      p.pickupDate = arrival.date; p.pickupTime = arrival.time;
      if (!p.returnDate || p.returnDate <= arrival.date) { p.returnDate = addDaysIso(arrival.date, 3); p.returnTime = '10:00'; }
    }
    if (!hasPrefill(p)) return null;
    const w = p.city ? hoursWindow((found ?? []).filter(b => foldCity(b.city) === foldCity(p.city))) : null;
    return () => {
      if (p.city) { setCity(p.city); setPickupBranchId(ALL_BRANCHES); setReturnBranchId(''); }
      if (p.pickupDate && p.pickupDate >= minPickupDate) {
        setPickupDate(p.pickupDate);
        setPickupTime(clampToWindow(p.pickupTime ?? '12:00', w).time);
        setReturnDate(p.returnDate ?? '');
        setReturnTime(clampToWindow(p.returnTime ?? '10:00', w).time);
      }
    };
  });
  const touch = trip.touch;
  function clearTrip() {
    touch();
    setCity('');
    resetForm();
  }

  // Arriving from the search hub with only ?city= just prefills the city (branches and dates are still needed to search).

  function resetForm() {
    setPickupBranchId('');
    setReturnBranchId('');
    setPickupDate('');
    setPickupTime('09:00');
    setReturnDate('');
    setReturnTime('09:00');
    setDriverAge('25');
    setOffers([]);
    setCityOffers([]);
    setResultCity(null);
    setUnavailable([]);
    setSearched(false);
    setMessage('');
    setError('');
  }

  function pickRecent(e: CarRecent) {
    touch();
    const [pd, pt = '09:00'] = e.pickupAt.split('T');
    const [rd, rt = '09:00'] = e.returnAt.split('T');
    setCity('');
    setPickupBranchId(e.pickupBranchId);
    setReturnBranchId(e.returnBranchId);
    setPickupDate(pd);
    setPickupTime(pt.slice(0, 5));
    setReturnDate(rd);
    setReturnTime(rt.slice(0, 5));
    void searchOffers(undefined, e);
  }

  async function searchOffers(event?: FormEvent<HTMLFormElement>, fromRecent?: CarRecent) {
    event?.preventDefault();
    const q_pickupBranchId = fromRecent?.pickupBranchId ?? pickupBranchId;
    const q_returnBranchId = fromRecent?.returnBranchId ?? shownReturnId;
    const q_pickupDate = fromRecent ? fromRecent.pickupAt.slice(0, 10) : pickupDate;
    const q_returnDate = fromRecent ? fromRecent.returnAt.slice(0, 10) : returnDate;
    const q_pickupTime = fromRecent ? fromRecent.pickupAt.slice(11, 16) : pickupTime;
    const q_returnTime = fromRecent ? fromRecent.returnAt.slice(11, 16) : returnTime;
    const q_city = !fromRecent && q_pickupBranchId === ALL_BRANCHES ? city : '';
    if (!q_city && (!q_pickupBranchId || q_pickupBranchId === ALL_BRANCHES || !q_returnBranchId)) {
      setBad('branch');
      setError(t('Alış ve teslim şubelerini seçin.'));
      return;
    }
    if (!q_pickupDate || !q_returnDate) {
      setBad(!q_pickupDate ? 'pickupDate' : 'returnDate');
      setError(t('Tarihleri seçin.'));
      return;
    }
    const pickupAt = toLocalDateTime(q_pickupDate, q_pickupTime);
    const returnAt = toLocalDateTime(q_returnDate, q_returnTime);
    if (new Date(returnAt) <= new Date(pickupAt)) {
      setBad('returnDate');
      setError(t('Teslim zamanı alış zamanından sonra olmalı.'));
      return;
    }
    const leadError = pickupLeadError(pickupAt, clockNow(), t);
    if (leadError) {
      setBad('pickupDate');
      setError(leadError);
      return;
    }
    const age = Number(driverAge);
    if (age < 18) {
      setBad('age');
      setError(t(UNDER_18_DRIVER_TEXT));
      return;
    }

    setBad(null);
    setLoadingOffers(true);
    setError('');
    setMessage('');
    const tripCity = q_city || branches.find(b => b.id === q_pickupBranchId)?.city;
    saveTrip({ ...(tripCity ? { city: tripCity } : {}), start: q_pickupDate, end: q_returnDate }, 'CAR');
    // A new search starts with the default sort and filters; the search a shared or reloaded address starts keeps its filters.
    const address = searchAddress({
      city: q_city, pickupBranchId: q_city ? '' : q_pickupBranchId, returnBranchId: q_city ? '' : q_returnBranchId,
      pickupDate: q_pickupDate, pickupTime: q_pickupTime, returnDate: q_returnDate, returnTime: q_returnTime, driverAge,
    });
    router.replace(!event && !fromRecent ? `/vehicles?${encodeCarFilters(new URLSearchParams(address.split('?')[1] ?? ''), filters)}` : address, { scroll: false });
    if (event || fromRecent) searchFold.fold();
    if (q_city) {
      try {
        const res = await getCityCarOffers({ city: q_city, pickupAt, returnAt, driverAge: age });
        setCityOffers(res.data);
        setOffers([]);
        setUnavailable([]);
        setResultCity(q_city);
        setSearched(true);
        focusResults.current = true;
      focusResults.current = true;
      } catch (cause) {
        const apiError = cause as ApiError;
        setError(searchErrorText(apiError));
      } finally {
        setLoadingOffers(false);
      }
      return;
    }
    recent.save(fromRecent ?? {
      pickupBranchId: q_pickupBranchId, returnBranchId: q_returnBranchId, pickupAt, returnAt,
      pickupLabel: branches.find(b => b.id === q_pickupBranchId)?.name ?? q_pickupBranchId,
      returnLabel: branches.find(b => b.id === q_returnBranchId)?.name ?? q_returnBranchId,
    });
    try {
      // i6-2: a place with desks of several companies asks all of them; the return is the same place or the chosen branch
      const pickPlace = placeOf(allPlaces, q_pickupBranchId);
      const retPlace = q_returnBranchId === q_pickupBranchId ? pickPlace : placeOf(allPlaces, q_returnBranchId);
      const query = { pickupBranchId: q_pickupBranchId, returnBranchId: q_returnBranchId, pickupIds: pickPlace?.ids, returnIds: retPlace?.ids,
        pickupAt, returnAt, driverAge: age };
      const [res, notOffered] = await Promise.all([getCarOffers(query), getCarUnavailable(query)]);
      setOffers(res.data);
      setCityOffers([]);
      setResultCity(null);
      setUnavailable(notOffered);
      setSearched(true);
      focusResults.current = true;
    } catch (cause) {
      const apiError = cause as ApiError;
      setError(searchErrorText(apiError));
    } finally {
      setLoadingOffers(false);
    }
  }

  const searchAddress = (s: Parameters<typeof encodeCarSearch>[0]) => {
    const q = encodeCarSearch(s).toString();
    return q ? `/vehicles?${q}` : '/vehicles';
  };
  /** Licence form link that remembers this search for the way back. */
  const licenceHref = licenceHrefFrom(LICENCE_PATH, paramsText ? `/vehicles?${paramsText}` : '/vehicles');

  // 12.20: a page that opens with a complete search in the address searches again once the branches are known.
  // A one-way return in the address waits for the return list of its pickup: before it arrives keepReturn answers the
  // pickup branch, so the search (and the address it writes) silently became a round trip (02-customer-car on 45d5bf13,
  // since the page restarts from the address after every search).
  const addressOneWay = !!fromAddress.returnBranchId && fromAddress.returnBranchId !== fromAddress.pickupBranchId && !!specificPickup;
  const returnsKnown = !!returnOptions && returnOptions.pickupBranchId === specificPickup;
  useEffect(() => {
    if (loadingBranches || autoSearched.current || !isCompleteCarSearch(fromAddress)) return;
    if (addressOneWay && !returnsKnown) return;
    autoSearched.current = true;
    void searchOffers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingBranches, returnsKnown]);

  function searchFreeDates(w: { pickupDate: string; pickupTime: string; returnDate: string; returnTime: string }) {
    pickRecent({
      pickupBranchId, returnBranchId: shownReturnId,
      pickupLabel: branches.find(b => b.id === pickupBranchId)?.name ?? pickupBranchId,
      returnLabel: branches.find(b => b.id === shownReturnId)?.name ?? shownReturnId,
      pickupAt: toLocalDateTime(w.pickupDate, w.pickupTime),
      returnAt: toLocalDateTime(w.returnDate, w.returnTime),
    });
  }

  async function bookOffer(offer: CarOffer) {
    if (authLoading) return; // F78: session not read yet, never bounce a member through /login
    if (!user) {
      router.push(currentLoginUrl());
      return;
    }
    if (licenceBlocked) { setCardError(null); setLicenceAsk(offerKey(offer)); return; }
    const pickupAt = toLocalDateTime(pickupDate, pickupTime);
    const returnAt = toLocalDateTime(returnDate, returnTime);
    const age = Number(driverAge);
    // persona i6: one question with the car, the company, the dates and the amount before the order
    const name = carActionName(carModelText(offer.exampleModel, t), companyOf(offer));
    if (!window.confirm(rentConfirmText(name, formatLocalDateTime(pickupAt), formatLocalDateTime(returnAt), money(offer.totalAmount, offer.currency), t))) return;

    setRenting(offerKey(offer));
    const draft = special?.key === offerKey(offer) ? special.d : null;
    if (draftProblem(draft, t)) { setRenting(null); setCardError({ key: offerKey(offer), licence: false, text: draftProblem(draft, t)! }); return; }
    setError('');
    setLicenceErr(false);
    setCardError(null);
    setLicenceAsk(null);
    setMessage('');
    try {
      const res = await postCarOrder({
        pickupBranchId: offer.pickupBranchId,
        returnBranchId: offer.returnBranchId,
        category: offer.category,
        transmission: offer.transmission,
        pickupAt,
        returnAt,
        driverAge: age,
        ...(promoForOffer(promoCode, promoOpenKey, offerKey(offer)) ? { promoCode: normalizePromoCode(promoCode) } : {}),
      });
      // D129: the special request follows the order (SPECIAL-REQUESTS-CONTRACT 2), a failure never blocks it
      if (!(await sendSpecialRequests(res.data.id, specialTargets([{ vertical: 'CAR', special: draft }], res.data.items)))) toast.error(t(SPECIAL_SAVE_FAILED));
      router.push(`/orders?created=${encodeURIComponent(res.data.id)}`);
    } catch (cause) {
      const apiError = cause as ApiError;
      setCardError({
        key: offerKey(offer), licence: isLicenceCode(apiError.code),
        text: licenceErrorMessage(apiError.code, apiError.message, t) ?? promoErrorMessage(apiError.code) ?? errorToMessage(apiError.code, t('Araç kiralanamadı.'), t),
      });
    } finally {
      setRenting(null);
    }
  }

  const offerKey = (o: CarOffer) => `${o.pickupBranchId}-${o.category}-${o.transmission}`;
  const setFilters = (next: CarFilters) =>
    router.replace(`/vehicles?${encodeCarFilters(new URLSearchParams(paramsText), next)}`, { scroll: false });
  const shownOffers: (CarOffer | CityCarOffer)[] = resultCity !== null ? shownCityOffers : offers;

  const money = (val: number | null | undefined, currency: string) => {
    if (val == null) return '-';
    return new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(val);
  };

  // y4: people of the trip (last hotel, flight or bus search); read on the client only
  const party = useSyncExternalStore(() => () => {}, () => partySize(readTripContext()), () => null);
  // the cart item of an offer (one car); a large party adds it again with copy 1, 2 (y4)
  const carItem = (offer: (typeof shownOffers)[number]): Omit<CartItem, 'id'> => ({
                  vertical: 'CAR', label: `${carModelText(offer.exampleModel)}, ${formatLocalDateTime(toLocalDateTime(pickupDate, pickupTime))} - ${formatLocalDateTime(toLocalDateTime(returnDate, returnTime))}`, amount: offer.totalAmount,
                  ...(offerPlaceName(offer, branches) ? { place: offerPlaceName(offer, branches) as string } : {}),
                  ...(hasSeasonLines(offer.priceLines) ? { carPrice: { dailyRate: offer.dailyRate, priceLines: [...offer.priceLines] } } : {}),
                  ...(special?.key === offerKey(offer) && special.d.text.trim() ? { special: { text: special.d.text.trim() } } : {}),
                  currency: offer.currency, request: {
                    pickupBranchId: offer.pickupBranchId, returnBranchId: offer.returnBranchId, category: offer.category,
                    transmission: offer.transmission, pickupAt: toLocalDateTime(pickupDate, pickupTime),
                    returnAt: toLocalDateTime(returnDate, returnTime), driverAge: Number(driverAge),
                  },
                });
  return (
    <div className="space-y-space-md">
      <h2 id="car-results" className="text-xl font-semibold text-on-surface tracking-tight outline-none">{t('Araç Kiralama')}</h2>
      <SearchSummaryButton summary={urlSummary} folded={searchFold.folded} onExpand={searchFold.expand} controls="car-search-form" />
      <div id="car-search-form" className={`space-y-space-md ${searchFold.folded ? 'hidden lg:block' : ''}`}>

      {/* Search form */}
      <form ref={searchFormRef} noValidate onSubmit={searchOffers} onChangeCapture={e => { if (!(e.target as HTMLElement).closest('[role="dialog"]')) touch(); }} className="grid gap-3 rounded-xl bg-surface-container-lowest p-4 shadow-sm md:grid-cols-3 lg:grid-cols-4">
        {/* City select */}
        <div>
          <label className={SEARCH_LABEL} htmlFor={`${fid}-city`}>{t('Şehir')}</label>
          <select id={`${fid}-city`} value={city} onChange={e => { setCity(e.target.value); resetForm(); setPickupBranchId(e.target.value ? ALL_BRANCHES : ''); fitTimes(e.target.value ? ALL_BRANCHES : '', '', e.target.value); }}
            className={SEARCH_FIELD}>
            <option value="">{t('Tüm şehirler')}</option>
            {cities.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        {/* Pickup branch */}
        <div>
          <label className={SEARCH_LABEL} htmlFor={`${fid}-pickup`}>{t('Alış şubesi')}</label>
          <select id={`${fid}-pickup`} value={pickupBranchId} aria-describedby={cityMode ? 'car-city-note' : undefined} aria-invalid={bad === 'branch' ? true : undefined}
            onChange={e => { setPickupBranchId(e.target.value); setReturnBranchId(e.target.value === ALL_BRANCHES ? '' : e.target.value); fitTimes(e.target.value, e.target.value === ALL_BRANCHES ? '' : e.target.value, city); }}
            className={SEARCH_FIELD}>
            {city ? <option value={ALL_BRANCHES}>{t('Tüm şubeler')}</option> : <option value="">{t('Şube seçin')}</option>}
            {pickupPlaces.map(p => <option key={p.key} value={p.ids[0]}>{p.companies > 1 ? `${p.label} · ${t('{count} firma', { count: p.companies })}` : p.label}</option>)}
          </select>
        </div>

        {/* Return branch: hidden in city mode (kept in the DOM so the field order stays stable) */}
        {cityMode && (
          <p id="car-city-note" className="self-end pb-2 text-sm text-on-surface-variant">{t('Aracı aldığınız şubeye teslim edersiniz.')} {t(CITY_PICK_BRANCH_TEXT)}</p>
        )}
        {!cityMode && specificPickup && shownReturns !== null && shownReturns.length === 0 && (
          <p id="car-return-note" className="self-end pb-2 text-sm text-on-surface-variant" data-testid="car-same-branch-only">{t(SAME_BRANCH_ONLY_TEXT)}</p>
        )}
        {/* i6-2: the return field is there from the start; closed with the reason beside it when only the same branch is possible */}
        <div>
          <label className={SEARCH_LABEL} htmlFor={`${fid}-return`}>{t('Teslim şubesi')}</label>
          <select id={`${fid}-return`} value={shownReturnId}
            disabled={cityMode || (!!specificPickup && (shownReturns === null || shownReturns.length === 0))}
            aria-describedby={cityMode ? 'car-city-note' : specificPickup && shownReturns !== null && shownReturns.length === 0 ? 'car-return-note' : undefined} onChange={e => { setReturnBranchId(e.target.value); fitTimes(pickupBranchId, e.target.value, city); }}
            className={SEARCH_FIELD} data-testid="car-return-select">
            {!specificPickup && <option value="">{t('Şube seçin')}</option>}
            {specificPickup && (() => { const b = branches.find(x => x.id === specificPickup); return b ? <option value={b.id}>{t('{branch} (aldığınız şube)', { branch: branchLabel(b) })}</option> : null; })()}
            {(shownReturns ?? []).map(o => <option key={o.branch.id} value={o.branch.id}>{returnOptionText(o, money, t)}</option>)}
          </select>
        </div>

        {/* Pickup date */}
        <div>
          <DateField kind="travel" label={t('Alış tarihi')} invalid={bad === 'pickupDate'} value={pickupDate} onChange={d => { touch(); setPickupDate(d); setBad(null); }} min={minPickupDate} />
        </div>

        {/* Pickup time */}
        <div>
          <label className={SEARCH_LABEL} htmlFor={`${fid}-ptime`}>{t('Alış saati')}</label>
          <select id={`${fid}-ptime`} value={pickupTime} onChange={e => setPickupTime(e.target.value)}
            className={SEARCH_FIELD}>
            {slotsWithin(TIME_SLOTS, pickupWindow).map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          {pickupWindow && <p className="mt-1 text-xs text-on-surface-variant">{t('Açık: {open}–{close}', { open: pickupWindow.open, close: pickupWindow.close })}</p>}
        </div>

        {/* Return date */}
        <div>
          <DateField kind="travel" label={t('Teslim tarihi')} invalid={bad === 'returnDate'} value={returnDate} onChange={d => { touch(); setReturnDate(d); setBad(null); }} min={pickupDate || minPickupDate} />
        </div>

        {/* Return time */}
        <div>
          <label className={SEARCH_LABEL} htmlFor={`${fid}-rtime`}>{t('Teslim saati')}</label>
          <select id={`${fid}-rtime`} value={returnTime} onChange={e => setReturnTime(e.target.value)}
            className={SEARCH_FIELD}>
            {slotsWithin(TIME_SLOTS, returnWindow).map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          {returnWindow && <p className="mt-1 text-xs text-on-surface-variant">{t('Açık: {open}–{close}', { open: returnWindow.open, close: returnWindow.close })}</p>}
        </div>

        {/* Driver age */}
        <div>
          <label className={SEARCH_LABEL} htmlFor={`${fid}-age`}>{t('Sürücü yaşı')}</label>
          <input id={`${fid}-age`} type="number" min={18} max={99} value={driverAge} onChange={e => { setDriverAge(e.target.value); setBad(null); }} aria-invalid={bad === 'age' ? true : undefined}
            className={SEARCH_FIELD} />
        </div>

        {trip.filled && <TripPrefillHint onClear={clearTrip} className="md:col-span-full" />}
        <div className="flex items-end">
          <button className={SEARCH_BUTTON}>
            {t('Ara')}
          </button>
        </div>
        <LegalNotice kind="search" className="md:col-span-full" />
      </form>

      {hoursMessage && <p role="status" className="rounded-lg bg-surface-container px-3 py-2 text-sm text-on-surface-variant" data-testid="car-hours-note">{hoursMessage}</p>}

      <RecentSearches kind="car" items={recent.items} onPick={pickRecent} onClear={recent.clear} />
      </div>
      {/* i6: outside the folding form, so the note stays after the search until the dates change */}
      {pickupDate && returnDate && extraDayNote(new Date(`${pickupDate}T${pickupTime}`), new Date(`${returnDate}T${returnTime}`), t) && (
        <p role="status" className="rounded-lg bg-surface-container px-3 py-2 text-sm text-on-surface-variant" data-testid="car-extra-day">
          {extraDayNote(new Date(`${pickupDate}T${pickupTime}`), new Date(`${returnDate}T${returnTime}`), t)}
        </p>
      )}

      {/* Status messages */}
      <FormError message={error} attempt={attempt} scope={searchFormRef} className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">
        {licenceErr && <> <Link href={licenceHref} className="font-medium underline">{t('Ehliyetime git')}</Link></>}
      </FormError>
      {!error && message && <p role="status" className="rounded-lg bg-success-container px-3 py-2 text-sm text-on-success-container">{message}</p>}

      <h2 ref={resultsRef} tabIndex={-1} className="sr-only focus:not-sr-only focus:block focus:text-sm focus:font-semibold focus:text-on-surface" data-testid="car-results-heading">
        {searched ? t('{count} araç', { count: resultCity !== null ? cityOffers.length : offers.length }) : ''}
      </h2>
      {/* Loading */}
      {loadingBranches ? (
        <p className="py-12 text-center text-sm text-on-surface-variant">{t('Şubeler yükleniyor...')}</p>
      ) : loadingOffers ? (
        <p className="py-12 text-center text-sm text-on-surface-variant">{t('Teklifler aranıyor...')}</p>
      ) : resultCity !== null && cityOffers.length === 0 ? (
        <p className="py-12 text-center text-sm text-on-surface-variant" data-testid="car-city-empty">{cityEmptyText(resultCity, t)}</p>
      ) : resultCity === null && offers.length === 0 && searched && unavailable.length > 0 ? (
        <div className="space-y-space-sm">
          <p className="text-sm text-on-surface-variant" data-testid="car-no-offers">{t('Bu tarihlerde müsait araç yok. Aşağıda nedenleri ve en yakın müsait tarihler var.')}</p>
          <CarUnavailableCards items={unavailable} onSearchDates={searchFreeDates} />
        </div>
      ) : resultCity === null && offers.length === 0 && searched ? (
        <p className="py-12 text-center text-sm text-on-surface-variant">{t('Seçilen kriterlerde teklif bulunamadı. Sürücü yaşı, şube veya tarihleri değiştirmeyi deneyin.')}</p>
      ) : (
        /* Offer cards */
        <div className="space-y-space-sm">
          {resultCity !== null && (
            <FilterFold activeCount={activeCarFilters}>
              <CarFilterBar value={filters} onChange={setFilters} offers={cityOffers} shown={shownCityOffers.length} />
            </FilterFold>
          )}
          {shownOffers.map((offer, idx) => (
            <div key={`${offerKey(offer)}-${idx}`} data-testid="car-offer-card"
              className="rounded-xl bg-surface-container-lowest p-4 shadow-sm">
              {'companyName' in offer && (
                <p className="mb-2 text-sm font-medium text-on-surface" data-testid="car-company-branch">{companyBranchLine(offer)}</p>
              )}
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-base font-bold text-on-surface">{carModelText(offer.exampleModel, t)}</p>
                  <p className="text-xs text-on-surface-variant mt-1">
                    {t('{category} · {transmission} · {fuel} · {count} koltuk', { category: t(CATEGORY_LABEL[offer.category]), transmission: t(TRANSMISSION_LABEL[offer.transmission]), fuel: t(FUEL_LABEL[offer.fuelType]), count: offer.seatCount })}
                  </p>
                  {seatPartyText(offer.seatCount, party, t) && <p className="mt-1 text-sm font-medium text-on-surface" data-testid="car-seat-party">{seatPartyText(offer.seatCount, party, t)}</p>}
                  {/* y4: the licence before any press: what is needed, its state and until when */}
                  {licenceStateLine(licenceState(!!user, licence), toLocalDateTime(pickupDate, pickupTime), t) && (
                    <p className="mt-1 text-sm text-on-surface" data-testid="car-licence-state">{licenceStateLine(licenceState(!!user, licence), toLocalDateTime(pickupDate, pickupTime), t)}
                      {licenceState(!!user, licence) !== 'APPROVED' && licenceState(!!user, licence) !== 'PENDING' && <> <Link href={licenceHref} className="font-medium text-primary underline">{t('Ehliyeti şimdi yükle')}</Link></>}</p>
                  )}
                </div>
                <p className="num-strong text-lg text-primary">{money(offer.totalAmount, offer.currency)}{offer.currency === 'TRY' && <> <ApproxForeign amount={offer.totalAmount} /></>}</p>
              </div>
              {platformPolicyText('CAR', rules.CAR, pickupDate ? `${toLocalDateTime(pickupDate, pickupTime)}+03:00` : null, new Date(), t) && (
                <p className="mt-2 text-xs text-on-surface-variant" data-testid="car-cancel-rule">{platformPolicyText('CAR', rules.CAR, pickupDate ? `${toLocalDateTime(pickupDate, pickupTime)}+03:00` : null, new Date(), t)}</p>
              )}
              <CompanyPetRule kind="car" organizationId={offer.organizationId} />
              <div className="mt-3">
                {promoOpenKey === offerKey(offer) ? (
                  <PromoCodeField vertical="ARAÇ" supplierOrganizationId={offer.organizationId} grossAmount={offer.totalAmount}
                    currency={offer.currency} code={promoCode} onCodeChange={setPromoCode} />
                ) : (
                  <button type="button" onClick={() => setPromoOpenKey(offerKey(offer))} data-testid="car-promo-open"
                    className="min-h-11 text-xs font-medium text-primary underline">{t('Promosyon kodunuz var mı?')}</button>
                )}
              </div>
              <div className="mt-3">
                <SpecialRequestField vertical="CAR" compact value={special?.key === offerKey(offer) ? special.d : { text: '' }}
                  onChange={d => setSpecial({ key: offerKey(offer), d })} />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-on-surface-variant">
                <p>{t(hasSeasonLines(offer.priceLines) ? 'Günlük ortalama:' : 'Günlük:')} <span className="font-medium text-on-surface">{money(offer.dailyRate, offer.currency)}</span>{offer.currency === 'TRY' && <> <ApproxForeign amount={offer.dailyRate} /></>}</p>
                <p>{t('Süre:')} <span className="font-medium text-on-surface">{t('{count} gün', { count: offer.chargeableDays })}</span></p>
                {offer.oneWayFee > 0 && (
                  <p>{t('Tek yön ücreti:')} <span className="font-medium text-on-surface">{money(offer.oneWayFee, offer.currency)}</span></p>
                )}
                <p>{t('Depozito:')} <span className="font-medium text-on-surface">{money(offer.depositAmount, offer.currency)}</span>{offer.currency === 'TRY' && offer.depositAmount != null && <> <ApproxForeign amount={offer.depositAmount} /></>}
                  {' '}<Link href={CAR_DEPOSIT_HELP_PATH} className="text-primary underline" data-testid="car-deposit-help">{t(CAR_DEPOSIT_HELP_LINK)}</Link></p>
                <p>{t('Kilometre:')} <span className="font-medium text-on-surface">{offer.kmLimitPerDay == null ? t('Sınırsız km') : t('{count} km/gün', { count: offer.kmLimitPerDay })}</span></p>
                {offer.extraKmFee != null && (
                  <p>{t('Ek km ücreti:')} <span className="font-medium text-on-surface">{money(offer.extraKmFee, offer.currency)}</span></p>
                )}
                <p>{t('Min yaş:')} <span className="font-medium text-on-surface">{offer.minDriverAge}</span></p>
                <p>{t('Min ehliyet:')} <span className="font-medium text-on-surface">{t('{count} yıl', { count: offer.minLicenseYears })}</span></p>
              </div>
              {blocked && <p className="mt-2 text-xs font-medium text-on-surface" data-testid="car-licence-needed">{t(LICENCE_NEEDED_LINE)}</p>}
              {!blocked && licenceNote && <p className="mt-2 text-xs font-medium text-on-surface" data-testid="car-licence-pending">{licenceNote.text}</p>}

              {/* Yetki belgesi */}
              {offer.authorizationDocumentNumber && (
                <p className="mt-2 text-xs text-on-surface-variant">
                  {t('Yetki belgesi no: {number}', { number: offer.authorizationDocumentNumber })}
                </p>
              )}

              {/* Pickup/return info */}
              <div className="mt-2 flex items-center gap-4 text-xs text-on-surface-variant">
                <span>{t('Alış: {date}', { date: formatLocalDateTime(toLocalDateTime(pickupDate, pickupTime)) })}</span>
                <span>{t('Teslim: {date}', { date: formatLocalDateTime(toLocalDateTime(returnDate, returnTime)) })}</span>
              </div>

              <CarPriceLines lines={offer.priceLines} currency={offer.currency} withAverage={false} className="mt-1 text-xs text-on-surface-variant" />

              <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-outline-variant pt-3">
                <AddToCartButton disabled={renting !== null} ariaLabel={addCarToCartLabel(carActionName(carModelText(offer.exampleModel, t), companyOf(offer)), t)} build={() => carItem(offer)} />
                {carsNeeded(offer.seatCount, party) > 1 && carsNeeded(offer.seatCount, party) <= MAX_CARS_AT_ONCE && (
                  <AddToCartButton disabled={renting !== null} label={addCarsText(carsNeeded(offer.seatCount, party), t)} build={() => carItem(offer)}
                    onAdded={() => { for (let c = 1; c < carsNeeded(offer.seatCount, party); c++) addToCart({ ...carItem(offer), copy: c }); }} />
                )}
                <button disabled={renting !== null} onClick={() => bookOffer(offer)} className={OUTLINE_BUTTON} data-testid="car-rent"
                  aria-label={rentButtonLabel(carActionName(carModelText(offer.exampleModel, t), companyOf(offer)), t)}>
                  {renting === offerKey(offer) ? t('Kiralanıyor...') : t('Kirala')}
                </button>
              </div>
              {licenceAsk === offerKey(offer) && (
                <div role="alert" className="mt-3 rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container" data-testid="car-licence-gate">
                  <p>{licenceNote?.blocked ? licenceNote.text : licenceGateText(licence, t)}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {licence?.status !== 'PENDING' && <Link href={licenceHref} className={OUTLINE_BUTTON}>{t('Ehliyet formuna git')}</Link>}
                    <button type="button" onClick={() => setLicenceAsk(null)} className="min-h-11 px-3 text-sm font-medium underline">{t('Vazgeç')}</button>
                  </div>
                </div>
              )}
              {cardError?.key === offerKey(offer) && (
                <p role="alert" className="mt-3 rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container" data-testid="car-card-error">
                  {cardError.text}
                  {cardError.licence && <> <Link href={licenceHref} className="font-medium underline">{t('Ehliyetime git')}</Link></>}
                </p>
              )}
            </div>
          ))}
          {searched && unavailable.length > 0 && (
            <CarUnavailableCards items={unavailable} title={t('Bu tarihlerde dolu olanlar')} onSearchDates={searchFreeDates} />
          )}
        </div>
      )}
    </div>
  );
}

/** y3-isitme-engelli-2: the address parameters that are the truth for this page (dates, places, party). */
const VEHICLES_URL_STATE = ['city', 'branch', 'returnBranch', 'pickup', 'pickupTime', 'return', 'returnTime', 'age'];

export default function VehiclesPage() {
  return <Suspense fallback={<LoadingText />}><UrlKeyed names={VEHICLES_URL_STATE}><VehiclesContent /></UrlKeyed></Suspense>;
}

function LoadingText() {
  const { t } = useT();
  return <p className="text-sm text-on-surface-variant">{t('Yükleniyor...')}</p>;
}
