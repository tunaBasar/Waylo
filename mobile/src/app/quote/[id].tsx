import { useState } from 'react';
import { quotePartyLine } from '@/features/plan/planParty';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { Pressable } from '@/components/Tap';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, type Quote } from '@/api';
import { hotelsApi } from '@/features/hotels/api';
import { useAsync } from '@/features/useAsync';
import { useCart } from '@/features/cart/CartContext';
import { usePlan, type PlanHotel } from '@/features/plan/PlanContext';
import { addedToast, addHotelOnce, HOTEL_CART_FULL_TEXT, stayFromQuote, swappedToast, updatedToast } from '@/features/plan/flow';
import { AsyncView, Button, ErrorBanner, Field } from '@/components/ui';
import { AppHeader } from '@/components/AppHeader';
import { CountdownBanner } from '@/components/CountdownBanner';
import { PlanSteps } from '@/components/PlanSteps';
import { Price } from '@/components/Price';
import { useToast } from '@/components/Toast';
import { fmtDate, parseIsoDate } from '@/features/dates';
import { roomSplitText } from '@/features/hotels/roomsParty';
import { offerPolicyText } from '@/features/format';
import { checkoutErrorMessage } from '@/features/orders/api';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { SpecialRequestField } from '@/components/SpecialRequestField';
import { cleanDraft, draftProblem, otherGuestSlots, specialTargets, type SpecialDraft } from '@/features/specialRequests/specialRequests';
import { sendSpecialRequests } from '@/features/specialRequests/api';

const day = (iso: string) => { const d = parseIsoDate(iso); return d ? fmtDate(d) : iso; };

