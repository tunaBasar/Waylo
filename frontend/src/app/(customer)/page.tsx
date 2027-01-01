'use client';

import { EXACT_OFFSET, exactDatesProblem } from '@/lib/plan-dates';
import { DateField } from '@/components/calendar/DateField';

import { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { cn, formatCurrency } from '@/lib/utils';
import { PlaceTypeahead } from '@/components/PlaceTypeahead';
import { citySuggestions } from '@/lib/city-suggestions';
import { useHotelPlaces } from '@/lib/use-hotel-places';
import { fetchBusCityOptions, fetchCityOptions, flightPlaceFetcher, resolvePlace } from '@/lib/places';
import { withAliases } from '@/lib/place-aliases';
import type { PlaceOption } from '@/lib/places';
import { PLAN_MAX_ADULTS, PLAN_BUDGETS, PLAN_MIN_ADULTS, PLAN_WINDOWS, addDays, clampRooms, customRooms, planUrl, savePlan } from '@/lib/plan';
import { todayIso } from '@/lib/hotel-stay';
import { RecentHotels } from '@/components/RecentHotels';
import { upcomingTrips, type TripOrder } from '@/lib/upcoming-trips';
import { nextTrip } from '@/lib/next-trip';
import { NextTripCard } from '@/components/home/NextTripCard';
import { displayItemText } from '@/lib/order-text';
import { homeGreeting, pickFeatured, pickHero, type CityCard } from '@/lib/home';
import { FeaturedCity, PopularCities, usePopularCities } from '@/components/home/PopularCities';
import { HomeHero } from '@/components/home/HomeHero';
import { HomeTours } from '@/components/home/HomeTours';
import { busPrefill, flightPrefill, foldCity, hotelPrefill, istanbulToday, readTripContext, tripAgesOfHotel, validDates } from '@/lib/trip-context';
import { airportsOf, busCitiesOf, saveFlightTrip, saveTrip, useTripPrefill } from '@/lib/use-trip-context';
import { TripPrefillHint } from '@/components/TripPrefillHint';
import { areaOf } from '@/lib/hotel-area';
import { PackagesShelf } from '@/components/packages/PackagesShelf';
import { TripIdeasPanel } from '@/components/home/TripIdeasPanel';
import { PartyAgesField } from '@/components/plan/PartyAgesField';
import { CHILD_FARE_HINT, showChildFareHint } from '@/lib/flight-child-fare';
import { PLAN_ADULT_LABEL, planPartyLimits } from '@/lib/plan-party';
import { useT } from '@/lib/i18n-context';

type Tab = 'plan' | 'flights' | 'hotels' | 'bus' | 'vehicles';

const tabs: Array<{ key: Tab; label: string; icon: string }> = [
  { key: 'plan', label: 'Tatil', icon: 'beach_access' },
  { key: 'flights', label: 'Uçak', icon: 'flight' },
  { key: 'hotels', label: 'Otel', icon: 'hotel' },
  { key: 'bus', label: 'Otobüs', icon: 'directions_bus' },
  { key: 'vehicles', label: 'Araç', icon: 'directions_car' },
];

const ring = 'outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-container-lowest';
const field = 'w-full min-h-11 rounded-xl border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm text-on-surface outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40';
const label = 'mb-1 block text-xs font-medium text-on-surface-variant';
const chip = (on: boolean) => cn('min-h-11 rounded-full border px-4 text-sm font-medium transition-colors active:scale-[0.98]', ring,
  on ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:border-primary');
const primaryButton = cn('flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-5 text-sm font-semibold text-on-primary shadow-sm transition-colors hover:bg-primary/90 active:scale-[0.98] sm:w-auto', ring);
const stepper = cn('flex h-11 w-11 items-center justify-center rounded-xl border border-outline-variant bg-surface-container-lowest text-primary transition-colors hover:border-primary active:scale-95 disabled:opacity-40', ring);

export default function CustomerHome() {
  const { user } = useAuth();
  const { t, locale, lang } = useT();
  const hotelPlaces = citySuggestions([], useHotelPlaces());
  const busFetch = useMemo(() => withAliases(fetchBusCityOptions, lang), [lang]);
  const airFetch = useMemo(() => flightPlaceFetcher(t, lang), [t, lang]);
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('plan');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [city, setCity] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [citySel, setCitySel] = useState<PlaceOption | null>(null);
  const [fromSel, setFromSel] = useState<PlaceOption | null>(null);
  const [toSel, setToSel] = useState<PlaceOption | null>(null);
  const [date, setDate] = useState('');
  const [busFrom, setBusFrom] = useState('');
  const [busTo, setBusTo] = useState('');
  const [busFromSel, setBusFromSel] = useState<PlaceOption | null>(null);
  const [busToSel, setBusToSel] = useState<PlaceOption | null>(null);
  const [busDate, setBusDate] = useState('');
  const [pickup, setPickup] = useState('');
  const [dropoff, setDropoff] = useState('');
  const [location, setLocation] = useState('');
  const [orders, setOrders] = useState<TripOrder[]>([]);
  const trips = upcomingTrips(orders, new Date(), 3, locale);
  const now = new Date();
  // NEXT-TRIP-CONTRACT 3: signed-in customers with a next trip see it above the search
  const next = user && (!user.role || user.role === 'CUSTOMER') ? nextTrip(orders, now) : null;
  const [planCity, setPlanCity] = useState('');
  const [planCitySel, setPlanCitySel] = useState<PlaceOption | null>(null);
  const [planAdults, setPlanAdults] = useState(2);
  const [planChildAges, setPlanChildAges] = useState<number[]>([]);
  const [planInfantAges, setPlanInfantAges] = useState<number[]>([]);
  // PERSONA-FIXES 13.5: the Oda field follows the party until the customer changes it
  const [planRoomsPick, setPlanRoomsPick] = useState<number | null>(null);
  const planKids = planChildAges.length + planInfantAges.length;
  const planRooms = clampRooms(planRoomsPick ?? undefined, planAdults, planKids);
  const planLimits = planPartyLimits(planAdults);
  const [planError, setPlanError] = useState<string | null>(null);
  const [planOffset, setPlanOffset] = useState<number>(0);
  // topic 2: -1 = "Tarihler belli", then the two dates below are the stay
  const [planIn, setPlanIn] = useState('');
  const [planOut, setPlanOut] = useState('');
  const [planBudget, setPlanBudget] = useState<number | null>(null);

  const cities = usePopularCities();
  const featured = pickFeatured(cities ?? []);
  const hero = pickHero(cities ?? [], featured?.value ?? null);

  // Trip context (TRIP-CONTEXT-CONTRACT 3): every tab of the hero starts from the last search or stay.
  const trip = useTripPrefill(true, async ctx => {
    const today = istanbulToday();
    const [toList, fromList, busTo, busFromList] = await Promise.all([
      ctx.airport ? null : airportsOf(ctx.city),
      ctx.origin?.airport ? null : airportsOf(ctx.origin?.city),
      busCitiesOf(ctx.city),
      busCitiesOf(ctx.origin?.city),
    ]);
    const h = hotelPrefill(ctx, today, PLAN_MAX_ADULTS);
    const f = flightPrefill(ctx, today, toList, fromList);
    const b = busPrefill(ctx, today, busTo, busFromList);
    const d = validDates(ctx, today);
    if (!h.city && !f.to && !f.from && !f.date && !b.to && !b.from && !h.adults && !h.childrenAges) return null;
    return () => {
      if (h.city) { setCity(h.city); setCitySel({ key: h.city, label: h.city, value: h.city }); setPlanCity(h.city); setPlanCitySel({ key: h.city, label: h.city, value: h.city }); }
      if (h.adults) setPlanAdults(Math.max(PLAN_MIN_ADULTS, h.adults));
      // PERSONA-FIXES 9.1: "Son aramanız" restores the children and infants too, within the party field's limits.
      if (h.childrenAges) {
        const lim = planPartyLimits(Math.max(PLAN_MIN_ADULTS, h.adults ?? 2));
        const a = tripAgesOfHotel(h.childrenAges);
        setPlanChildAges(a.childAges.slice(0, lim.children)); setPlanInfantAges(a.infantAges.slice(0, lim.infants));
      }
      if (f.to) { setTo(f.to.title); setToSel({ key: f.to.code, label: f.to.title, value: f.to.code }); }
      if (f.from) { setFrom(f.from.title); setFromSel({ key: f.from.code, label: f.from.title, value: f.from.code }); }
      if (f.date) setDate(f.date);
      if (b.to) { setBusTo(b.to); setBusToSel(null); }
      if (b.from) { setBusFrom(b.from); setBusFromSel(null); }
      if (b.date) setBusDate(b.date);
      if (d.start) { setPickup(d.start); setDropoff(d.end ?? ''); }
    };
  });
  const touch = trip.touch;
  function clearTrip() {
    touch();
    setCity(''); setCitySel(null); setPlanCity(''); setPlanCitySel(null); setPlanAdults(2); setPlanRoomsPick(null); setPlanChildAges([]); setPlanInfantAges([]);
    setFrom(''); setFromSel(null); setTo(''); setToSel(null); setDate('');
    setBusFrom(''); setBusFromSel(null); setBusTo(''); setBusToSel(null); setBusDate('');
    setPickup(''); setDropoff(''); setLocation('');
  }
  /** Any edit of a hero field (outside the calendar popup) marks the hero touched. */
  const onEdit = (e: { target: EventTarget }) => { if (!(e.target as HTMLElement).closest('[role="dialog"]')) touch(); };
  const hint = trip.filled ? <TripPrefillHint onClear={clearTrip} className="sm:col-span-full" /> : null;

  function goPlan(cityValue: string, area?: string | null) {
    const exact = planOffset === EXACT_OFFSET;
    if (exact) {
      const problem = exactDatesProblem(planIn, planOut, todayIso(), t);
      if (problem) { setPlanError(problem); return; }
    }
    const start = exact ? planIn : addDays(todayIso(), planOffset);
    const rooms = customRooms(planRooms, planAdults, planKids);
    const ages = { ...(planChildAges.length ? { childAges: planChildAges } : {}), ...(planInfantAges.length ? { infantAges: planInfantAges } : {}) };
    savePlan({ city: cityValue, ...(area ? { area } : {}), adults: planAdults, ...(rooms ? { rooms } : {}), from: start, ...(planBudget ? { maxPrice: planBudget } : {}), ...ages });
    // FLIGHT-CHILDREN-CONTRACT 5: the party fills the flight forms too.
    saveTrip({ adults: planAdults, childAges: planChildAges, infantAges: planInfantAges }, 'HOTEL');
    const url = planUrl(cityValue, planAdults, start, planBudget, area, rooms);
    router.push(exact ? `${url}&to=${planOut}` : url);
  }

  async function startPlan(event: FormEvent) {
    event.preventDefault();
    const pick = await resolvePlace(planCity, planCitySel, fetchCityOptions);
    if (!pick) { setPlanError(t('Listeden bir şehir seçin.')); return; }
    setPlanError(null);
    // PERSONA-FIXES 12.1: "Kaş (Antalya)" plans Antalya with the Kaş hotels first
    goPlan(pick.value, areaOf(pick));
  }

  /** "Öne çıkan" and popular city cards: Tatil with that city, the current party, window and budget. */
  const pickCity = (c: CityCard) => goPlan(c.value);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    api.get<TripOrder[]>('/api/orders')
      .then(res => {
        if (!cancelled) setOrders(res.data);
      })
      .catch(() => { /* the hub still works without the trips block */ });
    return () => { cancelled = true; };
  }, [user]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (tab === 'hotels' && city.trim()) {
      const pick = await resolvePlace(city, citySel, fetchCityOptions);
      params.set('city', (pick?.value ?? city).trim());
      // PERSONA-FIXES 9.6: "Kaş (Antalya)" searches Antalya and lists the Kaş hotels first
      const area = areaOf(pick);
      if (area) params.set('area', area);
      // The hero has no date fields for hotels: the stay of the trip context goes along for the same city.
      const stay = hotelPrefill(readTripContext(), istanbulToday(), PLAN_MAX_ADULTS);
      if (stay.city && foldCity(stay.city) === foldCity(params.get('city')) && stay.checkIn && stay.checkOut) {
        params.set('checkIn', stay.checkIn); params.set('checkOut', stay.checkOut);
      }
      // PERSONA-FIXES 9.1: the party field of the tab goes along, children and infants as childrenAges.
      params.set('adults', String(planAdults));
      if (planRooms > 1) params.set('rooms', String(planRooms));
      for (const age of [...planChildAges, ...planInfantAges]) params.append('childrenAges', String(age));
      saveTrip({ adults: planAdults, childAges: planChildAges, infantAges: planInfantAges }, 'HOTEL');
    }
    if (tab === 'flights') {
      const [fromPick, toPick] = await Promise.all([resolvePlace(from, fromSel, airFetch), resolvePlace(to, toSel, airFetch)]);
      if (fromPick) params.set('from', fromPick.value);
      if (toPick) params.set('to', toPick.value);
      if (date) params.set('date', date);
      if (fromPick && toPick && date) {
        // No count field in the hero: the travellers of the trip context go along (flight limit 9).
        // FLIGHT-CHILDREN-CONTRACT 5: the children and infants of the trip go along too.
        const fp = flightPrefill(readTripContext(), istanbulToday(), null, null);
        const n = fp.adults;
        if (n) params.set('adults', String(n));
        if (fp.childAges) params.set('childAges', fp.childAges.join(','));
        if (fp.infantAges) params.set('infantAges', fp.infantAges.join(','));
        saveFlightTrip({ from: fromPick.value, fromLabel: fromPick.label, to: toPick.value, toLabel: toPick.label, date, returnDate: null, ...(n ? { adults: n, childAges: fp.childAges, infantAges: fp.infantAges } : {}) });
      }
    }
    if (tab === 'bus') {
      const [fromPick, toPick] = await Promise.all([resolvePlace(busFrom, busFromSel, busFetch), resolvePlace(busTo, busToSel, busFetch)]);
      // /bus reads ?from=&to= as city names (the terminal city of fetchBusCityOptions) and ?date= as yyyy-MM-dd,
      // and searches at once when all three are set; unresolved text is passed as typed so /bus can resolve it.
      const f = (fromPick?.value ?? busFrom).trim(), t = (toPick?.value ?? busTo).trim();
      if (f) params.set('from', f);
      if (t) params.set('to', t);
      if (/^\d{4}-\d{2}-\d{2}$/.test(busDate)) params.set('date', busDate);
    }
    if (tab === 'vehicles') {
      if (pickup) params.set('from', pickup);
      if (dropoff) params.set('to', dropoff);
      if (location.trim()) params.set('location', location.trim());
      if (pickup) saveTrip({ start: pickup, ...(dropoff ? { end: dropoff } : {}) }, 'CAR');
    }
    const query = params.toString();
    router.push(`/${tab}${query ? `?${query}` : ''}`);
  }

  function onTabKey(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const last = tabs.length - 1;
    const next = e.key === 'ArrowRight' ? (i === last ? 0 : i + 1) : e.key === 'ArrowLeft' ? (i === 0 ? last : i - 1)
      : e.key === 'Home' ? 0 : e.key === 'End' ? last : null;
    if (next === null) return;
    e.preventDefault();
    setTab(tabs[next].key);
    tabRefs.current[next]?.focus();
  }

  const searchButton = (
    <div className="flex items-end lg:col-span-1">
      <button className={primaryButton}>
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">search</span>
        {t('Ara')}
      </button>
    </div>
  );

  // One row: Yetişkin, Çocuk, Bebek, Oda (two by two on a phone); the age selects follow directly under it.
  // z4: the adults stepper of the trip ideas box changes the same party
  const changePlanAdults = (want: number) => {
    touch(); const n = Math.min(PLAN_MAX_ADULTS, Math.max(PLAN_MIN_ADULTS, planInfantAges.length, want)); const lim = planPartyLimits(n);
    setPlanAdults(n); setPlanChildAges(a => a.slice(0, lim.children)); setPlanInfantAges(a => a.slice(0, lim.infants));
  };
  const partyFields = (
    <div className="col-span-full space-y-3">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
      <div>
        <span className={label} id="planner-adults">{t(PLAN_ADULT_LABEL)}</span>
        <div className="flex items-center gap-1" role="group" aria-labelledby="planner-adults">
          <button type="button" aria-label={t('Yetişkin azalt')} disabled={planAdults <= Math.max(PLAN_MIN_ADULTS, planInfantAges.length)}
            onClick={() => { touch(); const n = Math.max(PLAN_MIN_ADULTS, planInfantAges.length, planAdults - 1); const lim = planPartyLimits(n); setPlanAdults(n); setPlanChildAges(a => a.slice(0, lim.children)); setPlanInfantAges(a => a.slice(0, lim.infants)); }} className={stepper}>
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">remove</span>
          </button>
          <span className="w-8 text-center text-sm font-semibold text-on-surface" aria-live="polite">{planAdults}</span>
          <button type="button" aria-label={t('Yetişkin artır')} disabled={planAdults >= PLAN_MAX_ADULTS}
            onClick={() => { touch(); const n = Math.min(PLAN_MAX_ADULTS, planAdults + 1); setPlanAdults(n); setPlanChildAges(a => a.slice(0, planPartyLimits(n).children)); }} className={stepper}>
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">add</span>
          </button>
        </div>
      </div>
      <PartyAgesField part="stepper" kind="child" ages={planChildAges} max={planLimits.children} onChange={a => { touch(); setPlanChildAges(a); }} />
      <PartyAgesField part="stepper" kind="infant" ages={planInfantAges} max={planLimits.infants} onChange={a => { touch(); setPlanInfantAges(a); }} />
      <div>
        <span className={label} id="planner-rooms">{t('Oda')}</span>
        <div className="flex items-center gap-1" role="group" aria-labelledby="planner-rooms">
          <button type="button" aria-label={t('Oda azalt')} disabled={planRooms <= 1}
            onClick={() => { touch(); setPlanRoomsPick(Math.max(1, planRooms - 1)); }} className={stepper}>
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">remove</span>
          </button>
          <span className="w-8 text-center text-sm font-semibold text-on-surface" aria-live="polite" data-testid="planner-rooms">{planRooms}</span>
          {/* 13.7: more rooms than adults is not allowed, so raising the rooms raises the adults */}
          <button type="button" aria-label={t('Oda artır')} disabled={planRooms >= PLAN_MAX_ADULTS}
            onClick={() => { touch(); const n = planRooms + 1; if (n > planAdults) { setPlanAdults(n); setPlanChildAges(a => a.slice(0, planPartyLimits(n).children)); } setPlanRoomsPick(n); }} className={stepper}>
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">add</span>
          </button>
        </div>
      </div>
      </div>
      <PartyAgesField part="ages" kind="child" ages={planChildAges} max={planLimits.children} onChange={a => { touch(); setPlanChildAges(a); }} />
      <PartyAgesField part="ages" kind="infant" ages={planInfantAges} max={planLimits.infants} onChange={a => { touch(); setPlanInfantAges(a); }} />
      {showChildFareHint(planChildAges.length, planInfantAges.length) && <p className="text-xs text-on-surface-variant" data-testid="child-fare-hint">{t(CHILD_FARE_HINT)}</p>}
    </div>
  );

  return (
    <div className="space-y-10">
      <HomeHero greeting={homeGreeting(user, t)} city={hero} />

      {next && <NextTripCard trip={next} now={now} className="relative z-10 -mt-20 lg:-mt-24" />}

      <section aria-label={t('Arama')} className={cn('relative z-10 rounded-photo border border-outline-variant bg-surface-container-lowest p-4 shadow-card sm:p-6', next ? '!mt-4' : '-mt-20 lg:-mt-24')}>
        <div role="tablist" aria-label={t('Ürün')} className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
          {tabs.map((tb, i) => (
            <button key={tb.key} ref={el => { tabRefs.current[i] = el; }} type="button" role="tab" id={`home-tab-${tb.key}`}
              aria-selected={tab === tb.key} aria-controls={`home-panel-${tb.key}`} tabIndex={tab === tb.key ? 0 : -1}
              onClick={() => setTab(tb.key)} onKeyDown={e => onTabKey(e, i)}
              className={cn('flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-medium transition-colors active:scale-[0.98]', ring,
                tab === tb.key ? 'bg-primary-container font-semibold text-on-primary-container' : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface')}>
              <span aria-hidden="true" className="material-symbols-outlined text-[20px]">{tb.icon}</span>
              {t(tb.label)}
            </button>
          ))}
        </div>

        {tab === 'plan' && (
          <>
          <form id="home-panel-plan" role="tabpanel" aria-labelledby="home-tab-plan" onSubmit={startPlan} onChangeCapture={onEdit} className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto]">
            <p className="text-sm text-on-surface-variant sm:col-span-2">{t('Boş odası olan oteller, sonra ulaşım ve araç: hepsi tek sepette.')}</p>
            {/* both columns: alone in the 1fr column the field ended one gap (16 px) before the card's right edge */}
            <div className="sm:col-span-2">
              <PlaceTypeahead label={t('Tatil şehri')} text={planCity} onTextChange={setPlanCity} onSelect={setPlanCitySel} fetchOptions={fetchCityOptions} suggestions={hotelPlaces}
                placeholder={t('Şehir yazın ve listeden seçin')} labelClassName={label} inputClassName={field} error={planError} />
            </div>
            {partyFields}
            <div className="sm:col-span-2">
              <span className={label} id="planner-when">{t('Ne zaman?')}</span>
              <div className="flex flex-wrap gap-2" role="group" aria-labelledby="planner-when">
                {PLAN_WINDOWS.map(w => (
                  <button key={w.offset} type="button" aria-pressed={planOffset === w.offset} onClick={() => setPlanOffset(w.offset)} className={chip(planOffset === w.offset)}>
                    {t(w.label)}
                  </button>
                ))}
                <button type="button" aria-pressed={planOffset === EXACT_OFFSET} onClick={() => setPlanOffset(EXACT_OFFSET)} className={chip(planOffset === EXACT_OFFSET)} data-testid="plan-exact-dates">
                  {t('Tarihler belli')}
                </button>
              </div>
              {planOffset === EXACT_OFFSET && (
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <DateField kind="travel" label={t('Giriş')} value={planIn} onChange={v => { setPlanIn(v); if (planOut && v && planOut <= v) setPlanOut(''); }} />
                  <DateField kind="travel" label={t('Çıkış')} value={planOut} onChange={setPlanOut} min={planIn || undefined} />
                </div>
              )}
            </div>
            <div className="sm:col-span-2">
              <span className={label} id="planner-budget">{t('Bütçe (bir gece, bütün odalar ve kişiler için)')}</span>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="planner-budget">
                {PLAN_BUDGETS.map(b => (
                  <button key={b.label} type="button" role="radio" aria-checked={planBudget === b.value} onClick={() => setPlanBudget(b.value)} className={chip(planBudget === b.value)}>
                    {t(b.label)}
                  </button>
                ))}
              </div>
            </div>
            {hint}
            <div className="flex items-end sm:col-span-2 sm:justify-end">
              <button className={primaryButton}>
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">travel_explore</span>
                {t('Otelleri göster')}
              </button>
            </div>
          </form>
          {/* D141: exact dates and a total budget, no matter where */}
          <TripIdeasPanel adults={planAdults} childAges={planChildAges} infantAges={planInfantAges} onAdultsChange={changePlanAdults} />
          </>
        )}

        {tab !== 'plan' && (
          <form id={`home-panel-${tab}`} role="tabpanel" aria-labelledby={`home-tab-${tab}`} onSubmit={submit} onChangeCapture={onEdit}
            className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {tab === 'hotels' && (
              <div className="sm:col-span-2 lg:col-span-3">
                <PlaceTypeahead label={t('Şehir')} text={city} onTextChange={setCity} onSelect={setCitySel} fetchOptions={fetchCityOptions} suggestions={hotelPlaces}
                  placeholder={t('Şehir girin')} labelClassName={label} inputClassName={field} />
              </div>
            )}
            {tab === 'hotels' && partyFields}
            {tab === 'flights' && (
              <>
                <PlaceTypeahead label={t('Kalkış')} text={from} onTextChange={setFrom} onSelect={setFromSel} fetchOptions={airFetch}
                  placeholder={t('Havalimanı veya şehir')} labelClassName={label} inputClassName={field} />
                <PlaceTypeahead label={t('Varış')} text={to} onTextChange={setTo} onSelect={setToSel} fetchOptions={airFetch}
                  placeholder={t('Havalimanı veya şehir')} labelClassName={label} inputClassName={field} />
                <DateField kind="travel" label={t('Tarih')} value={date} onChange={v => { touch(); setDate(v); }} />
              </>
            )}
            {tab === 'bus' && (
              <>
                <PlaceTypeahead label={t('Nereden')} text={busFrom} onTextChange={setBusFrom} onSelect={setBusFromSel} fetchOptions={busFetch}
                  placeholder={t('Şehir girin')} labelClassName={label} inputClassName={field} />
                <PlaceTypeahead label={t('Nereye')} text={busTo} onTextChange={setBusTo} onSelect={setBusToSel} fetchOptions={busFetch}
                  placeholder={t('Şehir girin')} labelClassName={label} inputClassName={field} />
                <DateField kind="travel" label={t('Tarih')} value={busDate} onChange={v => { touch(); setBusDate(v); }} />
              </>
            )}
            {tab === 'vehicles' && (
              <>
                <DateField kind="travel" label={t('Alış tarihi')} value={pickup} onChange={v => { touch(); setPickup(v); }} />
                <DateField kind="travel" label={t('Teslim tarihi')} value={dropoff} onChange={v => { touch(); setDropoff(v); }} min={pickup || undefined} />
                <label><span className={label}>{t('Lokasyon')}</span>
                  <input value={location} onChange={e => setLocation(e.target.value)} placeholder={t('İsteğe bağlı')} className={field} />
                </label>
              </>
            )}
            {hint}
            {searchButton}
          </form>
        )}
      </section>

      {featured && <FeaturedCity city={featured} onPick={pickCity} />}

      {cities && <PopularCities cards={cities} onPick={pickCity} />}
      <HomeTours />

      <PackagesShelf />

      {trips.length > 0 && (
        <section aria-labelledby="trips-title">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="trips-title" className="flex items-center gap-2 text-xl font-bold text-on-surface">
              <span aria-hidden="true" className="material-symbols-outlined text-xl text-primary">luggage</span>
              {t('Yaklaşan yolculuklarınız')}
            </h2>
            <Link href="/orders" className={cn('flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-primary hover:underline', ring)}>{t('Tüm siparişler')}</Link>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {trips.map(tr => (
              <Link key={tr.id} href="/orders" className={cn('block rounded-xl border border-outline-variant bg-surface-container-lowest p-4 transition-colors hover:border-primary active:bg-surface-container-low', ring)}>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="num-strong text-sm text-on-surface">{tr.dateText}</span>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${tr.status === 'CONFIRMED' ? 'bg-success-container text-on-success-container' : 'bg-warning-container text-on-warning-container'}`}>
                    <span className="material-symbols-outlined text-[14px]" aria-hidden="true">{tr.status === 'CONFIRMED' ? 'check_circle' : 'schedule'}</span>
                    {t(tr.statusLabel)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs text-on-surface-variant">{displayItemText(tr.summary, t)}</span>
                  <span className="num-strong shrink-0 text-sm text-on-surface">{formatCurrency(tr.totalAmount, tr.currency, locale)}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <RecentHotels />
    </div>
  );
}
