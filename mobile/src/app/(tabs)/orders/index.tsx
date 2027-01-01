import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { AppHeader } from '@/components/AppHeader';
import { StatusPill, type Tone } from '@/components/StatusPill';
import { Price } from '@/components/Price';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { ApproxForeign } from '@/i18n/ForeignPrice';
import { Stack, useFocusEffect, useRouter, type Href } from 'expo-router';
import type { Order } from '@/api';
import { ordersApi } from '@/features/orders/api';
import { loadOrdersSnapshot, saveOrdersSnapshot } from '@/features/orders/cache';
import { pruneTickets, saveTicketsFromList, toSaveFromList } from '@/features/orders/ticketStore';
import { useAsync } from '@/features/useAsync';
import { AsyncView, Button, Card, Muted, Screen } from '@/components/ui';
import { money, orderStatusInfo } from '@/features/format';
import { orderBalance, orderBalanceText } from '@/features/orders/balance';
import { sortOrdersForDisplay } from '@/features/orders/sort';
import { OrderPackageTag } from '@/features/orders/OrderPackageTag';
import { orderCardLabel, orderSummary } from '@/features/orders/summary';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useCart } from '@/features/cart/CartContext';
import { hasTripPlan } from '@/features/plan/timeline';
import { OrdersCompanyLinks } from '@/features/orders/CompanyOrderTools';

/** Seyahatlerim (D103): the current trip plan from the cart (hotel + flight, bus or car), opens /plan/trip. */
function TripPlanCard() {
  const { color, type, radius, card, shadow } = useTheme();
  const { t } = useT();
  const router = useRouter();
  const { items } = useCart();
  if (!hasTripPlan(items)) return null;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('Seyahat planınız. Planı açar.')} onPress={() => router.push('/plan/trip' as Href)}
      style={{ minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, ...shadow }}>
      <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: color.primaryContainer }}>
        <MaterialCommunityIcons name="map-marker-path" size={24} color={color.onPrimaryContainer} accessibilityElementsHidden importantForAccessibility="no" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[type.titleMd, { color: color.onSurface }]}>{t('Seyahat planınız')}</Text>
        <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t('Sepetinizdeki otel ve ulaşım gün gün')}</Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={24} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
    </Pressable>
  );
}

const STATUS_TONE: Record<string, Tone> = { PENDING: 'warning', CONFIRMED: 'success', CANCELLED: 'neutral', EXPIRED: 'error' };

function OrderList({ orders }: { orders: Order[] }) {
  const { color, type } = useTheme();
  const { t, locale } = useT();
  const s = useStyles(makeStyles);
  const router = useRouter();
  if (orders.length === 0) {
    return (
      <View style={s.empty}>
        <Muted>{t('Henüz siparişiniz yok.')}</Muted>
        <Button title={t('Tatil planla')} onPress={() => router.push('/plan')} />
        <Button title={t('Otel ara')} kind="secondary" onPress={() => router.push('/hotels')} />
      </View>
    );
  }
  return sortOrdersForDisplay(orders).map((o) => {
    const status = orderStatusInfo(o.status, t).label;
    const sum = orderSummary(o, t);
    return (
      <Pressable key={o.id} accessibilityRole="button" accessibilityLabel={orderCardLabel(o, status, money(o.totalAmount, o.currency, locale), t)}
        onPress={() => router.push(`/orders/${o.id}` as Href)}>
        <Card>
          <View style={s.top}>
            <Text style={[type.monoMd, { color: color.onSurface }]}>{`#${o.id.slice(0, 8)}`}</Text>
            <StatusPill tone={STATUS_TONE[o.status] ?? 'neutral'} text={status} />
          </View>
          {sum.title ? <Text style={[type.titleMd, { color: color.onSurface }]} numberOfLines={2}>{sum.title}</Text> : null}
          {sum.count ? <Muted>{sum.count}</Muted> : null}
          <OrderPackageTag order={o} />
          {o.shared ? <StatusPill tone="neutral" text={o.ownerDisplayName ? `${t('Paylaşılan')} · ${o.ownerDisplayName}` : t('Paylaşılan')} /> : null}
          {o.status === 'EXPIRED' ? <Muted>{t('Ödeme süresi doldu, ödeme yapılamaz.')}</Muted> : null}
          <Price amount={o.totalAmount} currency={o.currency} />
          {o.currency === 'TRY' ? <ApproxForeign amount={o.totalAmount} /> : null}
          {orderBalance(o) ? <Muted>{orderBalanceText(orderBalance(o)!, (v) => money(v, o.currency, locale), t)}</Muted> : null}
        </Card>
      </Pressable>
    );
  });
}

export default function Orders() {
  const { color, type, radius } = useTheme();
  const { t, locale } = useT();
  const s = useStyles(makeStyles);
  const state = useAsync(async () => { const d = await ordersApi.list(); void saveOrdersSnapshot(d); void saveTicketsFromList(d); return d; }, []);
  // y10-3 live check: the web build loads each screen's code on first use, so offline the order screen could not open
  // (chunk not loaded, the screen crashed). While online, the order and e-ticket screens are loaded once ahead.
  const router = useRouter();
  const prefetched = useRef(false);
  const firstSaved = state.data ? toSaveFromList(state.data)[0] ?? null : null;
  useEffect(() => {
    if (Platform.OS !== 'web' || prefetched.current || !firstSaved) return;
    prefetched.current = true;
    try {
      router.prefetch(`/orders/${firstSaved.id}` as Href);
      const bus = (firstSaved.items ?? []).find((i) => i.vertical === 'BUS' && i.fulfillmentRef);
      if (bus) router.prefetch(`/bus-eticket/${bus.fulfillmentRef}?order=${firstSaved.id}&item=${bus.id}` as Href);
    } catch { /* only a head start */ }
  }, [firstSaved, router]);
  // Tabs stay mounted: refetch when the tab is re-focused (first focus is covered by the initial load).
  const focused = useRef(false);
  const { reload } = state;
  useFocusEffect(useCallback(() => { if (focused.current) reload(); focused.current = true; }, [reload]));
  const [cached, setCached] = useState<{ savedAt: string; orders: Order[] } | null>(null);
  useEffect(() => {
    if (!state.offline) return;
    let alive = true;
    loadOrdersSnapshot().then((c) => { if (alive) setCached(c); });
    void pruneTickets(); // y10: saved tickets of trips that ended more than 7 days ago go
    return () => { alive = false; };
  }, [state.offline]);

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title={t('Seyahatlerim')} />
      <Screen>
      <OrdersCompanyLinks />
      <TripPlanCard />
      {state.offline && cached ? (
        <>
          <Text accessibilityRole="alert" style={[type.bodyMd, { backgroundColor: color.warningContainer, color: color.onWarningContainer, padding: space.md, borderRadius: radius.md, overflow: 'hidden' }]}>
            {t('Çevrimdışı: {date} tarihli kayıtlı liste gösteriliyor. Durumlar güncel olmayabilir.', { date: new Date(cached.savedAt).toLocaleString(locale, { timeZone: 'Europe/Istanbul' }) })}
          </Text>
          <OrderList orders={cached.orders} />
        </>
      ) : (
        <AsyncView<Order[]> state={state} emptyText={t('Henüz siparişiniz yok.')}>
          {(orders) => <OrderList orders={orders} />}
        </AsyncView>
      )}
      </Screen>
    </View>
  );
}

const makeStyles = ({ color }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  empty: { gap: space.md, paddingVertical: space.lg },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
});
