'use client';

import { DateField } from '@/components/calendar/DateField';

import { cityCountryLine } from '@/lib/country';
import { Suspense, useCallback, useEffect, useId, useState } from 'react';
import { currentLoginUrl } from '@/lib/surface';
import { useRouter, useSearchParams, useParams } from 'next/navigation';
import Link from 'next/link';
import { api, ApiError, ADMIN_CANNOT_PURCHASE_MESSAGE } from '@/lib/api';
import { certificateLine, hotelDocumentsApi } from '@/lib/hotel-documents';
import type { Hotel } from '@/lib/types';
import {
  todayIso, addDaysIso, validateStay, stayQueryString, parseStayQuery,
  hotelStayApi,
} from '@/lib/hotel-stay';
import { emptyReasonText, shiftStay, type StayQuery, type AvailableOffer, type EmptyReason } from '@/lib/hotel-stay';
import { formatCurrency } from '@/lib/utils';
import { MEAL_PLAN_LABEL } from '@/lib/partner';
import { offerPolicyText } from '@/lib/cancellation';
import { useAuth } from '@/lib/auth';
import { HotelReviews } from '@/components/HotelReviews';
import { ShareButton } from '@/components/ShareButton';
import { FavouriteError, FavouriteHeart, useFavourites } from '@/components/FavouriteHeart';
import { scoreLabel } from '@/lib/reviews';
import { recordRecentHotel } from '@/lib/recent-hotels';
import { hotelCoverUrl } from '@/lib/hotel-media';

interface PublicPhoto { id: string; caption: string | null; sortOrder: number; width: number; height: number; credit?: string | null }
const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

function ErrorState({ message }: { message: string }) {
  return (
    <div className="text-center py-16">
      <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant text-5xl mb-4 block">error</span>
      <p className="text-on-surface-variant text-sm">{message}</p>
      <Link href="/hotels" className="inline-flex items-center gap-1 text-primary text-sm font-medium mt-4 hover:underline">
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">arrow_back</span> Otellere dön
      </Link>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="text-center py-16">
      <div className="w-12 h-12 border-3 border-primary/30 border-t-primary rounded-full animate-spin mx-auto mb-4" />
      <p className="text-on-surface-variant text-sm">Yükleniyor...</p>
    </div>
  );
}

interface StayFormProps {
  initial: StayQuery;
  onValidSubmit: (q: StayQuery) => void;
}

