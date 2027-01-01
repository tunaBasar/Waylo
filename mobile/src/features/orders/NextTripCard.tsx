import { useCallback, useState } from 'react';
import { displayItemText } from '@/features/format';
import { StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import type { Order } from '@/api';
import { Button } from '@/components/ui';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useAuth } from '@/features/auth/AuthContext';
import { useT } from '@/i18n/LanguageContext';
import { ordersApi } from '@/features/orders/api';
import { BookingDocumentButton } from '@/features/orders/BookingDocumentButton';
import { NEXT_TRIP_TITLE, nextTrip, tripCountdown, tripDateLine, tripTitle, type NextTrip, type TripVertical } from '@/features/orders/nextTrip';

const ICONS: Record<TripVertical, keyof typeof MaterialCommunityIcons.glyphMap> = {
  FLIGHT: 'airplane', HOTEL: 'bed-outline', BUS: 'bus', CAR: 'car-outline', OTHER: 'briefcase-outline',
};

/**
 * NEXT-TRIP-CONTRACT 3 (D117): "Yaklaşan yolculuğunuz" on top of Keşfet for signed-in customers.
 * Quiet: nothing is drawn while loading, when there is no trip or when the orders cannot be read.
 */
export function NextTripCard() {
  const { user } = useAuth();
  const router = useRouter();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { t } = useT();
  const [trip, setTrip] = useState<NextTrip<Order> | null>(null);
  const customer = !!user && (!user.role || user.role === 'CUSTOMER');

  useFocusEffect(useCallback(() => {
    if (!customer) { setTrip(null); return undefined; }
    let alive = true;
    ordersApi.list()
      .then((orders) => { if (alive) setTrip(nextTrip(orders, new Date())); })
      .catch(() => { if (alive) setTrip(null); });
    return () => { alive = false; };
  }, [customer]));

  if (!customer || !trip) return null;
  // the stored Turkish line follows the page language like on the order page (class, gearbox, counted words)
  const title = displayItemText(tripTitle(trip.item), t);
  const dateLine = tripDateLine(trip, t);
  const countdown = tripCountdown(trip, new Date(), t);

  return (
    <View style={s.card} accessibilityRole="summary">
      <View style={s.head}>
        <Text {...subHeading} style={[type.labelLg, { color: color.onSurfaceVariant, flex: 1 }]}>{t(NEXT_TRIP_TITLE)}</Text>
        <View style={s.chip}>
          <Text style={[type.labelSm, { color: color.onPrimaryContainer }]}>{countdown}</Text>
        </View>
      </View>
      <View style={s.body} accessible accessibilityLabel={[title, dateLine, countdown].filter(Boolean).join(', ')}>
        <View style={s.icon}>
          <MaterialCommunityIcons name={ICONS[trip.vertical]} size={24} color={color.onPrimaryContainer} accessibilityElementsHidden importantForAccessibility="no" />
        </View>
        <View style={s.text}>
          {title ? <Text numberOfLines={2} style={[type.titleMd, { color: color.onSurface }]}>{title}</Text> : null}
          {dateLine ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{dateLine}</Text> : null}
        </View>
      </View>
      <View style={s.actions}>
        <Button title={t('Ayrıntılar')} onPress={() => router.push(`/orders/${encodeURIComponent(trip.order.id)}` as Href)} />
        <BookingDocumentButton order={trip.order} />
      </View>
    </View>
  );
}

const makeStyles = ({ color, radius, card, shadow }: Theme) => StyleSheet.create({
  card: {
    backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor,
    borderRadius: radius.lg, padding: space.lg, gap: space.md, ...shadow,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  chip: { backgroundColor: color.primaryContainer, borderRadius: radius.full, paddingHorizontal: space.md, paddingVertical: space.xs },
  body: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  icon: {
    width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: radius.full, backgroundColor: color.primaryContainer,
    alignItems: 'center', justifyContent: 'center',
  },
  text: { flex: 1, gap: 2 },
  actions: { gap: space.sm },
});
