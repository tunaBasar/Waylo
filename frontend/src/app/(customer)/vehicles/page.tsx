'use client';

import { DateField } from '@/components/calendar/DateField';

import { AddToCartButton } from '@/components/AddToCartButton';
import { currentLoginUrl } from '@/lib/surface';
import { FormEvent, Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import {
  getCarBranches, getCarOffers, getCarUnavailable, postCarOrder, errorToMessage, pickupLeadError,
  generateTimeSlots, toLocalDateTime, formatLocalDateTime,
  CATEGORY_LABEL, TRANSMISSION_LABEL, FUEL_LABEL,
} from '@/lib/car';
import type { Branch, CarOffer, CarUnavailable } from '@/lib/car';
import { CarUnavailableCards } from '@/components/CarUnavailableCards';
import Link from 'next/link';
import { isLicenceCode, licenceErrorMessage, LICENCE_PATH } from '@/lib/licence';
import { RecentSearches, useRecentSearches } from '@/components/RecentSearches';
import type { CarRecent } from '@/lib/recent-searches';
import { PromoCodeField } from '@/components/PromoCodeField';
import { normalizePromoCode, promoErrorMessage } from '@/lib/pricing';

const TIME_SLOTS = generateTimeSlots();

function VehiclesContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loadingBranches, setLoadingBranches] = useState(true);

  // Search form state
  const [city, setCity] = useState(params.get('city') ?? '');
  const [pickupBranchId, setPickupBranchId] = useState('');
  const [returnBranchId, setReturnBranchId] = useState('');
  const [pickupDate, setPickupDate] = useState('');
  const [pickupTime, setPickupTime] = useState('09:00');
  const [returnDate, setReturnDate] = useState('');
  const [returnTime, setReturnTime] = useState('09:00');
  const [driverAge, setDriverAge] = useState('25');

  // Results
  const [offers, setOffers] = useState<CarOffer[]>([]);
  const [unavailable, setUnavailable] = useState<CarUnavailable[]>([]);
  const [loadingOffers, setLoadingOffers] = useState(false);
  const [searched, setSearched] = useState(false);
  const [minPickupDate] = useState(() => new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 10));
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [licenceErr, setLicenceErr] = useState(false);
  const [promoCode, setPromoCode] = useState('');
  const [renting, setRenting] = useState<string | null>(null);
  const recent = useRecentSearches('car');

  // Load branches
  useEffect(() => {
    let alive = true;
    getCarBranches(city || undefined)
      .then(res => { if (alive) setBranches(res.data); })
      .catch(() => { if (alive) setError('Şubeler yüklenemedi.'); })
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

  // Return branches: same as pickup unless city changed
  const returnBranches = useMemo(
    () => branches.filter(b => !city || b.city === city),
    [branches, city],
  );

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
    setUnavailable([]);
    setSearched(false);
    setMessage('');
    setError('');
  }

  function pickRecent(e: CarRecent) {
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
    const q_returnBranchId = fromRecent?.returnBranchId ?? returnBranchId;
    const q_pickupDate = fromRecent ? fromRecent.pickupAt.slice(0, 10) : pickupDate;
    const q_returnDate = fromRecent ? fromRecent.returnAt.slice(0, 10) : returnDate;
    const q_pickupTime = fromRecent ? fromRecent.pickupAt.slice(11, 16) : pickupTime;
    const q_returnTime = fromRecent ? fromRecent.returnAt.slice(11, 16) : returnTime;
    if (!q_pickupBranchId || !q_returnBranchId) {
      setError('Giden ve dönüş şubelerini seçin.');
      return;
    }
    if (!q_pickupDate || !q_returnDate) {
      setError('Tarihleri seçin.');
      return;
    }
    const pickupAt = toLocalDateTime(q_pickupDate, q_pickupTime);
    const returnAt = toLocalDateTime(q_returnDate, q_returnTime);
    if (new Date(returnAt) <= new Date(pickupAt)) {
      setError('Dönüş tarihi giden tarihinden sonra olamalı.');
      return;
    }
    const leadError = pickupLeadError(pickupAt, Date.now());
    if (leadError) {
      setError(leadError);
      return;
    }
    const age = Number(driverAge);
    if (age < 18) {
      setError('Şoför yaşi en az 18 olmalıdır.');
      return;
    }

    setLoadingOffers(true);
    setError('');
    setMessage('');
    recent.save(fromRecent ?? {
      pickupBranchId: q_pickupBranchId, returnBranchId: q_returnBranchId, pickupAt, returnAt,
      pickupLabel: branches.find(b => b.id === q_pickupBranchId)?.name ?? q_pickupBranchId,
      returnLabel: branches.find(b => b.id === q_returnBranchId)?.name ?? q_returnBranchId,
    });
    try {
      const query = { pickupBranchId: q_pickupBranchId, returnBranchId: q_returnBranchId, pickupAt, returnAt, driverAge: age };
      const [res, notOffered] = await Promise.all([getCarOffers(query), getCarUnavailable(query)]);
      setOffers(res.data);
      setUnavailable(notOffered);
      setSearched(true);
    } catch (cause) {
      const apiError = cause as ApiError;
      setError(errorToMessage(apiError.code, 'Teklifler yüklenemedi.'));
    } finally {
      setLoadingOffers(false);
    }
  }

  function searchFreeDates(w: { pickupDate: string; pickupTime: string; returnDate: string; returnTime: string }) {
    pickRecent({
      pickupBranchId, returnBranchId,
      pickupLabel: branches.find(b => b.id === pickupBranchId)?.name ?? pickupBranchId,
      returnLabel: branches.find(b => b.id === returnBranchId)?.name ?? returnBranchId,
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
    const pickupAt = toLocalDateTime(pickupDate, pickupTime);
    const returnAt = toLocalDateTime(returnDate, returnTime);
    const age = Number(driverAge);

    setRenting(`${offer.category}-${offer.transmission}`);
    setError('');
    setLicenceErr(false);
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
        ...(promoCode.trim() ? { promoCode: normalizePromoCode(promoCode) } : {}),
      });
      router.push(`/orders?created=${encodeURIComponent(res.data.id)}`);
    } catch (cause) {
      const apiError = cause as ApiError;
      setLicenceErr(isLicenceCode(apiError.code));
      setError(licenceErrorMessage(apiError.code, apiError.message) ?? promoErrorMessage(apiError.code) ?? errorToMessage(apiError.code, 'Araç kiralanamadı.'));
    } finally {
      setRenting(null);
    }
  }

  const money = (val: number | null | undefined, currency: string) => {
    if (val == null) return '-';
    return new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(val);
  };

  return (
    <div className="space-y-space-md">
      <h2 className="text-xl font-semibold text-on-surface tracking-tight">Araç Kiralama</h2>

      {/* Search form */}
      <form noValidate onSubmit={searchOffers} className="grid gap-3 rounded-xl bg-surface-container-lowest p-4 shadow-sm md:grid-cols-3 lg:grid-cols-4">
        {/* City select */}
        <div>
          <label className="mb-1 block text-xs font-medium text-on-surface-variant">Şehir</label>
          <select value={city} onChange={e => { setCity(e.target.value); resetForm(); }}
            className="w-full rounded-lg bg-surface-container px-3 py-2 text-sm">
            <option value="">Tüm şehirler</option>
            {cities.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        {/* Pickup branch */}
        <div>
          <label className="mb-1 block text-xs font-medium text-on-surface-variant">Gidiş şubesi</label>
          <select value={pickupBranchId} onChange={e => { setPickupBranchId(e.target.value); setReturnBranchId(e.target.value); }}
            className="w-full rounded-lg bg-surface-container px-3 py-2 text-sm">
            <option value="">Şube seçin</option>
            {pickupBranches.map(b => <option key={b.id} value={b.id}>{b.name} ({b.city})</option>)}
          </select>
        </div>

        {/* Return branch */}
        <div>
          <label className="mb-1 block text-xs font-medium text-on-surface-variant">Dönüş şubesi</label>
          <select value={returnBranchId} onChange={e => setReturnBranchId(e.target.value)}
            className="w-full rounded-lg bg-surface-container px-3 py-2 text-sm">
            <option value="">Şube seçin</option>
            {returnBranches.map(b => <option key={b.id} value={b.id}>{b.name} ({b.city})</option>)}
          </select>
        </div>

        {/* Pickup date */}
        <div>
          <DateField label="Gidiş tarihi" value={pickupDate} onChange={setPickupDate} min={minPickupDate} />
        </div>

        {/* Pickup time */}
        <div>
          <label className="mb-1 block text-xs font-medium text-on-surface-variant">Gidiş saati</label>
          <select value={pickupTime} onChange={e => setPickupTime(e.target.value)}
            className="w-full rounded-lg bg-surface-container px-3 py-2 text-sm">
            {TIME_SLOTS.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>

        {/* Return date */}
        <div>
          <DateField label="Dönüş tarihi" value={returnDate} onChange={setReturnDate} min={pickupDate || minPickupDate} />
        </div>

        {/* Return time */}
        <div>
          <label className="mb-1 block text-xs font-medium text-on-surface-variant">Dönüş saati</label>
          <select value={returnTime} onChange={e => setReturnTime(e.target.value)}
            className="w-full rounded-lg bg-surface-container px-3 py-2 text-sm">
            {TIME_SLOTS.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>

        {/* Driver age */}
        <div>
          <label className="mb-1 block text-xs font-medium text-on-surface-variant">Şoför yaşi</label>
          <input type="number" min={18} max={99} value={driverAge} onChange={e => setDriverAge(e.target.value)}
            className="w-full rounded-lg bg-surface-container px-3 py-2 text-sm" />
        </div>

        <div className="flex items-end">
          <button className="w-full rounded-lg bg-tertiary px-4 py-2 text-sm font-medium text-on-tertiary">
            Ara
          </button>
        </div>
      </form>

      <RecentSearches kind="car" items={recent.items} onPick={pickRecent} onClear={recent.clear} />

      {/* Status messages */}
      {(error || message) && (
        <p className={`rounded-lg px-3 py-2 text-sm ${error ? 'bg-error-container text-on-error-container' : 'bg-success-container text-on-success-container'}`}>
          {error || message}
          {error && licenceErr && <> <Link href={LICENCE_PATH} className="font-medium underline">Ehliyetime git</Link></>}
        </p>
      )}

      {/* Loading */}
      {loadingBranches ? (
        <p className="py-12 text-center text-sm text-on-surface-variant">Şubeler yükleniyor...</p>
      ) : loadingOffers ? (
        <p className="py-12 text-center text-sm text-on-surface-variant">Teklifler aranıyor...</p>
      ) : offers.length === 0 && searched && unavailable.length > 0 ? (
        <div className="space-y-space-sm">
          <p className="text-sm text-on-surface-variant" data-testid="car-no-offers">Bu tarihlerde müsait araç yok. Aşağıda nedenleri ve en yakın müsait tarihler var.</p>
          <CarUnavailableCards items={unavailable} onSearchDates={searchFreeDates} />
        </div>
      ) : offers.length === 0 && searched ? (
        <p className="py-12 text-center text-sm text-on-surface-variant">Seçilen kriterlerde teklif bulunamadı. Şoför yaşı, şube veya tarihleri değiştirmeyi deneyin.</p>
      ) : (
        /* Offer cards */
        <div className="space-y-space-sm">
          {offers.map((offer, idx) => (
            <div key={`${offer.category}-${offer.transmission}-${idx}`}
              className="rounded-xl bg-surface-container-lowest p-4 shadow-sm">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-base font-bold text-on-surface">{offer.exampleModel}</p>
                  <p className="text-xs text-on-surface-variant mt-1">
                    {CATEGORY_LABEL[offer.category]} · {TRANSMISSION_LABEL[offer.transmission]} · {FUEL_LABEL[offer.fuelType]} · {offer.seatCount} koltuk
                  </p>
                </div>
                <p className="num-strong text-lg text-primary">{money(offer.totalAmount, offer.currency)}</p>
              </div>
              <div className="mt-3">
                <PromoCodeField vertical="ARAÇ" supplierOrganizationId={offer.organizationId} grossAmount={offer.totalAmount}
                  currency={offer.currency} code={promoCode} onCodeChange={setPromoCode} />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-on-surface-variant">
                <p>Günlük: <span className="font-medium text-on-surface">{money(offer.dailyRate, offer.currency)}</span></p>
                <p>Süre: <span className="font-medium text-on-surface">{offer.chargeableDays} gün</span></p>
                {offer.oneWayFee > 0 && (
                  <p>Tek yön ücreti: <span className="font-medium text-on-surface">{money(offer.oneWayFee, offer.currency)}</span></p>
                )}
                <p>Depozito: <span className="font-medium text-on-surface">{money(offer.depositAmount, offer.currency)}</span></p>
                <p>Kilometre: <span className="font-medium text-on-surface">{offer.kmLimitPerDay == null ? 'Sınırsız km' : `${offer.kmLimitPerDay} km/gün`}</span></p>
                {offer.extraKmFee != null && (
                  <p>Ek km ücreti: <span className="font-medium text-on-surface">{money(offer.extraKmFee, offer.currency)}</span></p>
                )}
                <p>Min yaş: <span className="font-medium text-on-surface">{offer.minDriverAge}</span></p>
                <p>Min ehliyet: <span className="font-medium text-on-surface">{offer.minLicenseYears} yıl</span></p>
              </div>

              {/* Yetki belgesi */}
              {offer.authorizationDocumentNumber && (
                <p className="mt-2 text-xs text-on-surface-variant">
                  Yetki belgesi no: {offer.authorizationDocumentNumber}
                </p>
              )}

              {/* Pickup/return info */}
              <div className="mt-2 flex items-center gap-4 text-xs text-on-surface-variant">
                <span>Gidiş: {formatLocalDateTime(toLocalDateTime(pickupDate, pickupTime))}</span>
                <span>Dönüş: {formatLocalDateTime(toLocalDateTime(returnDate, returnTime))}</span>
              </div>

              <div className="mt-3 flex justify-end">
                <button disabled={renting !== null} onClick={() => bookOffer(offer)}
                  className="min-h-11 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary disabled:opacity-50">
                  {renting === `${offer.category}-${offer.transmission}` ? 'Kiralanıyor...' : 'Kirala'}
                </button>
                <span className="ml-2"><AddToCartButton disabled={renting !== null} build={() => ({
                  vertical: 'CAR', label: `${offer.exampleModel}, ${formatLocalDateTime(toLocalDateTime(pickupDate, pickupTime))} - ${formatLocalDateTime(toLocalDateTime(returnDate, returnTime))}`, amount: offer.totalAmount,
                  currency: offer.currency, request: {
                    pickupBranchId: offer.pickupBranchId, returnBranchId: offer.returnBranchId, category: offer.category,
                    transmission: offer.transmission, pickupAt: toLocalDateTime(pickupDate, pickupTime),
                    returnAt: toLocalDateTime(returnDate, returnTime), driverAge: Number(driverAge),
                  },
                })} /></span>
              </div>
            </div>
          ))}
          {searched && unavailable.length > 0 && (
            <CarUnavailableCards items={unavailable} title="Bu tarihlerde dolu olanlar" onSearchDates={searchFreeDates} />
          )}
        </div>
      )}
    </div>
  );
}

export default function VehiclesPage() {
  return <Suspense fallback={<p className="text-sm text-on-surface-variant">Yükleniyor...</p>}><VehiclesContent /></Suspense>;
}