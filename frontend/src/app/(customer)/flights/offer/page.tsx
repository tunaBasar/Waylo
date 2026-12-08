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
  CABIN_LABEL, DUPLICATE_IDENTITY_MESSAGE, flightCartLabel, flightErrorMessage, formatCountdown, getAvailableSeats, getFlightOffer,
  groupTotalText, isValidPassengerName, mustSearchAgain, parseAdults, postFlightGroupOrder, postFlightOrder, secondsLeft,
  seatsForCabin, seatsUpToPrice, seatTakenByOther,
} from '@/lib/flight';
import type { AvailableSeat, FlightOffer, FlightPassengerInput } from '@/lib/flight';
import {
  NATIONALITIES, duplicateIdentityIndex, filterNationalities, identityError, identityPayload, type IdentityType,
} from '@/lib/identity';
import { istanbulDay } from '@/lib/plan';
import { usePlan } from '../../plan/usePlan';
import { PromoCodeField } from '@/components/PromoCodeField';
import { normalizePromoCode, promoErrorMessage, serviceFeeApi } from '@/lib/pricing';
import { carrierAgentLines, effectiveFee, SERVICE_FEE_NOT_REFUNDED, SERVICE_FEE_TOTAL_LABEL, serviceFeeLabel, serviceFeeTotal } from '@/lib/service-fee';
import { durationText, travelMinutes } from '@/lib/travel-time';
import { safeBack } from '@/lib/flight-round';
import { platformPolicyText } from '@/lib/cancellation';
import { usePlatformPolicies } from '@/lib/use-platform-policies';

const dateTime = (iso: string) => new Date(iso).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
const money = (v: number, currency: string) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(v);
const NAME_ERROR = 'Ad ve soyad yalnızca harf içermeli, kimlikteki gibi yazın.';

/** Form state of one passenger. Names are null until edited (passenger 1 shows the account prefill meanwhile). Identity values are personal data: component state only, never persisted. */
interface Pax {
  first: string | null;
  last: string | null;
  identityType: IdentityType;
  identityNumber: string;
  nationality: string;
  nationalityQuery: string;
  seat: string;
}
const EMPTY_PAX: Pax = { first: null, last: null, identityType: 'TCKN', identityNumber: '', nationality: '', nationalityQuery: '', seat: '' };