function StayForm({ initial, onValidSubmit }: StayFormProps) {
  const uid = useId();
  const [checkIn, setCheckIn] = useState(initial.checkIn);
  const [checkOut, setCheckOut] = useState(initial.checkOut);
  const [rooms, setRooms] = useState(String(initial.rooms));
  const [adults, setAdults] = useState(String(initial.adults));
  const [childrenAges, setChildrenAges] = useState<number[]>(initial.childrenAges);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = useCallback(() => {
    setError(null);
    const q: StayQuery = {
      checkIn,
      checkOut,
      rooms: parseInt(rooms, 10),
      adults: parseInt(adults, 10),
      childrenAges,
    };
    const err = validateStay(q);
    if (err) {
      setError(err);
      return;
    }
    onValidSubmit(q);
  }, [checkIn, checkOut, rooms, adults, childrenAges, onValidSubmit]);

  const addChild = () => {
    setChildrenAges(prev => [...prev, 0]);
  };

  const removeChild = (index: number) => {
    setChildrenAges(prev => prev.filter((_, i) => i !== index));
  };

  const setChildAge = (index: number, age: number) => {
    setChildrenAges(prev => prev.map((a, i) => (i === index ? age : a)));
  };

  return (
    <div className="bg-surface-container-lowest rounded-xl p-4 shadow-sm">
      <div className="flex items-center gap-2 mb-4">
        <span aria-hidden="true" className="material-symbols-outlined text-primary text-[20px]">calendar_month</span>
        <h3 className="text-sm font-semibold text-on-surface">Konaklama Araması</h3>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
        <div>
          <DateField label="Giriş" id={`${uid}-ci`} value={checkIn} onChange={setCheckIn} />
        </div>
        <div>
          <DateField label="Çıkış" id={`${uid}-co`} value={checkOut} onChange={setCheckOut} min={checkIn || undefined} />
        </div>
        <div>
          <label htmlFor={`${uid}-rm`} className="block text-xs text-on-surface-variant mb-1">Oda</label>
          <input
            id={`${uid}-rm`}
            type="number"
            min={1}
            max={10}
            value={rooms}
            onChange={e => setRooms(e.target.value)}
            className="w-full bg-surface-container-lowest text-on-surface text-sm rounded-lg px-3 py-2 outline-none shadow-sm border border-outline/30 focus:border-primary transition-colors"
          />
        </div>
        <div>
          <label htmlFor={`${uid}-ad`} className="block text-xs text-on-surface-variant mb-1">Yetişkin</label>
          <input
            id={`${uid}-ad`}
            type="number"
            min={1}
            max={20}
            value={adults}
            onChange={e => setAdults(e.target.value)}
            className="w-full bg-surface-container-lowest text-on-surface text-sm rounded-lg px-3 py-2 outline-none shadow-sm border border-outline/30 focus:border-primary transition-colors"
          />
        </div>
      </div>

      <div className="mb-3">
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs text-on-surface-variant">Çocuklar ({childrenAges.length})</label>
            <button
              type="button"
              onClick={addChild}
              disabled={childrenAges.length >= 10}
              className="text-xs text-primary font-medium hover:underline disabled:opacity-50"
            >
              + Çocuk ekle
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {childrenAges.map((age, index) => (
              <div key={index} className="flex items-center gap-1">
                <span className="text-xs text-on-surface-variant">Çocuk {index + 1}:</span>
                <input
                  aria-label={`Çocuk ${index + 1} yaş`}
                  type="number"
                  min={0}
                  max={17}
                  value={age}
                  onChange={e => setChildAge(index, parseInt(e.target.value, 10) || 0)}
                  className="w-16 bg-surface-container-lowest text-on-surface text-sm rounded-lg px-2 py-1 outline-none shadow-sm border border-outline/30 focus:border-primary transition-colors"
                />
                <button
                  onClick={() => removeChild(index)}
                  className="text-on-surface-variant hover:text-on-surface"
                  aria-label="Çocuk sil"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px]">close</span>
                </button>
              </div>
            ))}
          </div>
        </div>

      {error && (
        <div className="mb-3 p-2.5 rounded-lg bg-error-container text-error text-xs font-medium">
          {error}
        </div>
      )}

      <button
        onClick={handleSubmit}
        className="w-full min-h-11 bg-primary text-on-primary text-sm font-medium py-2.5 rounded-xl shadow-sm active:scale-[0.98] transition-all"
      >
        Müsaitlik Ara
      </button>
    </div>
  );
}

interface OfferCardProps {
  offer: AvailableOffer;
  query: StayQuery;
  onLockPrice: (roomTypeId: string, ratePlanId: string, q: StayQuery) => void;
  pending: boolean;
}

