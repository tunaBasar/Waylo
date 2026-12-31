import { useEffect, useState, type ReactNode } from 'react';
import { BackHandler, Linking, StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { orderSummary } from '@/features/orders/summary';
import { Pressable } from '@/components/Tap';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import { ApiError, type CancellationPreview, type Order, type OrderItem, type Voucher } from '@/api';
import { checkoutErrorMessage, ordersApi, paySandbox } from '@/features/orders/api';
import { OrderPayMode } from '@/features/orders/HostedPay';
import { LegalAcceptBox, OrderItemSellerBox } from '@/features/legal/LegalAcceptBox';
import { OrderInvoiceBlock, useInvoicePayTitle } from '@/features/orders/OrderInvoiceBlock';
import { ensureInvoiceSaved } from '@/features/orders/invoiceGate';
import { BookingDocumentButton } from '@/features/orders/BookingDocumentButton';
import { CarReturnPanel } from '@/features/orders/CarReturnPanel';
import { OrderPackageTag } from '@/features/orders/OrderPackageTag';
import { useAsync } from '@/features/useAsync';
import { useOnline } from '@/features/network/NetworkContext';
import { splitApi } from '@/features/split/api';
import { hostedApi } from '@/features/orders/hosted';
import { SplitPanel, StartSplit } from '@/features/split/SplitPanel';
import { expiredSplitReason, payTimeLeft } from '@/features/split/rules';
import { orderLinkOpened } from '@/features/deeplinks';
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
import { orderTravelText } from '@/features/travelTime';
import { busETicketHref } from '@/features/bus/eticket';
import { airlineFromFlightNumber, carrierAgentLines, FEE_ITEM_NOTE, SERVICE_FEE_NOT_REFUNDED } from '@/features/flights/serviceFee';
import { OrderLoyaltyLines } from '@/features/loyalty/LoyaltySection';
import { flightsApi } from '@/features/flights/api';
import { flightErrorText } from '@/features/flights/passengers';
import { orderPassengerLines } from '@/features/flights/extras';
import { useToast } from '@/components/Toast';
import {
  ITEM_CANCEL_BACK, ITEM_CANCEL_CONFIRM, cancelledItemPrefix, canCancelSingleItem, itemCancelLabel, itemCancelToast, itemRefundLine,
  payerRefundLine, type PayerRefund,
} from '@/features/orders/itemCancel';
import {
  AIRLINE_RULES_NOTICE_PLAIN, CHECKIN_AIRLINE_TEXT, KVKK_LINK_TEXT, PRIVACY_ROUTE, TICKETING_PENDING_TEXT, isTicketingPending, ticketingFailedText, TEST_MODE_BADGE, refundQuoteText, type CancelQuote,
} from '@/features/flights/duffel';
import { cancelBlockedText, cancelPreviewText, displayItemText, fmtLocal, itemOutcomeText, money, ORDER_STATUS_TR, orderStatusInfo, orderItemPolicyText, taxLinesText, verticalText, voucherStatusText } from '@/features/format';
import { CarLicenceWaitNote } from '@/features/licence/CarLicenceNotes';
import { tourOrderLines } from '@/features/tours/tours';
import { eTicketText } from '@/features/orders/ticketNumbers';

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
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);
  const left = payTimeLeft(order.status, order.holdExpiresAt, now);
  const reason = expiredSplitReason(order.status, order.holdExpiresAt, now);
  if (reason) return <Muted>{reason}</Muted>;
  return <>{left ? <Muted>{left}</Muted> : null}{children}</>;
}

const isDuffelItem = (i: OrderItem) => i.vertical === 'FLIGHT' && i.flight?.supplier === 'DUFFEL';

