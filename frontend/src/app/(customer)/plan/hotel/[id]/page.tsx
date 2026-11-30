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
  clickDay, compactPrice, dayCellLabel, dayNumber, hotelInCart, inRange, isDayClickable, monthGrid, parseFrom, planApi, planErrorText,
  planUrl, stayText, type CalendarDay, type StayRange,
} from '@/lib/plan';
import { useCartItems, usePlan } from '../../usePlan';
import { recordRecentHotel } from '@/lib/recent-hotels';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';
const WEEKDAYS = ['Pt', 'Sa', 'Ca', 'Pe', 'Cu', 'Ct', 'Pz'];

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
  const [offers, setOffers] = useState<Offers | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  // A stay already in the plan for this hotel is shown again after a reload.
  const planStay = plan?.hotel?.id === id && plan.checkIn && plan.checkOut ? { checkIn: plan.checkIn, checkOut: plan.checkOut } : null;
  const shownRange: StayRange = range.checkIn ? range : (planStay ?? range);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    api.get<Hotel>(`/api/hotels/${encodeURIComponent(id)}`)
      .then(res => {
        if (!alive) return;
        setHotel(res.data);
        recordRecentHotel({ id: res.data.id, name: res.data.name, city: res.data.city, coverUrl: hotelCoverUrl(API_BASE, res.data), coverCredit: res.data.coverCredit });
      })
      .catch((err: unknown) => { if (alive) setHotelError(err instanceof ApiError && err.status === 404 ? 'Bu otel su anda yayinda degil.' : 'Otel yuklenemedi.'); });
    return () => { alive = false; };
  }, [id]);

  const calKey = `${id}|${from}|${adults}`;
  useEffect(() => {
    if (!id || !loaded) return;
    let alive = true;
    planApi.calendar(id, { from, adults })
      .then(res => { if (alive) setDays({ key: calKey, list: res.data ?? [], error: null }); })
      .catch((err: unknown) => { if (alive) setDays({ key: calKey, list: [], error: err instanceof ApiError ? planErrorText(err.code, err.message) : err instanceof Error ? err.message : 'Takvim yuklenemedi.' }); });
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
      .catch((err: unknown) => { if (alive) setOffers({ key: stayKey, offers: [], emptyReason: null, error: err instanceof Error ? err.message : 'Teklifler yuklenemedi.' }); });
    return () => { alive = false; };
    // stay is derived from stayKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stayKey, hotel, id]);

  const calendar = days && days.key === calKey ? days : null;
  const months = useMemo(() => monthGrid(calendar?.list ?? []), [calendar]);
  const currentOffers = offers && offers.key === stayKey ? offers : null;
  const inCart = hotel ? hotelInCart(cart, hotel.name) : false;

  function click(day: CalendarDay) {
    if (!calendar) return;
    const r = clickDay(shownRange, day, calendar.list);
    setRange(r.range);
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
        else if (err instanceof ApiError && err.code === 'HOTEL_NOT_BOOKABLE') setQuoteError('Bu otel su anda rezervasyona acik degil.');
        else if (err instanceof ApiError && (err.status === 409 || err.status === 422)) setQuoteError('Fiyat veya musaitlik degisti, lutfen tarihleri tekrar secin.');
        else setQuoteError(err instanceof Error ? err.message : 'Teklif olusturulurken bir hata olustu');
      });
  }

  if (hotelError) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-on-surface-variant">{hotelError}</p>
        <Link href="/" className="mt-3 inline-block text-sm font-medium text-primary hover:underline">Ana sayfaya don</Link>
      </div>
    );
  }
  if (!hotel) return <p className="py-16 text-center text-sm text-on-surface-variant">Yukleniyor...</p>;

  const cover = hotelCoverUrl(API_BASE, hotel);
  const back = plan ? planUrl(plan.city, plan.adults, from, plan.maxPrice) : '/';

  return (
    <div className="space-y-space-md">
      <Link href={back} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span> Otellere don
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
            Otel detaylari ve yorumlar
          </Link>
        </div>
      </div>

      <div className="grid gap-space-md lg:grid-cols-[2fr_1fr]">
        <section className="rounded-xl bg-surface-container-lowest p-4 shadow-sm" aria-label="Takvim">
          <h3 className="mb-1 text-sm font-semibold text-on-surface">Tarihlerinizi secin</h3>
          <p className="mb-3 text-xs text-on-surface-variant">Ilk tiklama giris, ikinci tiklama cikis gunu. Fiyatlar 1 gecelik konaklama icindir ({adults} yetiskin).</p>
          {!calendar && <p className="py-8 text-center text-sm text-on-surface-variant">Takvim yukleniyor...</p>}
          {calendar?.error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{calendar.error}</p>}
          <div className="grid gap-space-md md:grid-cols-2">
            {months.map(mo => (
              <div key={mo.key}>
                <p className="mb-2 text-sm font-semibold text-on-surface">{mo.title}</p>
                <div className="grid grid-cols-7 gap-1 text-center">
                  {WEEKDAYS.map(w => <span key={w} className="text-[10px] font-medium text-on-surface-variant" aria-hidden="true">{w}</span>)}
                  {mo.cells.map((c, i) => {
                    if (!c) return <span key={`b${i}`} aria-hidden="true" />;
                    const selected = inRange(c.date, shownRange);
                    const edge = c.date === shownRange.checkIn || c.date === shownRange.checkOut;
                    return (
                      <button key={c.date} type="button" onClick={() => click(c)} disabled={!isDayClickable(c, shownRange)}
                        aria-label={dayCellLabel(c)} aria-pressed={selected} data-testid="plan-day"
                        className={`flex min-h-11 flex-col items-center justify-center rounded-lg px-0.5 text-xs leading-tight disabled:opacity-35 ${
                          edge ? 'bg-primary text-on-primary' : selected ? 'bg-primary-container text-on-primary-container' : c.available ? 'bg-surface-container text-on-surface' : 'text-on-surface-variant'
                        }`}>
                        <span className="font-semibold">{dayNumber(c.date)}</span>
                        {c.available && c.price && <span className="text-[10px]">{compactPrice(c.price.amount)}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          {rangeErr && <p className="mt-3 text-sm text-error" role="alert">{rangeErr}</p>}
        </section>

        <aside className="space-y-space-sm">
          <div className="rounded-xl bg-surface-container-lowest p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-on-surface">Konaklama</h3>
            {stay ? <p className="mt-1 font-mono text-sm text-on-surface">{stayText(stay.checkIn, stay.checkOut)}</p>
              : <p className="mt-1 text-sm text-on-surface-variant">{shownRange.checkIn ? 'Simdi cikis gununu secin.' : 'Takvimden giris gununu secin.'}</p>}
            {inCart && (
              <div className="mt-3 space-y-2">
                <p className="text-sm font-medium text-primary">Otel sepette</p>
                <Link href="/plan/transport" className="flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-on-primary">
                  Devam: ulasim
                </Link>
              </div>
            )}
          </div>
          {stay && !currentOffers && <p className="text-center text-sm text-on-surface-variant">Teklifler yukleniyor...</p>}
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
                {quoting ? 'Yukleniyor...' : 'Fiyati sabitle'}
              </button>
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
}