function PassengerCard({ index, pax, firstName, lastName, seats, currency, chosenSeats, onChange }: {
  index: number; pax: Pax; firstName: string; lastName: string; seats: AvailableSeat[]; currency: string; chosenSeats: string[];
  onChange: (patch: Partial<Pax>) => void;
}) {
  const uid = useId();
  const idErr = pax.identityNumber.trim() ? identityError(pax) : null;
  return (
    <fieldset className="grid gap-3 rounded-lg border border-outline-variant p-3 md:grid-cols-2">
      <legend className="px-1 text-sm font-semibold text-on-surface">{index + 1}. yolcu</legend>
      <div>
        <label htmlFor={`${uid}-first`} className="mb-1 block text-xs font-medium text-on-surface-variant">Ad (kimlikteki gibi)</label>
        <input id={`${uid}-first`} value={firstName} onChange={e => onChange({ first: e.target.value })} maxLength={80} required className="w-full rounded-lg bg-surface-container px-3 py-2 text-sm" />
      </div>
      <div>
        <label htmlFor={`${uid}-last`} className="mb-1 block text-xs font-medium text-on-surface-variant">Soyad (kimlikteki gibi)</label>
        <input id={`${uid}-last`} value={lastName} onChange={e => onChange({ last: e.target.value })} maxLength={80} required className="w-full rounded-lg bg-surface-container px-3 py-2 text-sm" />
      </div>
      <div className="md:col-span-2">
        <div className="flex flex-wrap items-center gap-2">
          {pax.identityType === 'TCKN' ? (
            <>
              <label htmlFor={`${uid}-id`} className="sr-only">{index + 1}. yolcu T.C. Kimlik No</label>
              <input id={`${uid}-id`} value={pax.identityNumber} inputMode="numeric" autoComplete="off" maxLength={11} placeholder="T.C. Kimlik No"
                onChange={e => onChange({ identityNumber: e.target.value.replace(/\D/g, '') })}
                className="min-w-[160px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
            </>
          ) : (
            <>
              <label htmlFor={`${uid}-id`} className="sr-only">{index + 1}. yolcu Pasaport No</label>
              <input id={`${uid}-id`} value={pax.identityNumber} autoComplete="off" maxLength={20} placeholder="Pasaport No"
                onChange={e => onChange({ identityNumber: e.target.value })}
                className="min-w-[140px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
              <label htmlFor={`${uid}-nat`} className="sr-only">{index + 1}. yolcu Uyruk</label>
              <input id={`${uid}-nat`} value={pax.nationalityQuery} list={`${uid}-natlist`} placeholder="Uyruk ara" autoComplete="off"
                onChange={e => {
                  const q = e.target.value;
                  const hit = filterNationalities(q).find(n => n.name.toLocaleLowerCase('en') === q.trim().toLocaleLowerCase('en'));
                  onChange({ nationalityQuery: q, nationality: hit ? hit.code : '' });
                }}
                className="min-w-[160px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
              <datalist id={`${uid}-natlist`}>
                {(pax.nationalityQuery ? filterNationalities(pax.nationalityQuery) : NATIONALITIES).map(n => <option key={n.code} value={n.name} />)}
              </datalist>
            </>
          )}
          <label htmlFor={`${uid}-foreign`} className="flex items-center gap-1 text-xs text-on-surface-variant">
            <input id={`${uid}-foreign`} type="checkbox" checked={pax.identityType === 'PASSPORT'}
              onChange={e => onChange({ identityType: e.target.checked ? 'PASSPORT' : 'TCKN', identityNumber: '', nationality: '', nationalityQuery: '' })} />
            T.C. vatandaşı değilim
          </label>
        </div>
        {idErr && <p className="mt-1 text-xs text-error">{idErr}</p>}
      </div>
      {seats.length > 0 && (
        <div className="md:col-span-2">
          <label htmlFor={`${uid}-seat`} className="mb-1 block text-xs font-medium text-on-surface-variant">Koltuk (isteğe bağlı)</label>
          <select id={`${uid}-seat`} value={pax.seat} onChange={e => onChange({ seat: e.target.value })} className="w-full rounded-lg bg-surface-container px-3 py-2 text-sm">
            <option value="">Otomatik ata</option>
            {seats.map(s => (
              <option key={s.seatNumber} value={s.seatNumber} disabled={seatTakenByOther(chosenSeats, index, s.seatNumber)}>
                {s.seatNumber} · {money(s.price, currency)}
              </option>
            ))}
          </select>
        </div>
      )}
    </fieldset>
  );
}

