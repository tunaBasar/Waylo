import { useAuth } from '@/features/auth/AuthContext';
import { HotelPriceAlert } from '@/components/hotel/HotelPriceAlert';
import { SourceLanguageNote } from '@/components/SourceLanguageNote';
import { HotelPetRuleBlock } from '@/features/pets/PetRule';
import { askPetLater } from '@/features/pets/petRules';
import { RoomGroupCard } from '@/components/RoomGroupCard';
import { groupRooms } from '@/features/hotels/rooms';
import { setReturnTo } from '@/features/auth/gate';
import { FavouriteError, HeartButton } from '@/features/favourites/HeartButton';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import type { Availability } from '@/api';
import { getHotelOrNotPublic, hotelsApi, stayQueryString, type HotelResult } from '@/features/hotels/api';
import { useAsync } from '@/features/useAsync';
import { DateChangeBar } from '@/features/orders/DateChangeFlow';
import { dayMonthYearText } from '@/features/shortDate';
import { stayFromTrip } from '@/features/hotel/stayFromTrip';
import { useTrip } from '@/features/trip/TripContext';
import { roomsForParty } from '@/features/hotels/roomsParty';
import { useRecordHotelView } from '@/features/recentHotels/useRecentHotels';
import { AsyncView, Button, ErrorBanner, Muted, Title } from '@/components/ui';
import { AppHeader } from '@/components/AppHeader';
import { ShareHotelButton } from '@/features/share/ShareHotelButton';
import { DateField } from '@/components/DateField';
import { FactTiles, HeroCircle, HotelHero, PhotoStrip, StickyPriceBar } from '@/components/hotel/PhotoLed';
import { cheapestNightly, factTiles, ratingChip } from '@/features/hotel/detail';
import { addDays, fmtDate, isoDate, istanbulToday, parseIsoDate } from '@/features/dates';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { reviewsApi, scoreText, type HotelReviewPage } from '@/features/reviews/api';
import { ApiError } from '@/api';
import { checkoutErrorMessage } from '@/features/orders/api';
import { showWithRoomsText } from '@/features/hotels/roomsParty';
import { groupReasonText, hotelErrorText } from '@/features/hotels/errors';
import { HotelLocation } from '@/components/map/HotelLocation';
import { pinPoint } from '@/features/hotel/map';
import { HotelPackages } from '@/components/hotel/HotelPackages';
import { HotelAmenities, useHotelAmenities } from '@/components/hotel/HotelAmenities';
import { HotelArrivalFacts } from '@/features/orders/HotelArrivalFacts';
import { AmenityHint, AmenityRooms } from '@/components/hotel/AmenityRooms';
import { offersForAmenities, parseAmenityParam } from '@/features/hotels/amenities';
import { useT } from '@/i18n/LanguageContext';
import { trT, type TFn } from '@/i18n/i18n';

export function emptyReasonText(r: Availability['emptyReason'], t: TFn = trT, locale = 'tr-TR'): string {
  if (!r) return t('Bu tarihlerde uygun oda yok.');
  if (r.code === 'NO_STOCK') return r.date ? t('Bu tarihlerde oda kalmadı ({date}).', { date: dayMonthYearText(r.date, locale) }) : t('Bu tarihlerde oda kalmadı.');
  if (r.code === 'NO_PRICE_FOR_OCCUPANCY') return r.date ? t('Bu kişi sayısı için fiyat tanımlı değil ({date}).', { date: dayMonthYearText(r.date, locale) }) : t('Bu kişi sayısı için fiyat tanımlı değil.');
  return groupReasonText(r, t);
}

/** "15.01" from an ISO day. */
const ddMMDot = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;

export function shiftedStay(checkIn: string, checkOut: string, next: string): { checkIn: string; checkOut: string } {
  const nights = Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000);
  return { checkIn: next, checkOut: new Date(Date.parse(next) + nights * 86_400_000).toISOString().slice(0, 10) };
}