/** Hotel offer (TRIP-FLOW-CONTRACT.md section 1): one primary "Ulaşımı seçin", direct booking behind a small link. */
export default function QuoteScreen() {
  const { t } = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const cart = useCart();
  const toast = useToast();
  const { plan, setStay } = usePlan();
  const state = useAsync(() => hotelsApi.getQuote(id), [id]);
  const [going, setGoing] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [promo, setPromo] = useState('');
  const [special, setSpecial] = useState<SpecialDraft>({ text: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = state.data;
  const live = !!q && !q.expired;

  async function chooseTransport(quote: Quote) {
    if (going) return;
    setGoing(true);
    try {
      let hotel: PlanHotel;
      if (plan?.hotel?.id === quote.hotelId) hotel = plan.hotel;
      else {
        try {
          const h = await hotelsApi.get(quote.hotelId);
          hotel = { id: h.id, name: h.name, city: h.city };
        } catch {
          toast.show(t('Otel bilgisi alınamadı. Lütfen tekrar deneyin.'));
          return;
        }
      }
      const slots = otherGuestSlots(quote.adults, (quote.roomGuests ?? []).reduce((n, r) => n + r.children, 0));
      const withSpecial = <T extends object>(item: T) => ({ ...item, special: { ...(cleanDraft(special) ?? { text: '' }), slots } });
      const r = addHotelOnce(cart.items, quote, hotel.name, item => cart.add(withSpecial(item)), (rid, item) => cart.replace(rid, withSpecial(item)));
      if (!r.ok) { toast.show(t(HOTEL_CART_FULL_TEXT), { actionLabel: t('Sepete git'), onAction: () => router.push('/cart') }); return; }
      setStay(stayFromQuote(quote, hotel));
      if (r.added) toast.show(addedToast(hotel.name, t));
      else if (r.removedHotel) toast.show(swappedToast(hotel.name, r.removedHotel, t));
      else if (r.replaced) toast.show(updatedToast(hotel.name, t));
      router.push('/plan/transport' as Href);
    } finally { setGoing(false); }
  }

  async function book() {
    const specialErr = draftProblem(special, t);
    if (specialErr) { setError(specialErr); return; }
    setBusy(true); setError(null);
    try {
      const o = await hotelsApi.orderFromQuote(id, promo.trim() ? promo.trim().toUpperCase() : undefined);
      await sendSpecialRequests(o.id, specialTargets([{ vertical: 'HOTEL', special }], o.items));
      setSheet(false);
      if (router.canDismiss()) router.dismissAll();
      router.navigate(`/orders/${o.id}?yeni=1` as Href);
    } catch (e) {
      setError(e instanceof ApiError ? t(checkoutErrorMessage(e)) : t('Rezervasyon oluşturulamadı'));
    } finally { setBusy(false); }
  }

  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader
        title={q?.roomTypeName ?? t('Teklif')}
        subtitle={q ? `${day(q.checkIn)} - ${day(q.checkOut)} · ${t('{count} gece', { count: q.nights })}` : undefined}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/hotels'))}
      />
      <ScrollView style={s.root} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <PlanSteps current="HOTEL" />
        <AsyncView<Quote> state={state} emptyText={t('Teklif bulunamadı.')}>
          {(qq) => (
            <>
              {qq.expired ? null : <CountdownBanner until={qq.expiresAt} label={t('Fiyat kilitlendi')} />}
              <View style={s.card}>
                <Text style={[type.titleMd, { color: color.onSurface }]}>{qq.roomTypeName}</Text>
                <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{qq.ratePlanName}</Text>
                <Text style={[type.monoMd, { color: color.onSurface }]}>{`${day(qq.checkIn)} - ${day(qq.checkOut)} · ${t('{count} gece', { count: qq.nights })}`}</Text>
                {qq.rooms >= 2 ? <Text style={[type.bodyMd, { color: color.onSurface }]}>{t('{count} oda', { count: qq.rooms })}</Text> : null}
                {roomSplitText(qq.roomGuests) ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{roomSplitText(qq.roomGuests)}</Text> : null}
                <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{offerPolicyText(qq.cancellationPolicy, qq.freeCancellationDaysBefore, qq.checkIn, undefined, t)}</Text>
                <Price amount={qq.totalAmount} currency={qq.currency} />
              </View>
              {qq.expired ? null : (
                <SpecialRequestField vertical="HOTEL" value={special} onChange={setSpecial} compact
                  otherGuests={otherGuestSlots(qq.adults, (qq.roomGuests ?? []).reduce((n, r) => n + r.children, 0))} />
              )}
              {qq.expired ? (
                <>
                  <ErrorBanner message={t('Teklifin süresi doldu. Lütfen yeniden arayın.')} />
                  <Button title={t('Yeniden ara')} onPress={() => router.replace(`/hotel/${qq.hotelId}` as Href)} />
                </>
              ) : (
                <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t('Sonraki adımda ulaşımınızı, ardından isterseniz kiralık aracınızı seçersiniz. Hepsini tek sepette ödersiniz.')}</Text>
              )}
            </>
          )}
        </AsyncView>
      </ScrollView>
      {live && q ? (
        <View style={[s.bar, { paddingBottom: space.sm + insets.bottom }]}>
          <View style={s.barRow}>
            <View style={{ flex: 1 }}>
              <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{t('Otel sepetinize eklenir')}</Text>
              <Price amount={q.totalAmount} currency={q.currency} />
              <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{quotePartyLine(q.adults, q.childrenAges, t)}</Text>
            </View>
            <View style={{ flex: 1.3 }}>
              <Button title={going ? t('Hazırlanıyor...') : t('Ulaşımı seçin')} disabled={going} onPress={() => { void chooseTransport(q); }} />
            </View>
          </View>
          <Pressable accessibilityRole="link" onPress={() => { setError(null); setSheet(true); }} style={({ pressed }) => [s.link, pressed && { opacity: 0.6 }]} hitSlop={8}>
            <Text style={[type.labelSm, { color: color.onSurfaceVariant, textAlign: 'center' }]}>
              {`${t('Yalnız oteli mi istiyorsunuz?')} `}
              <Text style={{ color: color.primary, textDecorationLine: 'underline' }}>{t('Doğrudan rezervasyon yapın')}</Text>
            </Text>
          </Pressable>
        </View>
      ) : null}
      <Modal visible={sheet} transparent animationType="slide" onRequestClose={() => setSheet(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.scrimWrap}>
          <Pressable style={s.scrim} accessibilityRole="button" accessibilityLabel={t('Kapat')} onPress={() => setSheet(false)} />
          <View style={[s.sheet, { paddingBottom: space.lg + insets.bottom }]} accessibilityViewIsModal>
            <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>{t('Yalnız otel rezervasyonu')}</Text>
            {q ? (
              <View style={s.barRow}>
                <Text style={[type.bodyMd, { color: color.onSurfaceVariant, flex: 1 }]}>{`${q.roomTypeName} · ${t('{count} gece', { count: q.nights })}`}</Text>
                <Price amount={q.totalAmount} currency={q.currency} size="sm" />
              </View>
            ) : null}
            <Field label={t('Promosyon kodu (isteğe bağlı)')} value={promo} onChangeText={setPromo} autoCapitalize="characters" />
            <ErrorBanner message={error} />
            <Button title={busy ? t('Oluşturuluyor...') : t('Ödemeye geç')} onPress={book} disabled={busy} />
            <Button kind="secondary" title={t('Vazgeç')} onPress={() => setSheet(false)} />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const makeStyles = ({ color, radius, card, name }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.xl, gap: space.md },
  card: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  bar: {
    paddingHorizontal: space.xl, paddingTop: space.sm, gap: space.xs,
    backgroundColor: name === 'light' ? color.surfaceLowest : color.surfaceContainer,
    borderTopWidth: name === 'light' ? 1 : 0, borderTopColor: color.outlineVariant,
  },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  link: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  scrimWrap: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { backgroundColor: color.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.xl, gap: space.md },
});
