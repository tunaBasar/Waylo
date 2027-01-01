import { getActiveLocale, isTurkishLocale } from '@/i18n/activeLocale';
import { useState } from 'react';
import { cartItemPeople, perPersonText } from '@/features/perPerson';
import { promoStateText, usePromoCheck } from '@/features/orders/promoCheck';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, useRouter, type Href } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ApiError, api } from '@/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useCart } from '@/features/cart/CartContext';
import { CartIdentity } from '@/features/cart/CartIdentity';
import { CartPassport } from '@/features/cart/CartPassport';
import { BudgetLine } from '@/components/plan/BudgetLine';
import { busReturnParams, missingBusReturns, missingBusReturnText, SEARCH_RETURN_BUS_TEXT } from '@/features/plan/busRound';
import { KEEP_ONE_WAY_TEXT, missingReturns, PICK_RETURN_LINK_TEXT, RETURN_MISSING_TEXT } from '@/features/flights/roundTrip';
import { announceLegalMissing } from '@/features/legal/payGate';
import { IDENTITY_NOTE, identitiesReady, identityNeed, identityReason, itemIdentitiesOk } from '@/features/cart/identity';
import { licenceErrorText } from '@/features/licence/rules';
import { checkoutErrorMessage, ordersApi } from '@/features/orders/api';
import { Button, Card, ErrorBanner, Field, FieldError, Muted, Screen } from '@/components/ui';
import { DateChangeBar } from '@/features/orders/DateChangeFlow';
import { AppHeader } from '@/components/AppHeader';
import { Price } from '@/components/Price';
import { StickyActionBar, STICKY_ACTION_BAR_HEIGHT } from '@/components/StickyActionBar';
import { useOnline } from '@/features/network/NetworkContext';
import { verticalText, cartItemPolicyText, money, offerPolicyText } from '@/features/format';
import { useAsync } from '@/features/useAsync';
import { flightsApi } from '@/features/flights/api';
import { TEST_MODE_BADGE } from '@/features/flights/duffel';
import { DROP_CAR_CONFIRM, DROP_CAR_TEXT, LICENCE_FROM_CART_PATH, licenceWayOut, UPLOAD_LICENCE_TEXT } from '@/features/licence/wayOut';
import { cartFlightLegs, feeLegsText, cartItemShownAmount, cartSummaryNumbers, effectiveFee, FEE_IN_LINES_TEXT, SERVICE_FEE_NOT_REFUNDED, SERVICE_FEE_TOTAL_LABEL, serviceFeeTotal } from '@/features/flights/serviceFee';
import { usePlatformPolicies } from '@/features/platformPolicies';
import { loyaltyApi } from '@/features/loyalty/api';
import { eligibleTotal, findOpenTicket, pointsFromQuote, pricingVertical, promoExcluded } from '@/features/loyalty/cartPoints';
import { applyPoints, balanceText } from '@/features/loyalty/rules';
import { MIN_SPEND_POINTS, earnLine, earnPoints, spendHiddenLine } from '@/features/loyalty/pointsEarn';
import { space, MIN_TOUCH } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { cartItemView, feeLineLabel, itemFailPrefix, joinSentences } from '@/features/cart/display';
import { seatsLineText } from '@/features/flights/seatMap';
import { bagsLineText, passengerNamesText, seatNumbersText } from '@/features/flights/extras';
import { hasTripPlan } from '@/features/plan/timeline';
import { Tap } from '@/components/Tap';
import { TourCartLines } from '@/features/tours/TourCartLines';
import { CartPlanLegNotes } from '@/components/PlanLegNotes';
import { useToast } from '@/components/Toast';
import { runAfterOrder } from '@/features/travellers/api';
import { SAVE_FAILED_TEXT } from '@/features/travellers/helpers';
import { OPEN_ORDERS_LINK_TEXT, openOrdersText } from '@/features/orders/openOrders';
import { takePending } from '@/features/travellers/pending';
import { PACKAGE_TAG_REMOVE_TEXT, tagText } from '@/features/packages/curatedPackages';
import { isPackageUnavailable, PACKAGE_UNAVAILABLE_TEXT } from '@/features/packages/packagePlan';
import { CarLicenceOrderNote } from '@/features/licence/CarLicenceNotes';
import { useT } from '@/i18n/LanguageContext';
import { expandSplitRooms, splitNameProblem } from '@/features/cart/room-split';
import { SPECIAL_SAVE_FAILED } from '@/features/specialRequests/specialRequests';
import { hotelsApi } from '@/features/hotels/api';
import { ApproxForeign } from '@/i18n/ForeignPrice';
import { CarPriceLines } from '@/features/cars/CarPriceLines';
import { SpecialRequestField } from '@/components/SpecialRequestField';
import { busAssistanceLine, draftProblem, specialTargets } from '@/features/specialRequests/specialRequests';
import { sendSpecialRequests } from '@/features/specialRequests/api';
/** i7-6: one date form per language: "10.02.2027" / "10/02/2027". */
const dateSep = (): string => (isTurkishLocale(getActiveLocale()) ? '.' : '/');

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
const VERTICAL_ICON: Record<string, IconName> = { HOTEL: 'bed-outline', FLIGHT: 'airplane', CAR: 'car-outline', BUS: 'bus' };

