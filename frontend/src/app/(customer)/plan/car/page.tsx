'use client';

import { DateField } from '@/components/calendar/DateField';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ApiError } from '@/lib/api';
import { AddToCartButton } from '@/components/AddToCartButton';
import { CarUnavailableCards } from '@/components/CarUnavailableCards';
import {
  getCarOffers, getCarUnavailable, errorToMessage, pickupLeadError, generateTimeSlots, toLocalDateTime, formatLocalDateTime,
  CATEGORY_LABEL, TRANSMISSION_LABEL, FUEL_LABEL, type CarOffer, type CarUnavailable,
} from '@/lib/car';
import { branchesForCity, carInCart, carTimes, planApi, stayText, type PlanBranch } from '@/lib/plan';
import { useCartItems, usePlan } from '../usePlan';

const TIME_SLOTS = generateTimeSlots();
const money = (v: number, c: string) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: c }).format(v);
const field = 'w-full rounded-lg bg-surface-container px-3 py-2 text-sm text-on-surface min-h-11';
const lbl = 'mb-1 block text-xs font-medium text-on-surface-variant';

interface Times { pickupDate: string; pickupTime: string; returnDate: string; returnTime: string }

/** Opens directly on the car search: branch of the destination, stay dates prefilled, searched once on load. */
export default function PlanCarPage() {
  const { plan, loaded } = usePlan();
  const cart = useCartItems();
  const [branches, setBranches] = useState<{ city: string; list: PlanBranch[]; error: string | null } | null>(null);
  const [branchId, setBranchId] = useState('');
  const [times, setTimes] = useState<Times | null>(null);
  const [driverAge, setDriverAge] = useState('25');
  const [offers, setOffers] = useState<CarOffer[] | null>(null);
  const [unavailable, setUnavailable] = useState<CarUnavailable[]>([]);
  const [searched, setSearched] = useState<Times | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const autoSearched = useRef(false);
  const city = plan?.hotel?.city ?? '';

  useEffect(() => {
    if (!city) return;
    let alive = true;
    planApi.branches(city)
      .then(r => { if (alive) setBranches({ city, list: branchesForCity(r.data ?? [], city), error: null }); })
      .catch(() => { if (alive) setBranches({ city, list: [], error: 'Şubeler yüklenemedi.' }); });
    return () => { alive = false; };
  }, [city]);

  const list = branches && branches.city === city ? branches : null;
  const checkIn = plan?.checkIn;
  const checkOut = plan?.checkOut;
  const t: Times | null = checkIn && checkOut ? (times ?? carTimes(checkIn, checkOut)) : null;
  // One branch is used right away, with several the first one is preselected (the select lets the user change it).
  const branch = branchId || list?.list[0]?.id || '';

  const runSearch = useCallback(async (branchToUse: string, tt: Times, ageText: string) => {
    setError('');
    if (!branchToUse) { setError('Bir şube seçin.'); return; }
    const pickupAt = toLocalDateTime(tt.pickupDate, tt.pickupTime);
    const returnAt = toLocalDateTime(tt.returnDate, tt.returnTime);
    if (new Date(returnAt) <= new Date(pickupAt)) { setError('Dönüş tarihi alış tarihinden sonra olmalı.'); return; }
    const lead = pickupLeadError(pickupAt, Date.now());
    if (lead) { setError(lead); return; }
    const age = Number(ageText);
    if (!Number.isInteger(age) || age < 18) { setError('Sürücü yaşı en az 18 olmalıdır.'); return; }
    setLoading(true);
    try {
      const query = { pickupBranchId: branchToUse, returnBranchId: branchToUse, pickupAt, returnAt, driverAge: age };
      const [r, notOffered] = await Promise.all([getCarOffers(query), getCarUnavailable(query)]);
      setOffers(r.data ?? []);
      setUnavailable(notOffered);
      setSearched(tt);
    } catch (err) {
      setOffers(null);
      setError(errorToMessage(err instanceof ApiError ? err.code : null, err instanceof Error ? err.message : 'Teklifler yüklenemedi.'));
    } finally {
      setLoading(false);
    }
  }, []);

  // Search once as soon as the destination's branches are known.
  const firstBranch = list?.list[0]?.id;
  useEffect(() => {
    if (autoSearched.current || !firstBranch || !checkIn || !checkOut) return;
    autoSearched.current = true;
    const start = carTimes(checkIn, checkOut);
    void Promise.resolve().then(() => runSearch(firstBranch, start, '25'));
  }, [firstBranch, checkIn, checkOut, runSearch]);

  if (!loaded) return null;
  if (!plan?.hotel || !checkIn || !checkOut || !t) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-on-surface-variant">Önce bir otel ve tarih seçin.</p>
        <Link href="/" className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">Tatil planına başla</Link>
      </div>
    );
  }
  const { hotel } = plan;
  const setT = (patch: Partial<Times>) => setTimes({ ...t, ...patch });

  function search(e: FormEvent) {
    e.preventDefault();
    void runSearch(branch, t as Times, driverAge);
  }

  return (
    <div className="space-y-space-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/plan/transport" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline">
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span> Ulaşıma dön
        </Link>
        <Link href="/plan/transport" className="inline-flex min-h-11 items-center text-sm text-on-surface-variant underline underline-offset-4 hover:text-on-surface">Araç istemiyorum</Link>
      </div>

      <div className="rounded-xl border border-outline-variant bg-surface-container-low p-4">
        <h2 className="text-xl text-on-surface">Araç kirala · {hotel.city}</h2>
        <p className="mt-1 text-sm font-semibold text-on-surface">{hotel.name}</p>
        <p className="num text-xs text-on-surface-variant">{stayText(checkIn, checkOut)}</p>
        {carInCart(cart, checkIn, checkOut) && <p className="mt-1 text-xs font-bold text-primary">Bu konaklama için araç sepette</p>}
      </div>

      <form onSubmit={search} className="grid gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="sm:col-span-2 lg:col-span-3">
          {!list && <p className="text-sm text-on-surface-variant">Şubeler yükleniyor...</p>}
          {list?.error && <p className="text-sm text-error">{list.error}</p>}
          {list && !list.error && list.list.length === 0 && <p className="text-sm text-on-surface-variant">Bu şehirde araç kiralama şubesi yok.</p>}
          {list?.list.length === 1 && <p className="text-sm text-on-surface">Şube: {list.list[0].name}</p>}
          {list && list.list.length > 1 && (
            <label><span className={lbl}>Şube</span>
              <select value={branch} onChange={e => setBranchId(e.target.value)} className={field}>
                {list.list.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
          )}
        </div>
        <DateField label="Alış tarihi" value={t.pickupDate} onChange={v => setT({ pickupDate: v })} />
        <label><span className={lbl}>Alış saati</span>
          <select value={t.pickupTime} onChange={e => setT({ pickupTime: e.target.value })} className={`${field} num`}>
            {TIME_SLOTS.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
        <label><span className={lbl}>Sürücü yaşı</span>
          <input type="number" min={18} max={99} value={driverAge} onChange={e => setDriverAge(e.target.value)} className={field} /></label>
        <DateField label="Teslim tarihi" value={t.returnDate} onChange={v => setT({ returnDate: v })} min={t.pickupDate} />
        <label><span className={lbl}>Teslim saati</span>
          <select value={t.returnTime} onChange={e => setT({ returnTime: e.target.value })} className={`${field} num`}>
            {TIME_SLOTS.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
        <div className="flex items-end">
          <button disabled={loading || !branch} className="min-h-11 w-full rounded-lg bg-primary px-4 text-sm font-medium text-on-primary disabled:opacity-50">
            {loading ? 'Aranıyor...' : 'Araçları göster'}</button>
        </div>
        {error && <p className="text-sm text-error sm:col-span-2 lg:col-span-3" role="alert">{error}</p>}
      </form>

      {offers && searched && offers.length === 0 && unavailable.length === 0 && <p className="py-8 text-center text-sm text-on-surface-variant">Bu tarihlerde uygun araç bulunamadı.</p>}
      {offers && searched && offers.length === 0 && unavailable.length > 0 && (
        <p className="text-sm text-on-surface-variant" data-testid="car-no-offers">Bu tarihlerde müsait araç yok. Aşağıda nedenleri ve en yakın müsait tarihler var.</p>
      )}
      {offers && searched && offers.map(o => {
        const pickupAt = toLocalDateTime(searched.pickupDate, searched.pickupTime);
        const returnAt = toLocalDateTime(searched.returnDate, searched.returnTime);
        return (
          <div key={`${o.category}-${o.transmission}`} className="rounded-xl border border-outline-variant bg-surface-container-lowest p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-on-surface">{o.exampleModel} veya benzeri</h4>
                <p className="text-xs text-on-surface-variant">{CATEGORY_LABEL[o.category]} · {TRANSMISSION_LABEL[o.transmission]} · {FUEL_LABEL[o.fuelType]} · {o.seatCount} koltuk</p>
              </div>
              <span className="num-strong text-base text-primary">{money(o.totalAmount, o.currency)}</span>
            </div>
            <p className="mt-1 text-xs text-on-surface-variant">{o.chargeableDays} gün · Depozito <span className="num">{money(o.depositAmount, o.currency)}</span> · En az {o.minDriverAge} yaş, {o.minLicenseYears} yıl ehliyet</p>
            <div className="mt-3 flex justify-end">
              <AddToCartButton build={() => ({
                vertical: 'CAR', label: `${o.exampleModel}, ${formatLocalDateTime(pickupAt)} - ${formatLocalDateTime(returnAt)}`, amount: o.totalAmount,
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
        <CarUnavailableCards items={unavailable} title={offers.length > 0 ? 'Bu tarihlerde dolu olanlar' : undefined}
          onSearchDates={w => { const next: Times = { ...searched, ...w }; setTimes(next); void runSearch(branch, next, driverAge); }} />
      )}

      <div className="flex justify-end">
        <Link href="/cart" className="flex min-h-11 items-center rounded-lg bg-primary px-5 text-sm font-medium text-on-primary">Sepete git</Link>
      </div>
    </div>
  );
}
