import { ORDER_SUMMARY_TEXTS } from '@/features/legal/orderSummary';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { GuestDocumentButton } from '@/features/orders/GuestDocumentButton';
import { CAR_DEPOSIT_HELP_LINK } from '@/features/cars/depositHelp';
import { itemPeople, orderPeople, perPersonText } from '@/features/perPerson';
import { tourSaleLines } from '@/features/tours/tourTrust';
import { announce, focusScreenTitle } from '@/a11y/focus';
import { HotelPetRuleBlock } from '@/features/pets/PetRule';
import { BackHandler, Linking, StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { orderSummary } from '@/features/orders/summary';
import { Pressable } from '@/components/Tap';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import { formatShortCode } from '@/features/orders/shortCode';
import { LocalTimeNote, ownHourSuffix } from '@/components/LocalTimeNote';
import { AddToCalendar } from '@/features/orders/AddToCalendar';
import { HotelDeskBlock } from '@/features/orders/HotelArrivalFacts';
import { busSeatCount, partyQrNote } from '@/features/orders/partyQr';
import { ApiError, lostAnswer, RELOADED_AFTER_DROP_TEXT, type CancellationPreview, type Order, type OrderItem, type Voucher } from '@/api';
import { checkoutErrorMessage, ordersApi, paySandbox } from '@/features/orders/api';
import { OrderPayMode } from '@/features/orders/HostedPay';
import { OrderSummary } from '@/features/legal/OrderSummary';
import { LegalAcceptBox, OrderItemSellerBox } from '@/features/legal/LegalAcceptBox';
import { announceLegalMissing, legalGate } from '@/features/legal/payGate';
import { legalAcceptTexts } from '@/features/legal/legalTexts';
import { OrderInvoiceBlock, useInvoicePayTitle } from '@/features/orders/OrderInvoiceBlock';
import { CostCodeField, RepeatTrip, SendToAccounting } from '@/features/orders/CompanyOrderTools';
import { InvoiceIssuerLine } from '@/features/orders/InvoiceIssuerLine';
import { ensureInvoiceSaved } from '@/features/orders/invoiceGate';
import { BookingDocumentButton } from '@/features/orders/BookingDocumentButton';
import { CarReturnPanel } from '@/features/orders/CarReturnPanel';
import { DateChangePanel, dateChangeApi } from '@/features/orders/DateChangePanel';
import { DateChangeBar, DateChangeSteps } from '@/features/orders/DateChangeFlow';
import { REBOOK_VERTICALS } from '@/features/orders/rebook';
import { OrderPackageTag } from '@/features/orders/OrderPackageTag';
import { useAsync } from '@/features/useAsync';
import { useOnline } from '@/features/network/NetworkContext';
import { splitApi } from '@/features/split/api';
import { hostedApi } from '@/features/orders/hosted';
import { SplitPanel, StartSplit } from '@/features/split/SplitPanel';
import { expiredSplitReason, payTimeLeft } from '@/features/split/rules';
import { orderLinkOpened } from '@/features/deeplinks';
import { orderBalance, orderBalanceText } from '@/features/orders/balance';
import { AsyncView, Button, Card, ErrorBanner, Muted, Screen, TestBanner } from '@/components/ui';
import { AppHeader } from '@/components/AppHeader';
import { CountdownBanner } from '@/components/CountdownBanner';
import { Price } from '@/components/Price';
import { StatusPill, type Tone } from '@/components/StatusPill';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { canOfferCancel } from '@/features/orders/actions';
import { checkinApi, checkinWindow, CHECKED_IN_NO_CANCEL_TEXT, hasCheckedInFlight, type OrderCheckin } from '@/features/checkin/api';
import { orderFlightText, orderTravelText } from '@/features/travelTime';
import { stopsText } from '@/features/flights/duffel';
import { busETicketHref } from '@/features/bus/eticket';
import { BusPlateLine } from '@/features/bus/BusPlateLine';
import { airlineFromFlightNumber, carrierAgentLines, FEE_ITEM_NOTE, SERVICE_FEE_NOT_REFUNDED } from '@/features/flights/serviceFee';
import { joinSentences } from '@/features/cart/display';
import { OrderLoyaltyLines } from '@/features/loyalty/LoyaltySection';
import { flightsApi } from '@/features/flights/api';
import { flightErrorText } from '@/features/flights/passengers';
import { orderPassengerLines } from '@/features/flights/extras';
import { useToast } from '@/components/Toast';
import {
  ITEM_CANCEL_BACK, ITEM_CANCEL_CONFIRM, cancelledItemPrefix, canCancelSingleItem, itemCancelLabel, roomCancelTexts, splitRoomOf, itemCancelToast, itemRefundLine,
  payerRefundLine, type PayerRefund,
} from '@/features/orders/itemCancel';
import {
  AIRLINE_RULES_NOTICE_PLAIN, CHECKIN_AIRLINE_TEXT, KVKK_LINK_TEXT, PRIVACY_ROUTE, TICKETING_PENDING_TEXT, isTicketingPending, ticketingFailedText, TEST_MODE_BADGE, refundQuoteText, type CancelQuote,
} from '@/features/flights/duffel';
import { voucherWindow } from '@/features/orders/voucherWindow';
import { loadOrderOrTicket, loadVouchersOrTicket } from '@/features/orders/ticketStore';
import { usePayWatch } from '@/features/orders/usePayWatch';
import { SavedTicketNote } from '@/features/orders/SavedTicketNote';
import { dayMonthYearText } from '@/features/shortDate';
import { departureMinimumLines } from '@/features/tours/tourMinimum';
import { cancelBlockedText, cancelPreviewText, displayItemText, fmtLocal, itemOutcomeText, money, orderStatusInfo, orderItemPolicyText, refundSentText, taxLinesText, verticalText, voucherStatusText } from '@/features/format';
import { CarLicenceWaitNote, CarQrGate } from '@/features/licence/CarLicenceNotes';
import { tourOrderLines } from '@/features/tours/tours';
import { eTicketText } from '@/features/orders/ticketNumbers';
import { useT } from '@/i18n/LanguageContext';
import { ApproxForeign, LiraPaymentNote } from '@/i18n/ForeignPrice';
import { OrderSpecialRequests } from '@/features/specialRequests/OrderSpecialRequests';
import { TermHelp } from '@/components/TermHelp';
import { CompanyCancelHelp } from '@/features/orders/CompanyCancelHelp';

const VOUCHER_TONE: Record<string, Tone> = { ACTIVE: 'success', REDEEMED: 'neutral', VOID: 'error', NO_SHOW: 'warning' };
const ORDER_TONE: Record<string, Tone> = { PENDING: 'warning', CONFIRMED: 'success', CANCELLED: 'neutral', EXPIRED: 'error' };

function ActionButton({ title, kind, disabled, onPress }: { title: string; kind: 'secondary' | 'outlineError' | 'tonalError'; disabled?: boolean; onPress: () => void }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const dark = useTheme().name === 'dark';
  const look = kind === 'secondary' ? { bg: color.secondary, fg: color.onSecondary, bw: 0 }
    : dark ? { bg: color.errorContainer, fg: color.onErrorContainer, bw: 0 } : { bg: 'transparent', fg: color.error, bw: 1 };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={[s.action, { backgroundColor: look.bg, borderWidth: look.bw, borderColor: color.error, opacity: disabled ? 0.5 : 1 }]}>
      <Text style={[type.labelLg, { color: look.fg }]}>{title}</Text>
    </Pressable>
  );
}

