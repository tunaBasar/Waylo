import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, useRouter, type Href } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ApiError, api } from '@/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useCart } from '@/features/cart/CartContext';
import { CartIdentity } from '@/features/cart/CartIdentity';
import { CartPassport } from '@/features/cart/CartPassport';
import { missingReturns, onlyOutboundText, PICK_RETURN_LINK_TEXT, RETURN_MISSING_TEXT } from '@/features/flights/roundTrip';
import { IDENTITY_NOTE, identitiesReady, identityNeed, identityReason, itemIdentitiesOk } from '@/features/cart/identity';
import { licenceErrorText } from '@/features/licence/rules';
import { checkoutErrorMessage, ordersApi } from '@/features/orders/api';
import { Button, Card, ErrorBanner, Field, Muted, Screen } from '@/components/ui';
import { AppHeader } from '@/components/AppHeader';
import { Price } from '@/components/Price';
import { StickyActionBar, STICKY_ACTION_BAR_HEIGHT } from '@/components/StickyActionBar';
import { useOnline } from '@/features/network/NetworkContext';
import { verticalText, cartItemPolicyText, money } from '@/features/format';
import { SellerBox } from '@/features/legal/LegalAcceptBox';
import { useAsync } from '@/features/useAsync';
import { flightsApi } from '@/features/flights/api';
import { TEST_MODE_BADGE } from '@/features/flights/duffel';
import { cartFlightLegs, cartItemShownAmount, effectiveFee, SERVICE_FEE_NOT_REFUNDED, SERVICE_FEE_TOTAL_LABEL, serviceFeeTotal } from '@/features/flights/serviceFee';
import { usePlatformPolicies } from '@/features/platformPolicies';
import { loyaltyApi } from '@/features/loyalty/api';
import { eligibleTotal, findOpenTicket, pointsFromQuote, pricingVertical, promoExcluded } from '@/features/loyalty/cartPoints';
import { applyPoints, balanceText } from '@/features/loyalty/rules';
import { space, MIN_TOUCH } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { cartItemView, feeLineLabel, itemFailPrefix, joinSentences } from '@/features/cart/display';
import { seatsLineText } from '@/features/flights/seatMap';
import { bagsLineText, passengerNamesText, seatNumbersText } from '@/features/flights/extras';
import { hasTripPlan } from '@/features/plan/timeline';
import { Tap } from '@/components/Tap';
import { CartPlanLegNotes } from '@/components/PlanLegNotes';
import { useToast } from '@/components/Toast';
import { runAfterOrder } from '@/features/travellers/api';
import { SAVE_FAILED_TEXT } from '@/features/travellers/helpers';
import { takePending } from '@/features/travellers/pending';
import { PACKAGE_TAG_REMOVE_TEXT, tagText } from '@/features/packages/curatedPackages';
import { isPackageUnavailable, PACKAGE_UNAVAILABLE_TEXT } from '@/features/packages/packagePlan';
import { CarLicenceOrderNote } from '@/features/licence/CarLicenceNotes';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
const VERTICAL_ICON: Record<string, IconName> = { HOTEL: 'bed-outline', FLIGHT: 'airplane', CAR: 'car-outline', BUS: 'bus' };

