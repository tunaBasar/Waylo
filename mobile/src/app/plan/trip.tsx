/** Seyahat planı (PHOTO-LED-DESIGN-CONTRACT 2.3): the cart's plan items as a day-by-day timeline. No backend change. */
import { BudgetLine } from '@/components/plan/BudgetLine';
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
import { useT } from '@/i18n/LanguageContext';
import { trT, type TFn } from '@/i18n/i18n';

const t: TFn = trT;

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
const ICON: Record<RowKind, IconName> = {
  FLIGHT: 'airplane', BUS: 'bus', CAR_PICKUP: 'car-outline', CAR_RETURN: 'car-outline', CHECK_IN: 'key-outline', CHECK_OUT: 'bed-outline',
};
const TABS = ['Plan', 'Otel', 'Ulaşım', 'Bütçe'] as const;
type TabKey = (typeof TABS)[number];
const FEE_INCLUDED = t('Hizmet bedeli dahil');

export default function TripPlanScreen() {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { t } = useT();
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
  const tl = useMemo(() => buildTimeline(cart.items, { adults: info.data?.adults ?? plan?.adults ?? null, feePerPassenger, t }), [cart.items, info.data?.adults, plan?.adults, feePerPassenger, t]);
  const hotel = info.data?.hotel ?? null;
  const city = hotel?.city ?? plan?.hotel?.city ?? plan?.city ?? null;
  const cover = hotel ? hotelCoverUrl(API_URL, hotel) : null;
  const credit = hotel ? creditLine(hotel.coverCredit) : null;
  const title = city ? t('{city} tatili', { city }) : t('Seyahatiniz');
  const summary = summaryLine(tl, t);
  const totalLabel = (tl.partySize ? t('Toplam · {count} kişi', { count: tl.partySize }) : t('Toplam')) + (tl.serviceFee > 0 ? ` · ${t(FEE_INCLUDED)}` : '');
  const goCart = () => router.navigate('/cart' as Href);
  const back = () => (router.canGoBack() ? router.back() : goCart());

  const filter = (rows: TimelineRow[]) => (tab === 'Otel' ? rows.filter((r) => r.group === 'HOTEL') : tab === 'Ulaşım' ? rows.filter((r) => r.group === 'TRANSPORT') : rows);
  const days = tl.days.map((d) => ({ ...d, shown: filter(d.rows) })).filter((d) => tab === 'Plan' || d.shown.length > 0);
  const undated = filter(tl.undated);

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title={t('Seyahat planı')} onBack={back} />
      <ScrollView contentContainerStyle={[s.content, { paddingBottom: STICKY_ACTION_BAR_HEIGHT + insets.bottom + space.xl }]}>
        <View style={[s.hero, !cover && s.heroPlain]} accessible accessibilityLabel={`${title}. ${summary}`}>
          {cover ? <Image accessibilityLabel="" source={{ uri: cover }} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no" /> : null}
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
                <Text style={[type.labelLg, { color: on ? color.onPrimary : color.onSurfaceVariant }]}>{t(k)}</Text>
              </Tap>
            );
          })}
        </View>

        {tab === 'Bütçe' ? (
          <View style={s.card}>
            {tl.budget.map((b) => (
              <View key={b.itemId} style={s.budgetRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{t(verticalText(b.vertical))}</Text>
                  <Text style={[type.bodyMd, { color: color.onSurface }]}>{b.title}</Text>
                </View>
                {b.amount != null && b.currency ? <Price amount={b.amount} currency={b.currency} size="sm" /> : <Muted>{t('Fiyat sepette')}</Muted>}
              </View>
            ))}
            {tl.serviceFee > 0 && tl.total ? (
              <View style={s.budgetRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{t('Uçuş')}</Text>
                  <Text style={[type.bodyMd, { color: color.onSurface }]}>{t('Hizmet bedeli')}</Text>
                </View>
                <Price amount={tl.serviceFee} currency={tl.total.currency} size="sm" />
              </View>
            ) : null}
            {tl.total ? (
              <View style={[s.budgetRow, s.budgetTotal]}>
                <View style={{ flex: 1 }}>
                  <Text style={[type.titleMd, { color: color.onSurface }]}>{tl.partySize ? t('Toplam · {count} kişi', { count: tl.partySize }) : t('Toplam')}</Text>
                  {tl.serviceFee > 0 ? <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{t(FEE_INCLUDED)}</Text> : null}
                </View>
                <Price amount={tl.total.amount} currency={tl.total.currency} />
              </View>
            ) : null}
            <BudgetLine total={tl.total} />
          </View>
        ) : (
          <>
            {days.map((d) => (
              <View key={d.date} style={s.day}>
                <Text style={[type.titleMd, { color: color.onSurface }]} {...subHeading}>
                  {`${t('Gün {index}', { index: d.index })}  `}
                  <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{d.label}</Text>
                </Text>
                {d.shown.length === 0 ? <Text style={[type.bodyMd, s.free, { color: color.onSurfaceVariant }]}>{t(FREE_DAY_TEXT)}</Text> : null}
                {d.shown.map((r, idx) => <Row key={r.key} row={r} last={idx === d.shown.length - 1} />)}
              </View>
            ))}
            {undated.length ? (
              <View style={s.day}>
                <Text style={[type.titleMd, { color: color.onSurface }]} {...subHeading}>{t('Tarihi belirtilmemiş')}</Text>
                {undated.map((r, idx) => <Row key={r.key} row={r} last={idx === undated.length - 1} />)}
              </View>
            ) : null}
            {days.length === 0 && undated.length === 0 ? <Muted>{cart.items.length ? t('Bu bölümde ürün yok.') : t('Sepetiniz boş.')}</Muted> : null}
            {tab !== 'Ulaşım' && tl.days.some((d) => d.rows.some((r) => r.defaultTime)) ? <Muted>{t('Otel giriş ve çıkış saatleri varsayılan değerlerdir.')}</Muted> : null}
          </>
        )}
      </ScrollView>
      {tl.total ? (
        <StickyActionBar totalLabel={totalLabel} amount={tl.total.amount} currency={tl.total.currency} actionLabel={t('Sepete git')} onAction={goCart} />
      ) : (
        <View style={[s.bar, { paddingBottom: space.sm + insets.bottom }]}><Button title={t('Sepete git')} onPress={goCart} /></View>
      )}
    </View>
  );
}

function Row({ row, last }: { row: TimelineRow; last: boolean }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { t } = useT();
  const label = [row.title, row.subtitle, row.time ? (row.defaultTime ? t('saat {time}, varsayılan', { time: row.time }) : t('saat {time}', { time: row.time })) : null].filter(Boolean).join(', ');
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
            {row.defaultTime ? <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{t('varsayılan')}</Text> : null}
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
