'use client';

import { HotelPriceAlert } from '@/components/hotel/HotelPriceAlert';
import { SourceLanguageNote } from '@/components/i18n/SourceLanguageNote';
import { HotelPetRuleBlock } from '@/components/PetRule';
import { askPetLater } from '@/lib/pet-rules';
import { usePageTitle } from '@/lib/use-page-title';
import { usePageShown } from '@/lib/use-page-shown';
import { kidsText, resizeParty, splitAges } from '@/lib/party-text';
import { DateField } from '@/components/calendar/DateField';

import { cityCountryLine } from '@/lib/country';
import { Suspense, useCallback, useEffect, useId, useRef, useState } from 'react';
import { HotelAmenities, useHotelAmenities } from '@/components/hotel/HotelAmenities';
import { HotelArrivalFacts } from '@/components/hotel/HotelArrivalFacts';
import { useT } from '@/lib/i18n-context';
import { AmenityHint, AmenityRooms } from '@/components/hotel/AmenityRooms';
import { amenityParam, offersForAmenities, parseAmenityParam } from '@/lib/hotel-amenities';
import { currentLoginUrl } from '@/lib/surface';
import { useRouter, useSearchParams, useParams } from 'next/navigation';
import Link from 'next/link';
import { api, ApiError, ADMIN_CANNOT_PURCHASE_MESSAGE } from '@/lib/api';
import { certificateLine, hotelDocumentsApi } from '@/lib/hotel-documents';
import type { Hotel } from '@/lib/types';
import {
  todayIso, validateStay, stayQueryString, parseStayQuery,
  hotelStayApi,
} from '@/lib/hotel-stay';
import { groupRooms } from '@/lib/offer-groups';
import { RoomGroupCard } from '@/components/RoomGroupCard';
import { roomsForParty, roomsNeededButton } from '@/lib/rooms';
import { emptyReasonText, shiftStay, stayDraftState, type StayQuery, type AvailableOffer, type EmptyReason } from '@/lib/hotel-stay';
import { useAuth } from '@/lib/auth';
import { HotelReviews } from '@/components/HotelReviews';
import { HotelPackages } from '@/components/hotel/HotelPackages';
import { ShareButton } from '@/components/ShareButton';
import { FavouriteError, FavouriteHeart, useFavourites } from '@/components/FavouriteHeart';
import { cheapestNightly, factTiles, ratingChip } from '@/lib/hotel-detail';
import { FactTiles, NightlyPrice, PhoneHero, PhotoLightbox, PhotoMosaic, useLightbox, type HotelPhoto as PublicPhoto } from '@/components/hotel/PhotoLed';
import { RatingChipView } from '@/components/hotel/RatingChip';
import { recordRecentHotel } from '@/lib/recent-hotels';
import { hotelCoverUrl } from '@/lib/hotel-media';
import { saveTrip } from '@/lib/use-trip-context';
import { useDateChangeWanted } from '@/components/DateChangeFlow';
import { readTripContext, tripAgesOfHotel } from '@/lib/trip-context';
import { stayFromTrip } from '@/lib/stay-from-trip';
import { hotelErrorText } from '@/lib/hotel-errors';
import { urlParty } from '@/lib/hotel-url-search';
import { pinPoint } from '@/lib/hotel-map';
import { HotelLocation } from '@/components/map/HotelLocation';
import { scrollBehavior } from '@/components/map/useMapScheme';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

function ErrorState({ message }: { message: string }) {
  const { t } = useT();
  return (
    <div className="text-center py-16">
      <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant text-5xl mb-4 block">error</span>
      <p className="text-on-surface-variant text-sm">{message}</p>
      <Link href="/hotels" className="inline-flex items-center gap-1 text-primary text-sm font-medium mt-4 hover:underline">
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">arrow_back</span> {t('Otellere dön')}
      </Link>
    </div>
  );
}

function LoadingState() {
  const { t } = useT();
  return (
    <div className="text-center py-16">
      <div className="w-12 h-12 border-3 border-primary/30 border-t-primary rounded-full animate-spin mx-auto mb-4" />
      <p className="text-on-surface-variant text-sm">{t('Yükleniyor...')}</p>
    </div>
  );
}

interface StayFormProps {
  initial: StayQuery;
  onValidSubmit: (q: StayQuery) => void;
  /** Every change of the fields, so that the rooms below never show another stay (y9-supheci-3). */
  onDraft: (q: StayQuery) => void;
}

