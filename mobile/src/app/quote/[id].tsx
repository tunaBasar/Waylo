import { useEffect, useState } from 'react';
import { useModalInert } from '@/components/useModalInert';
import { quotePartyLine } from '@/features/plan/planParty';
import { HotelPetRuleBlock, useHotelPetRule } from '@/features/pets/PetRule';
import { mentionsPet, petAtHotelLine, takePetAsk, withPetSentence } from '@/features/pets/petRules';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { Pressable } from '@/components/Tap';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, ApiError, type Quote } from '@/api';
import { hotelsApi } from '@/features/hotels/api';
import { useAsync } from '@/features/useAsync';
import { useCart } from '@/features/cart/CartContext';
import { usePlan, type PlanHotel } from '@/features/plan/PlanContext';
import { addedToast, addHotelOnce, HOTEL_CART_FULL_TEXT, stayFromQuote, swappedToast, updatedToast } from '@/features/plan/flow';
import { AsyncView, Button, ErrorBanner, Field, Muted } from '@/components/ui';
import { AppHeader } from '@/components/AppHeader';
import { CountdownBanner } from '@/components/CountdownBanner';
import { PlanSteps } from '@/components/PlanSteps';
import { Price } from '@/components/Price';
import { useToast } from '@/components/Toast';
import { HotelArrivalFacts } from '@/features/orders/HotelArrivalFacts';
import { QuoteFacts } from '@/features/hotels/QuoteFacts';
import { useDateChangeMismatch } from '@/features/orders/DateChangeFlow';
import { fmtDate, parseIsoDate } from '@/features/dates';
import { roomSplitText } from '@/features/hotels/roomsParty';
import { offerPolicyText , money } from '@/features/format';
import { checkoutErrorMessage } from '@/features/orders/api';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { SpecialRequestField } from '@/components/SpecialRequestField';
import { cleanDraft, draftProblem, roomSlots, specialTargets, type SpecialDraft } from '@/features/specialRequests/specialRequests';
import { sendSpecialRequests } from '@/features/specialRequests/api';
import { expandSplitRooms, splitNameProblem, SPLIT_ROOMS_HINT, SPLIT_ROOMS_LABEL } from '@/features/cart/room-split';
import { SPECIAL_SAVE_FAILED } from '@/features/specialRequests/specialRequests';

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
  useModalInert(sheet);
  const [promo, setPromo] = useState('');
  const [special, setSpecial] = useState<SpecialDraft>({ text: '' });
  // z7: "Kuralı otele sorun" on the hotel screen fills the request of this offer
  const askHotel = state.data?.hotelId;
  const petRule = useHotelPetRule(askHotel);
  useEffect(() => {
    if (askHotel && takePetAsk(askHotel)) setSpecial((s) => ({ ...s, text: withPetSentence(s.text ?? '', t) })); // eslint-disable-line react-hooks/set-state-in-effect
  }, [askHotel, t]);
  // D146: opt-in, 2 rooms and more: one booking per room, each cancellable alone
  const [splitRooms, setSplitRooms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = state.data;
  // y3-isitme-engelli-2: inside a date change the offer's days must be the chosen days
  const dateMismatch = useDateChangeMismatch('HOTEL', q?.checkIn, q?.checkOut);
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
      const slots = roomSlots(quote.roomGuests, quote.adults, 0);
      const withSpecial = <T extends object>(item: T) => ({ ...item, ...(splitRooms && quote.rooms >= 2 ? { splitRooms: true } : {}), special: { ...(cleanDraft(special) ?? { text: '' }), slots } });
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
    if (dateMismatch) { setError(dateMismatch); return; }
    const specialErr = draftProblem(special, t);
    if (specialErr) { setError(specialErr); return; }
    // #e15fcad9: the first name of room 2+ becomes that room's lead guest and needs a surname
    const nameErr = q && splitRooms && q.rooms >= 2 ? splitNameProblem(special, q.rooms, t) : null;
    if (nameErr) { setError(nameErr); return; }
    setBusy(true); setError(null);
    try {
      const code = promo.trim() ? promo.trim().toUpperCase() : undefined;
      // D146: ticked and the room prices add up: one package order with one HOTEL item per room, else as today
      const split = q && splitRooms && q.rooms >= 2
        ? await expandSplitRooms([{ vertical: 'HOTEL', request: { quoteId: id }, special, splitRooms: true }],
          () => Promise.resolve(q), (body) => hotelsApi.createQuote(body), (a, c) => money(a, c), t)
        : null;
      const many = !!split && split.lines.length > 1;
      const o = many
        ? await api.post<{ id: string; items?: { id: string; vertical: string }[] }>('/api/orders/package', {
          items: split!.lines.map((l) => ({ vertical: 'HOTEL', ...l.request })), ...(code ? { promoCode: code } : {}) })
        : await hotelsApi.orderFromQuote(id, code);
      if (!(await sendSpecialRequests(o.id, specialTargets(many ? split!.lines : [{ vertical: 'HOTEL', special }], o.items)))) toast.show(t(SPECIAL_SAVE_FAILED));
      for (const r of split?.reasons ?? []) toast.show(r);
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
              {qq.expired ? null : <Muted>{t('Süre dolunca fiyat ve yer yeniden sorulur, para çekilmez.')}</Muted>}
              <View style={s.card}>
                <Text style={[type.titleMd, { color: color.onSurface }]}>{t(qq.roomTypeName)}</Text>
                <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t(qq.ratePlanName)}</Text>
                <Text style={[type.monoMd, { color: color.onSurface }]}>{`${day(qq.checkIn)} - ${day(qq.checkOut)} · ${t('{count} gece', { count: qq.nights })}`}</Text>
                {qq.rooms >= 2 ? <Text style={[type.bodyMd, { color: color.onSurface }]}>{t('{count} oda', { count: qq.rooms })}</Text> : null}
                {roomSplitText(qq.roomGuests) ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{roomSplitText(qq.roomGuests)}</Text> : null}
                <HotelArrivalFacts hotelId={qq.hotelId ? String(qq.hotelId) : null} />
                <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{offerPolicyText(qq.cancellationPolicy, qq.freeCancellationDaysBefore, qq.checkIn, undefined, t)}</Text>
                <Price amount={qq.totalAmount} currency={qq.currency} />
                <QuoteFacts hotelId={qq.hotelId ? String(qq.hotelId) : null} total={qq.totalAmount} currency={qq.currency} checkIn={qq.checkIn} />
                {mentionsPet(special.text) && petAtHotelLine(petRule, qq.nights, t) ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]} testID="pet-at-hotel">{petAtHotelLine(petRule, qq.nights, t)}</Text> : null}
              </View>
              {qq.expired ? null : (
                <>
                <HotelPetRuleBlock hotelId={qq.hotelId} petsAllowed={mentionsPet(special.text)} totalText={money(qq.totalAmount, qq.currency)} onAsk={() => setSpecial((s) => ({ ...s, text: withPetSentence(s.text ?? '', t) }))} />
                <SpecialRequestField vertical="HOTEL" value={special} onChange={setSpecial} compact
                  roomSlots={roomSlots(qq.roomGuests, qq.adults, 0)} />
                </>
              )}
              {!qq.expired && qq.rooms >= 2 ? (
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: splitRooms }} accessibilityHint={t(SPLIT_ROOMS_HINT)}
                  onPress={() => setSplitRooms((v) => !v)} testID="quote-split-rooms" style={{ minHeight: MIN_TOUCH, justifyContent: 'center' }}>
                  <Text style={[type.bodyLg, { color: color.onSurface }]}>{`${splitRooms ? '\u2611' : '\u2610'} ${t(SPLIT_ROOMS_LABEL)}`}</Text>
                  <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t(SPLIT_ROOMS_HINT)}</Text>
                </Pressable>
              ) : null}
              {qq.expired ? (
                <>
                  <ErrorBanner message={t('Teklifin süresi doldu. Lütfen yeniden arayın.')} />
                  <Button title={t('Yeniden ara')} onPress={() => router.replace(`/hotel/${qq.hotelId}` as Href)} />
                </>
              ) : (
                <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{t('Yalnız oteli ayırabilir ya da ulaşım ekleyebilirsiniz. Ulaşım eklerseniz otel, sefer ve isterseniz araç tek sepette ödenir.')}</Text>
              )}
            </>
          )}
        </AsyncView>
      </ScrollView>
      {live && q ? (
        <View style={[s.bar, { paddingBottom: space.sm + insets.bottom }]}>
          <View style={s.barRow}>
            <View style={{ flex: 1 }}>
              <Price amount={q.totalAmount} currency={q.currency} />
              <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{quotePartyLine(q.adults, q.childrenAges, t)}</Text>
            </View>
          </View>
          {/* c) two equal ways: the hotel alone or with transport (persona walk 01.01.2027) */}
          <View style={s.barRow}>
            <View style={{ flex: 1 }}>
              <Button title={t('Yalnız oteli ayır')} onPress={() => { setError(null); setSheet(true); }} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title={going ? t('Hazırlanıyor...') : t('Ulaşım ekle')} disabled={going} onPress={() => { void chooseTransport(q); }} />
            </View>
          </View>
          <Text style={[type.labelSm, { color: color.onSurfaceVariant, textAlign: 'center' }]}>{t('Ulaşım eklerseniz otel sepetinize eklenir, hepsini tek sepette ödersiniz.')}</Text>
        </View>
      ) : null}
      <Modal visible={sheet} transparent animationType="slide" onRequestClose={() => setSheet(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.scrimWrap}>
          <Pressable style={s.scrim} accessibilityRole="button" accessibilityLabel={t('Kapat')} onPress={() => setSheet(false)} />
          <View style={[s.sheet, { paddingBottom: space.lg + insets.bottom }]} accessibilityViewIsModal>
            <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>{t('Yalnız otel rezervasyonu')}</Text>
            {q ? (
              <View style={s.barRow}>
                <Text style={[type.bodyMd, { color: color.onSurfaceVariant, flex: 1 }]}>{`${t(q.roomTypeName)} · ${t('{count} gece', { count: q.nights })}`}</Text>
                <Price amount={q.totalAmount} currency={q.currency} size="sm" />
              </View>
            ) : null}
            <Field label={t('Promosyon kodu (isteğe bağlı)')} value={promo} onChangeText={setPromo} autoCapitalize="characters" />
            <ErrorBanner message={error ?? dateMismatch} />
            <Button title={busy ? t('Oluşturuluyor...') : t('Ödemeye geç')} onPress={book} disabled={busy || !!dateMismatch} />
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
