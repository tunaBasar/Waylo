'use client';
import { HotelArrivalFacts } from '@/components/hotel/HotelArrivalFacts';

import { perPersonText } from '@/lib/per-person';
import { checkoutErrorSentence } from '@/lib/checkout-errors';
import { quotePartyAges, quotePartyLine } from '@/lib/plan-party';
import { HotelPetRuleBlock, useHotelPetRule } from '@/components/PetRule';
import { mentionsPet, petAtHotelLine, takePetAsk, withPetSentence } from '@/lib/pet-rules';
import { roomSplitText } from '@/lib/rooms';
import { PRIMARY_BUTTON } from '@/components/AddToCartButton';
import { useToast } from '@/components/Toast';
import { addedMessage, notAddedMessage, updatedMessage, upsertHotelQuote } from '@/lib/cart-add';
import { cartItemDisplay } from '@/lib/cart-display';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, ApiError, ADMIN_CANNOT_PURCHASE_MESSAGE } from '@/lib/api';
import type { Hotel } from '@/lib/types';
import {
  hotelStayApi,
  stayQueryString,
} from '@/lib/hotel-stay';
import type { Quote } from '@/lib/hotel-stay';
import { defaultSellerFetchers } from '@/lib/seller-facts';
import { sellerWithOperator } from '@/lib/seller-name';
import { taxLinesText } from '@/lib/tax-rates';
import type { TaxLine } from '@/lib/pricing';
import { formatCurrency } from '@/lib/utils';
import { ApproxForeign } from '@/components/i18n/ForeignPrice';
import { MEAL_PLAN_LABEL } from '@/lib/partner';
import { offerPolicyText } from '@/lib/cancellation';
import { useAuth } from '@/lib/auth';
import { guestNameOrUndefined } from '@/lib/guest';
import { addToCart, isValidGuestName, loadCart, saveCart, CART_MAX_ITEMS } from '@/lib/cart';
import { PromoCodeField } from '@/components/PromoCodeField';
import { normalizePromoCode, promoErrorMessage } from '@/lib/pricing';
import { ddMMyyyy, type PlanTransport } from '@/lib/plan';
import { usePlan } from '../../plan/usePlan';
import { stepAfterHotel } from '@/lib/package-plan';
import { currentLoginUrl } from '@/lib/surface';
import { LegalNotice } from '@/components/legal/LegalNotice';
import { useT } from '@/lib/i18n-context';
import { DateChangeMismatch, useDateChangeMismatch } from '@/components/DateChangeFlow';
import { expandSplitRooms, splitNameProblem, SPLIT_ROOMS_HINT, SPLIT_ROOMS_LABEL } from '@/lib/room-split';
import { errorText } from '@/lib/error-text';
import { SpecialRequestField } from '@/components/SpecialRequestField';
import { cleanDraft, draftProblem, roomSlots, sendSpecialRequests, SPECIAL_SAVE_FAILED, specialTargets, type SpecialDraft } from '@/lib/special-requests';

/** "Antalya" -> "Antalya'ya", "Kaş" -> "Kaş'a", "İzmir" -> "İzmir'e" (dative suffix with vowel harmony). */
function dative(city: string): string {
  const name = city.trim();
  const lower = name.toLocaleLowerCase('tr-TR');
  const vowels = lower.match(/[aeıioöuü]/g);
  const lastVowel = vowels ? vowels[vowels.length - 1] : 'e';
  const back = 'aıou'.includes(lastVowel);
  const endsWithVowel = /[aeıioöuü]$/.test(lower);
  return `${name}'${endsWithVowel ? 'y' : ''}${back ? 'a' : 'e'}`;
}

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

/** o3: what happens at zero: the quote ends, a new search asks price and availability again; nothing is charged before paying. */
const PRICE_LOCK_END_TEXT = 'Süre dolunca fiyat ve yer yeniden sorulur, para çekilmez.';