function StayForm({ initial, onValidSubmit, onDraft }: StayFormProps) {
  const { t } = useT();
  const uid = useId();
  const [checkIn, setCheckIn] = useState(initial.checkIn);
  const [checkOut, setCheckOut] = useState(initial.checkOut);
  const [rooms, setRooms] = useState(String(initial.rooms));
  const [adults, setAdults] = useState(String(initial.adults));
  // PERSONA-FIXES 13.7: never more rooms than adults. Raising the rooms raises the adults, lowering the adults lowers the rooms.
  const changeRooms = (v: string) => {
    setRooms(v);
    const n = parseInt(v, 10);
    if (Number.isInteger(n) && n > (parseInt(adults, 10) || 0)) setAdults(String(Math.min(20, n)));
  };
  const changeAdults = (v: string) => {
    setAdults(v);
    const n = parseInt(v, 10);
    if (Number.isInteger(n) && n >= 1 && (parseInt(rooms, 10) || 0) > n) setRooms(String(n));
  };
  const [childrenAges, setChildrenAges] = useState<number[]>(initial.childrenAges);
  // i4-cift: the check-out message comes with a search attempt (or an emptied check-out), never on arrival
  const [error, setError] = useState<string | null>(null);
  // PERSONA-FIXES 9.2: a check-in on or after the check-out empties the check-out and asks for it, never a silent change
  const changeCheckIn = (v: string) => {
    setCheckIn(v);
    if (checkOut && v && checkOut <= v) { setCheckOut(''); setError(t('Çıkış tarihini seçin.')); }
  };
  const changeCheckOut = (v: string) => {
    setCheckOut(v);
    if (v) setError(null);
  };

  const handleSubmit = useCallback(() => {
    setError(null);
    const q: StayQuery = {
      checkIn,
      checkOut,
      rooms: parseInt(rooms, 10),
      adults: parseInt(adults, 10),
      childrenAges,
    };
    const err = validateStay(q, undefined, t);
    if (err) {
      setError(err);
      return;
    }
    onValidSubmit(q);
  }, [checkIn, checkOut, rooms, adults, childrenAges, onValidSubmit, t]);

  useEffect(() => {
    onDraft({ checkIn, checkOut, rooms: parseInt(rooms, 10), adults: parseInt(adults, 10), childrenAges });
  }, [checkIn, checkOut, rooms, adults, childrenAges, onDraft]);

  // i2: a child starts at 5 (it started at 0, a baby); babies (0-1) are added apart
  const addChild = () => {
    setChildrenAges(prev => resizeParty(prev, splitAges(prev).childAges.length + 1, splitAges(prev).infants));
  };
  const addBaby = () => {
    setChildrenAges(prev => resizeParty(prev, splitAges(prev).childAges.length, splitAges(prev).infants + 1));
  };

  const removeChild = (index: number) => {
    setChildrenAges(prev => prev.filter((_, i) => i !== index));
  };

  const setChildAge = (index: number, age: number) => {
    setChildrenAges(prev => prev.map((a, i) => (i === index ? age : a)));
  };

  return (
    <div id="stay-form" className="scroll-mt-24">
      <div className="flex items-center gap-2 mb-3">
        <span aria-hidden="true" className="material-symbols-outlined text-primary text-[20px]">calendar_month</span>
        <h3 className="text-sm font-semibold text-on-surface">{t('Konaklama Araması')}</h3>
      </div>

      <div className="grid grid-cols-2 gap-3 mb-3">
        <div>
          <DateField kind="travel" label={t('Giriş')} id={`${uid}-ci`} value={checkIn} onChange={changeCheckIn} />
        </div>
        <div>
          <DateField kind="travel" label={t('Çıkış')} id={`${uid}-co`} value={checkOut} onChange={changeCheckOut} min={checkIn || undefined} />
        </div>
        <div>
          <label htmlFor={`${uid}-rm`} className="block text-xs text-on-surface-variant mb-1">{t('Oda')}</label>
          <input
            id={`${uid}-rm`}
            type="number"
            min={1}
            max={10}
            value={rooms}
            onChange={e => changeRooms(e.target.value)}
            className="min-h-11 w-full bg-surface-container-lowest text-on-surface text-sm rounded-lg px-3 py-2 outline-none shadow-sm border border-outline/30 focus:border-primary transition-colors"
          />
        </div>
        <div>
          <label htmlFor={`${uid}-ad`} className="block text-xs text-on-surface-variant mb-1">{t('Yetişkin')}</label>
          <input
            id={`${uid}-ad`}
            type="number"
            min={1}
            max={20}
            value={adults}
            onChange={e => changeAdults(e.target.value)}
            className="min-h-11 w-full bg-surface-container-lowest text-on-surface text-sm rounded-lg px-3 py-2 outline-none shadow-sm border border-outline/30 focus:border-primary transition-colors"
          />
        </div>
      </div>

      <div className="mb-3">
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs text-on-surface-variant">{childrenAges.length ? kidsText(childrenAges, t) : t('Çocuk veya bebek yok')}</label>
            <span className="flex gap-1">
            <button
              type="button"
              onClick={addBaby}
              disabled={childrenAges.length >= 10}
              className="min-h-11 px-2 text-xs text-primary font-medium rounded-lg hover:underline disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-primary"
            >
              {t('+ Bebek (0-1) ekle')}
            </button>
            <button
              type="button"
              onClick={addChild}
              disabled={childrenAges.length >= 10}
              className="min-h-11 px-2 text-xs text-primary font-medium rounded-lg hover:underline disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-primary"
            >
              {t('+ Çocuk ekle')}
            </button>
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {childrenAges.map((age, index) => (
              <div key={index} className="flex items-center gap-1">
                <span className="text-xs text-on-surface-variant">{age <= 1 ? t('Bebek {index}:', { index: index + 1 - splitAges(childrenAges).childAges.length }) : t('Çocuk {index}:', { index: index + 1 })}</span>
                <input
                  aria-label={age <= 1 ? t('Bebek {index} yaş', { index: index + 1 - splitAges(childrenAges).childAges.length }) : t('Çocuk {index} yaş', { index: index + 1 })}
                  type="number"
                  min={age <= 1 ? 0 : 2}
                  max={age <= 1 ? 1 : 17}
                  value={age}
                  onChange={e => setChildAge(index, parseInt(e.target.value, 10) || 0)}
                  className="min-h-11 w-16 bg-surface-container-lowest text-on-surface text-sm rounded-lg px-2 py-1 outline-none shadow-sm border border-outline/30 focus:border-primary transition-colors"
                />
                <button
                  onClick={() => removeChild(index)}
                  type="button"
                  className="flex h-11 w-11 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
                  aria-label={t('Çocuk sil')}
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px]">close</span>
                </button>
              </div>
            ))}
          </div>
        </div>

      {error && (
        <div role="alert" className="mb-3 p-2.5 rounded-lg bg-error-container text-error text-xs font-medium">
          {error}
        </div>
      )}

      <button
        onClick={handleSubmit}
        className="w-full min-h-11 bg-primary text-on-primary text-sm font-semibold py-2.5 rounded-xl shadow-sm hover:bg-primary-hover active:scale-[0.98] transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        {t('Müsaitlik Ara')}
      </button>
    </div>
  );
}