export default function CartScreen() {
  const rules = usePlatformPolicies();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const cart = useCart();
  const toast = useToast();
  const router = useRouter();
  const online = useOnline();
  const { user } = useAuth();
  const [promo, setPromo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [licenceError, setLicenceError] = useState(false);
  const feeState = useAsync(() => flightsApi.serviceFee(), []);
  const feePerPax = effectiveFee(feeState.data);
  // LOYALTY-CONTRACT.md 3.2: "Puanlarımı kullan", off by default
  const [usePoints, setUsePoints] = useState(false);
  const loyaltyState = useAsync(() => loyaltyApi.mine(1), [user?.id], !!user);
  const pointsBalance = loyaltyState.data?.points ?? 0;
  const tryItems = cart.items.filter((i) => i.currency === 'TRY' && i.amount != null);
  const tryFare = tryItems.length === cart.items.length ? tryItems.reduce((t, i) => t + (i.amount ?? 0), 0) : 0;
  const pointsCurrency = tryFare > 0 ? 'TRY' : 'X';
  // The server caps points against the total AFTER the promo discount: ask pricing for the discount and crm for the cap.
  const promoCode = promo.trim().toUpperCase();
  const capState = useAsync(async () => {
    let discount = 0;
    if (promoCode) {
      // The server applies a promo once, on the first item that accepts it; an open-ticket coupon (own list) lands on the first bus item.
      const tickets = await api.get<{ code: string; amount: number; used: boolean; validUntil?: string | null }[]>('/api/open-tickets/me')
        .then((r) => (Array.isArray(r) ? r : [])).catch(() => []);
      const coupon = findOpenTicket(tickets, promoCode, Date.now());
      const entries = await Promise.all(tryItems.filter((i) => pricingVertical(i.vertical)).map(async (i) => ({
        vertical: i.vertical, gross: i.amount ?? 0,
        lines: coupon ? null : await api.post<{ discountLines?: { amount: number; fundedBy?: string | null }[] }>('/api/pricing/preview', { vertical: pricingVertical(i.vertical), grossAmount: i.amount, currency: 'TRY', promoCode })
          .then((r) => r?.discountLines ?? null).catch(() => null),
      })));
      discount = promoExcluded(entries, coupon);
    }
    const eligible = eligibleTotal(tryFare, discount);
    const quote = await loyaltyApi.quote(eligible).catch(() => null);
    return { eligible, quote };
  }, [usePoints, promoCode, tryFare, user?.id], !!user && usePoints && tryFare > 0);
  const cap = usePoints && !capState.loading ? capState.data : null;
  const pointsUse = !usePoints ? applyPoints(pointsBalance, tryFare, pointsCurrency, false)
    : cap?.quote ? pointsFromQuote(cap.quote, cap.eligible, true)
    : promoCode ? { points: 0, discount: 0, newTotal: tryFare } // promo discount not known yet: never send points the server may reject
    : applyPoints(pointsBalance, tryFare, pointsCurrency, true);

  async function buy() {
    setBusy(true); setError(null); setLicenceError(false);
    try {
      const o = await ordersApi.createPackage(cart.items, promo.trim() || undefined, user, pointsUse.points, cart.packageTag);
      // D114: save / update / mark the saved travellers of the bought passengers; never blocks the order.
      const after = takePending(cart.items);
      if (after.length > 0) void runAfterOrder(after).then((ok) => { if (!ok) toast.show(SAVE_FAILED_TEXT); });
      cart.clear();
      if (router.canDismiss()) router.dismissAll();
      router.navigate(`/orders/${o.id}?yeni=1` as Href);
    } catch (e) {
      // D118: a package that left the shelf drops only the tag; the next try buys the items one by one.
      if (e instanceof ApiError && isPackageUnavailable(e)) {
        cart.setPackageTag(null);
        setError(PACKAGE_UNAVAILABLE_TEXT);
        return;
      }
      const lt = e instanceof ApiError ? licenceErrorText(e) : null;
      setLicenceError(lt !== null);
      setError(lt ?? (e instanceof ApiError ? itemFailPrefix(e, cart.items) + checkoutErrorMessage(e, 'cart') : 'Sepet satın alınamadı'));
    } finally { setBusy(false); }
  }

  const goBack = () => (router.canGoBack() ? router.back() : router.navigate('/plan'));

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
          <Button title="Tatil planla" onPress={() => router.navigate('/plan')} />
          <Button title="Otel ara" kind="secondary" onPress={() => router.navigate('/hotels')} />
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
  const sum = fareSum == null ? null : fareSum + fee - pointsUse.discount;
  const identitiesOk = identitiesReady(cart.items);
  const disabled = busy || !online || !identitiesOk;
  const actionLabel = busy ? 'İşleniyor...' : 'Siparişi oluştur';

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title={`Sepetim (${cart.items.length} ürün)`} onBack={goBack} />
      <Screen>
        {hasTripPlan(cart.items) ? (
          <Tap accessibilityRole="button" accessibilityLabel="Seyahat planını görün" onPress={() => router.push('/plan/trip' as Href)} style={s.tripLink}>
            <MaterialCommunityIcons name="calendar-clock-outline" size={24} color={color.onPrimaryContainer} accessibilityElementsHidden importantForAccessibility="no" />
            <Text style={[type.labelLg, { color: color.onPrimaryContainer, flex: 1 }]}>Seyahat planını görün</Text>
            <MaterialCommunityIcons name="chevron-right" size={24} color={color.onPrimaryContainer} accessibilityElementsHidden importantForAccessibility="no" />
          </Tap>
        ) : null}
        {cart.packageTag ? (
          <View style={s.packageRow}>
            <MaterialCommunityIcons name="package-variant-closed" size={24} color={color.onPrimaryContainer} accessibilityElementsHidden importantForAccessibility="no" />
            <Text style={[type.labelLg, { color: color.onPrimaryContainer, flex: 1 }]}>{tagText(cart.packageTag.title)}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`${PACKAGE_TAG_REMOVE_TEXT}: ${cart.packageTag.title}`} onPress={() => cart.setPackageTag(null)} style={s.remove}>
              <Text style={[type.labelLg, { color: color.onPrimaryContainer, textDecorationLine: 'underline' }]}>{PACKAGE_TAG_REMOVE_TEXT}</Text>
            </Pressable>
          </View>
        ) : null}
        {missingReturns(cart.items).map((d) => (
          <View key={d} style={{ gap: space.xs }} accessibilityLiveRegion="polite">
            <Muted>{`${RETURN_MISSING_TEXT}. ${onlyOutboundText(d).replace('Bu yalnız gidiş uçuşu. ', '')}`}</Muted>
            <Button kind="secondary" title={PICK_RETURN_LINK_TEXT} onPress={() => router.navigate('/flights' as Href)} />
          </View>
        ))}
        {cart.items.map((i) => (
          <Card key={i.id}>
            <View style={s.row}>
              <MaterialCommunityIcons name={VERTICAL_ICON[i.vertical] ?? 'tag-outline'} size={24} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
              <View style={s.rowText}>
                <Text style={[type.titleMd, { color: color.onSurface }]}>{`${verticalText(i.vertical)} · ${cartItemView(i).title}`}</Text>
                {cartItemView(i).detail ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{cartItemView(i).detail}</Text> : null}
                {i.vertical === 'FLIGHT' && i.testMode ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{TEST_MODE_BADGE}</Text> : null}
                {i.vertical === 'FLIGHT' && passengerNamesText(i.request) ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{passengerNamesText(i.request)}</Text> : null}
                {i.vertical === 'FLIGHT' && i.seats && i.seats.length > 0 ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{`${seatNumbersText(i.seats)} · ${seatsLineText(i.seats, (v) => money(v, i.currency ?? 'TRY'))}`}</Text> : null}
                {i.vertical === 'FLIGHT' && i.bags && bagsLineText(i.bags, (v) => money(v, i.currency ?? 'TRY')) ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{bagsLineText(i.bags, (v) => money(v, i.currency ?? 'TRY'))}</Text> : null}
                {i.amount != null && i.currency ? <Price amount={cartItemShownAmount(i, feePerPax) ?? i.amount} currency={i.currency} style={{ color: color.primary }} /> : null}
                {i.vertical === 'FLIGHT' || i.vertical === 'CAR' || i.vertical === 'BUS' ? (
                  <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{joinSentences(cartItemPolicyText(i.vertical, i.request, rules, i.vertical === 'CAR' && typeof i.request.pickupAt === 'string' ? `${i.request.pickupAt}+03:00` : null), i.vertical === 'FLIGHT' && feePerPax > 0 ? SERVICE_FEE_NOT_REFUNDED : null)}</Text>
                ) : null}
                {i.vertical === 'FLIGHT' || i.vertical === 'BUS' ? <CartPlanLegNotes item={i} /> : null}
                <SellerBox vertical={i.vertical} />
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`Kaldır: ${cartItemView(i).title}`} onPress={() => cart.remove(i.id)} style={s.remove}>
                <Text style={[type.labelLg, { color: color.error }]}>Kaldır</Text>
              </Pressable>
            </View>
            {(i.identityPending || !itemIdentitiesOk(i)) && identityNeed(i) === 'IDENTITY' ? <CartIdentity item={i} onChange={(inputs) => cart.setIdentities(i.id, inputs)} /> : null}
            {(i.identityPending || !itemIdentitiesOk(i)) && identityNeed(i) === 'PASSPORT' ? <CartPassport item={i} onChange={(numbers) => cart.setPassports(i.id, numbers)} /> : null}
          </Card>
        ))}
        <Field label="Promosyon kodu (isteğe bağlı)" value={promo} onChangeText={setPromo} autoCapitalize="characters" />
        <Muted>Sipariş oluşturulurken uygulanır</Muted>
        {pointsBalance >= 100 && tryFare > 0 ? (
          <View style={s.info}>
            <Switch value={usePoints} onValueChange={setUsePoints} accessibilityLabel="Puanlarımı kullan" />
            <View style={{ flex: 1 }}>
              <Text style={[type.bodyMd, { color: color.onSurface }]}>{`Puanlarımı kullan (${balanceText(pointsBalance)})`}</Text>
              {usePoints && pointsUse.points > 0 ? (
                <Muted>{`Kullanılacak: ${pointsUse.points.toLocaleString('tr-TR')} puan (-${money(pointsUse.discount, 'TRY')})`}</Muted>
              ) : null}
              <Muted>{`Puanla siparişinizin en fazla yarısı ödenir; 100 puan = 1 TL.${promoCode ? ' Üst sınır promosyon indirimi düşüldükten sonraki tutara göre hesaplanır.' : ''}`}</Muted>
            </View>
          </View>
        ) : null}
        {fareSum != null && currency ? (
          <View style={{ gap: space.xs }}>
            <View style={s.sumRow}>
              <Text style={[type.bodyMd, { color: color.onSurface, flex: 1 }]}>{`Ürünler (${cart.items.length})`}</Text>
              <Text style={[type.bodyMd, { color: color.onSurface }]}>{money(fareSum, currency)}</Text>
            </View>
            {fee > 0 ? (
              <View style={s.sumRow}>
                <Text style={[type.bodyMd, { color: color.onSurface, flex: 1 }]}>{feeLineLabel(feePerPax, feeLegs)}</Text>
                <Text style={[type.bodyMd, { color: color.onSurface }]}>{money(fee, 'TRY')}</Text>
              </View>
            ) : null}
          </View>
        ) : fee > 0 ? <Muted>{`${feeLineLabel(feePerPax, feeLegs)}: ${money(fee, 'TRY')}`}</Muted> : null}
        <View style={s.info}>
          <MaterialCommunityIcons name="information-outline" size={18} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
          <Text style={[type.bodyMd, { color: color.onSurfaceVariant, flex: 1 }]}>Nihai fiyat sipariş oluşturulduğunda kesinleşir.</Text>
        </View>
        <CarLicenceOrderNote pickups={cart.items.filter(i => i.vertical === 'CAR').map(i => String((i.request as Record<string, unknown>).pickupAt ?? ''))} />
        <ErrorBanner message={error} />
        {licenceError ? <Button kind="secondary" title="Ehliyetimi aç" onPress={() => router.push('/licence' as Href)} /> : null}
        {!identitiesOk ? <Muted>{identityReason(cart.items) ?? IDENTITY_NOTE}</Muted> : null}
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
  tripLink: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: MIN_TOUCH + space.sm, paddingHorizontal: space.lg, borderRadius: radius.lg, backgroundColor: color.primaryContainer },
  packageRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: MIN_TOUCH + space.sm, paddingLeft: space.lg, paddingRight: space.xs, borderRadius: radius.lg, backgroundColor: color.primaryContainer },
  remove: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm, borderRadius: radius.md },
  info: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  sumRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xxl },
});
