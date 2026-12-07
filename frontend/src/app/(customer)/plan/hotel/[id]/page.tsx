'use client';

import { cityCountryLine } from '@/lib/country';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { api, ApiError, ADMIN_CANNOT_PURCHASE_MESSAGE } from '@/lib/api';
import type { Hotel } from '@/lib/types';
import { emptyReasonText, hotelStayApi, todayIso, type AvailableOffer, type EmptyReason, type StayQuery } from '@/lib/hotel-stay';
import { formatCurrency } from '@/lib/utils';
import { hotelCoverUrl } from '@/lib/hotel-media';
import { CoverCredit } from '@/components/CoverCredit';
import { MEAL_PLAN_LABEL } from '@/lib/partner';
import { offerPolicyText } from '@/lib/cancellation';
import { ShareButton } from '@/components/ShareButton';
import { useAuth } from '@/lib/auth';
import { currentLoginUrl } from '@/lib/surface';
import {
  clickDay, dayCellLabel, hotelInCart, isDayClickable, parseFrom, planApi, planErrorText,
  planUrl, stayText, type CalendarDay, type StayRange,
} from '@/lib/plan';
import { useCartItems, usePlan } from '../../usePlan';
import { recordRecentHotel } from '@/lib/recent-hotels';

import { DateRangePicker } from '@/components/calendar/DateRangePicker';
import { nightsTotal, priceChip, rangeSummary, formatDmy } from '@/components/calendar/calendar-utils';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

interface Offers { key: string; offers: AvailableOffer[]; emptyReason: EmptyReason | null; error: string | null }