function HotelsDetailContent() {
  const params = useParams();
  const id = params?.id as string;
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, locale } = useT();

  const { user: authUser } = useAuth();
  const { favouriteIds, busyIds, toggle: toggleFavourite, error: favouriteError, clearError: clearFavouriteError } = useFavourites();

  const [hotel, setHotel] = useState<Hotel | null>(null);
  usePageTitle(hotel?.name);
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
  usePageShown(() => setPendingQuote(false)); // "Seç" leaves for the offer and keeps this page hidden
  const [searchQuery, setSearchQuery] = useState<StayQuery | null>(
    () => parseStayQuery(searchParams),
  );
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  // y9-supheci-3: the fields' stay. A changed valid stay is searched again by itself, else the room list closes.
  const [draft, setDraft] = useState<StayQuery | null>(null);
  // y3-isitme-engelli-2: cacheComponents keeps this route alive in a hidden Activity, so a second address of the same
  // hotel (date change: 20-23 seen before, now 27-30) shows the kept page. The address is the only truth for the stay:
  // when it carries a stay that differs from the state, the state follows it (boxes, rooms and the quote request).
  const urlStayKey = (() => { const q = parseStayQuery(searchParams); return q ? stayQueryString(q) : null; })();
  const [seenUrlStay, setSeenUrlStay] = useState(urlStayKey);
  if (urlStayKey !== seenUrlStay) {
    setSeenUrlStay(urlStayKey);
    const q = urlStayKey ? parseStayQuery(searchParams) : null;
    if (q && (!searchQuery || stayQueryString(searchQuery) !== urlStayKey)) { setSearchQuery(q); setDraft(null); }
  }
  const urlStay = urlStayKey ? parseStayQuery(searchParams) : null;
  useDateChangeWanted('HOTEL', urlStay?.checkIn ?? null, urlStay?.checkOut ?? null);
  const draftState = stayDraftState(draft, searchQuery);
  // D123 5.4: the amenities chosen on the results stay in the address and order the rooms.
  const amenityKey = amenityParam(parseAmenityParam(searchParams.getAll('amenities')));
  const amenities = parseAmenityParam(amenityKey);
  const amenityData = useHotelAmenities(id);
  const clearAmenities = () => {
    const next = new URLSearchParams(searchParams.toString());
    next.delete('amenities');
    router.replace(`/hotels/${id}?${next.toString()}`, { scroll: false });
  };
  const [notPublished, setNotPublished] = useState(false);
  const [photos, setPhotos] = useState<PublicPhoto[]>([]);
  const [certNumber, setCertNumber] = useState<string | null>(null);
  const lightbox = useLightbox();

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
      else setHotelError(t('Otel bulunamadı'));
      setHotelLoading(false);
    });
  }, [id, t]);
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
    // A stay looked at on the hotel page is the trip context (TRIP-CONTEXT-CONTRACT 2).
    saveTrip({ city: hotel.city, start: searchQuery.checkIn, end: searchQuery.checkOut, adults: searchQuery.adults, ...tripAgesOfHotel(searchQuery.childrenAges) }, 'HOTEL');
    setOfferLoading(true);
    setOfferError(null);
    const key = stayQueryString(searchQuery);
    let stale = false; // the newest search wins, an older answer arriving later is dropped
    hotelStayApi.availability(id, searchQuery).then(res => {
      if (stale) return;
      setLoadedKey(key);
      setOffers(res.data.offers);
      setEmptyReason(res.data.emptyReason ?? null);
      setNextCheckIn(res.data.nextAvailableCheckIn ?? null);
      setOfferLoading(false);
    }).catch(err => {
      if (stale) return;
      setLoadedKey(key);
      setOfferError(hotelErrorText(err, undefined, t));
      setOfferLoading(false);
    });
    return () => { stale = true; };
  }, [id, searchQuery, hotel, t]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const handleFormSubmit = useCallback((q: StayQuery) => {
    setNoticeMessage(null);
    setSearchQuery(q);
    router.replace(`/hotels/${id}?${stayQueryString(q)}${amenityKey ? `&amenities=${encodeURIComponent(amenityKey)}` : ''}`);
  }, [id, router, amenityKey]);

  useEffect(() => {
    if (draftState !== 'search' || !draft) return;
    const timer = setTimeout(() => handleFormSubmit(draft), 700);
    return () => clearTimeout(timer);
  }, [draftState, draft, handleFormSubmit]);

  // i4-cift: a link without dates (favourites, "Son baktıklarınız", map) takes the last search or stay of this city
  const tripStayTried = useRef(false);
  useEffect(() => {
    if (!hotel || searchQuery || searchParams.get('checkIn') || tripStayTried.current) return;
    tripStayTried.current = true;
    const s = stayFromTrip(readTripContext(), hotel.city, todayIso());
    if (s) queueMicrotask(() => handleFormSubmit({ ...s, rooms: roomsForParty(s.adults, s.childrenAges.length) }));
  }, [hotel, searchQuery, searchParams, handleFormSubmit]);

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
        setOfferError(t(ADMIN_CANNOT_PURCHASE_MESSAGE));
      } else if (err instanceof ApiError && err.code === 'HOTEL_NOT_BOOKABLE') {
        setOfferError(t('Bu otel şu anda rezervasyona açık değil.'));
      } else if (err instanceof ApiError && (err.status === 409 || err.status === 422)) {
        setNoticeMessage(t('Fiyat veya müsaitlik değişti, lütfen tekrar arayın'));
        // Re-run availability to refresh
        if (searchQuery) {
          hotelStayApi.availability(hotel.id, searchQuery).then(r => {
            setOffers(r.data.offers);
          }).catch(() => {
            // Re-run failed; notice message stays visible
          });
        }
      } else {
        setOfferError(hotelErrorText(err, t('Teklif oluşturulurken bir hata oluştu.'), t));
      }
    });
  }, [hotel, searchQuery, router, authUser, t]);

  if (hotelLoading) return <LoadingState />;
  if (notPublished) {
    return (
      <div className="text-center py-16" data-testid="hotel-not-published">
        <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant text-5xl mb-4 block">visibility_off</span>
        <h2 className="text-lg font-semibold text-on-surface">{t('Bu otel şu anda yayında değil')}</h2>
        <p className="text-on-surface-variant text-sm mt-1">{t('Otel yayından kaldırılmış veya henüz yayına alınmamış olabilir.')}</p>
        <Link href="/hotels" className="inline-flex items-center gap-1 text-primary text-sm font-medium mt-4 hover:underline">
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">arrow_back</span> {t('Otellere dön')}
        </Link>
      </div>
    );
  }
  if (hotelError || !hotel) return <ErrorState message={hotelError ?? t('Otel bulunamadı')} />;

  const urlOf = (p: PublicPhoto) => `${API_BASE}/api/hotels/${encodeURIComponent(hotel.id)}/media/${encodeURIComponent(p.id)}`;
  const queryLoaded = !!searchQuery && loadedKey === stayQueryString(searchQuery) && !offerLoading && draftState === 'same';
  const shownOffers = queryLoaded ? offers : [];
  // Live run 5.2: with "Engelli odası" chosen the from-price is the price of such a room, not of the hotel's cheapest.
  const nightly = cheapestNightly(offersForAmenities(shownOffers, parseAmenityParam(amenityKey), amenityData));
  const tiles = factTiles(shownOffers, searchQuery?.checkIn, undefined, new Date(), locale, t);
  const rating = ratingChip(hotel.averageScore, hotel.reviewCount, locale, t);
  const town = cityCountryLine(hotel.city, hotel.country);
  const point = pinPoint(hotel);
  const showOnMap = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    document.getElementById('konum')?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    window.history.replaceState(null, '', '#konum');
  };
  const isFavourite = favouriteIds.includes(hotel.id);
  const heart = (
    <FavouriteHeart hotelId={hotel.id} hotelName={hotel.name} favourite={isFavourite} busy={busyIds.includes(hotel.id)} onToggle={toggleFavourite}
      className="shadow-card hover:bg-surface-container-high active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" />
  );
  const goBack = () => { if (window.history.length > 1) router.back(); else router.push('/hotels'); };
  // Phone bar: with offers it leads to the rooms, otherwise to the date picker (focus moves to the first date field)
  const barAction = shownOffers.length > 0 ? t('Odaları görün') : t('Tarih seçin');
  const onBarAction = () => {
    const target = document.getElementById(shownOffers.length > 0 ? 'rooms' : 'stay-form');
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    (target?.querySelector<HTMLElement>('button, input') ?? null)?.focus({ preventScroll: true });
  };

  return (
    <div className="pb-28 lg:pb-0">
      <FavouriteError message={favouriteError} onClose={clearFavouriteError} />

      {/* Phones: the app's full-bleed hero */}
      <PhoneHero photos={photos} urlOf={urlOf} hotelName={hotel.name} onBack={goBack} onOpen={lightbox.open}
        actions={<>
          <ShareButton hotel={hotel} stay={searchQuery} className="rounded-full bg-surface-container-lowest shadow-card [&>p:empty]:hidden" />
          {heart}
        </>} />

      {/* Desktop: back link and photo mosaic */}
      <Link href="/hotels" className="mb-4 hidden min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary lg:inline-flex">
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">arrow_back</span> {t('Otellere dön')}
      </Link>
      <PhotoMosaic photos={photos} urlOf={urlOf} hotelName={hotel.name} onOpen={lightbox.open} />
      {lightbox.index != null && photos.length > 0 && (
        <PhotoLightbox photos={photos} urlOf={urlOf} hotelName={hotel.name} index={lightbox.index} onIndex={lightbox.setIndex} onClose={lightbox.close} />
      )}

      <div className="grid gap-6 lg:mt-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
        {/* Name, town, rating, facts */}
        <section className="relative z-10 -mt-6 space-y-5 lg:col-start-1 lg:row-start-1 lg:mt-0" aria-labelledby="hotel-name">
          <div className="rounded-photo bg-surface-container-lowest p-5 shadow-card lg:p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-2">
                <h1 id="hotel-name" className="text-2xl font-bold tracking-tight text-on-surface lg:text-3xl">{hotel.name}</h1>
                <p className="flex flex-wrap items-center gap-1 text-sm text-on-surface-variant">
                  <span aria-hidden="true" className="material-symbols-outlined text-[18px]">location_on</span>
                  <span>{town}</span>
                  {hotel.starRating > 0 && <span>{t('· {count} yıldızlı', { count: hotel.starRating })}</span>}
                  {point && (
                    <a href="#konum" onClick={showOnMap} data-testid="show-on-map"
                      className="ml-1 inline-flex min-h-11 items-center rounded-lg px-1 font-semibold text-primary underline-offset-2 hover:underline active:text-primary-pressed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                      {t('Haritada göster')}
                    </a>
                  )}
                </p>
                <RatingChipView rating={rating} className="shadow-none ring-1 ring-outline-variant" />
              </div>
              <div className="hidden shrink-0 items-start gap-2 lg:flex">
                <ShareButton hotel={hotel} stay={searchQuery} />
                {heart}
              </div>
            </div>
            {hotel.address && (
              <p className="mt-4 flex items-center gap-1 text-xs text-on-surface-variant">
                <span aria-hidden="true" className="material-symbols-outlined text-[14px]">signpost</span>
                {hotel.address}
              </p>
            )}
            {certificateLine(certNumber) && (
              <p className="mt-2 flex items-center gap-1 text-xs text-on-surface-variant" data-testid="tourism-certificate">
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">verified</span>
                <span className="num">{certificateLine(certNumber)}</span>
              </p>
            )}
            {hotel.description && (
              <p className="mt-4 text-sm leading-relaxed text-on-surface-variant">{hotel.description}</p>
            )}
            {/* the description and the room names are the hotel's own Turkish text */}
            <SourceLanguageNote by="hotel" className="mt-1" />
          </div>
          <FactTiles tiles={tiles} />
        </section>

        {/* Booking card: sticky on the right on desktop, in the flow on phones */}
        <aside className="lg:col-start-2 lg:row-span-2 lg:row-start-1" aria-label={t('Rezervasyon')}>
          <div className="space-y-4 rounded-photo bg-surface-container-lowest p-5 shadow-card lg:sticky lg:top-24" data-testid="booking-card">
            {nightly ? <NightlyPrice nightly={nightly} rooms={searchQuery?.rooms} /> : (
              <p className="text-sm text-on-surface-variant">{t('Fiyatları görmek için tarih seçin.')}</p>
            )}
            <StayForm
        key={searchQuery ? stayQueryString(searchQuery) : 'default'}
        initial={searchQuery || {
          // PERSONA-FIXES 9.2: a link with a check-in but no check-out keeps the check-in and asks for the check-out
          // i4-cift: without dates and without a trip of this city the form stays empty (no made-up stay for one person)
          checkIn: /^\d{4}-\d{2}-\d{2}$/.test(searchParams.get('checkIn') ?? '') ? searchParams.get('checkIn') as string : '',
          checkOut: '',
          rooms: 1,
          adults: 2,
          childrenAges: [],
          ...urlParty(searchParams),
          // PERSONA-FIXES 13.5: a link without rooms uses the party default
          ...(urlParty(searchParams).rooms === undefined ? { rooms: roomsForParty(urlParty(searchParams).adults ?? 1, urlParty(searchParams).childrenAges?.length ?? 0) } : {}),
        }}
        onDraft={setDraft}
        onValidSubmit={handleFormSubmit}
      />
          </div>
        </aside>

        {/* Rooms and reviews */}
        <section id="rooms" className="scroll-mt-24 space-y-4 lg:col-start-1 lg:row-start-2" aria-labelledby="rooms-title">
          <h2 id="rooms-title" className="text-xl font-bold text-on-surface">{t('Odalar')}</h2>
      <AmenityHint amenities={amenities} onClear={clearAmenities} />
      {!searchQuery && (
        <p className="text-sm text-on-surface-variant">{t('Müsait odaları ve fiyatları görmek için tarihlerinizi seçin.')}</p>
      )}

      {/* Notice / stale-price banner */}
      {noticeMessage && (
        <div className="p-4 rounded-xl bg-warning-container text-on-warning-container text-sm font-medium text-center">
          {noticeMessage}
        </div>
      )}

      {draftState === 'stale' && (
        <p role="status" data-testid="stay-changed" className="p-4 rounded-xl bg-warning-container text-on-warning-container text-sm font-medium text-center">
          {t('Tarih değişti, müsaitliği yenileyin.')}
        </p>
      )}
      {draftState === 'search' && <LoadingState />}
      {draftState === 'same' && <>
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
          <p className="text-on-surface-variant text-sm">{emptyReasonText(emptyReason, t, locale)}</p>
          {emptyReason?.code === 'NO_ROOM_TYPE_FOR_GROUP' && typeof emptyReason.roomsNeeded === 'number' && emptyReason.roomsNeeded >= 2 && emptyReason.roomsNeeded <= searchQuery.adults && (
            <button
              type="button"
              data-testid="rooms-needed"
              className="mt-3 min-h-11 px-4 py-2 rounded-xl bg-primary text-on-primary text-sm font-semibold"
              onClick={() => setSearchQuery({ ...searchQuery, rooms: emptyReason.roomsNeeded as number })}
            >
              {roomsNeededButton(emptyReason.roomsNeeded, t)}
            </button>
          )}
          {nextCheckIn && (
            <button
              type="button"
              className="mt-3 min-h-11 px-4 py-2 rounded-xl bg-primary text-on-primary text-sm font-semibold"
              onClick={() => setSearchQuery({ ...searchQuery, ...shiftStay(searchQuery, nextCheckIn) })}
            >
              {t('Şu tarihleri göster: {date}', { date: locale === 'tr-TR' ? nextCheckIn : new Date(`${nextCheckIn}T12:00:00`).toLocaleDateString(locale, { timeZone: 'Europe/Istanbul' }) })}
            </button>
          )}
        </div>
      )}

      {/* Offers */}
      {/* D130: price alert for this hotel and the stay that is shown */}
      {!offerLoading && searchQuery && loadedKey === stayQueryString(searchQuery) && hotel.city && (
        <HotelPriceAlert stay={{ city: hotel.city, hotelId: hotel.id, hotelName: hotel.name, checkIn: searchQuery.checkIn, checkOut: searchQuery.checkOut,
          adults: searchQuery.adults, rooms: searchQuery.rooms, childrenAges: searchQuery.childrenAges }} />
      )}
      {!offerLoading && searchQuery && loadedKey === stayQueryString(searchQuery) && offers.length > 0 && (
        <div className="space-y-3">
          <AmenityRooms groups={groupRooms(offers)} amenities={amenities} data={amenityData} roomTypeIdOf={g => g.roomTypeId}
            render={g => (
            <RoomGroupCard
              key={g.roomTypeId}
              group={g}
              checkIn={searchQuery!.checkIn}
              people={searchQuery!.adults + searchQuery!.childrenAges.length}
              pending={pendingQuote}
              onSelect={o => handleLockPrice(o.roomTypeId, o.ratePlanId, searchQuery!)}
            />
          )} />
        </div>
      )}
      </>}

          <HotelAmenities data={amenityData} />
          <div className="pt-4"><HotelPetRuleBlock hotelId={hotel.id} petsAllowed={!!amenityData?.hotelCodes.includes('pets_allowed')} onAsk={() => { askPetLater(hotel.id); document.getElementById('rooms')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} askLabel={t('Kuralı otele sorun: oda seçin, istek hazır olacak')} /></div>
          <HotelArrivalFacts hotelId={hotel.id} />
          {point && <div className="pt-4"><HotelLocation point={point} address={hotel.address} city={hotel.city} /></div>}
          <div className="pt-4"><HotelReviews hotelId={hotel.id} /></div>
          {hotel.city && <HotelPackages hotelId={hotel.id} city={hotel.city} />}
        </section>
      </div>

      {/* Phones: sticky price bar above the bottom navigation */}
      <div className="fixed inset-x-0 z-40 flex items-center gap-4 border-t border-outline-variant bg-surface-container-lowest px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 lg:hidden"
        style={{ bottom: 'var(--customer-bottom-bar, 0px)' }} data-testid="hotel-price-bar">
        <div className="min-w-0 flex-1"><NightlyPrice nightly={nightly} size="md" rooms={searchQuery?.rooms} /></div>
        <button type="button" onClick={onBarAction}
          className="min-h-11 flex-1 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary shadow-sm transition hover:bg-primary-hover active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
          {barAction}
        </button>
      </div>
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
