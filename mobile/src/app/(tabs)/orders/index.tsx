import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { AppHeader } from '@/components/AppHeader';
import { StatusPill, type Tone } from '@/components/StatusPill';
import { Price } from '@/components/Price';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { Stack, useFocusEffect, useRouter, type Href } from 'expo-router';
import type { Order } from '@/api';
import { ordersApi } from '@/features/orders/api';
import { loadOrdersSnapshot, saveOrdersSnapshot } from '@/features/orders/cache';
import { useAsync } from '@/features/useAsync';
import { AsyncView, Button, Card, Muted, Screen } from '@/components/ui';
import { money, orderStatusInfo } from '@/features/format';
import { sortOrdersForDisplay } from '@/features/orders/sort';
import { OrderPackageTag } from '@/features/orders/OrderPackageTag';
import { orderSummary } from '@/features/orders/summary';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useCart } from '@/features/cart/CartContext';
import { hasTripPlan } from '@/features/plan/timeline';

/** Seyahatlerim (D103): the current trip plan from the cart (hotel + flight, bus or car), opens /plan/trip. */
function TripPlanCard() {
  const { color, type, radius, card, shadow } = useTheme();
  const router = useRouter();
  const { items } = useCart();
  if (!hasTripPlan(items)) return null;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Seyahat planınız. Planı açar." onPress={() => router.push('/plan/trip' as Href)}
      style={{ minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, ...shadow }}>
      <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: color.primaryContainer }}>
        <MaterialCommunityIcons name="map-marker-path" size={24} color={color.onPrimaryContainer} accessibilityElementsHidden importantForAccessibility="no" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[type.titleMd, { color: color.onSurface }]}>Seyahat planınız</Text>
        <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>Sepetinizdeki otel ve ulaşım gün gün</Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={24} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
    </Pressable>
  );
}

const STATUS_TONE: Record<string, Tone> = { PENDING: 'warning', CONFIRMED: 'success', CANCELLED: 'neutral', EXPIRED: 'error' };

function OrderList({ orders }: { orders: Order[] }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const router = useRouter();
  if (orders.length === 0) {
    return (
      <View style={s.empty}>
        <Muted>Henüz siparişiniz yok.</Muted>
        <Button title="Tatil planla" onPress={() => router.push('/plan')} />
        <Button title="Otel ara" kind="secondary" onPress={() => router.push('/hotels')} />
      </View>
    );
  }
  return sortOrdersForDisplay(orders).map((o) => {
    const status = orderStatusInfo(o.status).label;
    const sum = orderSummary(o);
    return (
      <Pressable key={o.id} accessibilityRole="button" accessibilityLabel={`Sipariş ${o.id.slice(0, 8)}, ${status}, ${money(o.totalAmount, o.currency)}`}
        onPress={() => router.push(`/orders/${o.id}` as Href)}>
        <Card>
          <View style={s.top}>
            <Text style={[type.monoMd, { color: color.onSurface }]}>{`#${o.id.slice(0, 8)}`}</Text>
            <StatusPill tone={STATUS_TONE[o.status] ?? 'neutral'} text={status} />
          </View>
          {sum.title ? <Text style={[type.titleMd, { color: color.onSurface }]} numberOfLines={2}>{sum.title}</Text> : null}
          {sum.count ? <Muted>{sum.count}</Muted> : null}
          <OrderPackageTag order={o} />
          {o.shared ? <StatusPill tone="neutral" text={o.ownerDisplayName ? `Paylaşılan · ${o.ownerDisplayName}` : 'Paylaşılan'} /> : null}
          {o.status === 'EXPIRED' ? <Muted>Ödeme süresi doldu, ödeme yapılamaz.</Muted> : null}
          <Price amount={o.totalAmount} currency={o.currency} />
        </Card>
      </Pressable>
    );
  });
}

export default function Orders() {
  const { color, type, radius } = useTheme();
  const s = useStyles(makeStyles);
  const state = useAsync(async () => { const d = await ordersApi.list(); void saveOrdersSnapshot(d); return d; }, []);
  // Tabs stay mounted: refetch when the tab is re-focused (first focus is covered by the initial load).
  const focused = useRef(false);
  const { reload } = state;
  useFocusEffect(useCallback(() => { if (focused.current) reload(); focused.current = true; }, [reload]));
  const [cached, setCached] = useState<{ savedAt: string; orders: Order[] } | null>(null);
  useEffect(() => {
    if (!state.offline) return;
    let alive = true;
    loadOrdersSnapshot().then((c) => { if (alive) setCached(c); });
    return () => { alive = false; };
  }, [state.offline]);

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title="Seyahatlerim" />
      <Screen>
      <TripPlanCard />
      {state.offline && cached ? (
        <>
          <Text accessibilityRole="alert" style={[type.bodyMd, { backgroundColor: color.warningContainer, color: color.onWarningContainer, padding: space.md, borderRadius: radius.md, overflow: 'hidden' }]}>
            {`Çevrimdışı: ${new Date(cached.savedAt).toLocaleString('tr-TR')} tarihli kayıtlı liste gösteriliyor. Durumlar güncel olmayabilir.`}
          </Text>
          <OrderList orders={cached.orders} />
        </>
      ) : (
        <AsyncView<Order[]> state={state} emptyText="Henüz siparişiniz yok.">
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
