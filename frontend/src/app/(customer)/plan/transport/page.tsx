'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { todayIso } from '@/lib/hotel-stay';
import { PlaceTypeahead } from '@/components/PlaceTypeahead';
import { airportOption, fetchBusCityOptions, flightPlaceFetcher, resolvePlace, type PlaceOption } from '@/lib/places';
import { withAliases } from '@/lib/place-aliases';
import { FlightGroupCard } from '@/components/FlightGroupCard';
import { groupFlights, sameNumberOtherTime } from '@/lib/offer-groups';
import { CABIN_LABEL, flightErrorMessage, getFlightCalendar, searchFlightOffers, type FlightOffer, type PartyAges } from '@/lib/flight';
import { offerHref } from '@/lib/flight-round';
import { readTripContext } from '@/lib/trip-context';
import { agesOf, legTotalsText, planLegAges, type PlanAges } from '@/lib/plan-party';
import { FareStrip } from '@/components/FareStrip';
import { FARE_STRIP_DAYS, stripStart, type FareDay } from '@/lib/flight-fares';
import { airportByCode, airportDecision, fallbackPlace, terminalFallbackNote } from '@/lib/plan-area';
import { customerBusApi, formatClock, formatMoney, type TripOffer } from '@/lib/bus';
import {
  airportsForCity, arrivesAfterCheckIn, BUS_NEXT_DAY_TEXT, busCityFor, busLegInCart, busLegItems, cartLegs, flightLegItems, ddMM, flightInCart, flightLegAdults, FLIGHT_LEG_LIMIT_NOTE, legCartEntries, legEntryText, legQuery, legStatusText, offersInCart, planApi, RETURN_LATER, RETURN_PROMPT, savedOrigin, shiftDate, stayText,
  type PlanAirport, type PlanState, type PlanTransport,
} from '@/lib/plan';
import { PlanLegNotes } from '@/components/trip/PlanLegNotes';
import { useCartItems, usePlan } from '../usePlan';
import { NoBusAlternatives } from '@/components/NoBusAlternatives';
import { useT } from '@/lib/i18n-context';
import { ApproxForeign } from '@/components/i18n/ForeignPrice';
import { NO_BUS_CITY_TEXT, NO_BUS_TEXT } from '@/lib/no-bus';
import type { CartItem } from '@/lib/cart';
import { arrivalDayOffset, durationText, travelMinutes } from '@/lib/travel-time';
import { stepAfterTransport, originAirportChoice } from '@/lib/package-plan';
import { PackageBadge, PackagePlanBanner } from '@/components/packages/PackagePlanBanner';
import { serviceFeeApi } from '@/lib/pricing';
import { effectiveFee } from '@/lib/service-fee';
import { flightClock } from '@/lib/flight-time';

const OPTIONS: Array<{ key: PlanTransport; label: string; icon: string }> = [
  { key: 'FLIGHT', label: 'Uçak', icon: 'flight' },
  { key: 'BUS', label: 'Otobüs', icon: 'directions_bus' },
  { key: 'CAR', label: 'Araç kirala', icon: 'directions_car' },
  { key: 'SELF', label: 'Kendim gideceğim', icon: 'hiking' },
];
// the local time of the place as the offer writes it, never through the device zone
const time = (iso: string, locale?: string) => { void locale; return flightClock(iso); };

function DayShift({ date, today, onChange }: { date: string; today: string; onChange: (d: string) => void }) {
  const { t } = useT();
  const prev = shiftDate(date, -1, today);
  return (
    <span className="flex gap-2">
      <button type="button" disabled={!prev} onClick={() => prev && onChange(prev)}
        className="min-h-11 rounded-lg border border-outline-variant px-3 text-xs font-medium text-primary disabled:opacity-40">{t('Önceki gün')}</button>
      <button type="button" onClick={() => onChange(shiftDate(date, 1, today) ?? date)}
        className="min-h-11 rounded-lg border border-outline-variant px-3 text-xs font-medium text-primary">{t('Sonraki gün')}</button>
    </span>
  );
}