/** HOTEL, CAR or BUS item of a multi-item order: quote (refund line), then "İptali onayla" (ITEM-CANCEL-CONTRACT 2.1). */
function ItemCancel({ order, item, onChanged }: { order: Order; item: OrderItem; onChanged: () => void }) {
  const { color, type } = useTheme();
  const toast = useToast();
  const [refund, setRefund] = useState<number | null>(null);
  const [payers, setPayers] = useState<PayerRefund[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const fail = (e: unknown, fallback: string) => (e instanceof ApiError ? flightErrorText(e.code) ?? (e.message || fallback) : fallback);
  async function loadQuote() {
    setBusy(true); setMsg(null);
    try { const q = await ordersApi.itemCancelQuote(order.id, item.id); setPayers(q.payerRefunds ?? null); setRefund(q.refundTry ?? 0); }
    catch (e) { setRefund(null); setMsg(fail(e, 'İade tutarı alınamadı.')); }
    finally { setBusy(false); }
  }
  async function confirm() {
    setBusy(true); setMsg(null);
    try { await ordersApi.itemCancel(order.id, item.id); setRefund(null); toast.show(itemCancelToast(item.vertical)); onChanged(); }
    catch (e) { setMsg(fail(e, 'İptal edilemedi.')); }
    finally { setBusy(false); }
  }
  return (
    <>
      {refund === null ? <ActionButton kind="tonalError" title={busy ? 'İade tutarı hesaplanıyor...' : itemCancelLabel(item.vertical)} disabled={busy} onPress={() => { void loadQuote(); }} /> : null}
      {refund !== null ? (
        <Card>
          <Text style={{ ...type.titleMd, color: color.onSurface }}>{payerRefundLine(refund, payers, order.customerId, (v) => money(v, order.currency)) ?? itemRefundLine(refund, money(refund, order.currency))}</Text>
          <Button kind="danger" title={busy ? 'İşleniyor...' : ITEM_CANCEL_CONFIRM} disabled={busy} onPress={() => { void confirm(); }} />
          <Button kind="secondary" title={ITEM_CANCEL_BACK} disabled={busy} onPress={() => { setRefund(null); setMsg(null); }} />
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
  const ticketLine = eTicketText(f, item.testMode);
  const left = quote ? Math.max(0, Math.floor((new Date(quote.expiresAt).getTime() - now) / 1000)) : 0;
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  const fail = (e: unknown, fallback: string) => (e instanceof ApiError ? flightErrorText(e.code) ?? (e.message || fallback) : fallback);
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
      setMsg(fail(e, 'Bilet iptal edilemedi.'));
    }
    finally { setBusy(false); }
  }
  return (
    <>
      {ticketLine ? <Muted>{ticketLine}</Muted> : null}
      {orderPassengerLines(f.passengers).map((l) => <Muted key={l}>{l}</Muted>)}
      {(f.segments ?? []).map((g) => (
        <Muted key={`${g.flightNumber}-${g.departureTime}`}>{`${g.carrierName ? `${g.carrierName} ` : ''}${g.flightNumber}: ${g.departureAirport} ${fmtLocal(g.departureTime)} - ${g.arrivalAirport} ${fmtLocal(g.arrivalTime)}`}</Muted>
      ))}
      {order.status === 'CONFIRMED' ? <Muted>{CHECKIN_AIRLINE_TEXT}</Muted> : null}
      <Muted>{AIRLINE_RULES_NOTICE_PLAIN}</Muted>
      {f.conditionsOfCarriageUrl ? <ActionButton kind="secondary" title="Taşıma Koşulları" onPress={() => { void Linking.openURL(f.conditionsOfCarriageUrl as string); }} /> : null}
      <ActionButton kind="secondary" title={KVKK_LINK_TEXT} onPress={() => router.push(PRIVACY_ROUTE as Href)} />
      {canCancel && !quote ? <ActionButton kind="tonalError" title={busy ? 'İade tutarı hesaplanıyor...' : 'Bileti iptal et'} disabled={busy} onPress={() => { void loadQuote(); }} /> : null}
      {quote ? (
        <Card>
          <Text style={{ ...type.titleMd, color: color.onSurface }}>{refundQuoteText(quote)}</Text>
          <Muted>{left === 0 ? 'İade teklifinin süresi doldu.' : `Teklif ${clock} daha geçerli.`}</Muted>
          {left === 0
            ? <Button title="Tutarı yeniden hesapla" disabled={busy} onPress={() => { void loadQuote(); }} />
            : <Button kind="danger" title={busy ? 'İşleniyor...' : 'İptali onayla'} disabled={busy} onPress={() => { void confirm(); }} />}
          <Button kind="secondary" title="Vazgeç" disabled={busy} onPress={() => { setQuote(null); setMsg(null); }} />
        </Card>
      ) : null}
      <ErrorBanner message={msg} />
    </>
  );
}

function FlightCheckin({ item, checkin, onDone }: { item: OrderItem; checkin: OrderCheckin | undefined; onDone: () => void }) {
  const { color, type } = useTheme();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  if (!item.flight) return null;
  if (checkin) return <Text style={[type.labelLg, { color: color.success }]}>{checkin.seatNumber ?? item.flight.seatNumber ? `Check-in yapıldı, koltuk ${checkin.seatNumber ?? item.flight.seatNumber}` : 'Check-in yapıldı'}</Text>;
  const win = checkinWindow(item.flight.departureAt ?? '', now, item.flight.supplier, !!item.cancelOutcome);
  async function run() {
    setBusy(true); setMsg(null);
    try { await checkinApi.checkIn(item.id); onDone(); }
    catch (e) { setMsg(e instanceof ApiError ? e.message : 'Check-in yapılamadı'); }
    finally { setBusy(false); }
  }
  return (
    <>
      <ActionButton kind="secondary" title={busy ? 'İşleniyor...' : 'Online check-in'} disabled={!win.open || busy} onPress={run} />
      {!win.open && win.reason ? <Muted>{win.reason}</Muted> : null}
      <ErrorBanner message={msg} />
    </>
  );
}

function Vouchers({ orderId, items, checkedInItemIds, freeCancel }: { orderId: string; items: OrderItem[]; checkedInItemIds: Set<string>; freeCancel: Record<string, string> }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const state = useAsync(() => ordersApi.vouchers(orderId), [orderId]);
  return (
    <AsyncView<Voucher[]> state={state} isEmpty={(d) => d.length === 0} emptyText="Kupon henüz oluşmadı.">
      {(list) => list.map((v) => {
        const item = items.find((i) => i.id === v.orderItemId);
        const text = displayItemText(v.description);
        return (
          <Card key={v.voucherId}>
            <View style={s.top}>
              <View style={{ flex: 1, gap: space.xs }}>
                <Text style={[type.titleMd, { color: color.onSurface }]}>{item ? `${verticalText(item.vertical)} · ${text}` : text}</Text>
                <Text style={[type.monoSm, { color: color.onSurfaceVariant }]}>{`Geçerlilik: ${fmtLocal(v.validFrom)} - ${fmtLocal(v.validUntil)}`}</Text>
              </View>
              <StatusPill tone={VOUCHER_TONE[v.status] ?? 'neutral'} text={voucherStatusText(v.status)} />
            </View>
            {v.payload || (v.orderItemId && freeCancel[v.orderItemId]) ? (
              <View style={s.inset}>
                {v.payload ? <View style={s.qrBox} accessible accessibilityRole="image" accessibilityLabel={`${text} için QR kod. Girişte görevliye bu ekranı gösterin.`}><QRCode value={v.payload} size={180} color="black" backgroundColor="white" /></View> : null}
                {v.orderItemId && freeCancel[v.orderItemId] ? <Muted>{freeCancel[v.orderItemId]}</Muted> : null}
              </View>
            ) : null}
            {v.orderItemId && checkedInItemIds.has(v.orderItemId) ? <Text style={[type.labelLg, { color: color.success }]}>Biniş kartı (QR)</Text> : null}
          </Card>
        );
      })}
    </AsyncView>
  );
}

export default function OrderDetail() {
  const { color, type } = useTheme();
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
  const state = useAsync(() => ordersApi.get(id).catch((e: unknown) => {
    // 403 (another customer's order) and 404: a Turkish message instead of the raw server text.
    if (e instanceof ApiError && (e.status === 403 || e.status === 404)) throw new Error('Bu sipariş hesabınızda bulunamadı.');
    throw e;
  }), [id]);
  // Cleared only once the order is shown: right after login the router guard can unmount this screen once.
  const loaded = state.data != null;
  useEffect(() => { if (id && loaded) orderLinkOpened(id); }, [id, loaded]);
  const checkins = useAsync(() => checkinApi.mine(), [id]);
  const vouchers = useAsync(() => ordersApi.vouchers(id), [id]);
  const isSplit = state.data?.split === true;
  const split = useAsync(() => splitApi.get(id), [id], isSplit);
  // 12.15: a split order has no single payment; its shares run on the provider of checkout-mode
  const splitMode = useAsync(() => hostedApi.mode(), [id], isSplit);
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false); // DECISIONS-3112 6.3, stored by LegalAcceptBox
  const payTitle = useInvoicePayTitle(id, 'Öde (TEST ÖDEME)', ' (TEST ÖDEME)'); // DECISIONS-3112 7.1
  const [msg, setMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<CancellationPreview | null>(null);

  async function pay(token: 'TEST_OK' | 'TEST_DECLINE') {
    if (!(await ensureInvoiceSaved(id))) return; // DECISIONS-3112 7.1: unsaved Kurumsal data is saved first
    setBusy(true); setMsg(null);
    try {
      const o = await paySandbox(id, token);
      // Only the backend's order status decides success.
      if (o.status !== 'CONFIRMED') setMsg(token === 'TEST_DECLINE' ? 'Test ödemesi reddedildi.' : `Ödeme onaylanmadı (durum: ${ORDER_STATUS_TR[o.status] ?? o.status}).`);
      state.reload();
    } catch (e) { setMsg(e instanceof ApiError ? checkoutErrorMessage(e) : 'Ödeme başarısız'); }
    finally { setBusy(false); }
  }
  async function loadPreview() {
    setBusy(true); setMsg(null);
    try { setPreview(await ordersApi.cancelPreview(id)); }
    catch (e) { setMsg(e instanceof ApiError ? e.message : 'İptal bilgisi alınamadı'); }
    finally { setBusy(false); }
  }
  async function confirmCancel() {
    setBusy(true); setMsg(null);
    try { await ordersApi.cancel(id); setPreview(null); state.reload(); }
    catch (e) { setMsg(e instanceof ApiError ? e.message : 'İptal edilemedi'); }
    finally { setBusy(false); }
  }

  return (
    <View style={s.root}>
    <Stack.Screen options={{ headerShown: false }} />
    <AppHeader title={`Sipariş #${(id ?? '').slice(0, 8)}`} subtitle={state.data ? money(state.data.totalAmount, state.data.currency) : undefined}
      onBack={goBack}
      right={state.data ? <StatusPill tone={ORDER_TONE[state.data.status] ?? 'neutral'} text={orderStatusInfo(state.data.status).label} /> : undefined} />
    <Screen>
      <AsyncView<Order> state={state} emptyText="Sipariş bulunamadı.">
        {(o) => (
          <>
            {fresh && o.status === 'CONFIRMED' ? (
              <Card>
                <View style={{ alignItems: 'center', gap: space.sm }}>
                  <MaterialCommunityIcons name="check-circle" size={48} color={color.success} accessibilityElementsHidden importantForAccessibility="no" />
                  <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>Siparişiniz onaylandı</Text>
                  <Muted>{[orderSummary(o).title, orderSummary(o).count].filter(Boolean).join(' · ') || `Sipariş #${o.id.slice(0, 8)}`}</Muted>
                </View>
                <Button title="Ana sayfaya dön" onPress={() => router.navigate('/plan' as Href)} />
                <Button kind="secondary" title="Seyahatlerim" onPress={() => router.replace('/orders' as Href)} />
              </Card>
            ) : null}
            {o.status === 'PENDING' && o.holdExpiresAt ? <CountdownBanner until={o.holdExpiresAt} label="Ödeme için kalan süre" /> : null}
            <Card>
              {orderStatusInfo(o.status).note ? <Muted>{orderStatusInfo(o.status).note}</Muted> : null}
              <Price amount={o.totalAmount} currency={o.currency} />
              {o.currency === 'TRY' && o.status !== 'PENDING' ? <OrderLoyaltyLines orderId={o.id} /> : null}
              {(o.items ?? []).map((i) => (
                <View key={i.id} style={{ gap: 4 }}>
                  <Muted>{`${displayItemText(i.description)} · ${orderItemPolicyText(i)}`}</Muted>
                  {taxLinesText(i.taxLines, i.currency) ? <Muted>{`Vergiler dahil: ${taxLinesText(i.taxLines, i.currency)}`}</Muted> : null}
                  <OrderItemSellerBox item={i} />
                  {i.taxNote ? <Muted>{i.taxNote}</Muted> : null}
                  {i.cancelOutcome ? <Muted>{`${cancelledItemPrefix(o.status, i.cancelOutcome)}${itemOutcomeText(i.cancelOutcome, money(i.refundAmount ?? 0, i.currency), i.openTicketCode)}`}</Muted> : null}
                  {split.data?.status !== 'OPEN' && canCancelSingleItem(o.status, o.items, i, !o.shared) ? <ItemCancel order={o} item={i} onChanged={state.reload} /> : null}
                  {i.vertical === 'FLIGHT' && orderTravelText(i.flight?.departureAt, i.flight?.arrivalAt, 'flight') ? <Muted>{orderTravelText(i.flight?.departureAt, i.flight?.arrivalAt, 'flight')}</Muted> : null}
                  {i.vertical === 'BUS' && orderTravelText(i.pickupAt, i.returnAt, 'bus') ? <Muted>{orderTravelText(i.pickupAt, i.returnAt, 'bus')}</Muted> : null}
                  {i.vertical === 'CAR' && i.fulfillmentRef ? <CarLicenceWaitNote rentalId={i.fulfillmentRef} /> : null}
                  {i.vertical === 'CAR' && o.status === 'CONFIRMED' ? <CarReturnPanel orderId={o.id} itemId={i.id} currency={i.currency} /> : null}
                  {i.vertical === 'TOUR' ? tourOrderLines(i).map((l) => <Muted key={l}>{l}</Muted>) : null}
                  {i.vertical === 'BUS' && i.fulfillmentRef && (o.status === 'CONFIRMED' || o.status === 'CANCELLED') ? (
                    <ActionButton kind="secondary" title="E-bileti göster"
                      onPress={() => router.push(busETicketHref(i.fulfillmentRef as string, i.cancellationPolicy, i.cancelFreeHoursBefore) as Href)} />
                  ) : null}
                  {i.vertical === 'FLIGHT' && i.flight ? (
                    <>
                      <Muted>{`Yolcu: ${i.flight.passengerFirstName} ${i.flight.passengerLastName}${i.flight.pnr ? ` · PNR ${i.flight.pnr}` : ''}`}</Muted>
                      {carrierAgentLines(i.flight.airline || airlineFromFlightNumber(i.flight.flightNumber), undefined, i.flight.supplier).map((l) => <Muted key={l}>{l}</Muted>)}
                      {i.serviceFeeAmount != null && i.serviceFeeAmount > 0 ? <Muted>{`Hizmet bedeli: ${money(i.serviceFeeAmount, i.currency)} (${FEE_ITEM_NOTE})`}</Muted> : null}
                      {o.status === 'CONFIRMED' && !isDuffelItem(i) ? <FlightCheckin item={i} checkin={(checkins.data ?? []).find((c) => c.orderItemId === i.id)} onDone={checkins.reload} /> : null}
                      {isDuffelItem(i) && i.testMode === true ? <Muted>{TEST_MODE_BADGE}</Muted> : null}
                      {isDuffelItem(i) && ticketingFailedText(i) ? <Muted>{ticketingFailedText(i)}</Muted> : null}
                      {isDuffelItem(i) && isTicketingPending(i) ? <Muted>{TICKETING_PENDING_TEXT}</Muted> : null}
                      {isDuffelItem(i) ? <DuffelItem order={o} item={i} onChanged={state.reload} canCancel={!o.shared && o.status === 'CONFIRMED' && !i.cancelOutcome && !isTicketingPending(i) && i.ticketingStatus !== 'FAILED'} /> : null}
                    </>
                  ) : null}
                </View>
              ))}
              {o.status === 'PENDING' && o.holdExpiresAt ? <Muted>{`Ödeme son zamanı: ${fmtLocal(o.holdExpiresAt)}`}</Muted> : null}
            </Card>
            <ErrorBanner message={msg} />
            {o.status === 'CONFIRMED' && split.data && splitMode.data?.testMode === true ? <TestBanner done /> : null}
            {split.data ? <SplitPanel order={o} split={split.data} isOwner={!o.shared} testMode={splitMode.data?.testMode === true} onChanged={() => { state.reload(); split.reload(); }} /> : null}
            {o.status === 'PENDING' && !o.shared && !o.split && !split.data && !split.loading && !split.error ? <SplitGate order={o}><StartSplit order={o} onStarted={() => { state.reload(); split.reload(); }} /></SplitGate> : null}
            {o.status === 'PENDING' && !split.data && !o.shared && <LegalAcceptBox orderId={o.id} onChange={setAccepted} />}
            {(o.status === 'PENDING' || o.status === 'CONFIRMED') ? <OrderInvoiceBlock orderId={o.id} owner={!o.shared} status={o.status} /> : null}
            {o.status === 'PENDING' && !split.data && !o.shared && (
              <OrderPayMode orderId={o.id} onDone={state.reload} disabled={busy || !online || !accepted}>
                <TestBanner />
                <Button title={busy ? 'İşleniyor...' : payTitle} disabled={busy || !online || !accepted} onPress={() => pay('TEST_OK')} />
                <Button kind="secondary" title="Reddedilen test ödemesi" disabled={busy || !online || !accepted} onPress={() => pay('TEST_DECLINE')} />
              </OrderPayMode>
            )}
            <OrderPackageTag order={o} />
            <BookingDocumentButton order={o} />
            <ActionButton kind="secondary" title="Destek talebi aç" onPress={() => router.push(`/support/new?orderId=${o.id}` as Href)} />
            {o.status === 'CONFIRMED' && <Vouchers orderId={o.id} items={o.items ?? []} checkedInItemIds={new Set((checkins.data ?? []).map((c) => c.orderItemId))} freeCancel={Object.fromEntries((o.items ?? []).map((i) => [i.id, orderItemPolicyText(i)]))} />}
            {o.status === 'CONFIRMED' && hasCheckedInFlight(o.items ?? [], checkins.data) && <Muted>{CHECKED_IN_NO_CANCEL_TEXT}</Muted>}
            {(o.status === 'PENDING' || o.status === 'CONFIRMED') && !preview && canOfferCancel(o, vouchers.data) && !(o.status === 'CONFIRMED' && hasCheckedInFlight(o.items ?? [], checkins.data)) && !(o.status === 'CONFIRMED' && (o.items ?? []).some(isDuffelItem)) && !(o.status === 'CONFIRMED' && (o.items ?? []).some((x) => !!x.cancelOutcome)) && (
              <ActionButton kind="tonalError" title="Siparişi iptal et" disabled={busy} onPress={loadPreview} />
            )}
            {preview && (
              <Card>
                {preview.cancellable ? (
                  <>
                    <View style={s.top}>
                      <Text style={[type.bodyMd, { color: color.onSurface, flex: 1 }]}>{o.status === 'PENDING' ? 'Ödeme yapılmadı, tutar çekilmeyecek.' : `${payerRefundLine(preview.totalRefund, preview.payerRefunds, o.customerId, (v) => money(v, preview.currency)) ?? cancelPreviewText(preview.totalRefund, preview.currency, preview.items)}${(o.items ?? []).some((x) => (x.serviceFeeAmount ?? 0) > 0) ? ` ${SERVICE_FEE_NOT_REFUNDED}` : ''}`}</Text>
                    </View>
                    <Button kind="danger" title="İptali onayla" disabled={busy || !online} onPress={confirmCancel} />
                  </>
                ) : <Text>{cancelBlockedText(preview.blockedReason)}</Text>}
                <Button kind="secondary" title="Vazgeç" onPress={() => setPreview(null)} />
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
  top: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.sm },
});
