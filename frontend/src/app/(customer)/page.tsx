'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import { PlaceTypeahead } from '@/components/PlaceTypeahead';
import { fetchAirportOptions, fetchCityOptions, resolvePlace } from '@/lib/places';
import type { PlaceOption } from '@/lib/places';
import { PLAN_MAX_ADULTS, PLAN_BUDGETS, PLAN_MIN_ADULTS, PLAN_WINDOWS, addDays, planUrl, savePlan } from '@/lib/plan';
import { todayIso } from '@/lib/hotel-stay';
import { RecentHotels } from '@/components/RecentHotels';
import { orderStatusText } from '@/lib/order-status';

interface OrderSummary {
  id: string;
  status: string;
  currency: string;
  totalAmount: number;
  createdAt: string;
}

type Tab = 'hotels' | 'flights' | 'vehicles';

const tabs: Array<{ key: Tab; label: string; icon: string }> = [
  { key: 'hotels', label: 'Otel', icon: 'hotel' },
  { key: 'flights', label: 'Ucus', icon: 'flight' },
  { key: 'vehicles', label: 'Arac', icon: 'directions_car' },
];

const field = 'w-full rounded-lg bg-surface-container-lowest px-3 py-2 text-sm text-on-surface outline-none shadow-sm';
const label = 'mb-1 block text-xs text-on-surface-variant';

