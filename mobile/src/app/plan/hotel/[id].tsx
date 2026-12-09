import { useRef, useState, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { ApiError, type Availability, type CalendarDay } from '@/api';
import { getHotelOrNotPublic, hotelsApi, type HotelResult } from '@/features/hotels/api';
import { HotelGallery } from '@/features/hotels/HotelGallery';
import { useAsync } from '@/features/useAsync';
import { useRecordHotelView } from '@/features/recentHotels/useRecentHotels';
import { useAuth } from '@/features/auth/AuthContext';
import { setReturnTo } from '@/features/auth/gate';
import { usePlan } from '@/features/plan/PlanContext';
import { PlanSteps } from '@/components/PlanSteps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { stayBarAction } from '@/features/plan/flow';
import {
  cheapestNights, dayCellLabel, isDayTappable, monthGrid, monthIndexFor, nightsBetween, PLAN_CALENDAR_DAYS, PLAN_MAX_ADULTS, priceChip,
  rangeSummaryText, rangeTotal, tapDay, totalFromText, type StayRange,
} from '@/features/plan/plan';
import { fmtDate, istanbulTodayIso, parseIsoDate } from '@/features/dates';
import { money, offerPolicyText, offerSubtitle } from '@/features/format';
import { checkoutErrorMessage } from '@/features/orders/api';
import { emptyReasonText } from '@/app/hotel/[id]';
import { AppHeader } from '@/components/AppHeader';
import { ShareHotelButton } from '@/features/share/ShareHotelButton';
import { PhotoFallback } from '@/components/PhotoFallback';
import { Price } from '@/components/Price';
import { AsyncView, Button, ErrorBanner, Muted, Title } from '@/components/ui';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

const WEEKDAYS = ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'];
const day = (iso: string) => { const d = parseIsoDate(iso); return d ? fmtDate(d) : iso; };
const validIso = (v: string | undefined) => (v && parseIsoDate(v) ? v : null);

/** Planner step 3: pick the stay on the hotel's night calendar, then an offer for exactly that stay. */
export default function PlanHotel() {
  const router = useRouter();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { user } = useAuth();
  const { plan, setStay } = usePlan();
  const p = useLocalSearchParams<{ id: string; adults?: string; checkIn?: string; checkOut?: string }>();
  const paramAdults = Number(p.adults);
  const adults = plan?.adults ?? (paramAdults >= 1 && paramAdults <= PLAN_MAX_ADULTS ? paramAdults : 2);
  const [today] = useState(() => istanbulTodayIso());
  const calendarFrom = plan?.from && plan.from >= today ? plan.from : today;
  const hotel = useAsync(() => getHotelOrNotPublic(p.id), [p.id]);
  const isOk = hotel.data?.kind === 'ok';
  useRecordHotelView(hotel.data?.kind === 'ok' ? hotel.data.hotel : null);
  const photos = useAsync(() => hotelsApi.photos(p.id), [p.id], isOk);
  const calendar = useAsync(() => hotelsApi.calendar(p.id, { from: calendarFrom, days: PLAN_CALENDAR_DAYS, adults }), [p.id, calendarFrom, adults], isOk);
  const [range, setRange] = useState<StayRange>(() => {
    const a = validIso(p.checkIn); const b = validIso(p.checkOut);
    return a && b && b > a ? { checkIn: a, checkOut: b } : { checkIn: null, checkOut: null };
  });
  const [rangeErr, setRangeErr] = useState<string | null>(null);
  const checkIn = range.checkIn;
  const checkOut = range.checkOut;
  const stay = checkIn && checkOut ? { checkIn, checkOut, rooms: 1, adults, childrenAges: [] as number[] } : null;
  const avail = useAsync(
    () => (stay ? hotelsApi.availability(p.id, stay) : Promise.resolve(null as Availability | null)),
    [p.id, checkIn, checkOut, adults], stay !== null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [monthPick, setMonthPick] = useState<number | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const offersY = useRef(0);
  const [atOffers, setAtOffers] = useState(false);
  const insets = useSafeAreaInsets();
  const hotelName = hotel.data?.kind === 'ok' ? hotel.data.hotel.name : 'Otel';

  const onDay = (d: CalendarDay, days: CalendarDay[]) => {
    const r = tapDay(range, d, days);
    setRange(r.range); setRangeErr(r.error); setError(null);
  };

  async function pick(roomTypeId: string, ratePlanId: string, key: string) {
    if (!stay || hotel.data?.kind !== 'ok') return;
    const h = hotel.data.hotel;
    setStay({ hotel: { id: h.id, name: h.name, city: h.city }, checkIn: stay.checkIn, checkOut: stay.checkOut, adults });
    if (!user) {
      setReturnTo(`/plan/hotel/${p.id}?${new URLSearchParams({ adults: String(adults), checkIn: stay.checkIn, checkOut: stay.checkOut })}`);
      router.navigate('/(auth)/login');
      return;
    }
    setBusy(key); setError(null);
    try {
      const q = await hotelsApi.createQuote({ hotelId: p.id, roomTypeId, ratePlanId, ...stay });
      router.push(`/quote/${q.quoteId}`);
    } catch (e) {
      setError(e instanceof ApiError ? checkoutErrorMessage(e) : 'Teklif oluşturulamadı');
    } finally { setBusy(null); }
  }

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title={hotelName} subtitle={`${adults} yetişkin`} onBack={() => (router.canGoBack() ? router.back() : router.replace('/plan' as Href))} />
      <ScrollView ref={scrollRef} style={s.root} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" scrollEventThrottle={100}
        onScroll={(e) => { const past = offersY.current > 0 && e.nativeEvent.contentOffset.y + e.nativeEvent.layoutMeasurement.height > offersY.current + 160; if (past !== atOffers) setAtOffers(past); }}>
        <PlanSteps current="HOTEL" />
        <AsyncView<HotelResult> state={hotel} emptyText="Otel bulunamadı.">
          {(r) => r.kind === 'notPublic' ? (
            <>
              <Title>Bu otel şu anda yayında değil</Title>
              <Muted>Otel yayından kaldırılmış veya henüz yayına alınmamış olabilir.</Muted>
            </>
          ) : (
            <>
              {photos.data && photos.data.length > 0 ? <HotelGallery hotelId={p.id} photos={photos.data} /> : photos.loading ? null : <PhotoFallback style={s.noPhoto} />}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm }}>
                <Text style={[type.bodyMd, { color: color.onSurfaceVariant, flex: 1 }]}>{`${r.hotel.address}, ${r.hotel.city}`}</Text>
                <ShareHotelButton hotel={r.hotel} />
              </View>
            </>
          )}
        </AsyncView>
        {isOk ? (
          <>
            <Text accessibilityRole="header" style={[type.headlineMd, { color: color.onSurface }]}>Tarihleri seçin</Text>
            <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>
              {checkIn && !checkOut ? 'Çıkış gününe dokunun.' : 'Giriş gününe dokunun. Fiyatlar 1 gecelik en uygun fiyattır.'}
            </Text>
            <AsyncView<CalendarDay[]> state={calendar} isEmpty={(d) => d.length === 0} emptyText="Takvim bilgisi yok.">
              {(days) => {
                const months = monthGrid(days);
                const idx = Math.min(Math.max(monthPick ?? monthIndexFor(months, checkIn), 0), Math.max(months.length - 1, 0));
                const m = months[idx];
                if (!m) return null;
                const cheap = cheapestNights(m.cells);
                return (
                  <View style={{ gap: space.sm }}>
                    <View style={s.monthBar}>
                      <Pressable accessibilityRole="button" accessibilityLabel="Önceki ay" disabled={idx === 0} onPress={() => setMonthPick(idx - 1)}
                        style={[s.navBtn, idx === 0 && { opacity: 0.4 }]}>
                        <MaterialCommunityIcons name="chevron-left" size={24} color={color.onSurface} accessibilityElementsHidden importantForAccessibility="no" />
                      </Pressable>
                      <Text accessibilityRole="header" style={[type.titleMd, { color: color.onSurface }]}>{m.title}</Text>
                      <Pressable accessibilityRole="button" accessibilityLabel="Sonraki ay" disabled={idx >= months.length - 1} onPress={() => setMonthPick(idx + 1)}
                        style={[s.navBtn, idx >= months.length - 1 && { opacity: 0.4 }]}>
                        <MaterialCommunityIcons name="chevron-right" size={24} color={color.onSurface} accessibilityElementsHidden importantForAccessibility="no" />
                      </Pressable>
                    </View>
                    <View style={s.grid}>
                      {WEEKDAYS.map((w) => <Text key={w} style={[s.cell, type.labelSm, { color: color.onSurfaceVariant, minHeight: 0 }]}>{w}</Text>)}
                      {m.cells.map((c, i) => c ? (
                        <DayCell key={c.date} d={c} range={range} cheap={cheap.has(c.date)} disabled={!isDayTappable(c, range)} onPress={() => onDay(c, days)} />
                      ) : <View key={`b-${i}`} style={s.cell} />)}
                    </View>
                    {cheap.size > 0 ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
                        <View style={[s.dot, { backgroundColor: color.tertiary }]} />
                        <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>Bu ayın en uygun geceleri</Text>
                      </View>
                    ) : null}
                  </View>
                );
              }}
            </AsyncView>
            {rangeErr ? <Text accessibilityRole="alert" style={[type.bodyMd, { color: color.error }]}>{rangeErr}</Text> : null}
            {checkIn && checkOut ? (
              <Text style={[type.monoMd, { color: color.onSurface }]}>{`${day(checkIn)} - ${day(checkOut)} · ${nightsBetween(checkIn, checkOut)} gece`}</Text>
            ) : null}
            {stay ? (
              <View onLayout={(e) => { offersY.current = e.nativeEvent.layout.y; }} style={{ gap: space.md }}>
                <ErrorBanner message={error} />
                <Text accessibilityRole="header" style={[type.headlineMd, { color: color.onSurface }]}>Oda teklifleri</Text>
                <AsyncView<Availability | null> state={avail} isEmpty={(a) => !a} emptyText="Bu tarihlerde uygun oda yok.">
                  {(a) => !a ? null : a.offers.length === 0 ? (
                    <View style={[s.card, { alignItems: 'center' }]}>
                      <Text style={[type.titleMd, { color: color.onSurface }]}>Bu tarihlerde uygun oda yok</Text>
                      <Text style={[type.bodyMd, { color: color.onSurfaceVariant, textAlign: 'center' }]}>{emptyReasonText(a.emptyReason)}</Text>
                    </View>
                  ) : a.offers.map((o) => {
                    const key = `${o.roomTypeId}:${o.ratePlanId}`;
                    const policy = offerPolicyText(o.cancellationPolicy, o.freeCancellationDaysBefore, stay.checkIn);
                    const free = policy.endsWith('ücretsiz iptal');
                    return (
                      <Pressable key={key} accessibilityRole="button" accessibilityLabel={`${busy === key ? 'Teklif alınıyor' : 'Teklif al'}: ${o.roomTypeName}, ${money(o.totalAmount, o.currency)}`}
                        accessibilityState={{ disabled: busy !== null }} disabled={busy !== null} onPress={() => pick(o.roomTypeId, o.ratePlanId, key)}
                        style={[s.card, busy !== null && { opacity: 0.6 }]}>
                        <View style={s.offerFoot}>
                          <View style={{ flex: 1, gap: space.xs }}>
                            <Text style={[type.titleMd, { color: color.onSurface }]}>{o.roomTypeName}</Text>
                            <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{offerSubtitle(o.ratePlanName, o.mealPlan, o.nights)}</Text>
                          </View>
                          <Price amount={o.totalAmount} currency={o.currency} />
                          <MaterialCommunityIcons name={busy === key ? 'loading' : 'chevron-right'} size={24} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
                        </View>
                        <View style={s.policyRow}>
                          {free ? <MaterialCommunityIcons name="check-circle" size={16} color={color.success} accessibilityElementsHidden importantForAccessibility="no" /> : null}
                          <Text style={[type.bodyMd, { color: free ? color.success : color.onSurfaceVariant, flex: 1 }]}>{policy}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </AsyncView>
              </View>
            ) : null}
          </>
        ) : hotel.data?.kind === 'notPublic' ? <Button title="Geri dön" kind="secondary" onPress={() => router.back()} /> : null}
      </ScrollView>
      {checkIn && checkOut && calendar.data && !atOffers ? (() => {
        const sum = rangeTotal(calendar.data, checkIn, checkOut);
        return (
          <View style={[s.bar, { paddingBottom: space.sm + insets.bottom }]} testID="range-summary-bar">
            <View style={{ flex: 1 }}>
              <Text style={[type.titleMd, { color: color.onSurface }]}>{rangeSummaryText(checkIn, checkOut)}</Text>
              {sum.complete ? <Text style={[type.monoSm, { color: color.onSurfaceVariant }]}>{totalFromText(sum.total, sum.currency)}</Text> : null}
            </View>
            <Button title={stayBarAction(!!avail.data)} onPress={() => scrollRef.current?.scrollTo({ y: Math.max(offersY.current - space.md, 0), animated: true })} />
          </View>
        );
      })() : null}
    </View>
  );
}

function DayCell({ d, range, cheap, disabled, onPress }: { d: CalendarDay; range: StayRange; cheap: boolean; disabled: boolean; onPress: () => void }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const edge = d.date === range.checkIn || d.date === range.checkOut;
  const inside = !!range.checkIn && !!range.checkOut && d.date > range.checkIn && d.date < range.checkOut;
  const fg = edge ? color.onPrimary : disabled ? color.outline : color.onSurface;
  const num = parseIsoDate(d.date)?.getDate() ?? '';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={dayCellLabel(d)} accessibilityState={{ disabled, selected: edge || inside }} disabled={disabled} onPress={onPress}
      style={[s.cell, s.day, inside && { backgroundColor: color.surfaceContainer }, edge && { backgroundColor: color.primary }]}>
      <Text style={[type.labelLg, { color: fg, textDecorationLine: disabled && !d.available ? 'line-through' : 'none' }]}>{num}</Text>
      {d.available && d.price ? <Text numberOfLines={1} style={[type.monoSm, { fontSize: 9, lineHeight: 11, color: edge ? color.onPrimary : color.onSurfaceVariant }]}>{priceChip(d.price.amount, d.price.currency)}</Text> : null}
      {cheap && !edge ? <View style={[s.dot, s.cheapDot, { backgroundColor: color.tertiary }]} /> : null}
    </Pressable>
  );
}

const makeStyles = ({ color, radius, card, name }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.xl, gap: space.md },
  noPhoto: { width: '100%', aspectRatio: 16 / 9, borderRadius: radius.lg, overflow: 'hidden' },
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
