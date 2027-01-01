'use client';

import { UNDER_18_DRIVER_TEXT } from '@/lib/car-party';
import { DateField } from '@/components/calendar/DateField';

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { connectionErrorText } from '@/lib/api';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import { AddToCartButton } from '@/components/AddToCartButton';
import { CarUnavailableCards } from '@/components/CarUnavailableCards';
import {
  getCarOffers, getCarUnavailable, getCityCarOffers, errorToMessage, pickupLeadError, generateTimeSlots, toLocalDateTime, formatLocalDateTime,
  CATEGORY_LABEL, TRANSMISSION_LABEL, FUEL_LABEL, type CarOffer, type CarUnavailable, type CityCarOffer,
} from '@/lib/car';
import { CarFilterBar } from '@/components/CarFilterBar';
import { CarLicenceOrderNote } from '@/components/CarLicenceOrderNote';
import { applyCarFilters, cityEmptyText, companyBranchLine, decodeCarFilters, type CarFilters } from '@/lib/car-filters';
import { carSplitText } from '@/lib/car-group';
import { branchesForCity, carInCart, carTimes, planApi, stayText, type PlanBranch } from '@/lib/plan';
import { fitCarTimes, fixButtonText, hoursLine, hoursWindow, timeFix, type HoursWindow } from '@/lib/car-form';
import { carModelText } from '@/lib/cart-display';
import { useCartItems, usePlan } from '../usePlan';
import { PackageBadge, PackagePlanBanner } from '@/components/packages/PackagePlanBanner';
import { useT } from '@/lib/i18n-context';
import { ApproxForeign } from '@/components/i18n/ForeignPrice';
import { CarPriceLines } from '@/components/CarPriceLines';
import { hasSeasonLines } from '@/lib/car-price-lines';