function Countdown({ expiresAt, onExpire }: { expiresAt: string; onExpire: () => void }) {
  const [remaining, setRemaining] = useState(0);

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const now = Date.now();
    const target = new Date(expiresAt).getTime();
    const diff = Math.max(0, Math.floor((target - now) / 1000));
    setRemaining(diff);

    const interval = setInterval(() => {
      const d = Math.max(0, Math.floor((target - Date.now()) / 1000));
      setRemaining(d);
      if (d <= 0) {
        clearInterval(interval);
        onExpire();
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [expiresAt, onExpire]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;

  return (
    <span className="num-strong text-base">
      {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
    </span>
  );
}

function QuoteExpired({ quote }: { quote: Quote }) {
  const { t } = useT();
  return (
    <div className="text-center py-8">
      <span aria-hidden="true" className="material-symbols-outlined text-error text-5xl mb-4 block">hourglass_disabled</span>
      <h3 className="text-lg font-semibold text-on-surface mb-2">{t('Teklifin süresi doldu')}</h3>
      <p className="text-sm text-on-surface-variant mb-4">
        {t('Bu teklif için yeni fiyatlar geçerli olmayabilir.')}
      </p>
      <Link
        href={`/hotels/${quote.hotelId}?${stayQueryString({
          checkIn: quote.checkIn,
          checkOut: quote.checkOut,
          rooms: quote.rooms,
          adults: quote.adults,
          childrenAges: quote.childrenAges,
        })}`}
        className="inline-flex min-h-11 items-center gap-1 text-primary text-sm font-medium hover:underline"
      >
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">search</span>
        {t('Tekrar ara')}
      </Link>
    </div>
  );
}


function QuoteContent() {
  const { t, lang, locale } = useT();
  const params = useParams();
  const id = params?.id as string;
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const { plan, setPlan } = usePlan();

  const [quote, setQuote] = useState<Quote | null>(null);
  // y3-isitme-engelli-2: inside a date change the offer's days must be the chosen days, else nothing goes on to payment
  const dateMismatch = useDateChangeMismatch('HOTEL', quote?.checkIn, quote?.checkOut);
  const [quoteLoading, setQuoteLoading] = useState(true);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [isExpired, setIsExpired] = useState(false);
  const [hotelName, setHotelName] = useState<string | null>(null);
  const [hotelCity, setHotelCity] = useState('');
  const [hotelLoading, setHotelLoading] = useState(false);
  const [booking, setBooking] = useState(false);
  const bookingInFlight = useRef(false);
  const [promoCode, setPromoCode] = useState('');
  const [guestFirstEdit, setGuestFirstEdit] = useState<string | null>(null);
  const [special, setSpecial] = useState<SpecialDraft>({ text: '' });
  const petRule = useHotelPetRule(quote?.hotelId ? String(quote.hotelId) : null);
  // z7: "Kuralı otele sorun" on the hotel page fills the request of this offer
  useEffect(() => {
    if (quote?.hotelId && takePetAsk(String(quote.hotelId))) setSpecial(s => ({ ...s, text: withPetSentence(s.text ?? '', t) })); // eslint-disable-line react-hooks/set-state-in-effect
  }, [quote?.hotelId, t]);
  // D146: opt-in, 2 rooms and more: one booking per room, each cancellable alone
  const [splitRooms, setSplitRooms] = useState(false);
  const [guestLastEdit, setGuestLastEdit] = useState<string | null>(null);
  // Prefill only names the backend accepts (account names may contain digits, e.g. "Musteri E2E")
  // D142: "Başkası için ayırıyorum" leaves the lead guest empty and asks for it instead of the buyer's name
  const [forOther, setForOther] = useState(false);
  const guestFirst = guestFirstEdit ?? (!forOther && isValidGuestName(user?.firstName) ? user!.firstName : '');
  const guestLast = guestLastEdit ?? (!forOther && isValidGuestName(user?.lastName) ? user!.lastName : '');
  const [bookingError, setBookingError] = useState<string | null>(null);
  /** Inline panel of the small "Yalnız oteli mi istiyorsunuz?" link. */
  const [directOpen, setDirectOpen] = useState(false);

  // Load quote
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!id) return;
    setQuoteLoading(true);
    setQuoteError(null);
    hotelStayApi.getQuote(id).then(res => {
      setQuote(res.data);
      setQuoteLoading(false);
    }).catch((err: unknown) => {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403 || err.status === 404)) {
        setQuoteError(t('Teklif bulunamadı'));
      } else {
        setQuoteError(t('Teklif yüklenirken bir hata oluştu'));
      }
      setQuoteLoading(false);
    });
  }, [id, t]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Load hotel name for the quote
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!quote?.hotelId) return;
    setHotelLoading(true);
    api.get<Hotel>(`/api/hotels/${quote.hotelId}`).then(res => {
      setHotelName(res.data.name);
      setHotelCity(res.data.city ?? '');
    }).catch(() => {
      // Ignore failure - show hotel ID fallback
    }).finally(() => {
      setHotelLoading(false);
    });
  }, [quote?.hotelId]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // o3 (Neslihan): the decision screen names the seller and the taxes inside the total like the order page does
  // (seller: GET /api/hotels/{id}/operator; taxes: the pricing preview the order uses, members only, else left out).
  const [seller, setSeller] = useState<string | null>(null);
  const [taxLines, setTaxLines] = useState<TaxLine[] | null>(null);
  useEffect(() => {
    if (!quote?.hotelId) return;
    let live = true;
    void defaultSellerFetchers.hotel(quote.hotelId).then(h => { if (live) setSeller(sellerWithOperator(h.name, h.operatorName, t)); }).catch(() => {});
    void api.get<{ organizationId?: string | null }>(`/api/hotels/${quote.hotelId}`)
      .then(h => h.data.organizationId ? api.post<{ taxLines?: TaxLine[] | null }>('/api/pricing/preview', { vertical: 'HOTEL', supplierOrganizationId: h.data.organizationId,
        grossAmount: quote.totalAmount, currency: quote.currency, serviceDate: quote.checkIn }) : null)
      .then(r => { if (live && r?.data.taxLines?.length) setTaxLines(r.data.taxLines); }).catch(() => {});
    return () => { live = false; };
  }, [quote?.hotelId, quote?.totalAmount, quote?.currency, quote?.checkIn, t]);

  const bookQuote = async () => {
    if (!user || !quote || bookingInFlight.current) return;
    if (dateMismatch) { setBookingError(dateMismatch); return; }
    const specialErr = draftProblem(special, t);
    if (specialErr) { setBookingError(specialErr); return; }
    if (forOther && (!isValidGuestName(guestFirst) || !isValidGuestName(guestLast))) { setBookingError(t('Konaklayacak kişinin adını ve soyadını yazın.')); return; }
    // #e15fcad9: the first name of room 2+ becomes that room's lead guest and needs a surname
    const nameErr = splitRooms && quote.rooms >= 2 ? splitNameProblem(special, quote.rooms, t) : null;
    if (nameErr) { setBookingError(nameErr); return; }
    bookingInFlight.current = true;
    setBooking(true);
    setBookingError(null);
    try {
      const guest = {
        ...(guestNameOrUndefined(guestFirst) ? { guestFirstName: guestNameOrUndefined(guestFirst) } : {}),
        ...(guestNameOrUndefined(guestLast) ? { guestLastName: guestNameOrUndefined(guestLast) } : {}),
      };
      const promo = promoCode.trim() ? { promoCode: normalizePromoCode(promoCode) } : {};
      // D146: ticked and the room prices add up: one package order with one HOTEL item per room, else as today
      const split = splitRooms && quote.rooms >= 2
        ? await expandSplitRooms([{ vertical: 'HOTEL', request: { quoteId: quote.quoteId, ...guest }, special, splitRooms: true }],
          () => Promise.resolve(quote), body => hotelStayApi.createQuote(body).then(r => r.data), (a: number, c: string) => formatCurrency(a, c, locale), t)
        : null;
      const lines = split && split.lines.length > 1 ? split.lines : [{ vertical: 'HOTEL', special }];
      const response = split && split.lines.length > 1
        ? await api.post<{ id: string; items?: { id: string; vertical: string }[] }>('/api/orders/package', {
          items: split.lines.map(l => ({ vertical: 'HOTEL', ...l.request })), ...promo })
        : await api.post<{ id: string; items?: { id: string; vertical: string }[] }>('/api/orders/hotel', {
          quoteId: quote.quoteId, notes: null, ...guest, ...promo });
      if (!(await sendSpecialRequests(response.data.id, specialTargets(lines, response.data.items)))) toast.error(t(SPECIAL_SAVE_FAILED));
      for (const r of split?.reasons ?? []) toast.info(r);
      router.push(`/orders?created=${response.data.id}`);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === 'ADMIN_CANNOT_PURCHASE') setBookingError(t(ADMIN_CANNOT_PURCHASE_MESSAGE));
        else if (error.code === 'GUEST_NAME_INVALID') setBookingError(t('Misafir adı veya soyadı geçersiz (sadece harf, boşluk, tire ve kesme işareti)'));
        else if (error.status === 404) setBookingError(t('Teklif bulunamadı'));
        else if (error.status === 409) setBookingError(t('Seçilen oda için müsaitlik kalmadı veya teklif başka bir işlemde kullanılıyor'));
        else if (promoErrorMessage(error.code)) setBookingError(t(promoErrorMessage(error.code) as string));
        // i1: a known code gets its own sentence, an unknown one a neutral sentence (no guess from the status)
        else if (error.status === 503 && !error.code) setBookingError(t('Otel servisi şu an yanıt vermiyor, lütfen biraz sonra tekrar deneyin'));
        else setBookingError(t(checkoutErrorSentence(error.code, error.status)));
      } else {
        setBookingError(errorText(error, t, lang, t('Rezervasyon oluşturulamadı')));
      }
    } finally {
      setBooking(false);
      bookingInFlight.current = false;
    }
  };

  if (quoteLoading) return <LoadingState />;
  if (quoteError || !quote) return <ErrorState message={quoteError ?? t('Teklif bulunamadı')} />;

  const expired = quote.expired || isExpired;
  const perNight = quote.nights > 0 ? quote.totalAmount / quote.nights : quote.totalAmount;
  // Already planned for this hotel: keep the planner state. Otherwise the hero starts the planner from this quote.
  const planned = !!plan?.hotel && !!hotelName && plan.hotel.name === hotelName;
  const city = planned ? (plan?.hotel?.city ?? '') : hotelCity;
  const showHero = !expired && !!hotelName && !!city;

  const cartItem = () => ({
    vertical: 'HOTEL' as const, label: `${hotelName || t('Otel')} - ${t(quote.roomTypeName)}`, amount: quote.totalAmount,
    stay: { checkIn: quote.checkIn, checkOut: quote.checkOut },
    people: quote.adults + quote.childrenAges.length, // i1-3: the cart says the price per person
    hotelPolicy: { policy: quote.cancellationPolicy, daysBefore: quote.freeCancellationDaysBefore ?? null },
    currency: quote.currency, expiresAt: quote.expiresAt, ...(splitRooms && quote.rooms >= 2 ? { splitRooms: true } : {}), special: { ...(cleanDraft(special) ?? { text: '' }), slots: roomSlots(quote.roomGuests, quote.adults, quote.childrenAges.length) }, request: {
      quoteId: quote.quoteId,
      ...(isValidGuestName(guestFirst) ? { guestFirstName: guestNameOrUndefined(guestFirst) } : {}),
      ...(isValidGuestName(guestLast) ? { guestLastName: guestNameOrUndefined(guestLast) } : {}),
    },
  });

  function continueIn(next?: PlanTransport): boolean {
    if (!user) { router.push(currentLoginUrl()); return false; }
    if (dateMismatch) { toast.error(dateMismatch); return false; }
    const item = cartItem();
    const up = upsertHotelQuote(loadCart(), { ...item, id: '' }, hotelName || t('Otel'));
    if (up.result === 'replaced') {
      saveCart(up.items);
      toast.success(updatedMessage(hotelName || t('Otel'), t));
    } else if (up.result === 'same') {
      // same quote already in the cart: nothing to change
    } else if (addToCart(item)) toast.success(addedMessage(cartItemDisplay(item, t).title, t));
    else if (loadCart().length >= CART_MAX_ITEMS) toast.warning(notAddedMessage(loadCart().length, CART_MAX_ITEMS, t));
    if (planned && plan) {
      // D118: a package plan keeps its transport mode unless the customer picks another one.
      // persona y9: the party of this offer (adults, children with their ages) goes on to flights, bus and the cart
      setPlan({ ...plan, adults: quote!.adults, ...quotePartyAges(quote!.childrenAges), transport: next ?? (plan.curatedPackage ? plan.transport : undefined) });
    } else {
      setPlan({
        city, adults: quote!.adults, from: quote!.checkIn, ...quotePartyAges(quote!.childrenAges),
        hotel: { id: String(quote!.hotelId), name: hotelName!, city },
        checkIn: quote!.checkIn, checkOut: quote!.checkOut, transport: next,
      });
    }
    return true;
  }

  /** The one primary action: hotel into the cart (never twice), plan from the offer, then the transport step. */
  function chooseTransport() {
    if (continueIn()) router.push(planned ? stepAfterHotel(plan?.curatedPackage) : '/plan/transport');
  }

  return (
    <div className="space-y-space-md">
      <Link href="/hotels" className="inline-flex min-h-11 items-center gap-1 text-primary text-sm font-medium hover:underline">
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">arrow_back</span> {t('Otellere dön')}
      </Link>

      <div className={`grid gap-6 items-start ${showHero ? 'lg:grid-cols-[minmax(0,1fr)_380px]' : 'max-w-xl'}`}>
        {showHero && (
          <section aria-labelledby="route-title" className="relative overflow-hidden rounded-3xl bg-primary text-on-primary p-6 sm:p-10">
            <h2 id="route-title" className="font-display text-3xl sm:text-4xl leading-tight max-w-md">{t('Otel teklifiniz hazır')}</h2>
            <p className="mt-3 text-base opacity-90">
              {t('Yalnız oteli ayırabilir ya da {city} ulaşımı ekleyebilirsiniz. Fiyat kilitliyken karar verin.', { city: lang === 'tr' ? dative(city) : city })}
            </p>
          </section>
        )}

        <aside className="rounded-2xl border border-outline-variant bg-surface-container-lowest p-5 space-y-4 lg:sticky lg:top-4">
          {expired ? (
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-error-container text-on-error-container text-xs font-bold">
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">hourglass_disabled</span>
              {t('Süresi doldu')}
            </span>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-warning-container px-3 py-2 text-sm font-bold text-on-warning-container">
              <span className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">timer</span>
                {t('Fiyat kilitli')}
              </span>
              <Countdown expiresAt={quote.expiresAt} onExpire={() => setIsExpired(true)} />
            </div>
          )}
          {!expired && <p className="text-xs text-on-surface-variant" data-testid="price-lock-end">{t(PRICE_LOCK_END_TEXT)}</p>}

          <div>
            <h1 className="text-2xl text-on-surface">
              {hotelLoading ? t('Yükleniyor...') : (hotelName || t('Otel #{id}', { id: quote.hotelId }))}
            </h1>
            {/* PERSONA-FIXES 9.8: the partner's rate plan name may carry its own cancellation words; the card shows only the computed rule below */}
            <p className="mt-1 text-sm text-on-surface-variant">{t(quote.roomTypeName)}</p>
          </div>
          <HotelArrivalFacts hotelId={quote.hotelId ? String(quote.hotelId) : null} />

          <DateChangeMismatch text={dateMismatch} />
          <dl className="space-y-2 border-t border-outline-variant pt-3 text-sm">
            <div className="flex justify-between"><dt className="text-on-surface-variant">{t('Giriş')}</dt><dd className="num-strong">{ddMMyyyy(quote.checkIn, locale)}</dd></div>
            <div className="flex justify-between"><dt className="text-on-surface-variant">{t('Çıkış')}</dt><dd className="num-strong">{ddMMyyyy(quote.checkOut, locale)}</dd></div>
            <div className="flex justify-between"><dt className="text-on-surface-variant">{t('Süre')}</dt><dd className="num">{t('{count} gece', { count: quote.nights })}</dd></div>
            <div className="flex justify-between"><dt className="text-on-surface-variant">{t('Misafir')}</dt><dd>{`${t('{count} oda', { count: quote.rooms })}, ${t('{count} yetişkin', { count: quote.adults })}`}</dd></div>
            {roomSplitText(quote.roomGuests) && (
              <div className="flex justify-between gap-4"><dt className="text-on-surface-variant">{t('Odalar')}</dt><dd className="text-right" data-testid="quote-room-split">{roomSplitText(quote.roomGuests)}</dd></div>
            )}
            {quote.childrenAges.length > 0 && (
              <div className="flex justify-between"><dt className="text-on-surface-variant">{t('Çocuk yaşları')}</dt><dd className="num">{quote.childrenAges.join(', ')}</dd></div>
            )}
          </dl>

          <div className="flex flex-wrap gap-2 text-xs font-bold">
            {MEAL_PLAN_LABEL[quote.mealPlan] && (
              <span className="inline-flex items-center gap-1 rounded-full bg-success-container px-3 py-1 text-on-success-container">
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">restaurant</span>
                {t(MEAL_PLAN_LABEL[quote.mealPlan])}
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-container px-3 py-1 text-on-surface-variant">
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">event_busy</span>
              {offerPolicyText(quote.cancellationPolicy, quote.freeCancellationDaysBefore, quote.checkIn, undefined, t)}
            </span>
          </div>

          {quote.nightly.length > 0 && (
            <details className="text-sm">
              <summary className="min-h-11 cursor-pointer py-2 text-xs font-bold text-on-surface">{quote.rooms >= 2 ? t('Gecelik fiyatlar ({rooms} oda için)', { rooms: quote.rooms }) : t('Gecelik fiyatlar')}</summary>
              <div className="space-y-1">
                {quote.nightly.map((night, i) => (
                  <div key={i} className="flex justify-between text-xs text-on-surface-variant">
                    <span className="num">{ddMMyyyy(night.stayDate, locale)}</span>
                    <span className="num">{formatCurrency(night.amount, night.currency, locale)}</span>
                  </div>
                ))}
              </div>
            </details>
          )}

          <div className="border-t border-outline-variant pt-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-bold text-on-surface">{t('Toplam')}</span>
              <span className="num-strong text-2xl text-on-surface">{formatCurrency(quote.totalAmount, quote.currency, locale)}{quote.currency === 'TRY' && <> <ApproxForeign amount={quote.totalAmount} /></>}</span>
            </div>
            {quote.nights > 1 && (
              <p className="num text-right text-xs text-on-surface-variant">{quote.nights} × {formatCurrency(perNight, quote.currency, locale)}</p>
            )}
            {taxLines && <p className="num text-right text-xs text-on-surface-variant" data-testid="quote-tax-lines">{t('Vergiler dahil')}: {taxLinesText(taxLines, quote.currency, t, locale)}</p>}
            {seller && <p className="text-right text-xs text-on-surface-variant" data-testid="quote-seller">{t('Satıcı')}: {seller}</p>}
            {mentionsPet(special.text) && petAtHotelLine(petRule, quote.nights, t) && (
              <p className="num text-right text-xs text-on-surface-variant" data-testid="pet-at-hotel">{petAtHotelLine(petRule, quote.nights, t)}</p>
            )}
            <p className="text-right text-xs text-on-surface-variant" data-testid="quote-party-line">{quotePartyLine(quote.adults, quote.childrenAges, t)}</p>
            {perPersonText(quote.totalAmount, quote.adults + quote.childrenAges.length, quote.currency, t, locale) && (
              <p className="num text-right text-xs text-on-surface-variant" data-testid="quote-per-person">{perPersonText(quote.totalAmount, quote.adults + quote.childrenAges.length, quote.currency, t, locale)}</p>
            )}
          </div>

          {expired ? <QuoteExpired quote={quote} /> : (
            <div className="space-y-3">
              <HotelPetRuleBlock compact hotelId={quote.hotelId ? String(quote.hotelId) : null} petsAllowed={mentionsPet(special.text)} totalText={formatCurrency(quote.totalAmount, quote.currency, locale)}
                onAsk={() => setSpecial(s => ({ ...s, text: withPetSentence(s.text ?? '', t) }))} />
              <SpecialRequestField vertical="HOTEL" value={special} onChange={setSpecial} compact
                roomSlots={roomSlots(quote.roomGuests, quote.adults, quote.childrenAges.length)} />
              {quote.rooms >= 2 && (
                <label className="flex items-start gap-2 text-sm text-on-surface" data-testid="quote-split-rooms">
                  <input type="checkbox" className="mt-1 h-4 w-4" checked={splitRooms} onChange={e => setSplitRooms(e.target.checked)}
                    aria-describedby="quote-split-rooms-hint" />
                  <span>{t(SPLIT_ROOMS_LABEL)}
                    <span id="quote-split-rooms-hint" className="block text-xs text-on-surface-variant">{t(SPLIT_ROOMS_HINT)}</span></span>
                </label>
              )}
              {/* c) two equal ways: the hotel alone or with transport (persona walk 01.01.2027: four people missed the small link) */}
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setDirectOpen(o => !o)} aria-expanded={directOpen} aria-controls="direct-booking-panel"
                  data-testid="quote-direct-toggle" className={`${PRIMARY_BUTTON} w-full`}>
                  <span aria-hidden="true" className="material-symbols-outlined text-[18px]">hotel</span>
                  {t('Yalnız oteli ayır')}
                </button>
                <button type="button" onClick={chooseTransport} disabled={!showHero}
                  data-testid="quote-choose-transport" className={`${PRIMARY_BUTTON} w-full`}>
                  <span aria-hidden="true" className="material-symbols-outlined text-[18px]">alt_route</span>
                  {t('Ulaşım ekle')}
                </button>
              </div>
              <p className="text-center text-xs text-on-surface-variant">{t('Ulaşım eklerseniz otel sepetinize eklenir, hepsini tek sepette ödersiniz.')}</p>
              {directOpen && (
                <div id="direct-booking-panel" className="space-y-3 rounded-xl border border-outline-variant bg-surface-container-low p-3">
                  <PromoCodeField vertical="OTEL" grossAmount={quote.totalAmount} currency={quote.currency} code={promoCode} onCodeChange={setPromoCode} />
                  <label className="flex min-h-11 items-center gap-2 text-sm text-on-surface">
                    <input type="checkbox" className="h-5 w-5 accent-primary" checked={forOther} data-testid="quote-for-other"
                      onChange={e => { setForOther(e.target.checked); setGuestFirstEdit(null); setGuestLastEdit(null); }} />
                    {t('Başkası için ayırıyorum')}
                  </label>
                  {forOther && <p className="text-xs text-on-surface-variant">{t('Konaklayacak kişinin adını yazın. Siparişten sonra "Misafire gönder" ile fiyatsız belgeyi ona iletebilirsiniz.')}</p>}
                  <div className="grid grid-cols-2 gap-3">
                    <label className="text-xs font-medium text-on-surface-variant">{t('Misafir adı')}
                      <input value={guestFirst} onChange={e => setGuestFirstEdit(e.target.value)} maxLength={80} autoComplete="given-name"
                        className="mt-1 w-full min-h-11 rounded-lg border border-outline-variant bg-surface px-3 py-2 text-sm text-on-surface" />
                    </label>
                    <label className="text-xs font-medium text-on-surface-variant">{t('Misafir soyadı')}
                      <input value={guestLast} onChange={e => setGuestLastEdit(e.target.value)} maxLength={80} autoComplete="family-name"
                        className="mt-1 w-full min-h-11 rounded-lg border border-outline-variant bg-surface px-3 py-2 text-sm text-on-surface" />
                    </label>
                  </div>
                  <LegalNotice kind="guest" />
                  <button type="button" onClick={bookQuote} disabled={booking || !user} aria-busy={booking}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-outline bg-surface-container-lowest px-5 py-2 text-sm font-bold text-on-surface transition-colors hover:bg-surface-container active:scale-[0.98] active:bg-surface-container-high focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50">
                    {booking && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-on-surface/30 border-t-on-surface" />}
                    {booking ? t('Rezervasyon oluşturuluyor...') : t('Ödemeye geç')}
                  </button>
                </div>
              )}
              {bookingError && <p className="text-sm text-error" role="alert">{bookingError}</p>}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

export default function QuoteDetailPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <QuoteContent />
    </Suspense>
  );
}