function LegStrip({ kind, from, to, date, today, adults, ages, onSelect }: { kind: 'flight' | 'bus'; from: string; to: string; date: string; today: string; adults: number; ages?: PartyAges; onSelect: (d: string) => void }) {
  const { t } = useT();
  const start = stripStart(date, today);
  const agesKey = `${(ages?.childAges ?? []).join(',')}|${(ages?.infantAges ?? []).join(',')}`;
  const key = `${kind}|${from}|${to}|${start}|${adults}|${agesKey}`;
  const [res, setRes] = useState<{ key: string; days: FareDay[] | null } | null>(null);
  // PERSONA-FIXES-CONTRACT 7.7: flight strip prices carry the service fee per passenger, like the list and the cart
  const [feePerPax, setFeePerPax] = useState(0);
  useEffect(() => {
    if (kind !== 'flight') return;
    let alive = true;
    serviceFeeApi.publicFlight().then(f => { if (alive) setFeePerPax(effectiveFee(f)); }).catch(() => { /* fare without the fee */ });
    return () => { alive = false; };
  }, [kind]);
  useEffect(() => {
    if (!start) return;
    let alive = true;
    const req = kind === 'flight'
      ? getFlightCalendar({ from, to, start, days: FARE_STRIP_DAYS, adults, ...ages })
      : customerBusApi.calendar(from, to, start, FARE_STRIP_DAYS);
    req
      .then(r => { if (alive) setRes({ key, days: r.data }); })
      .catch(() => { if (alive) setRes({ key, days: null }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ages` is covered by `key`
  }, [kind, from, to, start, key, adults]);
  if (!start) return null;
  const cur = res && res.key === key ? res : null;
  if (cur && !cur.days) return null;
  return <FareStrip days={cur ? cur.days : null} selected={date} onSelect={onSelect} emptyText={kind === 'bus' ? t('Sefer yok') : undefined} feePerPax={kind === 'flight' ? feePerPax : 0} />;
}

function FlightLeg({ title, from, to, initialDate, today, adults, cart, planAges, plan }: { title: string; from: string; to: string; initialDate: string; today: string; adults: number; cart: CartItem[]; planAges: PlanAges; plan: PlanState }) {
  const { t: tx, locale } = useT();
  const [date, setDate] = useState(initialDate);
  const [res, setRes] = useState<{ key: string; offers: FlightOffer[]; error: string | null } | null>(null);
  // PERSONA-FIXES-CONTRACT 7.7: the planner's flight cards show the price with the fee, like the flights page
  const [cardFee, setCardFee] = useState(0);
  useEffect(() => {
    let alive = true;
    serviceFeeApi.publicFlight().then(f => { if (alive) setCardFee(effectiveFee(f)); }).catch(() => { /* fare without the fee */ });
    return () => { alive = false; };
  }, []);
  // FLIGHT-CHILDREN-CONTRACT 5: the trip's children and infants fly along with the plan's adults (read after mount,
  // the trip context lives in sessionStorage); null until read so the leg searches once.
  const [ages, setAges] = useState<PartyAges | null>(null);
  const planKey = `${(planAges.childAges ?? []).join(',')}|${(planAges.infantAges ?? []).join(',')}`;
  useEffect(() => {
    let alive = true;
    // The plan's own children and infants first, else the trip context's (FLIGHT-CHILDREN-CONTRACT 5).
    void Promise.resolve().then(() => { if (alive) setAges(planLegAges(planAges, readTripContext(), adults)); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `planAges` is covered by `planKey`
  }, [adults, planKey]);
  const agesKey = ages ? `${(ages.childAges ?? []).join(',')}|${(ages.infantAges ?? []).join(',')}` : 'wait';
  const key = `${from}|${to}|${date}|${adults}|${agesKey}`;
  useEffect(() => {
    if (!ages) return;
    let alive = true;
    searchFlightOffers({ from, to, date, adults, ...ages })
      .then(r => { if (alive) setRes({ key, offers: r.data ?? [], error: null }); })
      .catch((err: unknown) => { if (alive) setRes({ key, offers: [], error: flightErrorMessage(err, tx('Uçuş araması yapılamadı.'), tx) }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ages` is covered by `key`
  }, [from, to, date, adults, key]);
  const cur = res && res.key === key ? res : null;
  const inCart = cur ? offersInCart(cart, cur.offers) : [];
  const entries = cur ? legCartEntries(cart, cur.offers) : [];
  return (
    <section className="min-w-0 space-y-2 rounded-xl bg-surface-container-lowest p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-on-surface">{title} · {ddMM(date, locale)} <span className="num text-xs text-on-surface-variant">{from} - {to}</span></h4>
        <DayShift date={date} today={today} onChange={setDate} />
      </div>
      {ages && <LegStrip kind="flight" from={from} to={to} date={date} today={today} adults={adults} ages={ages} onSelect={setDate} />}
      {entries.length > 0 && <p className="text-xs font-semibold text-primary">{tx('Sepette:')} {entries.map(e => legEntryText(e, time(e.departureTime, locale), e.cabin ? tx(CABIN_LABEL[e.cabin]) : undefined, tx)).join(', ')}</p>}
      {cur && flightLegItems(cart, cur.offers).map(i => <PlanLegNotes key={i.id} item={i} plan={plan} />)}
      {!cur && <p className="text-sm text-on-surface-variant">{tx('Uçuşlar aranıyor...')}</p>}
      {cur?.error && <p className="text-sm text-error">{cur.error}</p>}
      {cur && !cur.error && cur.offers.length === 0 && <p className="text-sm text-on-surface-variant">{tx('Bu tarihte uygun uçuş bulunamadı')}</p>}
      {cur && groupFlights(cur.offers).map(g => {
        const mixed = !!ages && (ages.childAges?.length ?? 0) + (ages.infantAges?.length ?? 0) > 0;
        const legTotal = mixed && g.offers.length === 1 ? legTotalsText(g.offers[0], { adults, ...ages }, tx, locale, cardFee) : null;
        return (
          <div key={g.key}>
            <FlightGroupCard group={g} sameNumber={sameNumberOtherTime(groupFlights(cur.offers)).has(g.key)} feePerPax={cardFee} inCart={o => flightInCart(cart, o.offerId) || inCart.includes(o)}
              selectHref={o => offerHref(o.offerId, adults, undefined, ages ?? undefined)} />
            {legTotal && <p className="num mt-1 px-1 text-right text-xs text-on-surface-variant" data-testid="plan-leg-total">{legTotal}</p>}
          </div>
        );
      })}
    </section>
  );
}

function BusLeg({ title, from, to, initialDate, today, plan, ret, cart, onFlights, onCars }: { title: string; from: string; to: string; initialDate: string; today: string; plan: PlanState; ret?: boolean; cart: CartItem[]; onFlights: () => void; onCars: () => void }) {
  const adults = plan.adults;
  const { t: tx, lang, locale } = useT();
  const [date, setDate] = useState(initialDate);
  const [res, setRes] = useState<{ key: string; trips: TripOffer[]; error: string | null } | null>(null);
  const key = `${from}|${to}|${date}`;
  useEffect(() => {
    let alive = true;
    customerBusApi.search(from, to, date)
      .then(r => { if (alive) setRes({ key, trips: r.data ?? [], error: null }); })
      .catch((err: unknown) => { if (alive) setRes({ key, trips: [], error: err instanceof Error ? err.message : tx('Sefer araması yapılamadı.') }); });
    return () => { alive = false; };
  }, [from, to, date, key, tx]);
  const cur = res && res.key === key ? res : null;
  return (
    <section className="min-w-0 space-y-2 rounded-xl bg-surface-container-lowest p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-on-surface">{title} · {ddMM(date, locale)} <span className="text-xs text-on-surface-variant">{from} - {to}</span></h4>
        <DayShift date={date} today={today} onChange={setDate} />
      </div>
      <LegStrip kind="bus" from={from} to={to} date={date} today={today} adults={adults} onSelect={setDate} />
      {cur && busLegInCart(cart, from, to, cur.trips.map(t => t.tripId)) && <p className="text-xs font-semibold text-primary">{tx('Sepette')}</p>}
      {cur && busLegItems(cart, from, to, cur.trips.map(t => t.tripId)).map(i => <PlanLegNotes key={i.id} item={i} plan={plan} />)}
      {!cur && <p className="text-sm text-on-surface-variant">{tx('Seferler aranıyor...')}</p>}
      {cur?.error && <p className="text-sm text-error">{tx(cur.error)}</p>}
      {cur && !cur.error && cur.trips.length === 0 && <NoBusAlternatives text={tx(NO_BUS_TEXT)} flights={{ onClick: onFlights }} cars={{ href: '/plan/car', onClick: onCars }} />}
      {cur?.trips.map(t => (
        <div key={`${t.tripId}-${t.fromSeq}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-container p-3">
          <div>
            <p className="num text-sm text-on-surface">{formatClock(t.departureAt)} - {formatClock(t.arrivalAt)}{arrivalDayOffset(t.departureAt, t.arrivalAt) > 0 && <sup title={tx('ertesi gün')} aria-label={tx('ertesi gün')} className="ml-0.5 text-xs font-semibold text-on-surface-variant">+{arrivalDayOffset(t.departureAt, t.arrivalAt)}</sup>} · {durationText(travelMinutes(t.departureAt, t.arrivalAt), tx)} · {t.companyName ?? t.code}</p>
            <p className="text-xs text-on-surface-variant">{tx('{count} boş koltuk', { count: t.availableSeats })}</p>
            {!ret && arrivesAfterCheckIn(plan.checkIn, t.departureAt, t.arrivalAt) && <p className="text-xs font-semibold text-error" data-testid="plan-bus-next-day">{tx(BUS_NEXT_DAY_TEXT)}</p>}
          </div>
          <span className="num-strong text-sm text-primary">{formatMoney(t.price, t.currency, lang)} <ApproxForeign amount={t.currency === 'TRY' ? t.price : null} /></span>
        </div>
      ))}
      <Link href={`/bus?${legQuery(from, to, date, adults, { children: plan.childAges?.length, infants: plan.infantAges?.length, ret })}`} className="inline-flex min-h-11 items-center rounded-lg bg-tertiary px-4 text-sm font-medium text-on-tertiary">
        {tx('Koltuk seçimi (otobüs araması)')}
      </Link>
    </section>
  );
}

export default function PlanTransportPage() {
  const { t: tx, locale, lang } = useT();
  const busFetch = useMemo(() => withAliases(fetchBusCityOptions, lang), [lang]);
  const airFetch = useMemo(() => flightPlaceFetcher(tx, lang), [tx, lang]);
  const { plan, loaded, setPlan } = usePlan();
  const cart = useCartItems();
  const [today] = useState(todayIso);
  const city = plan?.hotel?.city ?? '';

  const [originText, setOriginText] = useState('');
  const [originSel, setOriginSel] = useState<PlaceOption | null>(null);
  const [originError, setOriginError] = useState<string | null>(null);
  const [airports, setAirports] = useState<{ city: string; list: PlanAirport[]; note?: string } | null>(null);
  const [destSel, setDestSel] = useState<string | null>(null);
  const [destText, setDestText] = useState('');
  const [destTyped, setDestTyped] = useState<PlaceOption | null>(null);
  const [busCity, setBusCity] = useState<{ city: string; value: string | null; province?: string } | null>(null);

  const mode = plan?.transport;
  // The origin lives in the plan: coming back from an added outbound trip the field is filled and the legs search at once.
  const saved = savedOrigin(plan, mode);
  const origin = saved?.value ?? null;
  const savedText = saved?.text ?? '';
  const preset = plan?.curatedPackage ?? null;
  const presetOrigin = preset && preset.transportMode === mode ? preset.originCity ?? '' : '';
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (savedText || presetOrigin) setOriginText(t => t || savedText || presetOrigin);
  }, [savedText, presetOrigin]);
  // D118: a package FLIGHT origin city becomes its airport: exactly one is preselected, several are quick choices.
  const [originAirports, setOriginAirports] = useState<{ city: string; choices: PlanAirport[] } | null>(null);
  useEffect(() => {
    if (mode !== 'FLIGHT' || !presetOrigin || saved) return;
    let alive = true;
    planApi.airports(presetOrigin)
      .then(r => {
        if (!alive) return;
        const pick = originAirportChoice(airportsForCity(r.data ?? [], presetOrigin));
        if (pick.preselect) { const opt = airportOption(pick.preselect); setOriginSel(opt); setOriginText(opt.label); }
        setOriginAirports({ city: presetOrigin, choices: pick.choices });
      })
      .catch(() => { /* the typed city stays */ });
    return () => { alive = false; };
  }, [mode, presetOrigin, saved]);
  useEffect(() => {
    if (!city || mode !== 'FLIGHT') return;
    let alive = true;
    const run = async () => {
      const r = await planApi.airports(city);
      const list = airportsForCity(r.data ?? [], city);
      if (list.length > 0) return { list };
      try {
        const area = (await planApi.area(city)).data;
        const nearest: PlanAirport[] = [];
        for (const code of area?.airports ?? []) {
          try {
            const hit = airportByCode((await planApi.airports(code)).data ?? [], code);
            if (hit) nearest.push(hit);
          } catch { /* silent: skip this code */ }
        }
        const province = fallbackPlace(city, area?.province);
        const provinceList = nearest.length === 0 && province ? airportsForCity((await planApi.airports(province)).data ?? [], province) : [];
        const d = airportDecision(city, list, nearest, province, provinceList, tx);
        return { list: d.list, note: d.note ?? undefined };
      } catch { /* silent */ }
      return { list };
    };
    run()
      .then(x => { if (alive) setAirports({ city, ...x }); })
      .catch(() => { if (alive) setAirports({ city, list: [] }); });
    return () => { alive = false; };
  }, [city, mode, tx]);
  useEffect(() => {
    if (!city || mode !== 'BUS') return;
    let alive = true;
    const run = async () => {
      const r = await planApi.terminals(city);
      const value = busCityFor(r.data ?? [], city);
      if (value) return { value };
      try {
        const province = fallbackPlace(city, (await planApi.area(city)).data?.province);
        if (province) {
          const pv = busCityFor((await planApi.terminals(province)).data ?? [], province);
          if (pv) return { value: pv, province };
        }
      } catch { /* silent */ }
      return { value };
    };
    run()
      .then(x => { if (alive) setBusCity({ city, ...x }); })
      .catch(() => { if (alive) setBusCity({ city, value: null }); });
    return () => { alive = false; };
  }, [city, mode]);

  if (!loaded) return null;
  if (!plan?.hotel || !plan.checkIn || !plan.checkOut) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-on-surface-variant">{tx('Önce bir otel ve tarih seçin.')}</p>
        <Link href="/" className="mt-3 inline-block text-sm font-medium text-primary hover:underline">{tx('Tatil planına başla')}</Link>
      </div>
    );
  }
  const { checkIn, checkOut, hotel } = plan;

  function choose(t: PlanTransport) {
    if (!plan) return;
    setPlan({ ...plan, transport: t, origin: t === mode ? plan.origin : undefined });
    if (t !== mode) { setOriginText(''); setOriginSel(null); setOriginError(null); }
  }

  async function confirmOrigin() {
    const fetcher = mode === 'FLIGHT' ? airFetch : busFetch;
    const pick = await resolvePlace(originText, originSel, fetcher);
    if (!pick) { setOriginError(tx('Listeden bir yer seçin.')); return; }
    setOriginError(null);
    if (plan && (mode === 'FLIGHT' || mode === 'BUS')) {
      setPlan({ ...plan, origin: { mode, value: pick.value, text: pick.label, ...(mode === 'FLIGHT' && dest ? { dest } : {}) } });
    }
  }

  const cityAirports = airports && airports.city === city ? airports.list : null;
  const dest = cityAirports?.length === 1 ? cityAirports[0].iataCode : (destSel ?? destTyped?.value ?? saved?.dest ?? null);
  const busDest = busCity && busCity.city === city ? busCity : null;
  const legs = cartLegs(cart, plan);
  const legLine = legStatusText(legs, tx);
  const returnNext = (mode === 'FLIGHT' || mode === 'BUS') && legs.outbound && !legs.ret;

  return (
    <div className="space-y-space-md">
      <PackagePlanBanner preset={preset} />
      <Link href={`/plan/hotel/${encodeURIComponent(hotel.id)}`} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span> {tx('Otele dön')}
      </Link>
      <div className="rounded-xl bg-surface-container-low p-4 shadow-sm">
        <p className="text-sm font-semibold text-on-surface">{hotel.name} · {hotel.city}</p>
        <p className="num text-xs text-on-surface-variant">{stayText(checkIn, checkOut, tx)}</p>
      </div>
      <h2 className="text-xl font-semibold tracking-tight text-on-surface">{tx('Ne ile yolculuk yapmak istersiniz?')}</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4" role="group" aria-label={tx('Ulaşım seçimi')}>
        {OPTIONS.map(o => (
          <button key={o.key} type="button" aria-pressed={mode === o.key} onClick={() => choose(o.key)}
            className={`flex min-h-20 flex-col items-center justify-center gap-1 rounded-xl p-3 text-sm font-medium shadow-sm ${mode === o.key ? 'bg-primary text-on-primary' : 'bg-surface-container-lowest text-on-surface'}`}>
            <span className="material-symbols-outlined text-[28px]" aria-hidden="true">{o.icon}</span>
            {tx(o.label)}
            {preset?.transportMode === o.key && <PackageBadge />}
          </button>
        ))}
      </div>

      {legLine && (
        <div className="rounded-xl border border-outline-variant bg-surface-container-low p-4" data-testid="plan-leg-status" role="status">
          <p className="flex items-center gap-2 text-sm font-semibold text-on-surface">
            <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">check_circle</span>
            {legLine}
          </p>
          {returnNext && (
            <>
              <p className="mt-2 text-base font-semibold text-on-surface">{tx(RETURN_PROMPT)}</p>
              <p className="text-sm text-on-surface-variant">
                {tx('{city} şehrinden {date} tarihli dönüş seferlerini aşağıda bulabilirsiniz.', { city: hotel.city, date: ddMM(checkOut, locale) })}
              </p>
              <Link href={stepAfterTransport(preset)} data-testid="plan-return-later"
                className="mt-1 inline-flex min-h-11 items-center text-sm text-on-surface-variant underline underline-offset-4 hover:text-on-surface active:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                {tx(RETURN_LATER)}
              </Link>
            </>
          )}
        </div>
      )}
      {(mode === 'FLIGHT' || mode === 'BUS') && (
        <div className="grid gap-3 rounded-xl bg-surface-container-lowest p-4 shadow-sm md:grid-cols-[1fr_auto]">
          <PlaceTypeahead key={mode} label={tx('Nereden?')} text={originText} onTextChange={setOriginText} onSelect={setOriginSel}
            fetchOptions={mode === 'FLIGHT' ? airFetch : busFetch}
            placeholder={mode === 'FLIGHT' ? tx('Havalimanı veya şehir') : tx('Şehir')} error={originError} />
          <div className="flex items-end">
            <button type="button" onClick={() => void confirmOrigin()} className="min-h-11 w-full rounded-lg bg-primary px-4 text-sm font-medium text-on-primary">{tx('Seferleri göster')}</button>
          </div>
          {mode === 'FLIGHT' && !origin && originAirports && originAirports.city === presetOrigin && originAirports.choices.length > 1 && (
            <div className="md:col-span-2" data-testid="plan-origin-choices">
              <span className="mb-1 block text-xs font-medium text-on-surface-variant">{tx('Paketin kalkış havalimanını seçin')}</span>
              <div className="flex flex-wrap gap-2">
                {originAirports.choices.map(a => {
                  const opt = airportOption(a);
                  const on = originSel?.value === opt.value;
                  return (
                    <button key={a.iataCode} type="button" aria-pressed={on} onClick={() => { setOriginSel(opt); setOriginText(opt.label); setOriginError(null); }}
                      className={`min-h-11 rounded-full px-4 text-sm ${on ? 'bg-primary text-on-primary' : 'bg-surface-container text-on-surface'}`}>
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {mode === 'FLIGHT' && airports && airports.city === city && airports.note && cityAirports && cityAirports.length > 0 && (
            <p className="text-xs text-on-surface-variant md:col-span-2">{airports.note}</p>
          )}
          {mode === 'BUS' && busDest?.value && busDest.province && (
            <p className="text-xs text-on-surface-variant md:col-span-2">{terminalFallbackNote(city, busDest.province, tx)}</p>
          )}
          {mode === 'FLIGHT' && cityAirports && cityAirports.length > 1 && (
            <div className="md:col-span-2">
              <span className="mb-1 block text-xs font-medium text-on-surface-variant">{tx('Nereye?')}</span>
              <div className="flex flex-wrap gap-2">
                {cityAirports.map(a => (
                  <button key={a.iataCode} type="button" aria-pressed={destSel === a.iataCode} onClick={() => setDestSel(a.iataCode)}
                    className={`min-h-11 rounded-full px-4 text-sm ${destSel === a.iataCode ? 'bg-primary text-on-primary' : 'bg-surface-container text-on-surface'}`}>
                    {airportOption(a).label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {mode === 'FLIGHT' && cityAirports?.length === 1 && (
            <p className="text-xs text-on-surface-variant md:col-span-2">{tx('Nereye: {place}', { place: airportOption(cityAirports[0]).label })}</p>
          )}
          {mode === 'FLIGHT' && cityAirports?.length === 0 && (
            <div className="md:col-span-2">
              <PlaceTypeahead label={tx('Nereye?')} text={destText} onTextChange={setDestText} onSelect={setDestTyped} fetchOptions={airFetch} placeholder={tx('Havalimanı veya şehir')} />
            </div>
          )}
          {mode === 'BUS' && busDest && !busDest.value && (
            <NoBusAlternatives text={tx(NO_BUS_CITY_TEXT)} flights={{ onClick: () => choose('FLIGHT') }} cars={{ href: '/plan/car', onClick: () => choose('CAR') }} />
          )}
        </div>
      )}

      {mode === 'FLIGHT' && origin && dest && origin !== dest && (
        <div className="grid grid-cols-1 gap-space-sm lg:grid-cols-2">
          <FlightLeg key={`go-${origin}-${dest}`} title={tx('Gidiş')} from={origin} to={dest} initialDate={checkIn} today={today} adults={flightLegAdults(plan.adults)} cart={cart} planAges={agesOf(plan)} plan={plan} />
          <FlightLeg key={`back-${origin}-${dest}`} title={tx('Dönüş')} from={dest} to={origin} initialDate={checkOut} today={today} adults={flightLegAdults(plan.adults)} cart={cart} planAges={agesOf(plan)} plan={plan} />
        </div>
      )}
      {mode === 'FLIGHT' && plan.adults > 9 && <p className="text-xs text-on-surface-variant">{tx(FLIGHT_LEG_LIMIT_NOTE)}</p>}
      {mode === 'BUS' && origin && busDest?.value && (
        <div className="grid grid-cols-1 gap-space-sm lg:grid-cols-2">
          <BusLeg key={`go-${origin}`} title={tx('Gidiş')} from={origin} to={busDest.value} initialDate={checkIn} today={today} plan={plan} cart={cart} onFlights={() => choose('FLIGHT')} onCars={() => choose('CAR')} />
          <BusLeg key={`back-${origin}`} title={tx('Dönüş')} from={busDest.value} to={origin} initialDate={checkOut} today={today} plan={plan} ret cart={cart} onFlights={() => choose('FLIGHT')} onCars={() => choose('CAR')} />
        </div>
      )}

      {mode && (
        <div className="flex flex-wrap justify-end gap-2">
          <Link href="/cart" className="flex min-h-11 items-center rounded-lg border border-outline-variant px-4 text-sm font-medium text-primary">{tx('Sepete git')}</Link>
          <Link href={stepAfterTransport(preset)} className="flex min-h-11 items-center rounded-lg bg-primary px-5 text-sm font-medium text-on-primary">{tx('Devam')}</Link>
        </div>
      )}
    </div>
  );
}