function OfferCard({ offer, query, onLockPrice, pending }: OfferCardProps) {
  const [expanded, setExpanded] = useState(false);

  const cancellationText = (() => {
    return offerPolicyText(offer.cancellationPolicy, offer.freeCancellationDaysBefore, query.checkIn);
  })();

  return (
    <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden">
      <div className="p-4">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="min-w-0">
            <h4 className="text-sm font-semibold text-on-surface">{offer.roomTypeName}</h4>
            <p className="text-xs text-on-surface-variant mt-0.5">{offer.ratePlanName}</p>
          </div>
          <span className="num-strong text-lg text-primary shrink-0">
            {formatCurrency(offer.totalAmount, offer.currency)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-3 text-xs text-on-surface-variant">
          <span className="flex items-center gap-1">
            <span aria-hidden="true" className="material-symbols-outlined text-[14px]">restaurant</span>
            {MEAL_PLAN_LABEL[offer.mealPlan] ?? ''}
          </span>
          <span className="flex items-center gap-1">
            <span aria-hidden="true" className="material-symbols-outlined text-[14px]">cancel</span>
            {cancellationText}
          </span>
          <span className="flex items-center gap-1">
            <span aria-hidden="true" className="material-symbols-outlined text-[14px]">person</span>
            En fazla {offer.maxAdults} yetişkin, {offer.maxChildren} çocuk ({offer.maxOccupancy} kişi)
          </span>
          <span className="flex items-center gap-1">
            <span aria-hidden="true" className="material-symbols-outlined text-[14px]">calendar_today</span>
            {offer.nights} gece, {offer.rooms} oda
          </span>
        </div>

        {offer.nightly.length > 0 && (
          <div>
            <button
              onClick={() => setExpanded(!expanded)}
              className="flex items-center gap-1 text-xs text-primary font-medium hover:underline mb-2"
            >
              <span aria-hidden="true" className={`material-symbols-outlined text-[16px] transition-transform ${expanded ? 'rotate-90' : ''}`}>
                chevron_right
              </span>
              Gecelik fiyatları
            </button>
            {expanded && (
              <div className="space-y-1 mb-3">
                {offer.nightly.map((night, i) => (
                  <div key={i} className="flex justify-between text-xs text-on-surface-variant">
                    <span>{night.stayDate}</span>
                    <span className="num">{formatCurrency(night.amount, night.currency)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <button
          onClick={() => onLockPrice(offer.roomTypeId, offer.ratePlanId, query)}
          disabled={pending}
          className="w-full bg-secondary text-on-secondary text-sm font-medium py-2.5 rounded-xl shadow-sm active:scale-[0.98] transition-all disabled:opacity-60 disabled:pointer-events-none"
        >
          {pending ? 'Yükleniyor...' : 'Fiyatı sabitle'}
        </button>
      </div>
    </div>
  );
}

function HotelsDetailContent() {
  const params = useParams();
  const id = params?.id as string;
  const router = useRouter();
  const searchParams = useSearchParams();

  const { user: authUser } = useAuth();
  const { favouriteIds, busyIds, toggle: toggleFavourite, error: favouriteError, clearError: clearFavouriteError } = useFavourites();

  const [hotel, setHotel] = useState<Hotel | null>(null);
  const [hotelLoading, setHotelLoading] = useState(true);
  const [hotelError, setHotelError] = useState<string | null>(null);
  const [offers, setOffers] = useState<AvailableOffer[]>([]);
  const [emptyReason, setEmptyReason] = useState<EmptyReason | null>(null);
  const [nextCheckIn, setNextCheckIn] = useState<string | null>(null);
  const [offerLoading, setOfferLoading] = useState(false);
  // Key of the query whose availability request completed: empty text only after that, never while loading
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [offerError, setOfferError] = useState<string | null>(null);
  const [pendingQuote, setPendingQuote] = useState(false);
  const [searchQuery, setSearchQuery] = useState<StayQuery | null>(
    () => parseStayQuery(searchParams),
  );
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [notPublished, setNotPublished] = useState(false);
  const [photos, setPhotos] = useState<PublicPhoto[]>([]);
  const [certNumber, setCertNumber] = useState<string | null>(null);

  // Load hotel
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!id) return;
    setHotelLoading(true);
    setHotelError(null);
    setNotPublished(false);
    api.get<Hotel>(`/api/hotels/${id}`).then(res => {
      setHotel(res.data);
      recordRecentHotel({ id: res.data.id, name: res.data.name, city: res.data.city, coverUrl: hotelCoverUrl(API_BASE, res.data), coverCredit: res.data.coverCredit });
      setHotelLoading(false);
    }).catch((err: unknown) => {
      if (err instanceof ApiError && err.status === 404) setNotPublished(true);
      else setHotelError('Otel bulunamadı');
      setHotelLoading(false);
    });
  }, [id]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Approved photos only: the public list endpoint returns nothing else
  useEffect(() => {
    if (!hotel) return;
    let cancelled = false;
    api.get<PublicPhoto[]>(`/api/hotels/${hotel.id}/media`).then(res => {
      if (!cancelled) setPhotos(res.data ?? []);
    }).catch(() => { if (!cancelled) setPhotos([]); });
    return () => { cancelled = true; };
  }, [hotel]);

  // Ministry tourism certificate number (public, only for a public hotel); the line stays out when there is none
  useEffect(() => {
    if (!hotel) return;
    let cancelled = false;
    hotelDocumentsApi.certificate(hotel.id).then(res => {
      if (!cancelled) setCertNumber(res.data?.number ?? null);
    }).catch(() => { if (!cancelled) setCertNumber(null); });
    return () => { cancelled = true; };
  }, [hotel]);

  // Load availability when searchQuery changes
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!searchQuery || !id || !hotel) return;
    setOfferLoading(true);
    setOfferError(null);
    const key = stayQueryString(searchQuery);
    hotelStayApi.availability(id, searchQuery).then(res => {
      setLoadedKey(key);
      setOffers(res.data.offers);
      setEmptyReason(res.data.emptyReason ?? null);
      setNextCheckIn(res.data.nextAvailableCheckIn ?? null);
      setOfferLoading(false);
    }).catch(err => {
      setLoadedKey(key);
      setOfferError(err instanceof Error ? err.message : 'Araba sırasında bir hata oluştu');
      setOfferLoading(false);
    });
  }, [id, searchQuery, hotel]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const handleFormSubmit = useCallback((q: StayQuery) => {
    setNoticeMessage(null);
    setSearchQuery(q);
    router.replace(`/hotels/${id}?${stayQueryString(q)}`);
  }, [id, router]);

  const handleLockPrice = useCallback((roomTypeId: string, ratePlanId: string, q: StayQuery) => {
    if (!authUser) {
      router.push(currentLoginUrl());
      return;
    }
    if (!hotel) return;
    setPendingQuote(true);
    hotelStayApi.createQuote({
      hotelId: hotel.id,
      roomTypeId,
      ratePlanId,
      ...q,
    }).then(res => {
      router.push(`/quotes/${res.data.quoteId}`);
    }).catch((err: unknown) => {
      setPendingQuote(false);
      if (err instanceof ApiError && err.code === 'ADMIN_CANNOT_PURCHASE') {
        setOfferError(ADMIN_CANNOT_PURCHASE_MESSAGE);
      } else if (err instanceof ApiError && err.code === 'HOTEL_NOT_BOOKABLE') {
        setOfferError('Bu otel şu anda rezervasyona açık değil.');
      } else if (err instanceof ApiError && (err.status === 409 || err.status === 422)) {
        setNoticeMessage('Fiyat veya müsaitlik değişti, lütfen tekrar arayın');
        // Re-run availability to refresh
        if (searchQuery) {
          hotelStayApi.availability(hotel.id, searchQuery).then(r => {
            setOffers(r.data.offers);
          }).catch(() => {
            // Re-run failed; notice message stays visible
          });
        }
      } else {
        setOfferError(err instanceof Error ? err.message : 'Teklif oluşturulurken bir hata oluştu');
      }
    });
  }, [hotel, searchQuery, router, authUser]);

  if (hotelLoading) return <LoadingState />;
  if (notPublished) {
    return (
      <div className="text-center py-16" data-testid="hotel-not-published">
        <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant text-5xl mb-4 block">visibility_off</span>
        <h2 className="text-lg font-semibold text-on-surface">Bu otel şu anda yayında değil</h2>
        <p className="text-on-surface-variant text-sm mt-1">Otel yayından kaldırılmış veya henüz yayına alınmamış olabilir.</p>
        <Link href="/hotels" className="inline-flex items-center gap-1 text-primary text-sm font-medium mt-4 hover:underline">
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">arrow_back</span> Otellere dön
        </Link>
      </div>
    );
  }
  if (hotelError || !hotel) return <ErrorState message={hotelError ?? 'Otel bulunamadı'} />;

  const stars = '★'.repeat(hotel.starRating);

  return (
    <div className="space-y-space-md">
      {/* Back link */}
      <Link href="/hotels" className="inline-flex items-center gap-1 text-primary text-sm font-medium hover:underline">
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">arrow_back</span> Otellere dön
      </Link>

      {photos.length > 0 && hotel && (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3" data-testid="hotel-photos">
          {photos.map(p => (
            <figure key={p.id} className="m-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${API_BASE}/api/hotels/${hotel.id}/media/${p.id}`} alt={p.caption ?? hotel.name}
                loading="lazy" className="h-40 w-full rounded-xl object-cover" />
              {p.credit && (
                <figcaption className="mt-1 truncate text-xs text-on-surface-variant" title={p.credit} data-testid="hotel-photo-credit">
                  Fotoğraf: {p.credit.replace(/^Fotoğraf:\s*/i, '').replace(/^Fotograf:\s*/i, '')}
                </figcaption>
              )}
            </figure>
          ))}
        </div>
      )}

      {/* Hotel info */}
      <FavouriteError message={favouriteError} onClose={clearFavouriteError} />
      <div className="bg-surface-container-lowest rounded-xl p-6 shadow-sm">
        <div className="flex items-start justify-between gap-4 mb-3">
          <FavouriteHeart hotelId={hotel.id} favourite={favouriteIds.includes(hotel.id)} busy={busyIds.includes(hotel.id)} onToggle={toggleFavourite} className="order-last shrink-0" />
          <ShareButton hotel={hotel} className="order-last shrink-0" />
          <div>
            <h2 className="text-xl font-semibold text-on-surface">{hotel.name}</h2>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-sm text-warning">{stars}</span>
              {!!hotel.reviewCount && hotel.averageScore != null && (
                <span className="text-xs font-semibold text-on-surface" data-testid="hotel-score">
                  {scoreLabel(hotel.averageScore)} / 5 ({hotel.reviewCount})
                </span>
              )}
              <span className="text-xs text-on-surface-variant">
                {cityCountryLine(hotel.city, hotel.country)}
              </span>
            </div>
          </div>
        </div>
        {hotel.address && (
          <div className="flex items-center gap-1 text-xs text-on-surface-variant mb-3">
            <span aria-hidden="true" className="material-symbols-outlined text-[14px]">location_on</span>
            {hotel.address}
          </div>
        )}
        {certificateLine(certNumber) && (
          <p className="flex items-center gap-1 text-xs text-on-surface-variant mb-3" data-testid="tourism-certificate">
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">verified</span>
            <span className="font-mono tabular-nums">{certificateLine(certNumber)}</span>
          </p>
        )}
        {hotel.description && (
          <p className="text-sm text-on-surface-variant leading-relaxed">{hotel.description}</p>
        )}
      </div>

      <HotelReviews hotelId={hotel.id} />

      {/* Stay form */}
      <StayForm
        key={searchQuery ? stayQueryString(searchQuery) : 'default'}
        initial={searchQuery || {
          checkIn: todayIso(),
          checkOut: addDaysIso(todayIso(), 1),
          rooms: 1,
          adults: 1,
          childrenAges: [],
        }}
        onValidSubmit={handleFormSubmit}
      />

      {/* Notice / stale-price banner */}
      {noticeMessage && (
        <div className="p-4 rounded-xl bg-warning-container text-on-warning-container text-sm font-medium text-center">
          {noticeMessage}
        </div>
      )}

      {/* Loading */}
      {(offerLoading || (searchQuery && !offerError && loadedKey !== stayQueryString(searchQuery))) && <LoadingState />}

      {/* Error */}
      {offerError && (
        <div className="p-4 rounded-xl bg-error-container text-error text-sm font-medium text-center">
          {offerError}
        </div>
      )}

      {/* No offers */}
      {!offerLoading && searchQuery && loadedKey === stayQueryString(searchQuery) && offers.length === 0 && !offerError && (
        <div className="text-center py-12">
          <span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl mb-3 block">hotel</span>
          <p className="text-on-surface-variant text-sm">{emptyReasonText(emptyReason)}</p>
          {nextCheckIn && (
            <button
              type="button"
              className="mt-3 min-h-11 px-4 py-2 rounded-xl bg-primary text-on-primary text-sm font-semibold"
              onClick={() => setSearchQuery({ ...searchQuery, ...shiftStay(searchQuery, nextCheckIn) })}
            >
              {`Şu tarihleri göster: ${nextCheckIn}`}
            </button>
          )}
        </div>
      )}

      {/* Offers */}
      {!offerLoading && offers.length > 0 && (
        <div className="space-y-3">
          {offers.map(offer => (
            <OfferCard
              key={`${offer.roomTypeId}-${offer.ratePlanId}`}
              offer={offer}
              query={searchQuery!}
              onLockPrice={handleLockPrice}
              pending={pendingQuote}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function HotelsDetailPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <HotelsDetailContent />
    </Suspense>
  );
}