import { useRef, useState, type ComponentRef } from 'react';
import { RoomGroupCard } from '@/components/RoomGroupCard';
import { groupRooms } from '@/features/hotels/rooms';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { Pressable } from '@/components/Tap';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { HotelAmenities, useHotelAmenities } from '@/components/hotel/HotelAmenities';
import { AmenityHint, AmenityRooms } from '@/components/hotel/AmenityRooms';
import { parseAmenityParam } from '@/features/hotels/amenities';
import { ApiError, type Availability, type CalendarDay } from '@/api';
import { getHotelOrNotPublic, hotelsApi, type HotelResult } from '@/features/hotels/api';
import { FactTiles, HeroCircle, HotelHero, PhotoStrip } from '@/components/hotel/PhotoLed';
import { factTiles, ratingChip } from '@/features/hotel/detail';
import { FavouriteError, HeartButton } from '@/features/favourites/HeartButton';
import { useAsync } from '@/features/useAsync';
import { useRecordHotelView } from '@/features/recentHotels/useRecentHotels';
import { useAuth } from '@/features/auth/AuthContext';
import { setReturnTo } from '@/features/auth/gate';
import { usePlan } from '@/features/plan/PlanContext';
import { PlanSteps } from '@/components/PlanSteps';
import { PackageBadge, PackagePlanBanner } from '@/components/packages/PackagePlanBanner';
import { packageRoomsFirst } from '@/features/packages/packagePlan';
import { hotelPartyAges, hotelRoomsParam, planHotelChildAges, planHotelQuery, planPartyText, planRooms } from '@/features/plan/planParty';
import { roomsSubtitle, showWithRoomsText } from '@/features/hotels/roomsParty';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { stayBarAction } from '@/features/plan/flow';
import {
  cheapestNights, dayCellLabel, isDayTappable, monthGrid, monthIndexFor, nightsBetween, PLAN_CALENDAR_DAYS, PLAN_MAX_ADULTS, priceChip,
  rangeSummaryText, rangeTotal, tapDay, totalFromText, type StayRange,
} from '@/features/plan/plan';
import { fmtDate, istanbulTodayIso, parseIsoDate } from '@/features/dates';
import { checkoutErrorMessage } from '@/features/orders/api';
import { emptyReasonText } from '@/app/hotel/[id]';
import { AppHeader } from '@/components/AppHeader';
import { ShareHotelButton } from '@/features/share/ShareHotelButton';
import { AsyncView, Button, ErrorBanner, Muted, Title } from '@/components/ui';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { trT, type TFn } from '@/i18n/i18n';

const t: TFn = trT;
// Turkish source keys of the weekday heads (Monday first), translated where shown.
const WEEKDAYS = [t('Pt'), t('Sa'), t('Ça'), t('Pe'), t('Cu'), t('Ct'), t('Pz')];
const day = (iso: string) => { const d = parseIsoDate(iso); return d ? fmtDate(d) : iso; };
const validIso = (v: string | undefined) => (v && parseIsoDate(v) ? v : null);