export default function PlanHotelPage() {
  const params = useParams();
  const id = params?.id as string;
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { plan, loaded, setPlan } = usePlan();
  const cart = useCartItems();
  const [today] = useState(todayIso);
  const adults = plan?.adults ?? 2;
  const from = parseFrom(plan?.from, today);

  const [hotel, setHotel] = useState<Hotel | null>(null);
  const [hotelError, setHotelError] = useState<string | null>(null);
  const [days, setDays] = useState<{ key: string; list: CalendarDay[]; error: string | null } | null>(null);
  const [range, setRange] = useState<StayRange>({ checkIn: null, checkOut: null });
  const [rangeErr, setRangeErr] = useState<string | null>(null);
  const [cleared, setCleared] = useState(false);
  const [offers, setOffers] = useState<Offers | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  // A stay already in the plan for this hotel is shown again after a reload.
  const planStay = plan?.hotel?.id === id && plan.checkIn && plan.checkOut ? { checkIn: plan.checkIn, checkOut: plan.checkOut } : null;
  const shownRange: StayRange = range.checkIn || cleared ? range : (planStay ?? range);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    api.get<Hotel>(`/api/hotels/${encodeURIComponent(id)}`)
      .then(res => {
        if (!alive) return;
        setHotel(res.data);
        recordRecentHotel({ id: res.data.id, name: res.data.name, city: res.data.city, coverUrl: hotelCoverUrl(API_BASE, res.data), coverCredit: res.data.coverCredit });
      })
      .catch((err: unknown) => { if (alive) setHotelError(err instanceof ApiError && err.status === 404 ? 'Bu otel şu anda yayında değil.' : 'Otel yüklenemedi.'); });
    return () => { alive = false; };
  }, [id]);

  const calKey = `${id}|${from}|${adults}`;
  useEffect(() => {
    if (!id || !loaded) return;
    let alive = true;
    planApi.calendar(id, { from, adults })
      .then(res => { if (alive) setDays({ key: calKey, list: res.data ?? [], error: null }); })
      .catch((err: unknown) => { if (alive) setDays({ key: calKey, list: [], error: err instanceof ApiError ? planErrorText(err.code, err.message) : err instanceof Error ? err.message : 'Takvim yüklenemedi.' }); });
    return () => { alive = false; };
  }, [id, from, adults, loaded, calKey]);

  const stay: StayQuery | null = shownRange.checkIn && shownRange.checkOut
    ? { checkIn: shownRange.checkIn, checkOut: shownRange.checkOut, rooms: 1, adults, childrenAges: [] } : null;
  const stayKey = stay ? `${id}|${stay.checkIn}|${stay.checkOut}|${adults}` : null;

  useEffect(() => {
    if (!stay || !stayKey || !hotel) return;
    let alive = true;
    hotelStayApi.availability(id, stay)
      .then(res => { if (alive) setOffers({ key: stayKey, offers: res.data.offers, emptyReason: res.data.emptyReason ?? null, error: null }); })
      .catch((err: unknown) => { if (alive) setOffers({ key: stayKey, offers: [], emptyReason: null, error: err instanceof Error ? err.message : 'Teklifler yüklenemedi.' }); });
    return () => { alive = false; };
    // stay is derived from stayKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stayKey, hotel, id]);

  const calendar = days && days.key === calKey ? days : null;
  const dayMap = useMemo(() => new Map((calendar?.list ?? []).map(d => [d.date, d] as const)), [calendar]);
  const prices = useMemo(() => {
    const out: Record<string, number> = {};
    for (const d of calendar?.list ?? []) if (d.available && d.price) out[d.date] = d.price.amount;
    return out;
  }, [calendar]);
  const currency = (calendar?.list ?? []).find(d => d.price)?.price?.currency ?? 'TRY';
  const calList = calendar?.list ?? [];
  const windowMin = calList[0]?.date;
  const windowMax = calList[calList.length - 1]?.date;
  const total = shownRange.checkIn && shownRange.checkOut ? nightsTotal(prices, shownRange.checkIn, shownRange.checkOut) : null;
  const currentOffers = offers && offers.key === stayKey ? offers : null;
  const inCart = hotel ? hotelInCart(cart, hotel.name) : false;

  function click(day: CalendarDay) {
    if (!calendar) return;
    const r = clickDay(shownRange, day, calendar.list);
    setRange(r.range);
    setCleared(false);
    setRangeErr(r.error);
    setQuoteError(null);
    if (hotel && r.range.checkIn && r.range.checkOut) {
      setPlan({ city: hotel.city, adults, from, ...plan, hotel: { id: hotel.id, name: hotel.name, city: hotel.city }, checkIn: r.range.checkIn, checkOut: r.range.checkOut });
    }
  }

  function lock(offer: AvailableOffer) {
    if (authLoading) return;
    if (!user) { router.push(currentLoginUrl()); return; }
    if (!hotel || !stay) return;
    setQuoting(true);
    setQuoteError(null);
    setPlan({ city: plan?.city ?? hotel.city, adults, from, transport: plan?.transport,
      hotel: { id: hotel.id, name: hotel.name, city: hotel.city }, checkIn: stay.checkIn, checkOut: stay.checkOut });
    hotelStayApi.createQuote({ hotelId: hotel.id, roomTypeId: offer.roomTypeId, ratePlanId: offer.ratePlanId, ...stay })
      .then(res => router.push(`/quotes/${res.data.quoteId}`))
      .catch((err: unknown) => {
        setQuoting(false);
        if (err instanceof ApiError && err.code === 'ADMIN_CANNOT_PURCHASE') setQuoteError(ADMIN_CANNOT_PURCHASE_MESSAGE);
        else if (err instanceof ApiError && err.code === 'HOTEL_NOT_BOOKABLE') setQuoteError('Bu otel şu anda rezervasyona açık değil.');
        else if (err instanceof ApiError && (err.status === 409 || err.status === 422)) setQuoteError('Fiyat veya müsaitlik değişti, lütfen tarihleri tekrar seçin.');
        else setQuoteError(err instanceof Error ? err.message : 'Teklif oluşturulurken bir hata oluştu');
      });
  }

  if (hotelError) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-on-surface-variant">{hotelError}</p>
        <Link href="/" className="mt-3 inline-block text-sm font-medium text-primary hover:underline">Ana sayfaya dön</Link>
      </div>
    );
  }
  if (!hotel) return <p className="py-16 text-center text-sm text-on-surface-variant">Yükleniyor...</p>;

  const cover = hotelCoverUrl(API_BASE, hotel);
  const back = plan ? planUrl(plan.city, plan.adults, from, plan.maxPrice) : '/';

  return (
    <div className="space-y-space-md">
      <Link href={back} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span> Otellere dön
      </Link>
      <div className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-sm">
        {cover && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt={hotel.name} className="h-56 w-full object-cover" />
        )}
        {cover && <CoverCredit credit={hotel.coverCredit} className="px-4 pt-1" />}
        <div className="p-4">
          <h2 className="text-xl font-semibold text-on-surface">{hotel.name}</h2>
          <p className="mt-1 text-xs text-on-surface-variant">
            <span className="text-warning">{'★'.repeat(hotel.starRating)}</span> {cityCountryLine(hotel.city, hotel.country)}
          </p>
          <ShareButton hotel={hotel} className="mt-2" />
          <Link href={`/hotels/${encodeURIComponent(hotel.id)}`} className="mt-2 inline-block text-xs font-medium text-primary hover:underline">
            Otel detayları ve yorumlar
          </Link>
        </div>
      </div>

      <div className="grid gap-space-md lg:grid-cols-[2fr_1fr]">
        <section className="rounded-2xl border border-outline-variant bg-surface-container-lowest p-4 sm:p-6" aria-label="Takvim">
          <h3 className="font-display text-2xl text-on-surface">Ne zaman kalacaksın?</h3>
          <p className="mb-4 mt-1 text-sm text-on-surface-variant">İlk tıklama giriş, ikinci tıklama çıkış günü. Fiyatlar 1 gecelik konaklama içindir ({adults} yetişkin).</p>
          <div className="mb-5 grid grid-cols-2 gap-3 sm:max-w-md">
            <div className="rounded-xl border border-outline-variant bg-surface px-4 py-2">
              <p className="text-xs text-on-surface-variant">Giriş</p>
              <p className="num-strong text-base text-on-surface">{shownRange.checkIn ? formatDmy(shownRange.checkIn) : 'gg.aa.yyyy'}</p>
            </div>
            <div className={`rounded-xl border px-4 py-2 bg-surface ${shownRange.checkIn && !shownRange.checkOut ? 'border-primary' : 'border-outline-variant'}`}>
              <p className="text-xs text-on-surface-variant">Çıkış</p>
              <p className="num-strong text-base text-on-surface">{shownRange.checkOut ? formatDmy(shownRange.checkOut) : 'gg.aa.yyyy'}</p>
            </div>
          </div>
          {!calendar && <p className="py-8 text-center text-sm text-on-surface-variant">Takvim yükleniyor...</p>}
          {calendar?.error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{calendar.error}</p>}
          {windowMin && windowMax && (
            <DateRangePicker min={windowMin} max={windowMax} checkIn={shownRange.checkIn} checkOut={shownRange.checkOut}
              prices={prices} dayTestId="plan-day" onDayClick={iso => { const d = dayMap.get(iso); if (d) click(d); }}
              dayInfo={iso => {
                const c = dayMap.get(iso);
                if (!c) return { disabled: true };
                return {
                  ariaLabel: dayCellLabel(c),
                  disabled: !isDayClickable(c, shownRange),
                  struck: !c.available,
                  price: c.available && c.price ? priceChip(c.price.amount, c.price.currency) : undefined,
                };
              }} />
          )}
          {rangeErr && <p className="mt-3 text-sm text-error" role="alert">{rangeErr}</p>}

          <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant bg-surface-container-lowest px-4 py-3 sm:-mx-6 sm:px-6">
            {stay ? (
              <div>
                <p className="font-display text-lg text-on-surface">{rangeSummary(stay.checkIn, stay.checkOut)}</p>
                {total && total.complete && total.total > 0 && (
                  <p className="text-sm text-on-surface-variant"><span className="num-strong">{priceChip(total.total, currency)}</span>&apos;den başlayan toplam</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-on-surface-variant">{shownRange.checkIn ? 'Şimdi çıkış gününü seç.' : 'Takvimden giriş gününü seç.'}</p>
            )}
            <div className="flex items-center gap-3">
              {(range.checkIn || planStay) && !cleared && (
                <button type="button" onClick={() => { setRange({ checkIn: null, checkOut: null }); setCleared(true); setRangeErr(null); }}
                  className="min-h-11 px-2 text-sm font-bold text-primary underline underline-offset-4">Temizle</button>
              )}
              <button type="button" disabled={!stay}
                onClick={() => document.getElementById('plan-offers')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="min-h-11 rounded-lg bg-primary px-5 text-sm font-bold text-on-primary disabled:opacity-50">Bu tarihleri seç</button>
            </div>
          </div>
        </section>

        <aside id="plan-offers" className="space-y-space-sm scroll-mt-4">
          <div className="rounded-xl bg-surface-container-lowest p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-on-surface">Konaklama</h3>
            {stay ? <p className="mt-1 font-mono text-sm text-on-surface">{stayText(stay.checkIn, stay.checkOut)}</p>
              : <p className="mt-1 text-sm text-on-surface-variant">{shownRange.checkIn ? 'Şimdi çıkış gününü seçin.' : 'Takvimden giriş gününü seçin.'}</p>}
            {inCart && (
              <div className="mt-3 space-y-2">
                <p className="text-sm font-medium text-primary">Otel sepette</p>
                <Link href="/plan/transport" className="flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-on-primary">
                  Devam: ulaşım
                </Link>
              </div>
            )}
          </div>
          {stay && !currentOffers && <p className="text-center text-sm text-on-surface-variant">Teklifler yükleniyor...</p>}
          {currentOffers?.error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{currentOffers.error}</p>}
          {quoteError && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{quoteError}</p>}
          {currentOffers && !currentOffers.error && currentOffers.offers.length === 0 && (
            <p className="text-center text-sm text-on-surface-variant">{emptyReasonText(currentOffers.emptyReason)}</p>
          )}
          {currentOffers?.offers.map(o => (
            <div key={`${o.roomTypeId}-${o.ratePlanId}`} className="rounded-xl bg-surface-container-lowest p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="text-sm font-semibold text-on-surface">{o.roomTypeName}</h4>
                  <p className="text-xs text-on-surface-variant">{o.ratePlanName}</p>
                </div>
                <span className="shrink-0 text-base font-bold text-primary">{formatCurrency(o.totalAmount, o.currency)}</span>
              </div>
              <p className="mt-2 text-xs text-on-surface-variant">
                {[MEAL_PLAN_LABEL[o.mealPlan], offerPolicyText(o.cancellationPolicy, o.freeCancellationDaysBefore, stay?.checkIn ?? ''), `${o.nights} gece, ${o.rooms} oda`].filter(Boolean).join(' · ')}
              </p>
              <button type="button" onClick={() => lock(o)} disabled={quoting}
                className="mt-3 min-h-11 w-full rounded-xl bg-secondary text-sm font-medium text-on-secondary disabled:opacity-60">
                {quoting ? 'Yükleniyor...' : 'Fiyatı sabitle'}
              </button>
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
}