export default function CustomerHome() {
  const { user } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('hotels');
  const [city, setCity] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [citySel, setCitySel] = useState<PlaceOption | null>(null);
  const [fromSel, setFromSel] = useState<PlaceOption | null>(null);
  const [toSel, setToSel] = useState<PlaceOption | null>(null);
  const [date, setDate] = useState('');
  const [pickup, setPickup] = useState('');
  const [dropoff, setDropoff] = useState('');
  const [location, setLocation] = useState('');
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [planCity, setPlanCity] = useState('');
  const [planCitySel, setPlanCitySel] = useState<PlaceOption | null>(null);
  const [planAdults, setPlanAdults] = useState(2);
  const [planError, setPlanError] = useState<string | null>(null);
  const [planOffset, setPlanOffset] = useState<number>(0);
  const [planBudget, setPlanBudget] = useState<number | null>(null);

  async function startPlan(event: FormEvent) {
    event.preventDefault();
    const pick = await resolvePlace(planCity, planCitySel, fetchCityOptions);
    if (!pick) { setPlanError('Listeden bir sehir secin.'); return; }
    setPlanError(null);
    const from = addDays(todayIso(), planOffset);
    savePlan({ city: pick.value, adults: planAdults, from, ...(planBudget ? { maxPrice: planBudget } : {}) });
    router.push(planUrl(pick.value, planAdults, from, planBudget));
  }

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    api.get<OrderSummary[]>('/api/orders')
      .then(res => {
        if (!cancelled) setOrders([...res.data].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5));
      })
      .catch(() => { /* the hub still works without the recent orders list */ });
    return () => { cancelled = true; };
  }, [user]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (tab === 'hotels' && city.trim()) {
      const pick = await resolvePlace(city, citySel, fetchCityOptions);
      params.set('city', (pick?.value ?? city).trim());
    }
    if (tab === 'flights') {
      const [fromPick, toPick] = await Promise.all([resolvePlace(from, fromSel, fetchAirportOptions), resolvePlace(to, toSel, fetchAirportOptions)]);
      if (fromPick) params.set('from', fromPick.value);
      if (toPick) params.set('to', toPick.value);
      if (date) params.set('date', date);
    }
    if (tab === 'vehicles') {
      if (pickup) params.set('from', pickup);
      if (dropoff) params.set('to', dropoff);
      if (location.trim()) params.set('location', location.trim());
    }
    const query = params.toString();
    router.push(`/${tab}${query ? `?${query}` : ''}`);
  }

  return (
    <div className="space-y-space-md">
      <section className="bg-surface-container-low p-space-md rounded-xl shadow-sm" aria-labelledby="planner-title">
        <h2 id="planner-title" className="text-xl font-semibold text-on-surface tracking-tight">Hadi, tatil yapmak istedigin sehri sec</h2>
        <p className="text-sm text-on-surface-variant mt-0.5">Bos odasi olan oteller, sonra ulasim ve arac: hepsi tek sepette.</p>
        <form onSubmit={startPlan} className="mt-space-sm grid gap-3 sm:grid-cols-[1fr_auto]">
          <PlaceTypeahead label="Tatil sehri" text={planCity} onTextChange={setPlanCity} onSelect={setPlanCitySel} fetchOptions={fetchCityOptions}
            placeholder="Sehir yazin ve listeden secin" labelClassName={label} inputClassName={field} error={planError} />
          <div>
            <span className={label} id="planner-adults">Yetiskin</span>
            <div className="flex items-center gap-1" role="group" aria-labelledby="planner-adults">
              <button type="button" aria-label="Yetiskin azalt" disabled={planAdults <= PLAN_MIN_ADULTS}
                onClick={() => setPlanAdults(a => Math.max(PLAN_MIN_ADULTS, a - 1))}
                className="flex h-11 w-11 items-center justify-center rounded-lg bg-surface-container-lowest text-primary shadow-sm disabled:opacity-40">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">remove</span>
              </button>
              <span className="w-8 text-center text-sm font-semibold text-on-surface" aria-live="polite">{planAdults}</span>
              <button type="button" aria-label="Yetiskin artir" disabled={planAdults >= PLAN_MAX_ADULTS}
                onClick={() => setPlanAdults(a => Math.min(PLAN_MAX_ADULTS, a + 1))}
                className="flex h-11 w-11 items-center justify-center rounded-lg bg-surface-container-lowest text-primary shadow-sm disabled:opacity-40">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">add</span>
              </button>
            </div>
          </div>
          <div className="sm:col-span-2">
            <span className={label} id="planner-when">Ne zaman?</span>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="planner-when">
              {PLAN_WINDOWS.map(w => (
                <button key={w.offset} type="button" aria-pressed={planOffset === w.offset} onClick={() => setPlanOffset(w.offset)}
                  className={`min-h-11 rounded-full px-4 text-sm font-medium shadow-sm ${planOffset === w.offset ? 'bg-primary text-on-primary' : 'bg-surface-container-lowest text-on-surface'}`}>
                  {w.label}
                </button>
              ))}
            </div>
          </div>
          <div className="sm:col-span-2">
            <span className={label} id="planner-budget">Butce (gecelik)</span>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="planner-budget">
              {PLAN_BUDGETS.map(b => (
                <button key={b.label} type="button" role="radio" aria-checked={planBudget === b.value} onClick={() => setPlanBudget(b.value)}
                  className={`min-h-11 rounded-full px-4 text-sm font-medium shadow-sm ${planBudget === b.value ? 'bg-primary text-on-primary' : 'bg-surface-container-lowest text-on-surface'}`}>
                  {b.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-end sm:col-span-2 sm:justify-end">
            <button className="flex h-11 w-full sm:w-auto items-center justify-center gap-1 rounded-lg bg-primary px-4 text-sm font-medium text-on-primary shadow-sm active:scale-95 transition-all">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">travel_explore</span>
              Otelleri goster
            </button>
          </div>
        </form>
      </section>

      <RecentHotels />

      <section className="bg-surface-container-low p-space-md rounded-xl shadow-sm">
        <h2 className="text-xl font-semibold text-on-surface tracking-tight">
          Seyahatini planla{user?.firstName ? `, ${user.firstName}` : ''}
        </h2>
        <p className="text-sm text-on-surface-variant mt-0.5">Sadece otel, ucus veya arac aramak icin.</p>

        <div className="mt-space-sm flex gap-1 rounded-xl bg-surface-container p-1" role="tablist">
          {tabs.map(t => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-all ${
                tab === t.key ? 'bg-surface-container-lowest text-primary font-semibold shadow-sm' : 'text-on-surface-variant'
              }`}>
              <span className="material-symbols-outlined text-[18px]">{t.icon}</span>
              {t.label}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="mt-space-sm grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {tab === 'hotels' && (
            <div className="lg:col-span-3">
              <PlaceTypeahead label="Sehir" text={city} onTextChange={setCity} onSelect={setCitySel} fetchOptions={fetchCityOptions}
                placeholder="Sehir girin" labelClassName={label} inputClassName={field} />
            </div>
          )}
          {tab === 'flights' && (
            <>
              <PlaceTypeahead label="Kalkis" text={from} onTextChange={setFrom} onSelect={setFromSel} fetchOptions={fetchAirportOptions}
                placeholder="Havalimani veya sehir" labelClassName={label} inputClassName={field} />
              <PlaceTypeahead label="Varis" text={to} onTextChange={setTo} onSelect={setToSel} fetchOptions={fetchAirportOptions}
                placeholder="Havalimani veya sehir" labelClassName={label} inputClassName={field} />
              <label><span className={label}>Tarih</span>
                <input type="date" value={date} onChange={e => setDate(e.target.value)} className={field} />
              </label>
            </>
          )}
          {tab === 'vehicles' && (
            <>
              <label><span className={label}>Alis tarihi</span>
                <input type="date" value={pickup} onChange={e => setPickup(e.target.value)} className={field} />
              </label>
              <label><span className={label}>Teslim tarihi</span>
                <input type="date" value={dropoff} onChange={e => setDropoff(e.target.value)} className={field} />
              </label>
              <label><span className={label}>Lokasyon</span>
                <input value={location} onChange={e => setLocation(e.target.value)} placeholder="Opsiyonel" className={field} />
              </label>
            </>
          )}
          <div className="flex items-end">
            <button className="flex w-full items-center justify-center gap-1 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary shadow-sm active:scale-95 transition-all">
              <span className="material-symbols-outlined text-[18px]">search</span>
              Ara
            </button>
          </div>
        </form>
      </section>

      {orders.length > 0 && (
        <section>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-on-surface flex items-center gap-2">
              <span className="material-symbols-outlined text-primary text-xl">receipt_long</span>
              Son Siparislerim
            </h3>
            <Link href="/orders" className="text-xs font-medium text-primary">Tum siparisler</Link>
          </div>
          <div className="space-y-space-sm">
            {orders.map(o => (
              <div key={o.id} className="bg-surface-container-lowest rounded-xl shadow-sm p-space-md">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-semibold text-on-surface-variant">#{o.id.slice(0, 8)}</span>
                  <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-surface-container-high text-on-surface-variant">{orderStatusText(o.status)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-on-surface-variant">{new Date(o.createdAt).toLocaleDateString('tr-TR')}</span>
                  <span className="text-lg font-bold text-on-surface">{formatCurrency(o.totalAmount, o.currency)}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