/** Planner step 3: pick the stay on the hotel's night calendar, then an offer for exactly that stay. */
export default function PlanHotel() {
  const router = useRouter();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { t, locale } = useT();
  const { user } = useAuth();
  const { plan, setStay } = usePlan();
  const p = useLocalSearchParams<{ id: string; adults?: string; checkIn?: string; checkOut?: string; childAges?: string; infantAges?: string; rooms?: string; amenities?: string }>();
  // D123 5.4: the amenities chosen on the planner results stay in the address and order the rooms.
  const amenities = parseAmenityParam(p.amenities ?? null);
  const amenityData = useHotelAmenities(p.id);
  const paramAdults = Number(p.adults);
  const adults = plan?.adults ?? (paramAdults >= 1 && paramAdults <= PLAN_MAX_ADULTS ? paramAdults : 2);
  const [today] = useState(() => istanbulTodayIso());
  const calendarFrom = plan?.from && plan.from >= today ? plan.from : today;
  const hotel = useAsync(() => getHotelOrNotPublic(p.id), [p.id]);
  const isOk = hotel.data?.kind === 'ok';
  useRecordHotelView(hotel.data?.kind === 'ok' ? hotel.data.hotel : null);
  const photos = useAsync(() => hotelsApi.photos(p.id), [p.id], isOk);
  // D115: the plan's children and infants count for the room (calendar, availability and quote take childrenAges).
  // 8.2: with no plan (an address opened directly) the address carries the party.
  const ages = hotelPartyAges(plan, { childAges: p.childAges, infantAges: p.infantAges });
  const kids = planHotelChildAges(ages);
  const kidsKey = kids.join(',');
  // PERSONA-FIXES 13.5: the plan's rooms (changed value or the party's default); an address without a plan carries its own
  const [roomsOverride, setRoomsOverride] = useState<number | null>(null);
  const rooms = roomsOverride ?? planRooms(plan, { adults, rooms: hotelRoomsParam(p.rooms), ages });
  const calendar = useAsync(() => hotelsApi.calendar(p.id, { from: calendarFrom, days: PLAN_CALENDAR_DAYS, adults, childrenAges: kids, rooms }), [p.id, calendarFrom, adults, kidsKey, rooms], isOk);
  const [range, setRange] = useState<StayRange>(() => {
    const a = validIso(p.checkIn); const b = validIso(p.checkOut);
    return a && b && b > a ? { checkIn: a, checkOut: b } : { checkIn: null, checkOut: null };
  });
  const [rangeErr, setRangeErr] = useState<string | null>(null);
  const checkIn = range.checkIn;
  const checkOut = range.checkOut;
  const stay = checkIn && checkOut ? { checkIn, checkOut, rooms, adults, childrenAges: kids } : null;
  const avail = useAsync(
    () => (stay ? hotelsApi.availability(p.id, stay) : Promise.resolve(null as Availability | null)),
    [p.id, checkIn, checkOut, adults, kidsKey, rooms], stay !== null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [monthPick, setMonthPick] = useState<number | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const offersY = useRef(0);
  const [atOffers, setAtOffers] = useState(false);
  const insets = useSafeAreaInsets();
  const hotelName = hotel.data?.kind === 'ok' ? hotel.data.hotel.name : t('Otel');
  const okHotel = hotel.data?.kind === 'ok' ? hotel.data.hotel : null;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/plan' as Href));

  const onDay = (d: CalendarDay, days: CalendarDay[]) => {
    const r = tapDay(range, d, days, t);
    setRange(r.range); setRangeErr(r.error); setError(null);
  };

  async function pick(roomTypeId: string, ratePlanId: string, key: string) {
    if (!stay || hotel.data?.kind !== 'ok') return;
    const h = hotel.data.hotel;
    setStay({ hotel: { id: h.id, name: h.name, city: h.city }, checkIn: stay.checkIn, checkOut: stay.checkOut, adults, ...ages, ...(plan?.rooms || roomsOverride ? { rooms } : {}) });
    if (!user) {
      setReturnTo(`/plan/hotel/${p.id}?${planHotelQuery(adults, ages, stay, rooms)}`);
      router.navigate('/(auth)/login');
      return;
    }
    setBusy(key); setError(null);
    try {
      const q = await hotelsApi.createQuote({ hotelId: p.id, roomTypeId, ratePlanId, ...stay });
      router.push(`/quote/${q.quoteId}`);
    } catch (e) {
      setError(e instanceof ApiError ? checkoutErrorMessage(e) : t('Teklif oluşturulamadı'));
    } finally { setBusy(null); }
  }

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      {okHotel ? null : <AppHeader title={hotelName} subtitle={`${planPartyText(adults, ages, t)}${roomsSubtitle(rooms, t)}`} onBack={goBack} />}
      <ScrollView ref={scrollRef} style={s.root} contentContainerStyle={okHotel ? undefined : s.content} keyboardShouldPersistTaps="handled" scrollEventThrottle={100}
        onScroll={(e) => { const past = offersY.current > 0 && e.nativeEvent.contentOffset.y + e.nativeEvent.layoutMeasurement.height > offersY.current + 160; if (past !== atOffers) setAtOffers(past); }}>
        {okHotel ? (
          <HotelHero hotelId={p.id} photo={photos.data?.[0] ?? null} name={okHotel.name} town={[okHotel.address, okHotel.city].filter(Boolean).join(' · ')}
            rating={ratingChip(okHotel.averageScore, okHotel.reviewCount, locale, t)} onBack={goBack}
            actions={(
              <>
                <HeroCircle><ShareHotelButton hotel={okHotel} /></HeroCircle>
                <HeroCircle><HeartButton hotelId={okHotel.id} hotelName={okHotel.name} returnTo={`/plan/hotel/${p.id}?${planHotelQuery(adults, ages, { checkIn, checkOut }, rooms)}`} /></HeroCircle>
              </>
            )} />
        ) : null}
        <View style={okHotel ? s.sheet : s.plainBody}>
        <PlanSteps current="HOTEL" />
        <PackagePlanBanner />
        <AsyncView<HotelResult> state={hotel} emptyText={t('Otel bulunamadı.')}>
          {(r) => r.kind === 'notPublic' ? (
            <>
              <Title>{t('Bu otel şu anda yayında değil')}</Title>
              <Muted>{t('Otel yayından kaldırılmış veya henüz yayına alınmamış olabilir.')}</Muted>
            </>
          ) : (
            <>
              <FavouriteError />
              <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{`${planPartyText(adults, ages, t)}${roomsSubtitle(rooms, t)}`}</Text>
              <FactTiles tiles={factTiles(avail.data?.offers ?? [], checkIn, undefined, undefined, locale, t)} />
              <PhotoStrip hotelId={p.id} photos={photos.data ?? []} />
            </>
          )}
        </AsyncView>
        {isOk ? (
          <>
            <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface }]}>{t('Tarihleri seçin')}</Text>
            <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>
              {checkIn && !checkOut ? t('Çıkış gününe dokunun.') : t('Giriş gününe dokunun. Fiyatlar 1 gecelik en uygun fiyattır.')}{rooms >= 2 ? ` ${t('Fiyatlar {count} oda için toplamdır.', { count: rooms })}` : ''}
            </Text>
            <AsyncView<CalendarDay[]> state={calendar} isEmpty={(d) => d.length === 0} emptyText={t('Takvim bilgisi yok.')}>
              {(days) => {
                const months = monthGrid(days, t);
                const idx = Math.min(Math.max(monthPick ?? monthIndexFor(months, checkIn), 0), Math.max(months.length - 1, 0));
                const m = months[idx];
                if (!m) return null;
                const cheap = cheapestNights(m.cells);
                return (
                  <View style={{ gap: space.sm }}>
                    <View style={s.monthBar}>
                      <Pressable accessibilityRole="button" accessibilityLabel={t('Önceki ay')} disabled={idx === 0} onPress={() => setMonthPick(idx - 1)}
                        style={[s.navBtn, idx === 0 && { opacity: 0.4 }]}>
                        <MaterialCommunityIcons name="chevron-left" size={24} color={color.onSurface} accessibilityElementsHidden importantForAccessibility="no" />
                      </Pressable>
                      <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>{m.title}</Text>
                      <Pressable accessibilityRole="button" accessibilityLabel={t('Sonraki ay')} disabled={idx >= months.length - 1} onPress={() => setMonthPick(idx + 1)}
                        style={[s.navBtn, idx >= months.length - 1 && { opacity: 0.4 }]}>
                        <MaterialCommunityIcons name="chevron-right" size={24} color={color.onSurface} accessibilityElementsHidden importantForAccessibility="no" />
                      </Pressable>
                    </View>
                    <View style={s.grid}>
                      {WEEKDAYS.map((w) => <Text key={w} style={[s.cell, type.labelSm, { color: color.onSurfaceVariant, minHeight: 0 }]}>{t(w)}</Text>)}
                      {m.cells.map((c, i) => c ? (
                        <DayCell key={c.date} d={c} range={range} cheap={cheap.has(c.date)} disabled={!isDayTappable(c, range)} onPress={() => onDay(c, days)} />
                      ) : <View key={`b-${i}`} style={s.cell} />)}
                    </View>
                    {cheap.size > 0 ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
                        <View style={[s.dot, { backgroundColor: color.tertiary }]} />
                        <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{t('Bu ayın en uygun geceleri')}</Text>
                      </View>
                    ) : null}
                  </View>
                );
              }}
            </AsyncView>
            {rangeErr ? <Text accessibilityRole="alert" style={[type.bodyMd, { color: color.error }]}>{rangeErr}</Text> : null}
            {checkIn && checkOut ? (
              <Text style={[type.monoMd, { color: color.onSurface }]}>{`${day(checkIn)} - ${day(checkOut)} · ${t('{count} gece', { count: nightsBetween(checkIn, checkOut) })}`}</Text>
            ) : null}
            <AmenityHint amenities={amenities} onClear={() => router.setParams({ amenities: undefined })} />
            {stay ? (
              <View onLayout={(e) => { offersY.current = e.nativeEvent.layout.y; }} style={{ gap: space.md }}>
                <ErrorBanner message={error} />
                <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface }]}>{t('Oda teklifleri')}</Text>
                <AsyncView<Availability | null> state={avail} isEmpty={(a) => !a} emptyText={t('Bu tarihlerde uygun oda yok.')}>
                  {(a) => !a ? null : a.offers.length === 0 ? (
                    <View style={[s.card, { alignItems: 'center' }]}>
                      <Text style={[type.titleMd, { color: color.onSurface }]}>{t('Bu tarihlerde uygun oda yok')}</Text>
                      <Text style={[type.bodyMd, { color: color.onSurfaceVariant, textAlign: 'center' }]}>{emptyReasonText(a.emptyReason, t, locale)}</Text>
                      {a.emptyReason?.code === 'NO_ROOM_TYPE_FOR_GROUP' && a.emptyReason.roomsNeeded && a.emptyReason.roomsNeeded > rooms ? (
                        <Button title={showWithRoomsText(a.emptyReason.roomsNeeded, t)} onPress={() => setRoomsOverride(a.emptyReason?.roomsNeeded ?? null)} />
                      ) : null}
                    </View>
                  ) : <AmenityRooms groups={packageRoomsFirst(groupRooms(a.offers), plan?.curatedPackage && plan.hotel?.id === p.id ? plan.curatedPackage.roomTypeId : null)}
                    amenities={amenities} data={amenityData} roomTypeIdOf={(g) => g[0].roomTypeId} render={(g) => (
                    plan?.curatedPackage && plan.hotel?.id === p.id && plan.curatedPackage.roomTypeId === g[0].roomTypeId ? (
                      <View key={g[0].roomTypeId} style={{ gap: space.xs }}>
                        <PackageBadge />
                        <RoomGroupCard group={g} rooms={rooms} checkIn={stay.checkIn} busy={busy} onPick={(o, key) => pick(o.roomTypeId, o.ratePlanId, key)} />
                      </View>
                    ) : <RoomGroupCard key={g[0].roomTypeId} group={g} rooms={rooms} checkIn={stay.checkIn} busy={busy} onPick={(o, key) => pick(o.roomTypeId, o.ratePlanId, key)} />
                  )} />}
                </AsyncView>
              </View>
            ) : null}
            <HotelAmenities data={amenityData} />
          </>
        ) : hotel.data?.kind === 'notPublic' ? <Button title={t('Geri dön')} kind="secondary" onPress={() => router.back()} /> : null}
        </View>
      </ScrollView>
      {checkIn && checkOut && calendar.data && !atOffers ? (() => {
        const sum = rangeTotal(calendar.data, checkIn, checkOut);
        return (
          <View style={[s.bar, { paddingBottom: space.sm + insets.bottom }]} testID="range-summary-bar">
            <View style={{ flex: 1 }}>
              <Text style={[type.titleMd, { color: color.onSurface }]}>{rangeSummaryText(checkIn, checkOut, t)}</Text>
              {sum.complete ? <Text style={[type.monoSm, { color: color.onSurfaceVariant }]}>{totalFromText(sum.total, sum.currency, t, locale)}</Text> : null}
            </View>
            <Button title={stayBarAction(!!avail.data, t)} onPress={() => scrollRef.current?.scrollTo({ y: Math.max(offersY.current - space.md, 0), animated: true })} />
          </View>
        );
      })() : null}
    </View>
  );
}

