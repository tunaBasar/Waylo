'use client';

import { AddToCartButton } from '@/components/AddToCartButton';
import { currentLoginUrl } from '@/lib/surface';
import { FormEvent, Suspense, useId, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { passengerPrefill, shownValue } from '@/lib/passenger-prefill';
import { ApiError } from '@/lib/api';
import {
  CABIN_LABEL, flightErrorMessage, formatCountdown, getAvailableSeats, getFlightOffer, isValidPassengerName,
  mustSearchAgain, postFlightOrder, secondsLeft, seatsForCabin,
} from '@/lib/flight';
import type { AvailableSeat, FlightOffer } from '@/lib/flight';
import {
  NATIONALITIES, filterNationalities, identityError, identityPayload, type IdentityType,
} from '@/lib/identity';
import { istanbulDay } from '@/lib/plan';
import { usePlan } from '../../plan/usePlan';
import { PromoCodeField } from '@/components/PromoCodeField';
import { normalizePromoCode, promoErrorMessage } from '@/lib/pricing';

const dateTime = (iso: string) => new Date(iso).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
const money = (v: number, currency: string) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(v);

function OfferContent() {
  const params = useSearchParams();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const offerId = params.get('id') ?? '';
  const uid = useId();
  const { plan } = usePlan();
  const [added, setAdded] = useState(false);
  const [offer, setOffer] = useState<FlightOffer | null>(null);
  const [seats, setSeats] = useState<AvailableSeat[]>([]);
  const [seat, setSeat] = useState('');
  const [typedFirst, setFirstName] = useState<string | null>(null);
  const [typedLast, setLastName] = useState<string | null>(null);
  const prefill = passengerPrefill(user, authLoading);
  const firstName = shownValue(typedFirst, prefill?.firstName ?? '');
  const lastName = shownValue(typedLast, prefill?.lastName ?? '');
  // Identity values are personal data: component state only, never persisted.
  const [identityType, setIdentityType] = useState<IdentityType>('TCKN');
  const [identityNumber, setIdentityNumber] = useState('');
  const [nationality, setNationality] = useState('');
  const [nationalityQuery, setNationalityQuery] = useState('');
  const [error, setError] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!offerId) return;
    let alive = true;
    getFlightOffer(offerId)
      .then(async res => {
        if (!alive) return;
        setOffer(res.data);
        try {
          const s = await getAvailableSeats(res.data.flightNumber);
          if (alive) setSeats(seatsForCabin(s.data, res.data.cabin));
        } catch { /* seat choice is optional */ }
      })
      .catch(cause => {
        if (!alive) return;
        const code = (cause as ApiError).code;
        setExpired(mustSearchAgain(code));
        setError(flightErrorMessage(code, 'Teklif yuklenemedi.'));
      });
    return () => { alive = false; };
  }, [offerId]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const left = useMemo(() => (offer ? secondsLeft(offer.expiresAt, now) : 0), [offer, now]);
  const timedOut = offer != null && left === 0;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!offer) return;
    if (authLoading) return; // F78: session not read yet, never bounce a member through /login
    if (!user) { router.push(currentLoginUrl()); return; }
    if (!isValidPassengerName(firstName) || !isValidPassengerName(lastName)) {
      setError('Ad ve soyad yalnizca harf icermeli, kimlikteki gibi yazin.');
      return;
    }
    const idErr = identityError({ identityType, identityNumber, nationality });
    if (idErr) { setError(idErr); return; }
    setBusy(true);
    setError('');
    try {
      const res = await postFlightOrder({
        offerId: offer.offerId,
        seatNumber: seat || undefined,
        passengerFirstName: firstName.trim(),
        passengerLastName: lastName.trim(),
        ...identityPayload({ identityType, identityNumber, nationality }),
        ...(promoCode.trim() ? { promoCode: normalizePromoCode(promoCode) } : {}),
      });
      router.push(`/orders?created=${encodeURIComponent(res.data.id)}`);
    } catch (cause) {
      const code = (cause as ApiError).code;
      setExpired(mustSearchAgain(code));
      setError(promoErrorMessage(code) ?? flightErrorMessage(code, 'Siparis olusturulamadi.'));
    } finally {
      setBusy(false);
    }
  }

  if (!offerId) return <p className="py-12 text-center text-sm text-on-surface-variant">Teklif secilmedi. <Link href="/flights" className="text-primary underline">Ucus ara</Link></p>;

  return (
    <div className="space-y-space-md">
      <h2 className="text-xl font-semibold text-on-surface tracking-tight">Yolcu Bilgileri</h2>
      {error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      {expired && <Link href="/flights" className="inline-block rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary">Yeniden ara</Link>}
      {offer && (
        <>
          <div className="rounded-xl bg-surface-container-lowest p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-lg font-bold text-on-surface">{offer.flightNumber} · {offer.departureAirport} - {offer.arrivalAirport}</p>
              <p className="text-lg font-bold text-primary">{money(offer.totalAmount, offer.currency)}</p>
            </div>
            <p className="mt-1 text-xs text-on-surface-variant">{offer.airline} · {CABIN_LABEL[offer.cabin] ?? offer.cabin}</p>
            <p className="mt-1 text-xs text-on-surface-variant">Kalkis {dateTime(offer.departureTime)} · Varis {dateTime(offer.arrivalTime)}</p>
            <p className={`mt-2 text-xs font-medium ${timedOut ? 'text-error' : 'text-on-surface-variant'}`}>
              {timedOut ? 'Teklifin suresi doldu' : `Teklif ${formatCountdown(left)} daha gecerli`}
            </p>
          </div>
          {timedOut ? (
            <Link href="/flights" className="inline-block rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary">Yeniden ara</Link>
          ) : (
            <form onSubmit={submit} className="grid gap-3 rounded-xl bg-surface-container-lowest p-4 shadow-sm md:grid-cols-2">
              <div>
                <label htmlFor={`${uid}-first`} className="mb-1 block text-xs font-medium text-on-surface-variant">Ad (kimlikteki gibi)</label>
                <input id={`${uid}-first`} value={firstName} onChange={e => setFirstName(e.target.value)} maxLength={80} required className="w-full rounded-lg bg-surface-container px-3 py-2 text-sm" />
              </div>
              <div>
                <label htmlFor={`${uid}-last`} className="mb-1 block text-xs font-medium text-on-surface-variant">Soyad (kimlikteki gibi)</label>
                <input id={`${uid}-last`} value={lastName} onChange={e => setLastName(e.target.value)} maxLength={80} required className="w-full rounded-lg bg-surface-container px-3 py-2 text-sm" />
              </div>
              <div className="md:col-span-2">
                <div className="flex flex-wrap items-center gap-2">
                  {identityType === 'TCKN' ? (
                    <input value={identityNumber} inputMode="numeric" autoComplete="off" maxLength={11} placeholder="T.C. Kimlik No"
                      aria-label="T.C. Kimlik No" onChange={e => setIdentityNumber(e.target.value.replace(/\D/g, ''))}
                      className="min-w-[160px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
                  ) : (
                    <>
                      <input value={identityNumber} autoComplete="off" maxLength={20} placeholder="Pasaport No" aria-label="Pasaport No"
                        onChange={e => setIdentityNumber(e.target.value)}
                        className="min-w-[140px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
                      <input value={nationalityQuery} list="flight-nat" placeholder="Uyruk ara" autoComplete="off" aria-label="Uyruk"
                        onChange={e => {
                          const q = e.target.value;
                          const hit = filterNationalities(q).find(n => n.name.toLocaleLowerCase('en') === q.trim().toLocaleLowerCase('en'));
                          setNationalityQuery(q);
                          setNationality(hit ? hit.code : '');
                        }}
                        className="min-w-[160px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
                      <datalist id="flight-nat">
                        {(nationalityQuery ? filterNationalities(nationalityQuery) : NATIONALITIES).map(n => <option key={n.code} value={n.name} />)}
                      </datalist>
                    </>
                  )}
                  <label className="flex items-center gap-1 text-xs text-on-surface-variant">
                    <input type="checkbox" checked={identityType === 'PASSPORT'}
                      onChange={e => { setIdentityType(e.target.checked ? 'PASSPORT' : 'TCKN'); setIdentityNumber(''); setNationality(''); setNationalityQuery(''); }} />
                    T.C. vatandasi degilim
                  </label>
                </div>
                {identityNumber.trim() && identityError({ identityType, identityNumber, nationality }) && (
                  <p className="mt-1 text-xs text-error">{identityError({ identityType, identityNumber, nationality })}</p>
                )}
              </div>
              {seats.length > 0 && (
                <div className="md:col-span-2">
                  <label htmlFor={`${uid}-seat`} className="mb-1 block text-xs font-medium text-on-surface-variant">Koltuk (istege bagli)</label>
                  <select id={`${uid}-seat`} value={seat} onChange={e => setSeat(e.target.value)} className="w-full rounded-lg bg-surface-container px-3 py-2 text-sm">
                    <option value="">Otomatik ata</option>
                    {seats.map(s => <option key={s.seatNumber} value={s.seatNumber}>{s.seatNumber} · {money(s.price, offer.currency)}</option>)}
                  </select>
                </div>
              )}
              <div className="md:col-span-2">
                <PromoCodeField vertical="UÇUŞ" grossAmount={offer.totalAmount} currency={offer.currency} code={promoCode} onCodeChange={setPromoCode} />
              </div>
              <div className="md:col-span-2">
                <button disabled={busy} className="w-full rounded-lg bg-tertiary px-4 py-2 text-sm font-medium text-on-tertiary disabled:opacity-60">
                  {busy ? 'Siparis olusturuluyor...' : 'Siparis Olustur ve Ode'}
                </button>
                <div className="mt-2">
                  <AddToCartButton disabled={busy} onAdded={() => setAdded(true)} build={() => {
                    if (!isValidPassengerName(firstName) || !isValidPassengerName(lastName)) {
                      setError('Ad ve soyad yalnizca harf icermeli, kimlikteki gibi yazin.');
                      return null;
                    }
                    const idErr = identityError({ identityType, identityNumber, nationality });
                    if (idErr) { setError(idErr); return null; }
                    return {
                      vertical: 'FLIGHT', label: `${offer.flightNumber} ${firstName.trim()} ${lastName.trim()}`, amount: offer.totalAmount,
                      currency: offer.currency, expiresAt: offer.expiresAt,
                      trip: { flightNumber: offer.flightNumber, departureDate: istanbulDay(offer.departureTime), cabin: offer.cabin },
                      request: { offerId: offer.offerId, ...(seat ? { seatNumber: seat } : {}), passengerFirstName: firstName.trim(), passengerLastName: lastName.trim(), ...identityPayload({ identityType, identityNumber, nationality }) },
                    };
                  }} />
                </div>
                {added && plan?.hotel && plan.transport === 'FLIGHT' && (
                  <div className="mt-3">
                    <Link href="/plan/transport" className="inline-flex min-h-11 items-center rounded-xl bg-primary px-5 text-sm font-medium text-on-primary">Plana don: ulasim</Link>
                  </div>
                )}
                <p className="mt-2 text-xs text-on-surface-variant">Siparisten sonra odemeyi Siparislerim sayfasindan yaparsiniz.</p>
              </div>
            </form>
          )}
        </>
      )}
    </div>
  );
}

export default function FlightOfferPage() {
  return <Suspense fallback={null}><OfferContent /></Suspense>;
}
