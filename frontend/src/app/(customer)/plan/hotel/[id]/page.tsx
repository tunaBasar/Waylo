'use client';

import { cityCountryLine } from '@/lib/country';
import { usePageShown } from '@/lib/use-page-shown';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { HotelAmenities, useHotelAmenities } from '@/components/hotel/HotelAmenities';
import { AmenityHint, AmenityRooms } from '@/components/hotel/AmenityRooms';
import { parseAmenityParam } from '@/lib/hotel-amenities';
import { useT } from '@/lib/i18n-context';
import { api, ApiError, ADMIN_CANNOT_PURCHASE_MESSAGE, connectionErrorText } from '@/lib/api';
import type { Hotel } from '@/lib/types';
import { groupRooms } from '@/lib/offer-groups';
import { RoomGroupCard } from '@/components/RoomGroupCard';
import { emptyReasonText, hotelStayApi, todayIso, type AvailableOffer, type EmptyReason, type StayQuery } from '@/lib/hotel-stay';
import { hotelCoverUrl } from '@/lib/hotel-media';
import { CoverCredit } from '@/components/CoverCredit';
import { ShareButton } from '@/components/ShareButton';
import { useAuth } from '@/lib/auth';
import { currentLoginUrl } from '@/lib/surface';
import {
  clickDay, customRooms, dayCellLabel, hotelInCart, isDayClickable, parseFrom, partyChildren, planApi, planChildrenAges, planErrorText, planRooms,
  planUrl, stayText, type CalendarDay, type StayRange,
} from '@/lib/plan';
import { useCartItems, usePlan } from '../../usePlan';
import { recordRecentHotel } from '@/lib/recent-hotels';
import { packageRoomFirst, stepAfterHotel } from '@/lib/package-plan';
import { agesOf, planPartyText } from '@/lib/plan-party';
import { roomsNeededButton } from '@/lib/rooms';
import { PackageBadge, PackagePlanBanner } from '@/components/packages/PackagePlanBanner';

import { DateRangePicker } from '@/components/calendar/DateRangePicker';
import { nightsTotal, priceChip, rangeSummary, formatDmy } from '@/components/calendar/calendar-utils';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

interface Offers { key: string; offers: AvailableOffer[]; emptyReason: EmptyReason | null; error: string | null }