function DayCell({ d, range, cheap, disabled, onPress }: { d: CalendarDay; range: StayRange; cheap: boolean; disabled: boolean; onPress: () => void }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { t, locale } = useT();
  const edge = d.date === range.checkIn || d.date === range.checkOut;
  const inside = !!range.checkIn && !!range.checkOut && d.date > range.checkIn && d.date < range.checkOut;
  const fg = edge ? color.onPrimary : disabled ? color.outline : color.onSurface;
  const num = parseIsoDate(d.date)?.getDate() ?? '';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={dayCellLabel(d, t, locale)} accessibilityState={{ disabled, selected: edge || inside }} disabled={disabled} onPress={onPress}
      style={[s.cell, s.day, inside && { backgroundColor: color.surfaceContainer }, edge && { backgroundColor: color.primary }]}>
      <Text style={[type.labelLg, { color: fg, textDecorationLine: disabled && !d.available ? 'line-through' : 'none' }]}>{num}</Text>
      {d.available && d.price ? <Text numberOfLines={1} style={[type.monoSm, { fontSize: 9, lineHeight: 11, color: edge ? color.onPrimary : color.onSurfaceVariant }]}>{priceChip(d.price.amount, d.price.currency, locale)}</Text> : null}
      {cheap && !edge ? <View style={[s.dot, s.cheapDot, { backgroundColor: color.tertiary }]} /> : null}
    </Pressable>
  );
}

const makeStyles = ({ color, radius, card, name }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.xl, gap: space.md },
  plainBody: { gap: space.md },
  sheet: {
    marginTop: -space.xxl, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, backgroundColor: color.surface,
    paddingHorizontal: space.lg, paddingTop: space.xxl, paddingBottom: space.xxl, gap: space.md,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', textAlign: 'center' },
  day: { borderRadius: radius.md },
  monthBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navBtn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
  dot: { width: 6, height: 6, borderRadius: 3 },
  cheapDot: { position: 'absolute', top: 4, right: 6 },
  bar: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.xl, paddingVertical: space.sm,
    backgroundColor: name === 'light' ? color.surfaceLowest : color.surfaceContainer,
    borderTopWidth: name === 'light' ? 1 : 0, borderTopColor: color.outlineVariant,
  },
  card: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, padding: space.lg, gap: space.sm, minHeight: MIN_TOUCH },
  offerFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  policyRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
});