/** Time left to pay ("Ödeme için 12 dk"); once the time is up the split button is replaced by the reason. */
function SplitGate({ order, children }: { order: Order; children: ReactNode }) {
  const { t } = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);
  const left = payTimeLeft(order.status, order.holdExpiresAt, now, t);
  const reason = expiredSplitReason(order.status, order.holdExpiresAt, now);
  if (reason) return <Muted>{t(reason)}</Muted>;
  return <>{left ? <Muted>{left}</Muted> : null}{children}</>;
}

const isDuffelItem = (i: OrderItem) => i.vertical === 'FLIGHT' && i.flight?.supplier === 'DUFFEL';

/** HOTEL, CAR or BUS item of a multi-item order: quote (refund line), then "İptali onayla" (ITEM-CANCEL-CONTRACT 2.1). */
function ItemCancel({ order, item, onChanged, autoStart, onBack }: { order: Order; item: OrderItem; onChanged: () => void; autoStart?: boolean; onBack?: () => void }) {
  const { color, type } = useTheme();
  const { t, locale } = useT();
  const toast = useToast();
  const [refund, setRefund] = useState<number | null>(null);
  const [payers, setPayers] = useState<PayerRefund[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const room = splitRoomOf(order.items, item);
  const roomTexts = room ? roomCancelTexts(room, t) : null;
  const fail = (e: unknown, fallback: string) => (e instanceof ApiError ? t(flightErrorText(e.code) ?? (e.message || fallback)) : t(fallback));
  async function loadQuote() {
    setBusy(true); setMsg(null);
    try { const q = await ordersApi.itemCancelQuote(order.id, item.id); setPayers(q.payerRefunds ?? null); setRefund(q.refundTry ?? 0); }
    catch (e) { setRefund(null); setMsg(fail(e, 'İade tutarı alınamadı.')); }
    finally { setBusy(false); }
  }
  // y5: opened from the "İptal et" choice: the refund sentence comes at once
  useEffect(() => { if (autoStart) void Promise.resolve().then(loadQuote); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function confirm() {
    setBusy(true); setMsg(null);
    try { await ordersApi.itemCancel(order.id, item.id); setRefund(null); toast.show(roomTexts?.toast ?? t(itemCancelToast(item.vertical))); onChanged(); }
    catch (e) {
      if (lostAnswer(e)) { setRefund(null); onChanged(); setMsg(t(RELOADED_AFTER_DROP_TEXT)); return; }
      setMsg(fail(e, 'İptal edilemedi.'));
    }
    finally { setBusy(false); }
  }
  return (
    <>
      {refund === null ? <ActionButton kind="tonalError" title={busy ? t('İade tutarı hesaplanıyor...') : roomTexts?.label ?? t(itemCancelLabel(item.vertical))} disabled={busy} onPress={() => { void loadQuote(); }} /> : null}
      {refund !== null ? (
        <Card>
          <Text style={{ ...type.titleMd, color: color.onSurface }}>{payerRefundLine(refund, payers, order.customerId, (v) => money(v, order.currency, locale), t) ?? itemRefundLine(refund, money(refund, order.currency, locale), t)}</Text>
          <Button kind="danger" title={busy ? t('İşleniyor...') : roomTexts?.confirm ?? t(ITEM_CANCEL_CONFIRM)} disabled={busy} onPress={() => { void confirm(); }} />
          <Button kind="secondary" title={t(ITEM_CANCEL_BACK)} disabled={busy} onPress={() => { setRefund(null); setMsg(null); onBack?.(); }} />
        </Card>
      ) : null}
      <ErrorBanner message={msg} />
    </>
  );
}

/** Ticketed DUFFEL item: e-tickets, segments, airline notices and the two step cancel (quote, then confirm that quote). No QR, no Waylo check-in. */
function DuffelItem({ order, item, canCancel, onChanged }: { order: Order; item: OrderItem; canCancel: boolean; onChanged: () => void }) {
  const router = useRouter();
  const { color, type } = useTheme();
  const { t, locale } = useT();
  const f = item.flight;
  const [quote, setQuote] = useState<CancelQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!quote) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [quote]);
  if (!f) return null;
  const ticketLine = eTicketText(f, item.testMode, t);
  const left = quote ? Math.max(0, Math.floor((new Date(quote.expiresAt).getTime() - now) / 1000)) : 0;
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  const fail = (e: unknown, fallback: string) => (e instanceof ApiError ? t(flightErrorText(e.code) ?? (e.message || fallback)) : t(fallback));
  async function loadQuote(note?: string) {
    setBusy(true); setMsg(note ?? null);
    try { setQuote(await flightsApi.cancelQuote(order.id, item.id)); setNow(Date.now()); }
    catch (e) { setQuote(null); setMsg(fail(e, 'İade tutarı alınamadı.')); }
    finally { setBusy(false); }
  }
  async function confirm() {
    if (!quote) return;
    setBusy(true); setMsg(null);
    try { await flightsApi.confirmCancel(order.id, item.id, quote.quoteId); setQuote(null); onChanged(); }
    catch (e) {
      if (e instanceof ApiError && e.code === 'REFUND_QUOTE_EXPIRED') { setBusy(false); await loadQuote(fail(e, '')); return; }
      if (lostAnswer(e)) { setQuote(null); onChanged(); setMsg(t(RELOADED_AFTER_DROP_TEXT)); return; }
      setMsg(fail(e, 'Bilet iptal edilemedi.'));
    }
    finally { setBusy(false); }
  }
  return (
    <>
      {ticketLine ? <Muted>{ticketLine}</Muted> : null}
      {orderPassengerLines(f.passengers, t).map((l) => <Muted key={l}>{l}</Muted>)}
      {(f.segments ?? []).map((g) => (
        <Muted key={`${g.flightNumber}-${g.departureTime}`}>{`${g.carrierName ? `${g.carrierName} ` : ''}${g.flightNumber}: ${g.departureAirport} ${fmtLocal(g.departureTime)} - ${g.arrivalAirport} ${fmtLocal(g.arrivalTime)}`}</Muted>
      ))}
      {order.status === 'CONFIRMED' ? <Muted>{t(CHECKIN_AIRLINE_TEXT)}</Muted> : null}
      <Muted>{t(AIRLINE_RULES_NOTICE_PLAIN)}</Muted>
      {f.conditionsOfCarriageUrl ? <ActionButton kind="secondary" title={t('Taşıma Koşulları')} onPress={() => { void Linking.openURL(f.conditionsOfCarriageUrl as string); }} /> : null}
      <ActionButton kind="secondary" title={t(KVKK_LINK_TEXT)} onPress={() => router.push(PRIVACY_ROUTE as Href)} />
      {canCancel && !quote ? <ActionButton kind="tonalError" title={busy ? t('İade tutarı hesaplanıyor...') : t('Bileti iptal et')} disabled={busy} onPress={() => { void loadQuote(); }} /> : null}
      {quote ? (
        <Card>
          <Text style={{ ...type.titleMd, color: color.onSurface }}>{refundQuoteText(quote, t, locale)}</Text>
          <Muted>{left === 0 ? t('İade teklifinin süresi doldu.') : t('Teklif {left} daha geçerli.', { left: clock })}</Muted>
          {left === 0
            ? <Button title={t('Tutarı yeniden hesapla')} disabled={busy} onPress={() => { void loadQuote(); }} />
            : <Button kind="danger" title={busy ? t('İşleniyor...') : t('İptali onayla')} disabled={busy} onPress={() => { void confirm(); }} />}
          <Button kind="secondary" title={t('Vazgeç')} disabled={busy} onPress={() => { setQuote(null); setMsg(null); }} />
        </Card>
      ) : null}
      <ErrorBanner message={msg} />
    </>
  );
}

function FlightCheckin({ item, checkin, onDone }: { item: OrderItem; checkin: OrderCheckin | undefined; onDone: () => void }) {
  const { color, type } = useTheme();
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  if (!item.flight) return null;
  if (checkin) return <Text style={[type.labelLg, { color: color.success }]}>{checkin.seatNumber ?? item.flight.seatNumber ? t('Check-in yapıldı, koltuk {seat}', { seat: String(checkin.seatNumber ?? item.flight.seatNumber) }) : t('Check-in yapıldı')}</Text>;
  const win = checkinWindow(item.flight.departureAt ?? '', now, item.flight.supplier, !!item.cancelOutcome, false, t);
  async function run() {
    setBusy(true); setMsg(null);
    try { await checkinApi.checkIn(item.id); onDone(); }
    catch (e) { setMsg(e instanceof ApiError ? t(e.message) : t('Check-in yapılamadı')); }
    finally { setBusy(false); }
  }
  return (
    <>
      <ActionButton kind="secondary" title={busy ? t('İşleniyor...') : 'Online check-in'} disabled={!win.open || busy} onPress={run} />
      {!win.open && win.reason ? <Muted>{win.reason}</Muted> : null}
      <ErrorBanner message={msg} />
    </>
  );
}

function Vouchers({ orderId, items, checkedInItemIds, freeCancel }: { orderId: string; items: OrderItem[]; checkedInItemIds: Set<string>; freeCancel: Record<string, string> }) {
  const { color, type } = useTheme();
  const { t, locale } = useT();
  const s = useStyles(makeStyles);
  const state = useAsync(() => loadVouchersOrTicket(orderId), [orderId]);
  return (
    <AsyncView<Voucher[]> state={state} isEmpty={(d) => d.length === 0} emptyText={t('Kupon henüz oluşmadı.')}>
      {(list) => list.map((v) => {
        const item = items.find((i) => i.id === v.orderItemId);
        const text = displayItemText(v.description, t);
        const w = voucherWindow(v, item, voucherStatusText(v.status, t), Date.now(), t, { fmt: (x) => fmtLocal(x), fmtLocal: (x) => fmtLocal(x), fmtDay: (d) => dayMonthYearText(d, locale) });
        return (
          <Card key={v.voucherId}>
            <View style={s.top}>
              <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 200, minWidth: 0, gap: space.xs }}>
                <Text style={[type.titleMd, { color: color.onSurface }]}>{item ? `${verticalText(item.vertical, t)} · ${text}` : text}</Text>
                {w.start ? <Text style={[type.bodyMd, { color: color.onSurface }]}>{w.start}</Text> : null}
                {v.status === 'ACTIVE' ? <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{w.note}</Text> : null}
              </View>
              <StatusPill tone={VOUCHER_TONE[v.status] ?? 'neutral'} text={w.status} />
            </View>
            {v.payload || (v.orderItemId && freeCancel[v.orderItemId]) ? (
              <View style={s.inset}>
                {v.payload ? <CarQrGate rentalId={item?.vertical === 'CAR' ? item.fulfillmentRef : null}><View style={s.qrBox} accessible accessibilityRole="image" accessibilityLabel={t('{text} için QR kod. Girişte görevliye bu ekranı gösterin.', { text })}><QRCode value={v.payload} size={180} color="black" backgroundColor="white" /></View>
                  {formatShortCode(v.shortCode) ? (
                    <View accessible testID="short-code">
                      <Text style={[type.titleMd, { color: color.onSurface }]} selectable>{t('Kısa kod: {code}', { code: formatShortCode(v.shortCode) ?? '' })}</Text>
                      <Muted>{t('QR okunmazsa görevliye bu kodu söyleyin.')}</Muted>
                    </View>
                  ) : null}
                </CarQrGate> : null}
                {v.payload && item?.vertical === 'HOTEL' ? <HotelDeskBlock hotelId={item.hotelId} hasShortCode={!!formatShortCode(v.shortCode)} /> : null}
                {v.payload && partyQrNote(busSeatCount(v.description), t) ? <Text style={[type.labelLg, { color: color.onSurface }]}>{partyQrNote(busSeatCount(v.description), t)}</Text> : null}
                {v.orderItemId && freeCancel[v.orderItemId] ? <Muted>{freeCancel[v.orderItemId]}</Muted> : null}
              </View>
            ) : null}
            {v.orderItemId && checkedInItemIds.has(v.orderItemId) ? <Text style={[type.labelLg, { color: color.success }]}>{t('Biniş kartı (QR)')}</Text> : null}
          </Card>
        );
      })}
    </AsyncView>
  );
}

