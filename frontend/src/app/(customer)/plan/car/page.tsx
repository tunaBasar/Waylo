'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { ApiError } from '@/lib/api';
import { AddToCartButton } from '@/components/AddToCartButton';
import {
  getCarOffers, errorToMessage, pickupLeadError, generateTimeSlots, toLocalDateTime, formatLocalDateTime,
  CATEGORY_LABEL, TRANSMISSION_LABEL, FUEL_LABEL, type CarOffer,
} from '@/lib/car';
import { branchesForCity, carInCart, carTimes, planApi, stayText, type PlanBranch } from '@/lib/plan';
import { useCartItems, usePlan } from '../usePlan';

const TIME_SLOTS = generateTimeSlots();
const money = (v: number, c: string) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: c }).format(v);
const field = 'w-full rounded-lg bg-surface-container px-3 py-2 text-sm text-on-surface min-h-11';
const lbl = 'mb-1 block text-xs font-medium text-on-surface-variant';

interface Times { pickupDate: string; pickupTime: string; returnDate: string; returnTime: string }

export default function PlanCarPage() {
  const { plan, loaded } = usePlan();
  const cart = useCartItems();
  const [wants, setWants] = useState(false);
  const [branches, setBranches] = useState<{ city: string; list: PlanBranch[]; error: string | null } | null>(null);
  const [branchId, setBranchId] = useState('');
  const [times, setTimes] = useState<Times | null>(null);
  const [driverAge, setDriverAge] = useState('25');
  const [offers, setOffers] = useState<CarOffer[] | null>(null);
  const [searched, setSearched] = useState<Times | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const city = plan?.hotel?.city ?? '';

  useEffect(() => {
    if (!wants || !city) return;
    let alive = true;
    planApi.branches(city)
      .then(r => { if (alive) setBranches({ city, list: branchesForCity(r.data ?? [], city), error: null }); })
      .catch(() => { if (alive) setBranches({ city, list: [], error: 'Subeler yuklenemedi.' }); });
    return () => { alive = false; };
  }, [wants, city]);

  if (!loaded) return null;
  if (!plan?.hotel || !plan.checkIn || !plan.checkOut) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-on-surface-variant">Once bir otel ve tarih secin.</p>
        <Link href="/" className="mt-3 inline-block text-sm font-medium text-primary hover:underline">Tatil planina basla</Link>
      </div>
    );
  }
  const { hotel, checkIn, checkOut } = plan;
  const t: Times = times ?? carTimes(checkIn, checkOut);
  const list = branches && branches.city === city ? branches : null;
  const branch = list?.list.length === 1 ? list.list[0].id : branchId;
  const setT = (patch: Partial<Times>) => setTimes({ ...t, ...patch });

  async function search(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!branch) { setError('Bir sube secin.'); return; }
    const pickupAt = toLocalDateTime(t.pickupDate, t.pickupTime);
    const returnAt = toLocalDateTime(t.returnDate, t.returnTime);
    if (new Date(returnAt) <= new Date(pickupAt)) { setError('Donus tarihi giden tarihinden sonra olmali.'); return; }
    const lead = pickupLeadError(pickupAt, Date.now());
    if (lead) { setError(lead); return; }
    const age = Number(driverAge);
    if (!Number.isInteger(age) || age < 18) { setError('Sofor yasi en az 18 olmalidir.'); return; }
    setLoading(true);
    try {
      const r = await getCarOffers({ pickupBranchId: branch, returnBranchId: branch, pickupAt, returnAt, driverAge: age });
      setOffers(r.data ?? []);
      setSearched(t);
    } catch (err) {
      setOffers(null);
      setError(errorToMessage(err instanceof ApiError ? err.code : null, err instanceof Error ? err.message : 'Teklifler yuklenemedi.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-space-md">
      <Link href="/plan/transport" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span> Ulasima don
      </Link>
      <div className="rounded-xl bg-surface-container-low p-4 shadow-sm">
        <p className="text-sm font-semibold text-on-surface">{hotel.name} · {hotel.city}</p>
        <p className="font-mono text-xs text-on-surface-variant">{stayText(checkIn, checkOut)}</p>
        {carInCart(cart, checkIn, checkOut) && <p className="mt-1 text-xs font-semibold text-primary">Bu konaklama icin arac sepette</p>}
      </div>
      <h2 className="text-xl font-semibold tracking-tight text-on-surface">Arac kiralamak ister misiniz?</h2>
      <div className="flex flex-wrap gap-3">
        <button type="button" aria-pressed={wants} onClick={() => setWants(true)}
          className={`min-h-11 rounded-lg px-5 text-sm font-medium shadow-sm ${wants ? 'bg-primary text-on-primary' : 'bg-surface-container-lowest text-on-surface'}`}>Evet</button>
        <Link href="/cart" className="flex min-h-11 items-center rounded-lg bg-surface-container-lowest px-5 text-sm font-medium text-on-surface shadow-sm">Hayir, sepete git</Link>
      </div>

      {wants && (
        <form onSubmit={search} className="grid gap-3 rounded-xl bg-surface-container-lowest p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2 lg:col-span-3">
            {!list && <p className="text-sm text-on-surface-variant">Subeler yukleniyor...</p>}
            {list?.error && <p className="text-sm text-error">{list.error}</p>}
            {list && !list.error && list.list.length === 0 && <p className="text-sm text-on-surface-variant">Bu sehirde arac kiralama subesi yok.</p>}
            {list?.list.length === 1 && <p className="text-sm text-on-surface">Sube: {list.list[0].name}</p>}
            {list && list.list.length > 1 && (
              <label><span className={lbl}>Sube</span>
                <select value={branchId} onChange={e => setBranchId(e.target.value)} className={field}>
                  <option value="">Sube secin</option>
                  {list.list.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </label>
            )}
          </div>
          <label><span className={lbl}>Alis tarihi</span>
            <input type="date" value={t.pickupDate} onChange={e => setT({ pickupDate: e.target.value })} className={field} /></label>
          <label><span className={lbl}>Alis saati</span>
            <select value={t.pickupTime} onChange={e => setT({ pickupTime: e.target.value })} className={field}>
              {TIME_SLOTS.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
          <label><span className={lbl}>Sofor yasi</span>
            <input type="number" min={18} max={99} value={driverAge} onChange={e => setDriverAge(e.target.value)} className={field} /></label>
          <label><span className={lbl}>Teslim tarihi</span>
            <input type="date" value={t.returnDate} onChange={e => setT({ returnDate: e.target.value })} className={field} /></label>
          <label><span className={lbl}>Teslim saati</span>
            <select value={t.returnTime} onChange={e => setT({ returnTime: e.target.value })} className={field}>
              {TIME_SLOTS.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
          <div className="flex items-end">
            <button disabled={loading || !branch} className="min-h-11 w-full rounded-lg bg-primary px-4 text-sm font-medium text-on-primary disabled:opacity-50">
              {loading ? 'Araniyor...' : 'Araclari goster'}</button>
          </div>
          {error && <p className="text-sm text-error sm:col-span-2 lg:col-span-3" role="alert">{error}</p>}
        </form>
      )}

      {wants && offers && searched && offers.length === 0 && <p className="py-8 text-center text-sm text-on-surface-variant">Bu tarihlerde uygun arac bulunamadi.</p>}
      {wants && offers && searched && offers.map(o => {
        const pickupAt = toLocalDateTime(searched.pickupDate, searched.pickupTime);
        const returnAt = toLocalDateTime(searched.returnDate, searched.returnTime);
        return (
          <div key={`${o.category}-${o.transmission}`} className="rounded-xl bg-surface-container-lowest p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-on-surface">{o.exampleModel} veya benzeri</h4>
                <p className="text-xs text-on-surface-variant">{CATEGORY_LABEL[o.category]} · {TRANSMISSION_LABEL[o.transmission]} · {FUEL_LABEL[o.fuelType]} · {o.seatCount} koltuk</p>
              </div>
              <span className="text-base font-bold text-primary">{money(o.totalAmount, o.currency)}</span>
            </div>
            <p className="mt-1 text-xs text-on-surface-variant">{o.chargeableDays} gun · Depozito {money(o.depositAmount, o.currency)} · Min yas {o.minDriverAge}, ehliyet {o.minLicenseYears} yil</p>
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

      <div className="flex justify-end">
        <Link href="/cart" className="flex min-h-11 items-center rounded-lg bg-primary px-5 text-sm font-medium text-on-primary">Sepete git</Link>
      </div>
    </div>
  );
}