function OfferContent() {
  const rules = usePlatformPolicies();
  const params = useSearchParams();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const offerId = params.get('id') ?? '';
  const adults = parseAdults(params.get('adults'));
  const backHref = safeBack(params.get('back'));
  const { plan } = usePlan();
  const [added, setAdded] = useState(false);
  const [offer, setOffer] = useState<FlightOffer | null>(null);
  const [seats, setSeats] = useState<AvailableSeat[]>([]);
  const [pax, setPax] = useState<Pax[]>([]);
  const prefill = passengerPrefill(user, authLoading);
  const list = Array.from({ length: adults }, (_, i) => pax[i] ?? EMPTY_PAX);
  const firstOf = (i: number) => shownValue(list[i].first, i === 0 ? prefill?.firstName ?? '' : '');
  const lastOf = (i: number) => shownValue(list[i].last, i === 0 ? prefill?.lastName ?? '' : '');
  function patchPax(i: number, patch: Partial<Pax>) {
    setPax(prev => Array.from({ length: adults }, (_, k) => (k === i ? { ...(prev[k] ?? EMPTY_PAX), ...patch } : (prev[k] ?? EMPTY_PAX))));
  }
  const [error, setError] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [feePerPax, setFeePerPax] = useState(0);

  // FLIGHT-AGENT 1.2: the fee is shown before payment; the order applies the fee in effect when it is created
  useEffect(() => {
    let alive = true;
    serviceFeeApi.publicFlight().then(f => { if (alive) setFeePerPax(effectiveFee(f)); }).catch(() => { /* line hidden, order still states the fee */ });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!offerId) return;
    let alive = true;
    getFlightOffer(offerId, adults)
      .then(async res => {
        if (!alive) return;
        setOffer(res.data);
        try {
          const s = await getAvailableSeats(res.data.flightNumber);
          if (alive) setSeats(seatsUpToPrice(seatsForCabin(s.data, res.data.cabin), res.data.totalAmount));
        } catch { /* seat choice is optional */ }
      })
      .catch(cause => {
        if (!alive) return;
        const code = (cause as ApiError).code;
        setExpired(mustSearchAgain(code));
        setError(flightErrorMessage(code, 'Teklif yüklenemedi.'));
      });
    return () => { alive = false; };
  }, [offerId, adults]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const left = useMemo(() => (offer ? secondsLeft(offer.expiresAt, now) : 0), [offer, now]);
  const timedOut = offer != null && left === 0;
  const chosenSeats = list.map(p => p.seat);

  /** Validated passengers for the order, or an error text. */
  function collectPassengers(): { passengers: FlightPassengerInput[] } | { error: string } {
    const out: FlightPassengerInput[] = [];
    for (let i = 0; i < adults; i++) {
      const p = list[i];
      const first = firstOf(i), last = lastOf(i);
      const who = adults > 1 ? `${i + 1}. yolcu: ` : '';
      if (!isValidPassengerName(first) || !isValidPassengerName(last)) return { error: `${who}${NAME_ERROR}` };
      const idErr = identityError(p);
      if (idErr) return { error: `${who}${idErr}` };
      out.push({ firstName: first.trim(), lastName: last.trim(), ...identityPayload(p), ...(p.seat ? { seatNumber: p.seat } : {}) });
    }
    if (duplicateIdentityIndex(list) >= 0) return { error: DUPLICATE_IDENTITY_MESSAGE };
    return { passengers: out };
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!offer) return;
    if (authLoading) return; // F78: session not read yet, never bounce a member through /login
    if (!user) { router.push(currentLoginUrl()); return; }
    const got = collectPassengers();
    if ('error' in got) { setError(got.error); return; }
    setBusy(true);
    setError('');
    try {
      const promo = promoCode.trim() ? normalizePromoCode(promoCode) : undefined;
      const res = adults === 1
        ? await postFlightOrder({
          offerId: offer.offerId,
          seatNumber: got.passengers[0].seatNumber,
          passengerFirstName: got.passengers[0].firstName,
          passengerLastName: got.passengers[0].lastName,
          identityType: got.passengers[0].identityType,
          identityNumber: got.passengers[0].identityNumber,
          ...(got.passengers[0].nationality ? { nationality: got.passengers[0].nationality } : {}),
          ...(promo ? { promoCode: promo } : {}),
        })
        : await postFlightGroupOrder(offer.offerId, got.passengers, promo);
      router.push(`/orders?created=${encodeURIComponent(res.data.id)}`);
    } catch (cause) {
      const code = (cause as ApiError).code;
      setExpired(mustSearchAgain(code));
      setError(promoErrorMessage(code) ?? flightErrorMessage(code, 'Sipariş oluşturulamadı.'));
    } finally {
      setBusy(false);
    }
  }

  if (!offerId) return <p className="py-12 text-center text-sm text-on-surface-variant">Teklif seçilmedi. <Link href="/flights" className="text-primary underline">Uçuş ara</Link></p>;

  return (
    <div className="space-y-space-md">
      <h2 className="text-xl font-semibold text-on-surface tracking-tight">Yolcu Bilgileri</h2>
      {error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      {expired && <Link href="/flights" className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary">Yeniden ara</Link>}
      {offer && (
        <>
          <div className="rounded-xl bg-surface-container-lowest p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-lg font-bold text-on-surface">{offer.flightNumber} · {offer.departureAirport} - {offer.arrivalAirport}</p>
              <div className="text-right">
                <p className="text-lg font-bold text-primary">{money(offer.totalAmount, offer.currency)}</p>
                <p className="text-xs text-on-surface-variant">kişi başı</p>
              </div>
            </div>
            <p className="mt-1 text-xs text-on-surface-variant">{offer.airline} · {CABIN_LABEL[offer.cabin] ?? offer.cabin}</p>
            {carrierAgentLines(offer.airline).map(l => <p key={l} className="text-xs text-on-surface-variant" data-testid="flight-carrier-agent">{l}</p>)}
            <p className="mt-1 text-xs text-on-surface-variant">Kalkış {dateTime(offer.departureTime)} · Varış {dateTime(offer.arrivalTime)} · {durationText(travelMinutes(offer.departureTime, offer.arrivalTime))} · Aktarmasız</p>
            {adults > 1 && <p className="mt-1 text-sm font-semibold text-on-surface">{groupTotalText(adults, offer.groupTotal, offer.currency)}</p>}
            <p className="mt-1 text-xs text-on-surface-variant" data-testid="flight-cancel-rule">{platformPolicyText('FLIGHT', rules.FLIGHT, offer.departureTime)}{feePerPax > 0 ? ` ${SERVICE_FEE_NOT_REFUNDED}` : ''}</p>
            <p className={`mt-2 text-xs font-medium ${timedOut ? 'text-error' : 'text-on-surface-variant'}`}>
              {timedOut ? 'Teklifin süresi doldu' : `Teklif ${formatCountdown(left)} daha geçerli`}
            </p>
          </div>
          {timedOut ? (
            <Link href="/flights" className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary">Yeniden ara</Link>
          ) : (
            <form onSubmit={submit} className="space-y-3 rounded-xl bg-surface-container-lowest p-4 shadow-sm">
              {list.map((p, i) => (
                <PassengerCard key={i} index={i} pax={p} firstName={firstOf(i)} lastName={lastOf(i)} seats={seats}
                  currency={offer.currency} chosenSeats={chosenSeats} onChange={patch => patchPax(i, patch)} />
              ))}
              <div>
                <PromoCodeField vertical="UÇUŞ" grossAmount={offer.groupTotal} currency={offer.currency} code={promoCode} onCodeChange={setPromoCode} />
              </div>
              <div>
                {feePerPax > 0 && (
                  <p className="mb-1 flex justify-between text-sm text-on-surface-variant" data-testid="flight-service-fee">
                    <span>{serviceFeeLabel(feePerPax)}</span><span>{money(serviceFeeTotal(feePerPax, adults), offer.currency)}</span>
                  </p>
                )}
                <p className="mb-2 text-sm font-semibold text-on-surface">
                  {feePerPax > 0 ? SERVICE_FEE_TOTAL_LABEL : 'Toplam'}: {money(offer.groupTotal + serviceFeeTotal(feePerPax, adults), offer.currency)}
                </p>
                <button disabled={busy} className="w-full rounded-lg bg-tertiary px-4 py-2 text-sm font-medium text-on-tertiary disabled:opacity-60">
                  {busy ? 'Sipariş oluşturuluyor...' : 'Sipariş Oluştur ve Öde'}
                </button>
                <div className="mt-2">
                  <AddToCartButton disabled={busy} onAdded={() => setAdded(true)} build={() => {
                    const got = collectPassengers();
                    if ('error' in got) { setError(got.error); return null; }
                    return {
                      vertical: 'FLIGHT', label: flightCartLabel(offer, adults), amount: offer.groupTotal,
                      currency: offer.currency, expiresAt: offer.expiresAt,
                      trip: { flightNumber: offer.flightNumber, departureDate: istanbulDay(offer.departureTime), cabin: offer.cabin, passengers: adults },
                      request: { offerId: offer.offerId, flightPassengers: got.passengers },
                    };
                  }} />
                </div>
                {added && plan?.hotel && plan.transport === 'FLIGHT' && (
                  <div className="mt-3">
                    <Link href="/plan/transport" className="inline-flex min-h-11 items-center rounded-xl bg-primary px-5 text-sm font-medium text-on-primary">Plana dön: ulaşım</Link>
                  </div>
                )}
                {added && backHref && (
                  <div className="mt-3">
                    <Link href={backHref} data-testid="back-to-results" className="inline-flex min-h-11 items-center rounded-xl border border-outline-variant px-5 text-sm font-medium text-primary">Sonuçlara dön</Link>
                  </div>
                )}
                <p className="mt-2 text-xs text-on-surface-variant">Siparişten sonra ödemeyi Siparişlerim sayfasından yaparsınız.</p>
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
