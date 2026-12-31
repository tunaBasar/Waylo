/** Seyahat planı (PHOTO-LED-DESIGN-CONTRACT 2.3): the cart's plan items as a day-by-day timeline. No backend change. */
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { Image } from 'expo-image';
import { Stack, useRouter, type Href } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/AppHeader';
import { Tap } from '@/components/Tap';
import { Button, Muted } from '@/components/ui';
import { Price } from '@/components/Price';
import { StickyActionBar, STICKY_ACTION_BAR_HEIGHT } from '@/components/StickyActionBar';
import { API_URL } from '@/config';
import { useCart } from '@/features/cart/CartContext';
import { creditLine, hotelCoverUrl, hotelsApi } from '@/features/hotels/api';
import { usePlan } from '@/features/plan/PlanContext';
import { buildTimeline, FREE_DAY_TEXT, summaryLine, type RowKind, type TimelineRow } from '@/features/plan/timeline';
import { verticalText } from '@/features/format';
import { useAsync } from '@/features/useAsync';
import { flightsApi } from '@/features/flights/api';
import { effectiveFee } from '@/features/flights/serviceFee';
import { MIN_TOUCH, PAGE_MARGIN, space, type Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
const ICON: Record<RowKind, IconName> = {
  FLIGHT: 'airplane', BUS: 'bus', CAR_PICKUP: 'car-outline', CAR_RETURN: 'car-outline', CHECK_IN: 'key-outline', CHECK_OUT: 'bed-outline',
};
const TABS = ['Plan', 'Otel', 'Ulaşım', 'Bütçe'] as const;
type TabKey = (typeof TABS)[number];
const FEE_INCLUDED = 'Hizmet bedeli dahil';

export default function TripPlanScreen() {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const cart = useCart();
  const { plan } = usePlan();
  const [tab, setTab] = useState<TabKey>('Plan');

  const hotelItem = cart.items.find((i) => i.vertical === 'HOTEL');
  const quoteId = typeof hotelItem?.request.quoteId === 'string' ? hotelItem.request.quoteId : null;
  // The hotel item carries only its quote: the quote gives the hotel (cover, credit, city) and the party size.
  const info = useAsync(async () => {
    const q = await hotelsApi.getQuote(quoteId!);
    const h = await hotelsApi.get(q.hotelId).catch(() => null);
    return { adults: q.adults, hotel: h };
  }, [quoteId], !!quoteId);

  const feeState = useAsync(() => flightsApi.serviceFee(), []);
  const feePerPassenger = effectiveFee(feeState.data);
  const t = useMemo(() => buildTimeline(cart.items, { adults: info.data?.adults ?? plan?.adults ?? null, feePerPassenger }), [cart.items, info.data?.adults, plan?.adults, feePerPassenger]);
  const hotel = info.data?.hotel ?? null;
  const city = hotel?.city ?? plan?.hotel?.city ?? plan?.city ?? null;
  const cover = hotel ? hotelCoverUrl(API_URL, hotel) : null;
  const credit = hotel ? creditLine(hotel.coverCredit) : null;
  const title = city ? `${city} tatili` : 'Seyahatiniz';
  const summary = summaryLine(t);
  const totalLabel = (t.partySize ? `Toplam · ${t.partySize} kişi` : 'Toplam') + (t.serviceFee > 0 ? ` · ${FEE_INCLUDED}` : '');
  const goCart = () => router.navigate('/cart' as Href);
  const back = () => (router.canGoBack() ? router.back() : goCart());

  const filter = (rows: TimelineRow[]) => (tab === 'Otel' ? rows.filter((r) => r.group === 'HOTEL') : tab === 'Ulaşım' ? rows.filter((r) => r.group === 'TRANSPORT') : rows);
  const days = t.days.map((d) => ({ ...d, shown: filter(d.rows) })).filter((d) => tab === 'Plan' || d.shown.length > 0);
  const undated = filter(t.undated);

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title="Seyahat planı" onBack={back} />
      <ScrollView contentContainerStyle={[s.content, { paddingBottom: STICKY_ACTION_BAR_HEIGHT + insets.bottom + space.xl }]}>
        <View style={[s.hero, !cover && s.heroPlain]} accessible accessibilityLabel={`${title}. ${summary}`}>
          {cover ? <Image source={{ uri: cover }} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no" /> : null}
          {cover ? <View style={[StyleSheet.absoluteFill, s.scrim]} /> : null}
          {credit ? <Text numberOfLines={1} style={[type.labelSm, s.credit]}>{credit}</Text> : null}
          <View style={s.heroText}>
            <Text style={[type.headlineLg, { color: cover ? color.onPhoto : color.onSurface }]}>{title}</Text>
            {summary ? <Text style={[type.bodyLg, { color: cover ? color.onPhoto : color.onSurfaceVariant }]}>{summary}</Text> : null}
          </View>
        </View>

        <View style={s.tabs} accessibilityRole="tablist">
          {TABS.map((k) => {
            const on = tab === k;
            return (
              <Tap key={k} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(k)} tone={on ? 'onColor' : 'surface'}
                style={[s.tab, on && { backgroundColor: color.primary }]}>
                <Text style={[type.labelLg, { color: on ? color.onPrimary : color.onSurfaceVariant }]}>{k}</Text>
              </Tap>
            );
          })}
        </View>

        {tab === 'Bütçe' ? (
          <View style={s.card}>
            {t.budget.map((b) => (
              <View key={b.itemId} style={s.budgetRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{verticalText(b.vertical)}</Text>
                  <Text style={[type.bodyMd, { color: color.onSurface }]}>{b.title}</Text>
                </View>
                {b.amount != null && b.currency ? <Price amount={b.amount} currency={b.currency} size="sm" /> : <Muted>Fiyat sepette</Muted>}
              </View>
            ))}
            {t.serviceFee > 0 && t.total ? (
              <View style={s.budgetRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>Uçuş</Text>
                  <Text style={[type.bodyMd, { color: color.onSurface }]}>Hizmet bedeli</Text>
                </View>
                <Price amount={t.serviceFee} currency={t.total.currency} size="sm" />
              </View>
            ) : null}
            {t.total ? (
              <View style={[s.budgetRow, s.budgetTotal]}>
                <View style={{ flex: 1 }}>
                  <Text style={[type.titleMd, { color: color.onSurface }]}>{t.partySize ? `Toplam · ${t.partySize} kişi` : 'Toplam'}</Text>
                  {t.serviceFee > 0 ? <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{FEE_INCLUDED}</Text> : null}
                </View>
                <Price amount={t.total.amount} currency={t.total.currency} />
              </View>
            ) : null}
          </View>
        ) : (
          <>
            {days.map((d) => (
              <View key={d.date} style={s.day}>
                <Text style={[type.titleMd, { color: color.onSurface }]} {...subHeading}>
                  {`Gün ${d.index}  `}
                  <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{d.label}</Text>
                </Text>
                {d.shown.length === 0 ? <Text style={[type.bodyMd, s.free, { color: color.onSurfaceVariant }]}>{FREE_DAY_TEXT}</Text> : null}
                {d.shown.map((r, idx) => <Row key={r.key} row={r} last={idx === d.shown.length - 1} />)}
              </View>
            ))}
            {undated.length ? (
              <View style={s.day}>
                <Text style={[type.titleMd, { color: color.onSurface }]} {...subHeading}>Tarihi belirtilmemiş</Text>
                {undated.map((r, idx) => <Row key={r.key} row={r} last={idx === undated.length - 1} />)}
              </View>
            ) : null}
            {days.length === 0 && undated.length === 0 ? <Muted>{cart.items.length ? 'Bu bölümde ürün yok.' : 'Sepetiniz boş.'}</Muted> : null}
            {tab !== 'Ulaşım' && t.days.some((d) => d.rows.some((r) => r.defaultTime)) ? <Muted>Otel giriş ve çıkış saatleri varsayılan değerlerdir.</Muted> : null}
          </>
        )}
      </ScrollView>
      {t.total ? (
        <StickyActionBar totalLabel={totalLabel} amount={t.total.amount} currency={t.total.currency} actionLabel="Sepete git" onAction={goCart} />
      ) : (
        <View style={[s.bar, { paddingBottom: space.sm + insets.bottom }]}><Button title="Sepete git" onPress={goCart} /></View>
      )}
    </View>
  );
}

function Row({ row, last }: { row: TimelineRow; last: boolean }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const label = [row.title, row.subtitle, row.time ? `saat ${row.time}${row.defaultTime ? ', varsayılan' : ''}` : null].filter(Boolean).join(', ');
  return (
    <View style={s.rowWrap} accessible accessibilityLabel={label}>
      <View style={s.rail}>
        <View style={[s.dot, { backgroundColor: color.primaryContainer }]}>
          <MaterialCommunityIcons name={ICON[row.kind]} size={20} color={color.onPrimaryContainer} />
        </View>
        {!last ? <View style={[s.line, { backgroundColor: color.outlineVariant }]} /> : null}
      </View>
      <View style={s.rowCard}>
        <View style={{ flex: 1 }}>
          <Text style={[type.titleMd, { color: color.onSurface }]}>{row.title}</Text>
          {row.subtitle ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{row.subtitle}</Text> : null}
        </View>
        {row.time ? (
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={[type.titleMd, { color: color.primary }]}>{row.time}</Text>
            {row.defaultTime ? <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>varsayılan</Text> : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const makeStyles = (th: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.color.background },
  content: { paddingHorizontal: PAGE_MARGIN, paddingTop: space.lg, gap: space.lg },
  hero: { minHeight: 150, borderRadius: 20, overflow: 'hidden', justifyContent: 'flex-end', ...th.shadow },
  heroPlain: { minHeight: 0, ...th.card },
  scrim: { backgroundColor: th.color.photoScrim },
  credit: { position: 'absolute', top: space.sm, right: space.sm, maxWidth: '90%', color: th.color.onPhoto, backgroundColor: th.scrim.strong, paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: th.radius.full },
  heroText: { padding: space.lg, gap: space.xs },
  tabs: { flexDirection: 'row', padding: space.xs, gap: space.xs, borderRadius: 20, ...th.card },
  tab: { flex: 1, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: 16 },
  day: { gap: space.sm },
  free: { paddingVertical: space.sm },
  rowWrap: { flexDirection: 'row', gap: space.md },
  rail: { width: 40, alignItems: 'center' },
  dot: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginTop: space.md },
  line: { width: 2, flex: 1, marginTop: space.xs },
  rowCard: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: 20, ...th.card, ...th.shadow, marginBottom: space.sm },
  card: { padding: space.lg, gap: space.md, borderRadius: 20, ...th.card },
  budgetRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  budgetTotal: { borderTopWidth: 1, borderTopColor: th.color.outlineVariant, paddingTop: space.md },
  bar: { paddingHorizontal: space.xl, paddingTop: space.sm, backgroundColor: th.color.surfaceLowest, borderTopWidth: 1, borderTopColor: th.color.outlineVariant },
});