export default function OrderDetail() {
  const { color, type } = useTheme();
  const { t, locale } = useT();
  const s = useStyles(makeStyles);
  const online = useOnline();
  const router = useRouter();
  const { id, yeni } = useLocalSearchParams<{ id: string; yeni?: string }>();
  const fresh = yeni === '1';
  // Back always leads to the orders list, never into a finished plan flow (APP-HOME-CONTRACT 3).
  const goBack = () => router.replace('/orders' as Href);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { router.replace('/orders' as Href); return true; });
    return () => sub.remove();
  }, [router]);
  const state = useAsync(() => loadOrderOrTicket(id).catch((e: unknown) => {
    // 403 (another customer's order) and 404: a Turkish message instead of the raw server text.
    if (e instanceof ApiError && (e.status === 403 || e.status === 404)) throw new Error(t('Bu sipariş hesabınızda bulunamadı.'));
    throw e;
  }), [id]);
  // y10: a slow or lost payment answer keeps the pay buttons locked until the order was read again
  const watch = usePayWatch(state.reload, online);
  const lostWith = useRef<unknown>(null);
  const { waitingForLine, settled } = watch;
  useEffect(() => { if (waitingForLine && state.data !== lostWith.current) settled(); }, [state.data, waitingForLine, settled]);
  // Cleared only once the order is shown: right after login the router guard can unmount this screen once.
  const loaded = state.data != null;
  useEffect(() => { if (id && loaded) orderLinkOpened(id); }, [id, loaded]);
  const checkins = useAsync(() => checkinApi.mine(), [id]);
  const changes = useAsync(() => dateChangeApi.open(), [id]);
  const myOrders = useAsync(() => ordersApi.list(), [id]);
  const vouchers = useAsync(() => loadVouchersOrTicket(id), [id]);
  const isSplit = state.data?.split === true;
  const split = useAsync(() => splitApi.get(id), [id], isSplit);
  // 12.15: a split order has no single payment; its shares run on the provider of checkout-mode
  const splitMode = useAsync(() => hostedApi.mode(), [id], isSplit);
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false); // DECISIONS-3112 6.3, stored by LegalAcceptBox
  const [legalMsg, setLegalMsg] = useState<string | null>(null);
  const legalOk = () => legalGate(accepted, () => { const m = t(legalAcceptTexts((state.data?.items ?? []).map((i) => i.vertical)).required); setLegalMsg(m); announceLegalMissing(m); });
  const payTitle = useInvoicePayTitle(id, t('Öde (TEST ÖDEME)'), ` ${t('(TEST ÖDEME)')}`); // DECISIONS-3112 7.1
  const [msg, setMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<CancellationPreview | null>(null);
  const [choosing, setChoosing] = useState(false); // y5: the cancel choice is open
  const [pick, setPick] = useState<string | null>(null);

  async function pay(token: 'TEST_OK' | 'TEST_DECLINE') {
    if (!legalOk()) return;
    if (!(await ensureInvoiceSaved(id))) return; // DECISIONS-3112 7.1: unsaved Kurumsal data is saved first
    setBusy(true); setMsg(null);
    watch.start();
    try {
      const o = await paySandbox(id, token);
      watch.settled();
      // Only the backend's order status decides success.
      if (o.status !== 'CONFIRMED') {
        const m = token === 'TEST_DECLINE' ? t('Test ödemesi reddedildi.') : t('Ödeme onaylanmadı (durum: {status}).', { status: orderStatusInfo(o.status, t).label });
        setMsg(m);
        announce(m);
      } else {
        // i5: the pay button disappears with the payment; say it and put the focus on the screen title (web build)
        announce(t('Ödeme tamamlandı. Siparişiniz onaylandı.'));
        setTimeout(() => focusScreenTitle(), 400);
      }
      state.reload();
    } catch (e) {
      // the payment may have gone through: reload the order first (a paid order then shows as confirmed)
      if (lostAnswer(e)) { lostWith.current = state.data; watch.lost(); state.reload(); setMsg(t(RELOADED_AFTER_DROP_TEXT)); return; }
      watch.settled();
      setMsg(e instanceof ApiError ? checkoutErrorMessage(e, 'offer', t) : t('Ödeme başarısız'));
    }
    finally { setBusy(false); }
  }
  async function loadPreview() {
    setBusy(true); setMsg(null);
    try { setPreview(await ordersApi.cancelPreview(id)); }
    catch (e) { setMsg(e instanceof ApiError ? t(e.message) : t('İptal bilgisi alınamadı')); }
    finally { setBusy(false); }
  }
  async function confirmCancel() {
    setBusy(true); setMsg(null);
    try { await ordersApi.cancel(id); setPreview(null); state.reload(); }
    catch (e) {
      if (lostAnswer(e)) { setPreview(null); state.reload(); setMsg(t(RELOADED_AFTER_DROP_TEXT)); return; }
      setMsg(e instanceof ApiError ? t(e.message) : t('İptal edilemedi'));
    }
    finally { setBusy(false); }
  }

  return (
    <View style={s.root}>
    <Stack.Screen options={{ headerShown: false }} />
    <AppHeader title={t('Sipariş #{id}', { id: (id ?? '').slice(0, 8) })} subtitle={state.data ? money(state.data.totalAmount, state.data.currency, locale) : undefined}
      onBack={goBack}
      right={state.data ? <StatusPill tone={ORDER_TONE[state.data.status] ?? 'neutral'} text={orderStatusInfo(state.data.status, t).label} /> : undefined} />
    <Screen>
      <AsyncView<Order> state={state} emptyText={t('Sipariş bulunamadı.')}>
        {(o) => (
          <>
            <SavedTicketNote order={o} />
            {fresh ? <DateChangeSteps created={o} changes={changes.data ?? []} money={(v, c) => money(v, c, locale)} onChanged={() => { state.reload(); changes.reload(); }} /> : <DateChangeBar />}
            {fresh && o.status === 'CONFIRMED' ? (
              <Card>
                <View style={{ alignItems: 'center', gap: space.sm }}>
                  <MaterialCommunityIcons name="check-circle" size={48} color={color.success} accessibilityElementsHidden importantForAccessibility="no" />
                  <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>{t('Siparişiniz onaylandı')}</Text>
                  <Muted>{[orderSummary(o, t).title, orderSummary(o, t).count].filter(Boolean).join(' · ') || t('Sipariş #{id}', { id: o.id.slice(0, 8) })}</Muted>
                </View>
                <Button title={t('Ana sayfaya dön')} onPress={() => router.navigate('/plan' as Href)} />
                <Button kind="secondary" title={t('Seyahatlerim')} onPress={() => router.replace('/orders' as Href)} />
              </Card>
            ) : null}
            {o.status === 'PENDING' && o.holdExpiresAt ? <><CountdownBanner until={o.holdExpiresAt} label={t('Ödeme için kalan süre')} />{ownHourSuffix(o.holdExpiresAt, t, locale) ? <Muted>{`${t('Son ödeme')}: ${fmtLocal(o.holdExpiresAt, locale)}${ownHourSuffix(o.holdExpiresAt, t, locale)}`}</Muted> : null}</> : null}
            <LocalTimeNote />
            <Card>
              {orderStatusInfo(o.status, t).note ? <Muted>{orderStatusInfo(o.status, t).note}</Muted> : null}
              <Price amount={o.totalAmount} currency={o.currency} />
              {o.currency === 'TRY' ? <ApproxForeign amount={o.totalAmount} /> : null}
              {perPersonText(o.totalAmount, orderPeople(o.items ?? []), o.currency, t, locale) ? <Muted>{perPersonText(o.totalAmount, orderPeople(o.items ?? []), o.currency, t, locale)}</Muted> : null}
              {orderBalance(o) ? <Muted>{orderBalanceText(orderBalance(o)!, (v) => money(v, o.currency, locale), t)}</Muted> : null}
              {o.currency === 'TRY' && o.status !== 'PENDING' ? <OrderLoyaltyLines orderId={o.id} order={o} /> : null}
              {(o.items ?? []).map((i) => (
                <View key={i.id} style={{ gap: 4 }}>
                  {(() => { const room = splitRoomOf(o.items, i); return room ? <Muted>{room.guest ? t('{n}. oda, {guest}', { n: room.number, guest: room.guest }) : t('{n}. oda', { n: room.number })}</Muted> : null; })()}
                  <Muted>{o.status === 'CANCELLED' || i.cancelOutcome ? displayItemText(i.description, t) : `${displayItemText(i.description, t)} · ${orderItemPolicyText(i, new Date(), t)}${i.freeCancellationUntil && new Date(i.freeCancellationUntil).getTime() > Date.now() ? ownHourSuffix(i.freeCancellationUntil, t, locale) : ''}`}</Muted>
                  {/* i1-3: from 2 travellers the item's price per person next to its total */}
                  {perPersonText(i.subtotal, itemPeople(i), i.currency, t, locale) ? <Muted>{`${money(i.subtotal, i.currency, locale)} · ${perPersonText(i.subtotal, itemPeople(i), i.currency, t, locale)}`}</Muted> : null}
                  {taxLinesText(i.taxLines, i.currency) ? <Muted>{`${t('Vergiler dahil')}: ${i.cancelOutcome && (i.refundAmount ?? 0) > 0 ? t('iade edildi') : taxLinesText(i.taxLines, i.currency, t, locale)}`}</Muted> : null}
                  {i.taxLines?.some((x) => x.type === 'KONAKLAMA_VERGISI') ? <TermHelp term="Konaklama vergisi" /> : null}
                  <OrderItemSellerBox item={i} />
                  {i.taxNote ? <Muted>{i.taxNote}</Muted> : null}
                  {i.cancelOutcome ? <Muted>{`${cancelledItemPrefix(o.status, i.cancelOutcome, t)}${itemOutcomeText(i.cancelOutcome, money(i.refundAmount ?? 0, i.currency, locale), i.openTicketCode, t)}`}</Muted> : null}
                  {i.cancelOutcome === 'REFUND' && (i.refundAmount ?? 0) > 0 ? (
                    <>
                      <Muted>{refundSentText(i.cancelledAt, t)}</Muted>
                      <ActionButton kind="secondary" title={t('Bize yazın')} onPress={() => router.push(`/support/new?orderId=${o.id}` as Href)} />
                    </>
                  ) : null}
                  {!o.shared && o.status === 'CONFIRMED' && !i.cancelOutcome && REBOOK_VERTICALS.includes(i.vertical) ? <DateChangePanel orderId={o.id} item={i} orders={myOrders.data ?? []} openChange={changes.data?.find((c) => c.oldItemId === i.id) ?? null} money={(v) => money(v, o.currency, locale)} onChanged={() => { state.reload(); changes.reload(); }} /> : null}
                  {i.vertical === 'FLIGHT' && i.flight && orderFlightText(i.flight, i.flight.supplier === 'DUFFEL' && !i.flight.segments?.length ? '' : stopsText(i.flight.segments, t), i.flight.supplier !== 'DUFFEL', t) ? <Muted>{orderFlightText(i.flight, i.flight.supplier === 'DUFFEL' && !i.flight.segments?.length ? '' : stopsText(i.flight.segments, t), i.flight.supplier !== 'DUFFEL', t)}</Muted> : null}
                  {i.vertical === 'BUS' && orderTravelText(i.pickupAt, i.returnAt, 'bus') ? <Muted>{orderTravelText(i.pickupAt, i.returnAt, 'bus', t)}</Muted> : null}
                  {i.vertical === 'CAR' && i.fulfillmentRef ? <CarLicenceWaitNote rentalId={i.fulfillmentRef} /> : null}
                  {i.vertical === 'CAR' ? <Pressable accessibilityRole="link" onPress={() => router.push('/arac-hasar-depozito' as never)} style={{ minHeight: 44, justifyContent: 'center' }} testID="car-deposit-help"><Text style={{ color: color.primary, textDecorationLine: 'underline' }}>{t(CAR_DEPOSIT_HELP_LINK)}</Text></Pressable> : null}
                  {i.vertical === 'CAR' && o.status === 'CONFIRMED' ? <CarReturnPanel orderId={o.id} itemId={i.id} currency={i.currency} /> : null}
                  {o.status === 'CONFIRMED' && !i.cancelOutcome ? <AddToCalendar item={i} orderCode={o.id.slice(0, 8).toUpperCase()} /> : null}
                  {i.vertical === 'TOUR' ? [...tourOrderLines(i, t, locale), ...tourSaleLines(t, i.tourSale, locale)].map((l) => <Muted key={l}>{l}</Muted>) : null}
                  {i.vertical === 'TOUR' && i.tourDeparture ? departureMinimumLines(i.tourDeparture, t, (d) => dayMonthYearText(d, locale)).map((l) => <Muted key={l}>{l}</Muted>) : null}
                  {i.vertical === 'BUS' && i.fulfillmentRef && (o.status === 'CONFIRMED' || o.status === 'CANCELLED') && o.shared ? (
                    // i1: the e-ticket belongs to the owner; a payer boards with the order's QR (SPLIT-BILL 2.6)
                    // i1-3: the payer's seats and the code on this page are true; only the PDF is with the owner
                    <Text style={[type.bodyLg, { color: color.onSurface }]} testID="bus-eticket-owner-note">{[
                      /koltuk ([0-9A-Za-z]+(?:, [0-9A-Za-z]+)*)$/u.exec(i.description ?? '')?.[1] ? t('Koltuk: {seats}.', { seats: /koltuk ([0-9A-Za-z]+(?:, [0-9A-Za-z]+)*)$/u.exec(i.description ?? '')?.[1] as string }) : '',
                      t('Binişte bu sayfadaki karekodu ya da kısa kodu gösterin.'),
                      o.ownerDisplayName ? t("E-bilet PDF'i sipariş sahibinde ({owner}).", { owner: o.ownerDisplayName }) : t("E-bilet PDF'i sipariş sahibinde."),
                    ].filter(Boolean).join(' ')}</Text>
                  ) : null}
                  {i.vertical === 'BUS' && o.status === 'CONFIRMED' && !i.cancelOutcome ? <BusPlateLine orderId={o.id} itemId={i.id} /> : null}
                  {i.vertical === 'BUS' && (o as { savedAt?: string }).savedAt ? (
                    // y10-3 live check: the e-ticket screen reads bus-service and cannot open offline; the saved ticket
                    // (QR, short code, seat, hour, plate) is on this screen
                    <Muted>{t('E-bilet ekranı için internet bağlantısı gerekir. Binişte bu ekrandaki karekodu ve kısa kodu gösterin.')}</Muted>
                  ) : null}
                  {i.vertical === 'BUS' && i.fulfillmentRef && (o.status === 'CONFIRMED' || o.status === 'CANCELLED') && !o.shared && !(o as { savedAt?: string }).savedAt ? (
                    <ActionButton kind="secondary" title={t('E-bileti göster')}
                      onPress={() => router.push(busETicketHref(i.fulfillmentRef as string, i.cancellationPolicy, i.cancelFreeHoursBefore, o.id, i.id) as Href)} />
                  ) : null}
                  {i.vertical === 'FLIGHT' && i.flight ? (
                    <>
                      <Muted>{`${t('Yolcu')}: ${i.flight.passengerFirstName} ${i.flight.passengerLastName}${i.flight.pnr ? ` · PNR ${i.flight.pnr}` : ''}`}</Muted>
                      {i.flight.pnr ? <TermHelp term="PNR" /> : null}
                      {carrierAgentLines(i.flight.airline || airlineFromFlightNumber(i.flight.flightNumber), t, i.flight.supplier).map((l) => <Muted key={l}>{l}</Muted>)}
                      {i.serviceFeeAmount != null && i.serviceFeeAmount > 0 ? <Muted>{`${t('Hizmet bedeli')}: ${money(i.serviceFeeAmount, i.currency, locale)} (${t(FEE_ITEM_NOTE)})`}</Muted> : null}
                      {o.status === 'CONFIRMED' && !isDuffelItem(i) ? <FlightCheckin item={i} checkin={(checkins.data ?? []).find((c) => c.orderItemId === i.id)} onDone={checkins.reload} /> : null}
                      {isDuffelItem(i) && i.testMode === true ? <Muted>{t(TEST_MODE_BADGE)}</Muted> : null}
                      {isDuffelItem(i) && ticketingFailedText(i) ? <Muted>{ticketingFailedText(i, t)}</Muted> : null}
                      {isDuffelItem(i) && isTicketingPending(i) ? <Muted>{t(TICKETING_PENDING_TEXT)}</Muted> : null}
                      {isDuffelItem(i) ? <DuffelItem order={o} item={i} onChanged={state.reload} canCancel={!o.shared && o.status === 'CONFIRMED' && !i.cancelOutcome && !isTicketingPending(i) && i.ticketingStatus !== 'FAILED'} /> : null}
                    </>
                  ) : null}
                </View>
              ))}
              {o.status === 'PENDING' && o.holdExpiresAt ? <Muted>{`${t('Ödeme son zamanı')}: ${fmtLocal(o.holdExpiresAt)}`}</Muted> : null}
            </Card>
            <CompanyCancelHelp items={o.items} orderId={!o.shared ? o.id : undefined} orderStatus={o.status} cancelButton={(d) => split.data?.status !== 'OPEN' && canCancelSingleItem(o.status, o.items, d as OrderItem, !o.shared) ? <ItemCancel order={o} item={d as OrderItem} onChanged={state.reload} /> : null} />
            <ErrorBanner message={msg} />
            {o.status === 'CONFIRMED' && split.data && splitMode.data?.testMode === true ? <TestBanner done /> : null}
            {split.data ? <SplitPanel order={o} split={split.data} isOwner={!o.shared} testMode={splitMode.data?.testMode === true} onChanged={() => { state.reload(); split.reload(); }} /> : null}
            {o.status === 'PENDING' && !o.shared && !o.split && !split.data && !split.loading && !split.error ? <SplitGate order={o}><StartSplit order={o} onStarted={() => { state.reload(); split.reload(); }} /></SplitGate> : null}
            {!o.shared ? <OrderSpecialRequests order={o} onChanged={() => state.reload()} /> : null}
            {o.status === 'PENDING' && !split.data && !o.shared && <OrderSummary order={o} />}
            {o.status === 'PENDING' && !split.data && !o.shared && <LegalAcceptBox orderId={o.id} verticals={(o.items ?? []).map((i) => i.vertical)} onChange={(a) => { setAccepted(a); if (a) setLegalMsg(null); }} />}
            {o.status === 'PENDING' && !split.data && !o.shared && legalMsg && !accepted ? <ErrorBanner message={legalMsg} /> : null}
            {(o.items ?? []).filter((i) => i.vertical === 'HOTEL' && i.hotelId).map((i) => <HotelPetRuleBlock key={`pet-${i.id}`} hotelId={i.hotelId} />)}
            {(o.status === 'PENDING' || o.status === 'CONFIRMED') ? <OrderInvoiceBlock orderId={o.id} owner={!o.shared} status={o.status} /> : null}
            {(o.status === 'PENDING' || o.status === 'CONFIRMED') ? <CostCodeField orderId={o.id} owner={!o.shared} /> : null}
            {o.status === 'CONFIRMED' ? <InvoiceIssuerLine items={o.items ?? []} /> : null}
            {o.status === 'CONFIRMED' ? <SendToAccounting orderId={o.id} owner={!o.shared} /> : null}
            {o.status === 'CONFIRMED' ? <RepeatTrip items={o.items ?? []} /> : null}
            {o.status === 'PENDING' && !split.data && !o.shared && (
              <OrderPayMode orderId={o.id} onDone={state.reload} disabled={busy || !online} guard={legalOk}>
                <TestBanner />
                <LiraPaymentNote />
                <Button title={busy ? 'İşleniyor...' : payTitle} disabled={busy || !online || watch.checking} onPress={() => pay('TEST_OK')} />
                <Button kind="secondary" title={t('Reddedilen test ödemesi')} disabled={busy || !online || watch.checking} onPress={() => pay('TEST_DECLINE')} />
                {watch.checking ? <Text accessibilityRole="alert" testID="pay-checking" style={[type.labelLg, { color: color.onSurface }]}>{t('Ödemenizin sonucunu kontrol ediyoruz. Tekrar basmayın.')}</Text> : null}
              </OrderPayMode>
            )}
            <OrderPackageTag order={o} />
            <BookingDocumentButton order={o} />
            {!o.shared ? (o.items ?? []).filter((i) => i.vertical === 'HOTEL').map((i) => <GuestDocumentButton key={`guest-${i.id}`} order={o} item={i} />) : null}
            <ActionButton kind="secondary" title={t('Destek talebi aç')} onPress={() => router.push(`/support/new?orderId=${o.id}` as Href)} />
            {o.status === 'CONFIRMED' && <Vouchers orderId={o.id} items={o.items ?? []} checkedInItemIds={new Set((checkins.data ?? []).map((c) => c.orderItemId))} freeCancel={Object.fromEntries((o.items ?? []).map((i) => [i.id, orderItemPolicyText(i, new Date(), t)]))} />}
            {o.status === 'CONFIRMED' && hasCheckedInFlight(o.items ?? [], checkins.data) && <Muted>{t(CHECKED_IN_NO_CANCEL_TEXT)}</Muted>}
            {(() => {
              // y5: one "İptal et" for the whole order and the items that can go on their own, then the same refund step
              const whole = !o.shared && (o.status === 'PENDING' || o.status === 'CONFIRMED') && canOfferCancel(o, vouchers.data) && !(o.status === 'CONFIRMED' && hasCheckedInFlight(o.items ?? [], checkins.data)) && !(o.status === 'CONFIRMED' && (o.items ?? []).some(isDuffelItem)) && !(o.status === 'CONFIRMED' && (o.items ?? []).some((x) => !!x.cancelOutcome));
              const singles = split.data?.status === 'OPEN' ? [] : (o.items ?? []).filter((x) => canCancelSingleItem(o.status, o.items, x, !o.shared));
              if (preview) return null;
              const picked = singles.find((x) => x.id === pick);
              if (picked) return <ItemCancel order={o} item={picked} onChanged={state.reload} autoStart onBack={() => { setPick(null); setChoosing(true); }} />;
              if (whole && singles.length === 0) return <ActionButton kind="tonalError" title={t('Siparişi iptal et')} disabled={busy} onPress={loadPreview} />;
              if (!whole && singles.length === 1) return <ItemCancel order={o} item={singles[0]} onChanged={state.reload} />;
              if (!whole && singles.length === 0) return null;
              if (!choosing) return <ActionButton kind="tonalError" title={t('İptal et')} disabled={busy} onPress={() => setChoosing(true)} />;
              const label = (x: OrderItem) => { const room = splitRoomOf(o.items, x); return room ? roomCancelTexts(room, t).label : `${t(itemCancelLabel(x.vertical))}: ${displayItemText(x.description, t).split(',')[0]}`; };
              return (
                <Card>
                  <Text accessibilityRole="header" style={[type.titleMd, { color: color.onSurface }]}>{t('Neyi iptal etmek istiyorsunuz?')}</Text>
                  {whole ? <Button kind="secondary" title={t('Tüm siparişi iptal et')} onPress={() => { setChoosing(false); void loadPreview(); }} /> : null}
                  {singles.map((x) => <Button key={x.id} kind="secondary" title={label(x)} onPress={() => setPick(x.id)} />)}
                  <Button kind="secondary" title={t('Vazgeç')} onPress={() => setChoosing(false)} />
                </Card>
              );
            })()}
            {preview && (
              <Card>
                {preview.cancellable ? (
                  <>
                    <View style={s.top}>
                      <Text style={[type.bodyMd, { color: color.onSurface, flex: 1 }]}>{o.status === 'PENDING' ? t(ORDER_SUMMARY_TEXTS.unpaid) : joinSentences(payerRefundLine(preview.totalRefund, preview.payerRefunds, o.customerId, (v) => money(v, preview.currency, locale), t) ?? cancelPreviewText(preview.totalRefund, preview.currency, preview.items, t, locale), (o.items ?? []).some((x) => (x.serviceFeeAmount ?? 0) > 0) ? t(SERVICE_FEE_NOT_REFUNDED) : null)}</Text>
                    </View>
                    <Button kind="danger" title={t('İptali onayla')} disabled={busy || !online} onPress={confirmCancel} />
                  </>
                ) : <Text>{cancelBlockedText(preview.blockedReason, t)}</Text>}
                <Button kind="secondary" title={t('Vazgeç')} onPress={() => setPreview(null)} />
              </Card>
            )}
          </>
        )}
      </AsyncView>
    </Screen>
    </View>
  );
}

const makeStyles = ({ color, radius, name }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  action: { minHeight: 48, borderRadius: radius.md, paddingHorizontal: space.lg, alignItems: 'center', justifyContent: 'center' },
  inset: { backgroundColor: name === 'light' ? color.surfaceLow : color.surfaceContainer, borderRadius: radius.md, padding: space.md, gap: space.sm, alignItems: 'center' },
  qrBox: { backgroundColor: 'white', padding: space.md, borderRadius: radius.md },
  // persona y1: a long status pill squeezed the ticket text into a column one letter wide; the pill wraps below instead
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.sm },
});