const TIME_SLOTS = generateTimeSlots();
const money = (v: number, c: string, locale = 'tr-TR') => new Intl.NumberFormat(locale, { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol' }).format(v);
const field = 'w-full rounded-lg bg-surface-container px-3 py-2 text-sm text-on-surface min-h-11';
const lbl = 'mb-1 block text-xs font-medium text-on-surface-variant';
/** Branch select value of the city mode (SEARCH-DISCOVERY-CONTRACT.md section 26.1); never sent as a branch id. */
const ALL_BRANCHES = 'all';
/** Defaults of the section 26 bar; the planner keeps them in the screen state, a new search resets them. */
const DEFAULT_FILTERS = decodeCarFilters(new URLSearchParams());

interface Times { pickupDate: string; pickupTime: string; returnDate: string; returnTime: string }

/** Opens directly on the car search: every branch of the destination (city mode), stay dates prefilled, searched once on load. */
export default function PlanCarPage() {
  // `t` is the times of the form here; the error texts stay Turkish in the state and are translated where they show
  const { t: tr, locale } = useT();
  const { plan, loaded } = usePlan();
  const cart = useCartItems();
  const [branches, setBranches] = useState<{ city: string; list: PlanBranch[]; error: string | null } | null>(null);
  const [branchId, setBranchId] = useState('');
  const [times, setTimes] = useState<Times | null>(null);
  const [driverAge, setDriverAge] = useState('25');
  const [offers, setOffers] = useState<(CarOffer | CityCarOffer)[] | null>(null);
  /** true when the shown offers come from the city search */
  const [cityResult, setCityResult] = useState(false);
  const [filters, setFilters] = useState<CarFilters>(DEFAULT_FILTERS);
  const [unavailable, setUnavailable] = useState<CarUnavailable[]>([]);
  const [searched, setSearched] = useState<Times | null>(null);
  const [loading, setLoading] = useState(false);
  const { error, attempt, setError } = useFormError();
  const autoSearched = useRef(false);
  const city = plan?.hotel?.city ?? '';

  useEffect(() => {
    if (!city) return;
    let alive = true;
    planApi.branches(city)
      .then(r => { if (alive) setBranches({ city, list: branchesForCity(r.data ?? [], city), error: null }); })
      .catch((err: unknown) => { if (alive) setBranches({ city, list: [], error: connectionErrorText(err) ?? 'Şubeler yüklenemedi.' }); });
    return () => { alive = false; };
  }, [city]);

  const list = branches && branches.city === city ? branches : null;
  const checkIn = plan?.checkIn;
  const checkOut = plan?.checkOut;
  const preset = plan?.curatedPackage ?? null;
  /** D118: the package branch, when it is one of the destination branches. */
  const presetBranch = preset?.carBranchId && list?.list.some(b => b.id === preset.carBranchId) ? preset.carBranchId : '';
  // "Tüm şubeler" is the default; a chosen branch gives the branch search with the unavailable cards.
  const branch = branchId || presetBranch || ALL_BRANCHES;
  /** Opening window of the chosen branch, or the widest one of the city; null while unknown. */
  const win: HoursWindow | null = useMemo(() => {
    const all = list?.list ?? [];
    return hoursWindow(branch === ALL_BRANCHES ? all : all.filter(b => b.id === branch));
  }, [list, branch]);
  // Untouched times follow the branch hours; once the user edits a time, `times` wins.
  const t: Times | null = checkIn && checkOut ? (times ?? fitCarTimes(carTimes(checkIn, checkOut), win, win)) : null;
  const shown = useMemo(() => {
    const base = offers && cityResult ? applyCarFilters(offers as CityCarOffer[], filters) : offers ?? [];
    const cat = preset?.carCategory;
    return cat ? [...base.filter(o => o.category === cat), ...base.filter(o => o.category !== cat)] : base;
  }, [offers, cityResult, filters, preset?.carCategory]);

  const runSearch = useCallback(async (branchToUse: string, tt: Times, ageText: string) => {
    setError('');
    if (!branchToUse) { setError('Bir şube seçin.'); return; }
    const pickupAt = toLocalDateTime(tt.pickupDate, tt.pickupTime);
    const returnAt = toLocalDateTime(tt.returnDate, tt.returnTime);
    if (new Date(returnAt) <= new Date(pickupAt)) { setError('Teslim zamanı alış zamanından sonra olmalı.'); return; }
    const lead = pickupLeadError(pickupAt, Date.now());
    if (lead) { setError(lead); return; }
    const age = Number(ageText);
    if (!Number.isInteger(age) || age < 18) { setError(UNDER_18_DRIVER_TEXT); return; }
    setLoading(true);
    setFilters(DEFAULT_FILTERS);
    try {
      if (branchToUse === ALL_BRANCHES) {
        const r = await getCityCarOffers({ city, pickupAt, returnAt, driverAge: age });
        setOffers(r.data ?? []);
        setUnavailable([]);
        setCityResult(true);
        setSearched(tt);
        return;
      }
      const query = { pickupBranchId: branchToUse, returnBranchId: branchToUse, pickupAt, returnAt, driverAge: age };
      const [r, notOffered] = await Promise.all([getCarOffers(query), getCarUnavailable(query)]);
      setOffers(r.data ?? []);
      setUnavailable(notOffered);
      setCityResult(false);
      setSearched(tt);
    } catch (err) {
      setOffers(null);
      setError(errorToMessage(err, err instanceof Error ? err.message : 'Teklifler yüklenemedi.'));
    } finally {
      setLoading(false);
    }
  }, [city, setError]);

  // Search the whole city once as soon as the destination's branches are known.
  const hasBranches = (list?.list.length ?? 0) > 0;
  useEffect(() => {
    if (autoSearched.current || !hasBranches || !checkIn || !checkOut) return;
    autoSearched.current = true;
    const start = times ?? fitCarTimes(carTimes(checkIn, checkOut), win, win);
    void Promise.resolve().then(() => runSearch(presetBranch || ALL_BRANCHES, start, '25'));
  }, [hasBranches, checkIn, checkOut, runSearch, times, win, presetBranch]);

  if (!loaded) return null;
  if (!plan?.hotel || !checkIn || !checkOut || !t) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-on-surface-variant">{tr('Önce bir otel ve tarih seçin.')}</p>
        <Link href="/" className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">{tr('Tatil planına başla')}</Link>
      </div>
    );
  }
  const { hotel } = plan;
  const setT = (patch: Partial<Times>) => setTimes({ ...t, ...patch });

  const pickupFix = timeFix(t.pickupTime, win);
  const returnFix = timeFix(t.returnTime, win);
  const showHours = !loading && !!win && (pickupFix !== null || returnFix !== null) && (!!error || (!!searched && offers?.length === 0));
  const applyFix = () => {
    const next: Times = { ...t, pickupTime: pickupFix ?? t.pickupTime, returnTime: returnFix ?? t.returnTime };
    setTimes(next);
    void runSearch(branch, next, driverAge);
  };

  function search(e: FormEvent) {
    e.preventDefault();
    void runSearch(branch, t as Times, driverAge);
  }

  return (
    <div className="space-y-space-md">
      <PackagePlanBanner preset={preset} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/plan/transport" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline">
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span> {tr('Ulaşıma dön')}
        </Link>
        <Link href="/plan/transport" className="inline-flex min-h-11 items-center text-sm text-on-surface-variant underline underline-offset-4 hover:text-on-surface">{tr('Araç istemiyorum')}</Link>
      </div>

      <div className="rounded-xl border border-outline-variant bg-surface-container-low p-4">
        <h2 className="text-xl text-on-surface">{tr('Araç kirala · {city}', { city: hotel.city })}</h2>
        <p className="mt-1 text-sm font-semibold text-on-surface">{hotel.name}</p>
        <p className="num text-xs text-on-surface-variant">{stayText(checkIn, checkOut, tr)}</p>
        {carInCart(cart, checkIn, checkOut) && <p className="mt-1 text-xs font-bold text-primary">{tr('Bu konaklama için araç sepette')}</p>}
      </div>

      <form onSubmit={search} className="grid gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="sm:col-span-2 lg:col-span-3">
          {!list && <p className="text-sm text-on-surface-variant">{tr('Şubeler yükleniyor...')}</p>}
          {list?.error && <p className="text-sm text-error">{tr(list.error)}</p>}
          {list && !list.error && list.list.length === 0 && <p className="text-sm text-on-surface-variant">{tr('Bu şehirde araç kiralama şubesi yok.')}</p>}
          {list && list.list.length > 0 && (
            <label><span className={lbl}>{tr('Şube')}</span>
              <select value={branch} onChange={e => setBranchId(e.target.value)} className={field}
                aria-describedby={branch === ALL_BRANCHES ? 'plan-car-city-note' : undefined}>
                <option value={ALL_BRANCHES}>{tr('Tüm şubeler')}</option>
                {list.list.map(b => <option key={b.id} value={b.id}>{b.id === preset?.carBranchId ? tr('{name} (Pakette)', { name: b.name }) : b.name}</option>)}
              </select>
            </label>
          )}
          {list && list.list.length > 0 && branch === ALL_BRANCHES && (
            <p id="plan-car-city-note" className="mt-1 text-xs text-on-surface-variant">{tr('Aracı aldığınız şubeye teslim edersiniz.')}</p>
          )}
        </div>
        <DateField kind="travel" label={tr('Alış tarihi')} value={t.pickupDate} onChange={v => setT({ pickupDate: v })} />
        <label><span className={lbl}>{tr('Alış saati')}</span>
          <select value={t.pickupTime} onChange={e => setT({ pickupTime: e.target.value })} className={`${field} num`}>
            {TIME_SLOTS.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
        <label><span className={lbl}>{tr('Sürücü yaşı')}</span>
          <input type="number" min={18} max={99} value={driverAge} onChange={e => setDriverAge(e.target.value)} className={field}
            {...fieldErrorProps('car-form-error', /^Sürücü yaşı/.test(error) ? tr(error) : null)} /></label>
        <DateField kind="travel" label={tr('Teslim tarihi')} value={t.returnDate} onChange={v => setT({ returnDate: v })} min={t.pickupDate} />
        <label><span className={lbl}>{tr('Teslim saati')}</span>
          <select value={t.returnTime} onChange={e => setT({ returnTime: e.target.value })} className={`${field} num`}>
            {TIME_SLOTS.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
        <div className="flex items-end">
          <button disabled={loading || !hasBranches} className="min-h-11 w-full rounded-lg bg-primary px-4 text-sm font-medium text-on-primary disabled:opacity-50">
            {loading ? tr('Aranıyor...') : tr('Araçları göster')}</button>
        </div>
        <FormError id="car-form-error" message={error ? tr(error) : error} attempt={attempt} className="text-sm text-error sm:col-span-2 lg:col-span-3" />
      </form>

      {showHours && (
        <div className="rounded-xl border border-outline-variant bg-surface-container-low p-4" data-testid="car-hours-card" role="status">
          <p className="text-sm font-semibold text-on-surface">{tr('Seçtiğiniz saatte şube kapalı')}</p>
          <p className="num mt-1 text-sm text-on-surface-variant">{hoursLine(win, tr)}</p>
          <button type="button" onClick={applyFix} data-testid="car-hours-fix"
            className="mt-3 inline-flex min-h-11 items-center gap-1 rounded-lg bg-secondary-container px-4 py-2 text-sm font-medium text-on-secondary-container">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">schedule</span>
            <span className="num">{pickupFix && returnFix && pickupFix !== returnFix
              ? tr('Alış {pickup}, teslim {time} olarak değiştir', { pickup: pickupFix, time: returnFix })
              : fixButtonText((pickupFix ?? returnFix) as string, tr)}</span>
          </button>
        </div>
      )}
      {offers && searched && cityResult && offers.length === 0 && (
        <p className="py-8 text-center text-sm text-on-surface-variant" data-testid="car-city-empty">{cityEmptyText(city, tr)}</p>
      )}
      {offers && searched && !cityResult && offers.length === 0 && unavailable.length === 0 && <p className="py-8 text-center text-sm text-on-surface-variant">{tr('Bu tarihlerde uygun araç bulunamadı.')}</p>}
      {offers && searched && offers.length === 0 && unavailable.length > 0 && (
        <p className="text-sm text-on-surface-variant" data-testid="car-no-offers">{tr('Bu tarihlerde müsait araç yok. Aşağıda nedenleri ve en yakın müsait tarihler var.')}</p>
      )}
      {offers && searched && cityResult && offers.length > 0 && (
        <CarFilterBar value={filters} onChange={setFilters} offers={offers as CityCarOffer[]} shown={shown.length} />
      )}
      {offers && searched && plan && (() => {
        const people = plan.adults + (plan.childAges?.length ?? 0) + (plan.infantAges?.length ?? 0);
        const text = carSplitText(people, shown.map(o => o.seatCount), tr);
        return text ? <p role="status" className="rounded-xl bg-surface-container p-3 text-sm font-medium text-on-surface" data-testid="car-group-split">{text}</p> : null;
      })()}
      {offers && searched && shown.length > 0 && <CarLicenceOrderNote pickups={[toLocalDateTime(searched.pickupDate, searched.pickupTime)]} />}
      {offers && searched && shown.map(o => {
        const pickupAt = toLocalDateTime(searched.pickupDate, searched.pickupTime);
        const returnAt = toLocalDateTime(searched.returnDate, searched.returnTime);
        return (
          <div key={`${o.pickupBranchId}-${o.category}-${o.transmission}`} data-testid="car-offer-card" className="rounded-xl border border-outline-variant bg-surface-container-lowest p-4">
            {'companyName' in o && (
              <p className="mb-2 text-sm font-medium text-on-surface" data-testid="car-company-branch">{companyBranchLine(o)}</p>
            )}
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-on-surface">{carModelText(o.exampleModel, tr)}
                  {preset?.carBranchId === o.pickupBranchId && (!preset.carCategory || preset.carCategory === o.category) && <PackageBadge />}</h4>
                <p className="text-xs text-on-surface-variant">{tr('{category} · {transmission} · {fuel} · {count} koltuk', { category: tr(CATEGORY_LABEL[o.category]), transmission: tr(TRANSMISSION_LABEL[o.transmission]), fuel: tr(FUEL_LABEL[o.fuelType]), count: o.seatCount })}</p>
              </div>
              <span className="num-strong text-base text-primary">{money(o.totalAmount, o.currency, locale)}{o.currency === 'TRY' && <> <ApproxForeign amount={o.totalAmount} /></>}</span>
            </div>
            <CarPriceLines lines={o.priceLines} dailyRate={o.dailyRate} currency={o.currency} className="mt-1 text-xs text-on-surface-variant" />
            <p className="mt-1 text-xs text-on-surface-variant">{tr('{count} gün · Depozito {amount} · En az {age} yaş, {years} yıl ehliyet', { count: o.chargeableDays, amount: money(o.depositAmount, o.currency, locale), age: o.minDriverAge, years: o.minLicenseYears })}</p>
            <div className="mt-3 flex justify-end">
              <AddToCartButton build={() => ({
                vertical: 'CAR', label: `${carModelText(o.exampleModel)}, ${formatLocalDateTime(pickupAt)} - ${formatLocalDateTime(returnAt)}`, amount: o.totalAmount,
                ...('branchName' in o ? { place: o.branchName } : {}),
                ...(hasSeasonLines(o.priceLines) ? { carPrice: { dailyRate: o.dailyRate, priceLines: [...o.priceLines] } } : {}),
                currency: o.currency, request: {
                  pickupBranchId: o.pickupBranchId, returnBranchId: o.returnBranchId, category: o.category,
                  transmission: o.transmission, pickupAt, returnAt, driverAge: Number(driverAge),
                },
              })} />
            </div>
          </div>
        );
      })}

      {offers && searched && unavailable.length > 0 && (
        <CarUnavailableCards items={unavailable} title={offers.length > 0 ? tr('Bu tarihlerde dolu olanlar') : undefined}
          onSearchDates={w => { const next: Times = { ...searched, ...w }; setTimes(next); void runSearch(branch, next, driverAge); }} />
      )}

      <div className="flex justify-end">
        <Link href="/cart" className="flex min-h-11 items-center rounded-lg bg-primary px-5 text-sm font-medium text-on-primary">{tr('Sepete git')}</Link>
      </div>
    </div>
  );
}