export default function CartScreen() {
  const { t, locale } = useT();
  const fmt = (v: number, cur: string) => money(v, cur, locale);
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
  const [openOrdersError, setOpenOrdersError] = useState(false);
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
  // i1: the code is checked when it is entered, not only when the order is created
  const promoState = usePromoCheck(promoCode, [...new Set(cart.items.map((i) => pricingVertical(i.vertical)).filter((v): v is string => !!v))], tryFare, !!user);
  const promoLine = promoStateText(promoState);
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
    if (busy) return; // a second press while the order is being created does nothing
    // dead buttons: pressable, names the first missing thing (announced; the text stays above the button)
    const missing = !online ? t('Sipariş oluşturmak için internet bağlantısı gerekir.') : !identitiesReady(cart.items) ? identityReason(cart.items, t) ?? t(IDENTITY_NOTE) : null;
    if (missing) { setError(missing); announceLegalMissing(missing); return; }
    const specialErr = cart.items.map((i) => draftProblem(i.special, t)).find(Boolean);
    if (specialErr) { setError(specialErr); return; }
    // #e15fcad9: a split hotel line gives room 2+ its own lead guest, whose name needs a surname
    const nameErr = cart.items.map((i) => (i.vertical === 'HOTEL' && i.splitRooms ? splitNameProblem(i.special, i.special?.guestNames?.length ?? 0, t) : null)).find(Boolean);
    if (nameErr) { setError(nameErr); return; }
    setBusy(true); setError(null); setLicenceError(false);
    let sent = cart.items;
    try {
      // D146: a ticked hotel line of 2+ rooms goes as one item per room when the room prices add up, else as one item
      const split = await expandSplitRooms(cart.items, (qid) => hotelsApi.getQuote(qid), (body) => hotelsApi.createQuote(body), (a, c) => money(a, c), t);
      sent = split.lines;
      const o = await ordersApi.createPackage(split.lines, promo.trim() || undefined, user, pointsUse.points, cart.packageTag);
      // D129: special requests follow the order (SPECIAL-REQUESTS-CONTRACT 2); a failure leaves the order intact
      if (!(await sendSpecialRequests(o.id, specialTargets(split.lines, o.items)))) toast.show(t(SPECIAL_SAVE_FAILED));
      for (const r of split.reasons) toast.show(r);
      // D114: save / update / mark the saved travellers of the bought passengers; never blocks the order.
      const after = takePending(cart.items);
      if (after.length > 0) void runAfterOrder(after).then((ok) => { if (!ok) toast.show(t(SAVE_FAILED_TEXT)); });
      cart.clear();
      if (router.canDismiss()) router.dismissAll();
      router.navigate(`/orders/${o.id}?yeni=1` as Href);
    } catch (e) {
      // D118: a package that left the shelf drops only the tag; the next try buys the items one by one.
      if (e instanceof ApiError && isPackageUnavailable(e)) {
        cart.setPackageTag(null);
        setError(t(PACKAGE_UNAVAILABLE_TEXT));
        return;
      }
      const openText = e instanceof ApiError ? openOrdersText(e.code, e.details, t) : null;
      setOpenOrdersError(openText !== null);
      if (openText) { setError(openText); return; }
      const lt = e instanceof ApiError ? licenceErrorText(e, t) : null;
      setLicenceError(lt !== null);
      setError(lt ?? (e instanceof ApiError ? itemFailPrefix(e, sent, t) + checkoutErrorMessage(e, 'cart', t) : t('Sepet satın alınamadı')));
    } finally { setBusy(false); }
  }

  const goBack = () => (router.canGoBack() ? router.back() : router.navigate('/plan'));

  if (cart.items.length === 0) {
    return (
      <View style={s.root}>
        <Stack.Screen options={{ headerShown: false }} />
        <AppHeader title={t('Sepetim')} onBack={goBack} />
        <Screen>
          <View style={s.empty}>
            <MaterialCommunityIcons name="cart-outline" size={32} color={color.outline} accessibilityElementsHidden importantForAccessibility="no" />
            <Text style={[type.bodyMd, { color: color.onSurfaceVariant, textAlign: 'center' }]}>{t('Sepetiniz boş.')}</Text>
          </View>
          <Muted>{t('Otel, uçuş, araç veya otobüs ekleyin.')}</Muted>
          <Button title={t('Tatil planla')} onPress={() => router.navigate('/plan')} />
          <Button title={t('Otel ara')} kind="secondary" onPress={() => router.navigate('/hotels')} />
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
  const disabled = busy;
  const actionLabel = busy ? t('İşleniyor...') : t('Siparişi oluştur');

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title={t('Sepetim ({count} ürün)', { count: cart.items.length })} onBack={goBack} />
      <Screen>
        <DateChangeBar />
        {hasTripPlan(cart.items) ? (
          <Tap accessibilityRole="button" accessibilityLabel={t('Seyahat planını görün')} onPress={() => router.push('/plan/trip' as Href)} style={s.tripLink}>
            <MaterialCommunityIcons name="calendar-clock-outline" size={24} color={color.onPrimaryContainer} accessibilityElementsHidden importantForAccessibility="no" />
            <Text style={[type.labelLg, { color: color.onPrimaryContainer, flex: 1 }]}>{t('Seyahat planını görün')}</Text>
            <MaterialCommunityIcons name="chevron-right" size={24} color={color.onPrimaryContainer} accessibilityElementsHidden importantForAccessibility="no" />
          </Tap>
        ) : null}
        {cart.packageTag ? (
          <View style={s.packageRow}>
            <MaterialCommunityIcons name="package-variant-closed" size={24} color={color.onPrimaryContainer} accessibilityElementsHidden importantForAccessibility="no" />
            <Text style={[type.labelLg, { color: color.onPrimaryContainer, flex: 1 }]}>{tagText(cart.packageTag.title, t)}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`${t(PACKAGE_TAG_REMOVE_TEXT)}: ${cart.packageTag.title}`} onPress={() => cart.setPackageTag(null)} style={s.remove}>
              <Text style={[type.labelLg, { color: color.onPrimaryContainer, textDecorationLine: 'underline' }]}>{t(PACKAGE_TAG_REMOVE_TEXT)}</Text>
            </Pressable>
          </View>
        ) : null}
        {missingReturns(cart.items).map((d) => (
          <View key={d} style={{ gap: space.xs }} accessibilityLiveRegion="polite">
            <Muted>{`${t(RETURN_MISSING_TEXT)}. ${t('Dönüş: {date}', { date: d.replace(/^(\d{4})-(\d{2})-(\d{2})$/, (_m, y: string, mo: string, d: string) => `${d}${dateSep()}${mo}${dateSep()}${y}`) })}`}</Muted>
            <Button kind="secondary" title={t(PICK_RETURN_LINK_TEXT)} onPress={() => router.navigate('/flights' as Href)} />
            <Button kind="secondary" title={t(KEEP_ONE_WAY_TEXT)} onPress={() => cart.items.filter((x) => x.round?.returnDate === d).forEach((x) => { const { id, round: _r, ...rest } = x; void _r; cart.replace(id, rest); })} />
          </View>
        ))}
        {missingBusReturns(cart.items).map((r) => (
          <View key={`${r.from}-${r.to}-${r.returnDate}`} style={{ gap: space.xs }} accessibilityLiveRegion="polite">
            <Muted>{missingBusReturnText(r, t)}</Muted>
            <Button kind="secondary" title={t(SEARCH_RETURN_BUS_TEXT)} onPress={() => router.navigate({ pathname: '/bus', params: busReturnParams(r) } as Href)} />
            <Button kind="secondary" title={t(KEEP_ONE_WAY_TEXT)} onPress={() => cart.items.filter((x) => x.busRound && x.busRound.returnDate === r.returnDate && x.busRound.from === r.from && x.busRound.to === r.to).forEach((x) => { const { id, busRound: _b, ...rest } = x; void _b; cart.replace(id, rest); })} />
          </View>
        ))}
        {cart.items.map((i) => (
          <Card key={i.id}>
            <View style={s.row}>
              <MaterialCommunityIcons name={VERTICAL_ICON[i.vertical] ?? 'tag-outline'} size={24} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
              <View style={s.rowText}>
                <Text style={[type.titleMd, { color: color.onSurface }]}>{`${verticalText(i.vertical, t)} · ${cartItemView(i, t).title}`}</Text>
                {cartItemView(i, t).detail ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{cartItemView(i, t).detail}</Text> : null}
                {i.vertical === 'HOTEL' && i.hotelPolicy && i.stay ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{offerPolicyText(i.hotelPolicy.policy, i.hotelPolicy.daysBefore, i.stay.checkIn, new Date(), t)}</Text> : null}
                {i.vertical === 'CAR' && i.carPrice ? <CarPriceLines lines={i.carPrice.priceLines} dailyRate={i.carPrice.dailyRate} currency={i.currency ?? 'TRY'} style={[type.bodyMd, { color: color.onSurfaceVariant }]} /> : null}
                {i.vertical === 'FLIGHT' && i.testMode ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t(TEST_MODE_BADGE)}</Text> : null}
                {i.vertical === 'FLIGHT' && passengerNamesText(i.request, t) ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{passengerNamesText(i.request, t)}</Text> : null}
                {i.vertical === 'FLIGHT' && i.seats && i.seats.length > 0 ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{`${seatNumbersText(i.seats, t)} · ${seatsLineText(i.seats, (v) => fmt(v, i.currency ?? 'TRY'), t)}`}</Text> : null}
                {i.vertical === 'FLIGHT' && i.bags && bagsLineText(i.bags, (v) => fmt(v, i.currency ?? 'TRY'), t) ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{bagsLineText(i.bags, (v) => fmt(v, i.currency ?? 'TRY'), t)}</Text> : null}
                {i.amount != null && i.currency ? <Price amount={cartItemShownAmount(i, feePerPax) ?? i.amount} currency={i.currency} style={{ color: color.primary }} /> : null}
                {i.amount != null && perPersonText(cartItemShownAmount(i, feePerPax) ?? i.amount, cartItemPeople(i), i.currency, t, locale) ? <Muted>{perPersonText(cartItemShownAmount(i, feePerPax) ?? i.amount, cartItemPeople(i), i.currency, t, locale)}</Muted> : null}
                {i.vertical === 'FLIGHT' || i.vertical === 'CAR' || i.vertical === 'BUS' ? (
                  <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{joinSentences(cartItemPolicyText(i.vertical, i.request, rules, i.vertical === 'CAR' && typeof i.request.pickupAt === 'string' ? `${i.request.pickupAt}+03:00` : i.vertical === 'BUS' && i.when?.departAt ? `${i.when.departAt.slice(0, 19)}+03:00` : null, new Date(), t), i.vertical === 'FLIGHT' && feePerPax > 0 ? t(SERVICE_FEE_NOT_REFUNDED) : null)}</Text>
                ) : null}
                {i.vertical === 'FLIGHT' || i.vertical === 'BUS' ? <CartPlanLegNotes item={i} /> : null}
                {i.vertical === 'TOUR' ? <TourCartLines item={i} /> : null}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={t('Kaldır: {title}', { title: cartItemView(i, t).title })} onPress={() => cart.remove(i.id)} style={s.remove}>
                <Text style={[type.labelLg, { color: color.error }]}>{t('Kaldır')}</Text>
              </Pressable>
            </View>
            {(i.identityPending || !itemIdentitiesOk(i)) && identityNeed(i) === 'IDENTITY' ? <CartIdentity item={i} onChange={(inputs) => cart.setIdentities(i.id, inputs)} /> : null}
            {(i.identityPending || !itemIdentitiesOk(i)) && identityNeed(i) === 'PASSPORT' ? <CartPassport item={i} onChange={(numbers) => cart.setPassports(i.id, numbers)} /> : null}
            {i.vertical === 'HOTEL' || i.vertical === 'CAR' || i.vertical === 'BUS' || i.vertical === 'TOUR' ? (
              <>
              {i.vertical === 'BUS' && busAssistanceLine(i.request.passengers as { seatNo?: number; disabled?: boolean }[] | undefined, t)
                ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{busAssistanceLine(i.request.passengers as { seatNo?: number; disabled?: boolean }[] | undefined, t)}</Text> : null}
              <SpecialRequestField vertical={i.vertical} value={i.special ?? { text: '' }} roomSlots={Array.isArray(i.special?.slots) ? i.special!.slots! : []} compact
                onChange={(d) => cart.replace(i.id, { ...i, special: { ...d, slots: i.special?.slots } })} />
              </>
            ) : null}
          </Card>
        ))}
        <Field label={t('Promosyon kodu (isteğe bağlı)')} value={promo} onChangeText={setPromo} autoCapitalize="characters" />
        {promoState.status === 'error' ? <FieldError message={t(promoLine ?? '')} />
          : <Muted>{t(promoLine ?? 'Sipariş oluşturulurken uygulanır')}</Muted>}
        {pointsBalance >= 100 && tryFare > 0 ? (
          <View style={s.info}>
            <Switch value={usePoints} onValueChange={setUsePoints} accessibilityLabel={t('Puanlarımı kullan')} />
            <View style={{ flex: 1 }}>
              <Text style={[type.bodyMd, { color: color.onSurface }]}>{`${t('Puanlarımı kullan')} (${balanceText(pointsBalance, t, locale)})`}</Text>
              {usePoints && pointsUse.points > 0 ? (
                <Muted>{t('Kullanılacak: {count} puan (-{amount})', { count: pointsUse.points.toLocaleString(locale), amount: fmt(pointsUse.discount, 'TRY') })}</Muted>
              ) : null}
              <Muted>{`${t('Puanla siparişinizin en fazla yarısı ödenir; 100 puan = 1 TL.')}${promoCode ? ` ${t('Üst sınır promosyon indirimi düşüldükten sonraki tutara göre hesaplanır.')}` : ''}`}</Muted>
            </View>
          </View>
        ) : null}
        {/* TOUR-TRUST-CONTRACT 7: what this order earns and why the points box may be hidden (y9) */}
        {user && loyaltyState.data?.earningEnabled && tryFare > 0 ? (
          <Muted>{`${earnLine(t, tryItems.reduce((n, i) => n + earnPoints(i.amount ?? 0), 0), locale) ?? ''}${pointsBalance < MIN_SPEND_POINTS ? ` ${spendHiddenLine(t, pointsBalance, locale)}` : ''}`}</Muted>
        ) : null}
        {fareSum != null && currency ? (
          <View style={{ gap: space.xs }}>
            <View style={s.sumRow}>
              <Text style={[type.bodyMd, { color: color.onSurface, flex: 1 }]}>{t('Ürünler ({count})', { count: cart.items.length })}</Text>
              <Text style={[type.bodyMd, { color: color.onSurface }]}>{fmt(cartSummaryNumbers(fareSum, fee).items, currency)}</Text>
            </View>
            {fee > 0 ? (
              <View style={s.sumRow}>
                <Text style={[type.bodyMd, { color: color.onSurfaceVariant, flex: 1 }]}>{`${t(FEE_IN_LINES_TEXT)}: ${feeLineLabel(feePerPax, feeLegs, t, locale, feeLegsText(cart.items, t))}`}</Text>
                <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{fmt(fee, 'TRY')}</Text>
              </View>
            ) : null}
          </View>
        ) : fee > 0 ? <Muted>{`${feeLineLabel(feePerPax, feeLegs, t, locale, feeLegsText(cart.items, t))}: ${fmt(fee, 'TRY')}`}</Muted> : null}
        {sum != null && currency === 'TRY' ? <ApproxForeign amount={sum} /> : null}
        <BudgetLine total={fareSum != null && currency === 'TRY' ? { amount: fareSum + fee, currency: 'TRY' } : null} />
        <View style={s.info}>
          <MaterialCommunityIcons name="information-outline" size={18} color={color.onSurfaceVariant} accessibilityElementsHidden importantForAccessibility="no" />
          <Text style={[type.bodyMd, { color: color.onSurfaceVariant, flex: 1 }]}>{t('Nihai fiyat sipariş oluşturulduğunda kesinleşir.')}</Text>
        </View>
        <CarLicenceOrderNote pickups={cart.items.filter(i => i.vertical === 'CAR').map(i => String((i.request as Record<string, unknown>).pickupAt ?? ''))} />
        <ErrorBanner message={error} />
        {licenceError ? <Button kind="secondary" title={t(UPLOAD_LICENCE_TEXT)} onPress={() => router.push(LICENCE_FROM_CART_PATH as Href)} /> : null}
        {licenceError && licenceWayOut('DRIVER_LICENCE_', cart.items).dropCar ? <Button kind="secondary" title={t(DROP_CAR_TEXT)} onPress={() => Alert.alert(t(DROP_CAR_TEXT), t(DROP_CAR_CONFIRM), [
          { text: t('Vazgeç'), style: 'cancel' },
          { text: t('Devam et'), onPress: () => { cart.items.filter((i) => i.vertical === 'CAR').forEach((i) => cart.remove(i.id)); setLicenceError(false); setError(null); } },
        ])} /> : null}
        {openOrdersError ? <Button kind="secondary" title={t(OPEN_ORDERS_LINK_TEXT)} onPress={() => router.navigate('/orders' as Href)} /> : null}
        {!identitiesOk ? <Muted>{identityReason(cart.items, t) ?? t(IDENTITY_NOTE)}</Muted> : null}
        {!online ? <Muted>{t('Sipariş oluşturmak için internet bağlantısı gerekir.')}</Muted> : null}
        {sum == null ? <Button title={actionLabel} onPress={buy} disabled={disabled} /> : null}
        {sum != null ? <View style={{ height: STICKY_ACTION_BAR_HEIGHT + insets.bottom }} /> : null}
      </Screen>
      {sum != null && currency ? <StickyActionBar totalLabel={fee > 0 ? t(SERVICE_FEE_TOTAL_LABEL) : t('Toplam tutar')} amount={sum} currency={currency} actionLabel={actionLabel} onAction={buy} disabled={disabled} /> : null}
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