export default function PlanHotelPage() {
  const params = useParams();
  const id = params?.id as string;
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { t, locale } = useT();
  const { plan, loaded, setPlan } = usePlan();
  const cart = useCartItems();
  const [today] = useState(todayIso);
  const adults = plan?.adults ?? 2;
  const from = parseFrom(plan?.from, today);
  // PERSONA-FIXES 13.5: the rooms of the plan (its own value or the party default)
  const rooms = plan ? planRooms(plan) : 1;

  const [hotel, setHotel] = useState<Hotel | null>(null);
  const [hotelError, setHotelError] = useState<string | null>(null);
  const [days, setDays] = useState<{ key: string; list: CalendarDay[]; error: string | null } | null>(null);
  const [range, setRange] = useState<StayRange>({ checkIn: null, checkOut: null });
  const [rangeErr, setRangeErr] = useState<string | null>(null);
  const [cleared, setCleared] = useState(false);
  const [offers, setOffers] = useState<Offers | null>(null);
  const [quoting, setQuoting] = useState(false);
  usePageShown(() => setQuoting(false)); // a room choice leaves for the offer and keeps this page hidden
  const [quoteError, setQuoteError] = useState<string | null>(null);
  // D123 5.4: the amenities chosen on the planner results stay in the address and order the rooms.
  const searchParams = useSearchParams();
  const amenities = parseAmenityParam(searchParams.getAll('amenities'));
  const amenityData = useHotelAmenities(id);
  const clearAmenities = () => router.replace(`/plan/hotel/${encodeURIComponent(id)}`, { scroll: false });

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
      .catch((err: unknown) => { if (alive) setHotelError(err instanceof ApiError && err.status === 404 ? t('Bu otel şu anda yayında değil.') : (connectionErrorText(err) ? t(connectionErrorText(err) as string) : t('Otel yüklenemedi.'))); });
    return () => { alive = false; };
  }, [id, t]);

  // Plan children and lap infants (0-1) are hotel children; adult-only plans send none, as before.
  const childrenAges = useMemo(() => planChildrenAges(plan), [plan]);
  const kidsKey = childrenAges.join(',');
  const calKey = `${id}|${from}|${adults}|${rooms}|${kidsKey}`;
  useEffect(() => {
    if (!id || !loaded) return;
    let alive = true;
    planApi.calendar(id, { from, adults, rooms, ...(childrenAges.length ? { childrenAges } : {}) })
      .then(res => { if (alive) setDays({ key: calKey, list: res.data ?? [], error: null }); })
      .catch((err: unknown) => { if (alive) setDays({ key: calKey, list: [], error: err instanceof ApiError ? planErrorText(err.code, err.message, t) : err instanceof Error ? err.message : t('Takvim yüklenemedi.') }); });
    return () => { alive = false; };
    // childrenAges is covered by calKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, from, adults, rooms, loaded, calKey]);

  const stay: StayQuery | null = shownRange.checkIn && shownRange.checkOut
    ? { checkIn: shownRange.checkIn, checkOut: shownRange.checkOut, rooms, adults, childrenAges } : null;
  const stayKey = stay ? `${id}|${stay.checkIn}|${stay.checkOut}|${adults}|${rooms}|${kidsKey}` : null;

  useEffect(() => {
    if (!stay || !stayKey || !hotel) return;
    let alive = true;
    hotelStayApi.availability(id, stay)
      .then(res => { if (alive) setOffers({ key: stayKey, offers: res.data.offers, emptyReason: res.data.emptyReason ?? null, error: null }); })
      .catch((err: unknown) => { if (alive) setOffers({ key: stayKey, offers: [], emptyReason: null, error: err instanceof Error ? err.message : t('Teklifler yüklenemedi.') }); });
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
  const preset = plan?.curatedPackage && plan.hotel?.id === id ? plan.curatedPackage : null;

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
    setPlan({ city: plan?.city ?? hotel.city, adults, ...(plan?.rooms ? { rooms: plan.rooms } : {}), from, transport: plan?.transport, ...agesOf(plan),
      ...(plan?.curatedPackage && plan.hotel?.id === hotel.id ? { curatedPackage: plan.curatedPackage } : {}),
      // hog 01.01 (finding 151 promise): the total budget of 'Nereye gidebilirim?' stays with the plan up to the cart
      ...(plan?.budget ? { budget: plan.budget } : {}),
      hotel: { id: hotel.id, name: hotel.name, city: hotel.city }, checkIn: stay.checkIn, checkOut: stay.checkOut });
    hotelStayApi.createQuote({ hotelId: hotel.id, roomTypeId: offer.roomTypeId, ratePlanId: offer.ratePlanId, ...stay })
      .then(res => router.push(`/quotes/${res.data.quoteId}`))
      .catch((err: unknown) => {
        setQuoting(false);
        if (err instanceof ApiError && err.code === 'ADMIN_CANNOT_PURCHASE') setQuoteError(t(ADMIN_CANNOT_PURCHASE_MESSAGE));
        else if (err instanceof ApiError && err.code === 'HOTEL_NOT_BOOKABLE') setQuoteError(t('Bu otel şu anda rezervasyona açık değil.'));
        else if (err instanceof ApiError && (err.status === 409 || err.status === 422)) setQuoteError(t('Fiyat veya müsaitlik değişti, lütfen tarihleri tekrar seçin.'));
        else setQuoteError(err instanceof Error ? err.message : t('Teklif oluşturulurken bir hata oluştu'));
      });
  }

  if (hotelError) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-on-surface-variant">{hotelError}</p>
        <Link href="/" className="mt-3 inline-block text-sm font-medium text-primary hover:underline">{t('Ana sayfaya dön')}</Link>
      </div>
    );
  }
  if (!hotel) return <p className="py-16 text-center text-sm text-on-surface-variant">{t('Yükleniyor...')}</p>;

  const cover = hotelCoverUrl(API_BASE, hotel);
  const back = plan ? planUrl(plan.city, plan.adults, from, plan.maxPrice, plan.area, customRooms(rooms, plan.adults, partyChildren(plan))) : '/';

  return (
    <div className="space-y-space-md">
      <PackagePlanBanner preset={preset} />
      <Link href={back} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span> {t('Otellere dön')}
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
            {t('Otel detayları ve yorumlar')}
          </Link>
        </div>
      </div>

      <div className="grid gap-space-md lg:grid-cols-[2fr_1fr]">
        <section className="rounded-2xl border border-outline-variant bg-surface-container-lowest p-4 sm:p-6" aria-label={t('Takvim')}>
          <h3 className="font-display text-2xl text-on-surface">{t('Ne zaman kalacaksınız?')}</h3>
          <p className="mb-4 mt-1 text-sm text-on-surface-variant">{rooms >= 2
            ? t('İlk tıklama giriş, ikinci tıklama çıkış günü. Fiyatlar 1 gecelik konaklama içindir ({party}, {count} oda, tüm odalar için).', { party: planPartyText(adults, plan, t), count: rooms })
            : t('İlk tıklama giriş, ikinci tıklama çıkış günü. Fiyatlar 1 gecelik konaklama içindir ({party}).', { party: planPartyText(adults, plan, t) })}</p>
          <div className="mb-5 grid grid-cols-2 gap-3 sm:max-w-md">
            <div className="rounded-xl border border-outline-variant bg-surface px-4 py-2">
              <p className="text-xs text-on-surface-variant">{t('Giriş')}</p>
              <p className="num-strong text-base text-on-surface">{shownRange.checkIn ? formatDmy(shownRange.checkIn, t) : t('gg.aa.yyyy')}</p>
            </div>
            <div className={`rounded-xl border px-4 py-2 bg-surface ${shownRange.checkIn && !shownRange.checkOut ? 'border-primary' : 'border-outline-variant'}`}>
              <p className="text-xs text-on-surface-variant">{t('Çıkış')}</p>
              <p className="num-strong text-base text-on-surface">{shownRange.checkOut ? formatDmy(shownRange.checkOut, t) : t('gg.aa.yyyy')}</p>
            </div>
          </div>
          {!calendar && <p className="py-8 text-center text-sm text-on-surface-variant">{t('Takvim yükleniyor...')}</p>}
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
                  <p className="text-sm text-on-surface-variant">{t("{price}'den başlayan toplam", { price: priceChip(total.total, currency) })}</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-on-surface-variant">{shownRange.checkIn ? t('Şimdi çıkış gününü seçin.') : t('Takvimden giriş gününü seçin.')}</p>
            )}
            <div className="flex items-center gap-3">
              {(range.checkIn || planStay) && !cleared && (
                <button type="button" onClick={() => { setRange({ checkIn: null, checkOut: null }); setCleared(true); setRangeErr(null); }}
                  className="min-h-11 px-2 text-sm font-bold text-primary underline underline-offset-4">{t('Temizle')}</button>
              )}
              <button type="button" disabled={!stay}
                onClick={() => document.getElementById('plan-offers')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="min-h-11 rounded-lg bg-primary px-5 text-sm font-bold text-on-primary disabled:opacity-50">{t('Bu tarihleri seçin')}</button>
            </div>
          </div>
        </section>

        <aside id="plan-offers" className="space-y-space-sm scroll-mt-4">
          <AmenityHint amenities={amenities} onClear={clearAmenities} />
          <div className="rounded-xl bg-surface-container-lowest p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-on-surface">{t('Konaklama')}</h3>
            {stay ? <p className="mt-1 num text-sm text-on-surface">{stayText(stay.checkIn, stay.checkOut, t)}</p>
              : <p className="mt-1 text-sm text-on-surface-variant">{shownRange.checkIn ? t('Şimdi çıkış gününü seçin.') : t('Takvimden giriş gününü seçin.')}</p>}
            {inCart && (
              <div className="mt-3 space-y-2">
                <p className="text-sm font-medium text-primary">{t('Otel sepette')}</p>
                <Link href={stepAfterHotel(preset)} className="flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-on-primary">
                  {preset && preset.transportMode === 'NONE' ? (preset.carBranchId ? t('Devam: araç') : t('Devam: plan özeti')) : t('Devam: ulaşım')}
                </Link>
              </div>
            )}
          </div>
          {stay && !currentOffers && <p className="text-center text-sm text-on-surface-variant">{t('Teklifler yükleniyor...')}</p>}
          {currentOffers?.error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{currentOffers.error}</p>}
          {quoteError && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{quoteError}</p>}
          {currentOffers && !currentOffers.error && currentOffers.offers.length === 0 && (
            <div className="space-y-2 text-center">
              <p className="text-sm text-on-surface-variant">{emptyReasonText(currentOffers.emptyReason, t, locale)}</p>
              {(() => {
                const n = currentOffers.emptyReason?.code === 'NO_ROOM_TYPE_FOR_GROUP' ? currentOffers.emptyReason.roomsNeeded : null;
                if (!plan || typeof n !== 'number' || n < 2 || n > Math.min(10, adults)) return null;
                return (
                  <button type="button" data-testid="plan-rooms-needed"
                    onClick={() => setPlan({ ...plan, rooms: n })}
                    className="min-h-11 rounded-lg border border-outline-variant px-5 text-sm font-medium text-primary hover:bg-surface-container-high">
                    {roomsNeededButton(n, t)}
                  </button>
                );
              })()}
            </div>
          )}
          {currentOffers && (
            <AmenityRooms groups={packageRoomFirst(groupRooms(currentOffers.offers), preset)} amenities={amenities} data={amenityData}
              roomTypeIdOf={g => g.roomTypeId} render={g => (
            <div key={g.roomTypeId} className="relative">
              {preset?.roomTypeId === g.roomTypeId && <PackageBadge className="absolute right-3 top-3 z-10" />}
              <RoomGroupCard group={g} checkIn={stay?.checkIn ?? ''} people={adults + childrenAges.length} pending={quoting} onSelect={lock} />
            </div>
          )} />
          )}
        </aside>
      </div>
      <HotelAmenities data={amenityData} />
    </div>
  );
}