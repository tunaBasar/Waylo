import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, useRouter, type Href } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ApiError } from '@/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useCart } from '@/features/cart/CartContext';
import { CartIdentity } from '@/features/cart/CartIdentity';
import { IDENTITY_NOTE, identitiesReady } from '@/features/cart/identity';
import { licenceErrorText } from '@/features/licence/rules';
import { checkoutErrorMessage, ordersApi } from '@/features/orders/api';
import { Button, Card, ErrorBanner, Field, Muted, Screen } from '@/components/ui';
import { AppHeader } from '@/components/AppHeader';
import { Price } from '@/components/Price';
import { StickyActionBar, STICKY_ACTION_BAR_HEIGHT } from '@/components/StickyActionBar';
import { useOnline } from '@/features/network/NetworkContext';
import { verticalText, platformPolicyText, money } from '@/features/format';
import { useAsync } from '@/features/useAsync';
import { flightsApi } from '@/features/flights/api';
import { cartFlightLegs, effectiveFee, SERVICE_FEE_NOT_REFUNDED, SERVICE_FEE_TOTAL_LABEL, serviceFeeLabel, serviceFeeTotal } from '@/features/flights/serviceFee';
import { usePlatformPolicies } from '@/features/platformPolicies';
import { space, MIN_TOUCH } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
const VERTICAL_ICON: Record<string, IconName> = { HOTEL: 'bed-outline', FLIGHT: 'airplane', CAR: 'car-outline', BUS: 'bus' };

export default function CartScreen() {
  const rules = usePlatformPolicies();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const cart = useCart();
  const router = useRouter();
  const online = useOnline();
  const { user } = useAuth();
  const [promo, setPromo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [licenceError, setLicenceError] = useState(false);
  const feeState = useAsync(() => flightsApi.serviceFee(), []);
  const feePerPax = effectiveFee(feeState.data);

  async function buy() {
    setBusy(true); setError(null); setLicenceError(false);
    try {
      const o = await ordersApi.createPackage(cart.items, promo.trim() || undefined, user);
      cart.clear();
      router.replace(`/order/${o.id}`);
    } catch (e) {
      const lt = e instanceof ApiError ? licenceErrorText(e) : null;
      setLicenceError(lt !== null);
      setError(lt ?? (e instanceof ApiError ? checkoutErrorMessage(e) : 'Sepet satın alınamadı'));
    } finally { setBusy(false); }
  }

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/hotels'));

  if (cart.items.length === 0) {
    return (
      <View style={s.root}>
        <Stack.Screen options={{ headerShown: false }} />
        <AppHeader title="Sepetim" onBack={goBack} />
        <Screen>
          <View style={s.empty}>
            <MaterialCommunityIcons name="cart-outline" size={32} color={color.outline} accessibilityElementsHidden importantForAccessibility="no" />
            <Text style={[type.bodyMd, { color: color.onSurfaceVariant, textAlign: 'center' }]}>Sepetiniz boş.</Text>
          </View>
          <Muted>Otel, uçuş, araç veya otobüs ekleyin.</Muted>
        </Screen>
      </View>
    );
  }

  // A total is shown only when every item has a price in one currency.
  const first = cart.items[0];
  const currency = first.currency;
  const fareSum = cart.items.every((i) => i.amount != null && i.currency === currency) ? cart.items.reduce((t, i) => t + (i.amount ?? 0), 0) : null;
  const feeLegs = cartFlightLegs(cart.items);
  const fee = currency === 'TRY' ? serviceFeeTotal(feePerPax, feeLegs) : 0;
  const sum = fareSum == null ? null : fareSum + fee;
  const identitiesOk = identitiesReady(cart.items);
  const disabled = busy || !online || !identitiesOk;
  const actionLabel = busy ? 'İşleniyor...' : 'Siparişi oluştur';

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title={`Sepetim (${cart.items.length} ürün)`} onBack={goBack} />
      <Screen>
        {cart.items.map((i) => (
          <Card key={i.id}>
            <View style={s.row}>
              <MaterialCommunityIcons name={VERTICAL_ICON[i.vertical] ?? 'tag-outline'} size={24} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
              <View style={s.rowText}>
                <Text style={[type.titleMd, { color: color.onSurface }]}>{`${verticalText(i.vertical)} · ${i.label}`}</Text>
                {i.amount != null && i.currency ? <Price amount={i.amount} currency={i.currency} style={{ color: color.primary }} /> : null}
                {i.vertical === 'FLIGHT' || i.vertical === 'CAR' || i.vertical === 'BUS' ? (
                  <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{`${platformPolicyText(i.vertical, rules[i.vertical], i.vertical === 'CAR' && typeof i.request.pickupAt === 'string' ? `${i.request.pickupAt}+03:00` : null)}${i.vertical === 'FLIGHT' && feePerPax > 0 ? ` ${SERVICE_FEE_NOT_REFUNDED}` : ''}`}</Text>
                ) : null}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`Kaldır: ${i.label}`} onPress={() => cart.remove(i.id)} style={s.remove}>
                <Text style={[type.labelLg, { color: color.error }]}>Kaldır</Text>
              </Pressable>
            </View>
            {i.identityPending ? <CartIdentity item={i} onChange={(inputs) => cart.setIdentities(i.id, inputs)} /> : null}
          </Card>
        ))}
        <Field label="Promosyon kodu (isteğe bağlı)" value={promo} onChangeText={setPromo} autoCapitalize="characters" />
        <Muted>Sipariş oluşturulurken uygulanır</Muted>
        {fee > 0 ? <Muted>{`${serviceFeeLabel(feePerPax)} × ${feeLegs}: ${money(fee, 'TRY')}`}</Muted> : null}
        <View style={s.info}>
          <MaterialCommunityIcons name="information-outline" size={18} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
          <Text style={[type.bodyMd, { color: color.onSurfaceVariant, flex: 1 }]}>Nihai fiyat sipariş oluşturulduğunda kesinleşir.</Text>
        </View>
        <ErrorBanner message={error} />
        {licenceError ? <Button kind="secondary" title="Ehliyetimi aç" onPress={() => router.push('/licence' as Href)} /> : null}
        {!identitiesOk ? <Muted>{IDENTITY_NOTE}</Muted> : null}
        {!online ? <Muted>Sipariş oluşturmak için internet bağlantısı gerekir.</Muted> : null}
        {sum == null ? <Button title={actionLabel} onPress={buy} disabled={disabled} /> : null}
        {sum != null ? <View style={{ height: STICKY_ACTION_BAR_HEIGHT + insets.bottom }} /> : null}
      </Screen>
      {sum != null && currency ? <StickyActionBar totalLabel={fee > 0 ? SERVICE_FEE_TOTAL_LABEL : 'Toplam tutar'} amount={sum} currency={currency} actionLabel={actionLabel} onAction={buy} disabled={disabled} /> : null}
    </View>
  );
}

const makeStyles = ({ color, radius }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  rowText: { flex: 1, gap: space.xs },
  remove: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm, borderRadius: radius.md },
  info: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xxl },
});