/** PHOTO-LED-DESIGN-CONTRACT 2.2: photo-led hotel detail (hero, rating chip, fact tiles, photo strip, D101 room cards, sticky bar). */
export default function HotelDetail() {
  const router = useRouter();
  const { t, locale } = useT();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { user } = useAuth();
  const p = useLocalSearchParams<{ id: string; checkIn: string; checkOut: string; rooms: string; adults: string; childrenAges?: string | string[]; amenities?: string }>();
  // D123 5.4: the amenities chosen on the results stay in the address (setParams keeps them through date changes).
  const amenities = parseAmenityParam(p.amenities ?? null);
  const amenityData = useHotelAmenities(p.id);
  const ages = ([] as string[]).concat(p.childrenAges ?? []).map(Number).filter((n) => !Number.isNaN(n));
  const stay = { checkIn: p.checkIn, checkOut: p.checkOut, rooms: Number(p.rooms) || 1, adults: Number(p.adults) || 2, childrenAges: ages };
  const hotel = useAsync(() => getHotelOrNotPublic(p.id), [p.id]);
  const notPublic = hotel.data?.kind === 'notPublic';
  useRecordHotelView(hotel.data?.kind === 'ok' ? hotel.data.hotel : null);
  // i4-cift: opened without dates (favourites, recently viewed, map): the last search or stay of this city, else no dates
  const { trip } = useTrip();
  const tripTried = useRef(false);
  useEffect(() => {
    if (tripTried.current || p.checkIn || hotel.data?.kind !== 'ok') return;
    tripTried.current = true;
    const st = stayFromTrip(trip, hotel.data.hotel.city, isoDate(istanbulToday()));
    if (st) router.setParams({ checkIn: st.checkIn, checkOut: st.checkOut, adults: String(st.adults), rooms: String(roomsForParty(st.adults, st.childrenAges.length)), ...(st.childrenAges.length ? { childrenAges: st.childrenAges.map(String) } : {}) });
  }, [hotel.data, p.checkIn, trip, router]);
  const avail = useAsync(() => hotelsApi.availability(p.id, stay).catch((e: unknown) => {
    // PERSONA-FIXES 9.2: no English server text; offline keeps its own banner
    if (e instanceof ApiError && !e.isNetwork) throw new ApiError(hotelErrorText(e, undefined, t), e.status, e.code, e.details);
    throw e;
  }), [p.id, stayQueryString(stay)], !notPublic && !hotel.loading); // y9-supheci-3: children too, every change searches again
  const reviews = useAsync(() => reviewsApi.list(p.id), [p.id], !notPublic && !hotel.loading);
  const photos = useAsync(() => hotelsApi.photos(p.id), [p.id], hotel.data?.kind === 'ok');
  const certificate = useAsync(() => hotelsApi.certificateNumber(p.id), [p.id], hotel.data?.kind === 'ok');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const datesY = useRef(0);
  const sheetY = useRef(0);
  const konumY = useRef(0);

  const stayQs = () => {
    const qs = new URLSearchParams({ checkIn: p.checkIn ?? '', checkOut: p.checkOut ?? '', rooms: String(stay.rooms), adults: String(stay.adults) });
    ages.forEach((a) => qs.append('childrenAges', String(a)));
    return qs;
  };

  async function pick(roomTypeId: string, ratePlanId: string, key: string) {
    if (!user) {
      setReturnTo(`/hotel/${p.id}?${stayQs()}`);
      router.navigate('/(auth)/login');
      return;
    }
    setBusy(key); setError(null);
    try {
      const q = await hotelsApi.createQuote({ hotelId: p.id, roomTypeId, ratePlanId, ...stay });
      router.push(`/quote/${q.quoteId}`);
    } catch (e) {
      setError(e instanceof ApiError ? hotelErrorText(e, checkoutErrorMessage(e), t) : t('Teklif oluşturulamadı'));
    } finally { setBusy(null); }
  }

  const back = () => (router.canGoBack() ? router.back() : router.replace('/hotels'));
  const inDate = p.checkIn ? parseIsoDate(p.checkIn) : null;
  const outDate = p.checkOut ? parseIsoDate(p.checkOut) : null;
  const nightsText = inDate && outDate ? `${fmtDate(inDate)} - ${fmtDate(outDate)} · ${t('{count} gece', { count: Math.round((outDate.getTime() - inDate.getTime()) / 86_400_000) })}` : null;
  const offers = avail.data?.offers ?? [];
  const okHotel = hotel.data?.kind === 'ok' ? hotel.data.hotel : null;
  const photoList = photos.data ?? [];

  // Loading, missing or unpublished hotel: the plain header layout of before (no hero without a hotel).
  if (!okHotel) {
    return (
      <View style={s.root}>
        <Stack.Screen options={{ headerShown: false }} />
        <AppHeader title={t('Otel')} subtitle={nightsText ?? undefined} onBack={back} />
        <ScrollView style={s.root} contentContainerStyle={s.plain}>
          <AsyncView<HotelResult> state={hotel} emptyText={t('Otel bulunamadı.')}>
            {() => (<><Title>{t('Bu otel şu anda yayında değil')}</Title><Muted>{t('Otel yayından kaldırılmış veya henüz yayına alınmamış olabilir.')}</Muted><Button title={t('Geri dön')} kind="secondary" onPress={() => router.back()} /></>)}
          </AsyncView>
        </ScrollView>
      </View>
    );
  }
  const h = okHotel;
  const town = [h.address, h.city].filter(Boolean).join(' · ');
  const point = pinPoint(h);
  const showMap = () => scrollRef.current?.scrollTo({ y: Math.max(sheetY.current + konumY.current - space.md, 0), animated: true });

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView ref={scrollRef} style={s.root} keyboardShouldPersistTaps="handled">
        <HotelHero hotelId={p.id} photo={photoList[0] ?? null} name={h.name} town={town} rating={ratingChip(h.averageScore, h.reviewCount, locale, t)} onBack={back}
          onShowMap={point ? showMap : undefined}
          actions={(
            <>
              <HeroCircle><ShareHotelButton hotel={h} /></HeroCircle>
              <HeroCircle><HeartButton hotelId={h.id} hotelName={h.name} returnTo={`/hotel/${p.id}?${stayQs()}`} /></HeroCircle>
            </>
          )} />
        <View style={s.sheet} onLayout={(e) => { sheetY.current = e.nativeEvent.layout.y; }}>
          <FavouriteError />
          <FactTiles tiles={factTiles(offers, p.checkIn, undefined, undefined, locale, t)} />
          <PhotoStrip hotelId={p.id} photos={photoList} />
          {h.starRating > 0 ? (
            <View accessible accessibilityLabel={t('{count} yıldız', { count: h.starRating })} style={{ flexDirection: 'row' }}>
              {Array.from({ length: Math.max(0, Math.min(5, Math.round(h.starRating))) }, (_, i) => (
                <MaterialCommunityIcons key={i} name="star" size={16} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
              ))}
            </View>
          ) : null}
          {certificate.data ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]} testID="tourism-certificate">{t('Kültür ve Turizm Bakanlığı belge no: {number}', { number: certificate.data })}</Text> : null}
          {h.description ? <Text style={[type.bodyLg, { color: color.onSurface }]}>{h.description}</Text> : null}
          <SourceLanguageNote by="hotel" />

          <View onLayout={(e) => { datesY.current = e.nativeEvent.layout.y; }} style={{ gap: space.sm }} testID="stay-dates">
            <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface }]}>{t('Tarihler')}</Text>
            {inDate && outDate ? (
              <View style={s.row}>
                <View style={s.half}>
                  <DateField compact label={t('Giriş tarihi')} value={inDate} minimumDate={istanbulToday()} onChange={(d) => {
                    const next = isoDate(d);
                    router.setParams(outDate <= d ? { checkIn: next, checkOut: isoDate(addDays(d, 1)) } : { checkIn: next });
                  }} />
                </View>
                <View style={s.half}>
                  <DateField compact label={t('Çıkış tarihi')} value={outDate} minimumDate={addDays(inDate, 1)} onChange={(d) => router.setParams({ checkOut: isoDate(d) })} />
                </View>
              </View>
            ) : (
              <View style={s.row}>
                <View style={s.half}>
                  <DateField compact label={t('Giriş tarihi')} value={istanbulToday()} minimumDate={istanbulToday()} onChange={(d) => router.setParams({ checkIn: isoDate(d), checkOut: isoDate(addDays(d, 1)), rooms: String(stay.rooms), adults: String(stay.adults) })} />
                </View>
              </View>
            )}
            {nightsText ? <Text style={[type.monoMd, { color: color.onSurfaceVariant }]}>{nightsText}</Text> : null}
          </View>

          <ErrorBanner message={error} />
          <DateChangeBar />
          <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface }]}>{t('Oda teklifleri')}</Text>
          <AmenityHint amenities={amenities} onClear={() => router.setParams({ amenities: undefined })} />
          {/* D130: price alert for this hotel and the stay that is shown */}
          {p.checkIn && p.checkOut && hotel.data?.kind === 'ok' && hotel.data.hotel.city ? (
            <HotelPriceAlert stay={{ city: hotel.data.hotel.city, hotelId: p.id, hotelName: hotel.data.hotel.name, ...stay }} returnPath={`/hotel/${p.id}`} />
          ) : null}
          <AsyncView<Availability> state={avail} isEmpty={() => false} emptyText={t('Bu tarihlerde uygun oda yok.')}>
            {(a) => a.offers.length === 0 ? (
              <View style={[s.card, { alignItems: 'center' }]}>
                <MaterialCommunityIcons name="calendar-remove-outline" size={32} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
                <Text style={[type.titleMd, { color: color.onSurface }]}>{t('Bu tarihlerde uygun oda yok')}</Text>
                <Text style={[type.bodyMd, { color: color.onSurfaceVariant, textAlign: 'center' }]}>{emptyReasonText(a.emptyReason, t, locale)}</Text>
                {a.emptyReason?.code === 'NO_ROOM_TYPE_FOR_GROUP' && a.emptyReason.roomsNeeded && a.emptyReason.roomsNeeded > stay.rooms ? (
                  <Button title={showWithRoomsText(a.emptyReason.roomsNeeded, t)} onPress={() => router.setParams({ rooms: String(a.emptyReason?.roomsNeeded) })} />
                ) : null}
                {a.nextAvailableCheckIn ? (
                  <Button title={t('Şu tarihleri göster: {date}', { date: (() => { const d = parseIsoDate(a.nextAvailableCheckIn); return d ? fmtDate(d) : a.nextAvailableCheckIn; })() })} onPress={() => { if (a.nextAvailableCheckIn) router.setParams(shiftedStay(p.checkIn, p.checkOut, a.nextAvailableCheckIn)); }} />
                ) : null}
              </View>
            ) : <AmenityRooms groups={groupRooms(a.offers)} amenities={amenities} data={amenityData} roomTypeIdOf={(g) => g[0].roomTypeId}
              render={(g) => <RoomGroupCard key={g[0].roomTypeId} group={g} rooms={stay.rooms} checkIn={p.checkIn} busy={busy} onPick={(o, key) => pick(o.roomTypeId, o.ratePlanId, key)} />} />}
          </AsyncView>
          <HotelAmenities data={amenityData} />
          <HotelPetRuleBlock hotelId={p.id} petsAllowed={!!amenityData?.hotelCodes.includes('pets_allowed')} onAsk={() => askPetLater(p.id)} askLabel={t('Kuralı otele sorun: oda seçin, istek hazır olacak')} />
          <HotelArrivalFacts hotelId={p.id} />
          {point ? (
            <View onLayout={(e) => { konumY.current = e.nativeEvent.layout.y; }}>
              <HotelLocation point={point} name={h.name} address={h.address ?? ''} city={h.city ?? ''} />
            </View>
          ) : null}
          <View style={s.offerFoot}>
            <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface }]}>{t('Değerlendirmeler')}</Text>
            {reviews.data && reviews.data.items.length > 0 && scoreText(h.averageScore, h.reviewCount) ? (
              <Text style={[type.monoSm, { color: color.onSurfaceVariant }]}>{`${(h.averageScore ?? 0).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} / 5`}</Text>
            ) : null}
          </View>
          <Muted>{t('Değerlendirmeleri yalnız bu otelde Waylo üzerinden konaklayıp çıkış yapan misafirler yazabilir.')}</Muted>
          <AsyncView<HotelReviewPage> state={reviews} isEmpty={(r) => r.items.length === 0} emptyText={t('Bu otel için henüz değerlendirme yok. Değerlendirmeyi yalnız bu otelde konaklamış misafirler, konaklamadan sonra yazabilir.')}>
            {(r) => r.items.map((v) => (
              <View key={v.id} style={s.card}>
                <View style={s.offerFoot}>
                  <Text style={[type.titleMd, { color: color.onSurface }]}>{t('Puan: {score} / 5', { score: v.score })}</Text>
                  <Text style={[type.monoSm, { color: color.onSurfaceVariant }]}>{fmtDate(new Date(v.createdAt))}</Text>
                </View>
                {v.text ? <Text style={[type.bodyLg, { color: color.onSurface }]}>{v.text}</Text> : null}
                <Muted>{v.reviewerName ? `${v.reviewerName} · ${t('Doğrulanmış konaklama')}` : t('Doğrulanmış konaklama')}</Muted>
                {v.partnerResponse ? (
                  <View style={s.reply}>
                    <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{t('Otel yanıtı')}</Text>
                    <Text style={[type.bodyMd, { color: color.onSurface }]}>{v.partnerResponse}</Text>
                  </View>
                ) : null}
              </View>
            ))}
          </AsyncView>
          <HotelPackages hotelId={h.id} city={h.city} />
        </View>
      </ScrollView>
      {/* z8 #8: with dates chosen the button shows them (tap still leads to the dates), else "Tarih seçin" */}
      <StickyPriceBar nightly={cheapestNightly(offersForAmenities(offers, amenities, amenityData))}
        action={stay.checkIn && stay.checkOut ? t('{from} - {to} · değiştir', { from: ddMMDot(stay.checkIn), to: ddMMDot(stay.checkOut) }) : undefined}
        onPress={() => scrollRef.current?.scrollTo({ y: Math.max(datesY.current - space.md, 0), animated: true })} />
    </View>
  );
}

const makeStyles = ({ color, radius, card, name }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  plain: { padding: space.xl, gap: space.md },
  sheet: {
    marginTop: -space.xxl, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, backgroundColor: color.surface,
    paddingHorizontal: space.lg, paddingTop: space.xxl, paddingBottom: space.xxl, gap: space.lg,
  },
  row: { flexDirection: 'row', gap: space.sm },
  half: { flex: 1 },
  card: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, padding: space.lg, gap: space.sm, minHeight: MIN_TOUCH },
  offerFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  reply: { backgroundColor: name === 'dark' ? color.surfaceContainer : color.surfaceLow, borderRadius: radius.md, borderLeftWidth: 2, borderLeftColor: color.primary, padding: space.md, gap: space.xs },
});
