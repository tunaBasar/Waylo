'use client';

import { BusPlateLine } from '@/components/BusPlateLine';
import { dateTimeText } from '@/lib/short-date';
import { pageLocale } from '@/lib/page-locale';

import { AddToCalendar } from '@/components/orders/AddToCalendar';
import { LocalTimeNote, ownHourSuffix } from '@/components/LocalTimeNote';
import { orderPeople, perPersonText, itemPeople } from '@/lib/per-person';
import { HotelDeskBlock } from '@/components/hotel/HotelArrivalFacts';
import { tourSaleLines } from '@/lib/tour-trust';
import { orderBalance, orderBalanceText } from '@/lib/order-balance';
import { announce, focusHeading } from '@/lib/a11y';
import { HotelPetRuleBlock } from '@/components/PetRule';
import { GUEST_SEND_LABEL } from '@/lib/guest-document';
import { tourOrderLines } from '@/lib/tours';
import { usePageShown } from '@/lib/use-page-shown';
import { usePayWatch } from '@/lib/use-pay-watch';
import { voucherWindow, type WindowItem } from '@/lib/voucher-window';
import { dayMonthYearText } from '@/lib/short-date';
import { departureMinimumLines, type MinimumDeparture } from '@/lib/tour-minimum';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { lazyBlock } from '@/components/LazyBlock';
import { useSearchParams } from 'next/navigation';
import { formatShortCode } from '@/lib/short-code';
import { busSeatCount, partyQrNote } from '@/lib/party-qr';
import { api, ApiError, connectionErrorText, RELOADED_AFTER_DROP_TEXT } from '@/lib/api';
import { displayItemText, payUntilText } from '@/lib/order-text';
import { formatDateTime } from '@/lib/car';
import { canOfferCancel, canShowTicket, voucherShowsCode } from '@/lib/order-actions';
import { canShowBookingDocument } from '@/lib/booking-document';
import { OrderPackageChip } from '@/components/OrderPackageChip';
import { showCreatedBanner, sortOrdersForDisplay } from '@/lib/order-banner';
import { cancelBlockedText, cancelPreviewText, itemOutcomeText, orderItemPolicyText, refundSentText } from '@/lib/cancellation';
import { airlineFromFlightNumber, carrierAgentLines, FEE_ITEM_NOTE, joinSentences, SERVICE_FEE_NOT_REFUNDED } from '@/lib/service-fee';
import { BusETicketView } from '@/components/BusETicket';
import { usePlatformPolicies } from '@/lib/use-platform-policies';
import { ACCOMMODATION_TAX_EXPLAIN, taxLinesText } from '@/lib/tax-rates';
import { unwrapBody } from '@/lib/unwrap';
import { expectedReplyText } from '@/lib/support-hours';
import { checkinWindow, checkinDoneText, hasCheckedInFlight, CHECKED_IN_NO_CANCEL_TEXT } from '@/lib/checkin';
import { orderStatusText } from '@/lib/order-status';
import { orderFlightText, orderTravelText } from '@/lib/travel-time';
import type { TFn } from '@/lib/i18n';
import { REVIEW_WHEN_HINT, reviewApi, type ReviewableItem } from '@/lib/reviews';
const ReviewForm = lazyBlock(() => import('@/components/ReviewForm').then(m => m.ReviewForm), 120);
const DateChangePanel = lazyBlock(() => import('@/components/DateChangePanel').then(m => m.DateChangePanel));
import { DateChangeSteps } from '@/components/DateChangeFlow';
import { REBOOK_VERTICALS, type DateChangeView } from '@/lib/rebook';
const SplitCreate = lazyBlock(() => import('./SplitPanel').then(m => m.SplitCreate));
const SplitPanel = lazyBlock(() => import('./SplitPanel').then(m => m.SplitPanel), 120);
import { TICKETING_PENDING_TEXT, isTicketingPending, stopsText, ticketingFailedText, TEST_MODE_BADGE } from '@/lib/flight-duffel';
import { orderPassengerLines, type OrderPassenger } from '@/lib/flight-extras';
import { cancelItemNow, confirmItemCancel, flightErrorMessage, formatCountdown, getCancelQuote, secondsLeft } from '@/lib/flight';
import {
  ITEM_CANCEL_BACK, ITEM_CANCEL_CONFIRM, cancelledItemPrefix, canCancelSingleItem, itemCancelLabel, roomCancelTexts, splitRoomOf, itemCancelToast, itemRefundLine,
  payerRefundLine, type PayerRefund,
} from '@/lib/item-cancel';
import { useToast } from '@/components/Toast';
import { useT } from '@/lib/i18n-context';
import { ApproxForeign, LiraPaymentNote } from '@/components/i18n/ForeignPrice';
import {
  AIRLINE_RULES_NOTICE_AFTER, AIRLINE_RULES_NOTICE_BEFORE, AIRLINE_RULES_NOTICE_LINK, CHECKIN_AIRLINE_TEXT, KVKK_LINK_TEXT, PRIVACY_PATH,
  refundQuoteText, type CancelQuote, type DuffelSegment,
} from '@/lib/flight-duffel';
import { expiredSplitReason, orderIsSplit, payTimeLeft, splitApi, splitErrorText, type SplitView } from '@/lib/split';
import { Field, inputClass } from '@/components/partner/ui';
import { supportApi, validateNewCase, SUBJECT_MAX, BODY_MAX } from '@/lib/support';
import { OrderLoyaltyLines } from '@/components/OrderLoyaltyLines';
import { HostedPay } from '@/components/HostedPay';
import { OrderSummary, type SummaryOrder } from '@/components/legal/OrderSummary';
import { ORDER_SUMMARY_TEXTS } from '@/lib/order-summary';
import { LegalAcceptBox } from '@/components/legal/LegalAcceptBox';
import { focusLegalBox, legalGate } from '@/lib/legal-pay-gate';
import { legalAcceptTexts } from '@/lib/legal-texts';
import { OrderItemSeller } from '@/components/legal/OrderItemSeller';
const OrderInvoiceBlock = lazyBlock(() => import('@/components/OrderInvoiceBlock').then(m => m.OrderInvoiceBlock));
const OrdersCompanyLinks = lazyBlock(() => import('@/components/orders/CompanyOrderTools').then(m => m.OrdersCompanyLinks));
const CostCodeField = lazyBlock(() => import('@/components/orders/CompanyOrderTools').then(m => m.CostCodeField));
const PaidOrderActions = lazyBlock(() => import('@/components/orders/CompanyOrderTools').then(m => m.PaidOrderActions));
import { InvoiceIssuerLine } from '@/components/orders/InvoiceIssuerLine';
const OrderSpecialRequests = lazyBlock(() => import('@/components/OrderSpecialRequests').then(m => m.OrderSpecialRequests));
import { InvoicePayLabel } from '@/components/InvoicePayLabel';
import { ensureInvoiceSaved } from '@/lib/invoice-gate';
import { hostedPayApi, type CheckoutMode } from '@/lib/hosted-pay';
import { useCheckoutMode } from '@/lib/use-checkout-mode';
import { TripPlanCard } from '@/components/trip/TripPlanEntry';
import { CarLicenceWaitNote } from '@/components/CarLicenceWaitNote';
import { CarQrGate } from '@/components/car/CarQrGate';
import { CAR_DEPOSIT_HELP_LINK, CAR_DEPOSIT_HELP_PATH } from '@/lib/car-deposit-help';
import { eTicketText } from '@/lib/ticket-numbers';
const CarReturnPanel = lazyBlock(() => import('@/components/car/CarReturnPanel').then(m => m.CarReturnPanel));
import { TermHelp } from '@/components/TermHelp';
import { CompanyCancelHelp } from '@/components/CompanyCancelHelp';

// ── Local types ───────────────────────────────────────────────────────────────

interface OrderItem {
  id: string;
  vertical: 'HOTEL' | 'CAR' | 'FLIGHT' | string;
  description: string;
  unitAmount: number;
  quantity: number;
  subtotal: number;
  currency: string;
  grossAmount?: number | null;
  discountAmount?: number | null;
  discountFundedBy?: string | null;
  netAmount?: number | null;
  taxAmount?: number | null;
  promoCode?: string | null;
  cancellationPolicy?: string | null;
  cancelFreeHoursBefore?: number | null;
  freeCancellationUntil?: string | null;
  taxLines?: Array<{ type: string; rate: number; amount: number }> | null;
  cancelOutcome?: string | null;
  cancelledBy?: string | null; cancelReason?: string | null; cancelledAt?: string | null; // D139
  /** D120: structured hotel and car facts (null on old orders) */
  hotelId?: string | null;
  pickupBranchId?: string | null;
  returnBranchId?: string | null;
  adults?: number | null;
  childrenCount?: number | null;
  /** DECISIONS-3112 8.3: tour items (null for other verticals). */
  tourId?: string | null;
  agencyName?: string | null;
  tursabNumber?: string | null;
  tourTravellers?: { name: string; type: 'ADULT' | 'CHILD' }[] | null;
  tourMeetingPoint?: string | null;
  /** DECISIONS-3112 8.2/8.4: live departure of a TOUR item. */
  tourDeparture?: MinimumDeparture | null;
  /** TOUR-TRUST-CONTRACT 1, 3: what the buyer was shown at the sale. */
  tourSale?: import('@/lib/tour-trust').TourSale | null;
  guestFirstName?: string | null;
  guestLastName?: string | null;
  refundAmount?: number | null;
  /** DUFFEL ticketing: PENDING | TICKETED | FAILED, with the airline's Turkish reason on FAILED */
  ticketingStatus?: 'PENDING' | 'TICKETED' | 'FAILED' | null;
  ticketingMessage?: string | null;
  /** DUFFEL test API: no real ticket is issued */
  testMode?: boolean | null;
  /** BUS-COMPLIANCE 5.2: "Açık bilet" code of a late bus cancellation */
  openTicketCode?: string | null;
  /** BUS: the bus booking id (e-ticket, section 6.2) */
  fulfillmentRef?: string | null;
  /** FLIGHT-AGENT 1: service fee of this passenger leg, kept on a customer cancel */
  serviceFeeAmount?: number | null;
  /** LOYALTY 3.3: points spent on this item */
  loyaltyPoints?: number | null;
  pickupAt: string | null;
  returnAt: string | null;
  /** NEXT-TRIP-CONTRACT 1: hotel stay dates (yyyy-MM-dd), null for other verticals. */
  checkIn?: string | null;
  checkOut?: string | null;
  /** DUFFEL-ADAPTER-CONTRACT 6: true when the item touches an airport outside Turkey; taxNote then replaces the tax lines */
  international?: boolean | null;
  taxNote?: string | null;
  flight?: { departureAt?: string | null; arrivalAt?: string | null; departureLocal?: string | null; arrivalLocal?: string | null; supplier?: string | null; airline?: string | null; flightNumber: string; passengerFirstName: string; passengerLastName: string; seatNumber: string; pnr: string | null; ticketNumber: string | null;
    /** DUFFEL: e-ticket numbers, segments and the carrier's Conditions of Carriage link */
    ticketNumbers?: string[] | null; segments?: DuffelSegment[] | null; conditionsOfCarriageUrl?: string | null; passengers?: OrderPassenger[] | null } | null;
}

interface Order {
  id: string;
  customerId?: string | null;
  status: string;
  currency: string;
  quoteId: string | null;
  totalAmount: number;
  createdAt: string;
  holdExpiresAt?: string | null;
  shared?: boolean | null;
  split?: boolean | null;
  ownerDisplayName?: string | null;
  /** D118: set when the order came from a Hazır paket */
  curatedPackageId?: string | null;
  items?: OrderItem[];
}

interface CancellationPreview {
  cancellable: boolean;
  blockedReason: string | null;
  currency: string;
  totalRefund: number;
  items?: { outcome?: string | null; chargedAmount?: number | null }[];
  payerRefunds?: PayerRefund[] | null;
}

interface Voucher {
  voucherId: string;
  orderItemId: string;
  description: string;
  payload: string | null;
  status: 'ACTIVE' | 'REDEEMED' | 'VOID' | 'NO_SHOW';
  validFrom: string;
  validUntil: string;
  redeemedAt: string | null;
  /** D140: 8 signs for typing by hand (only while ACTIVE) */
  shortCode?: string | null;
  pickupAt?: string | null;
  returnAt?: string | null;
}

interface Intent {
  id: string;
  testMode: boolean;
  status: string;
  checkoutMode?: CheckoutMode;
}

interface OrderPayment {
  intent: Intent | null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Format an offsetless local datetime (e.g. "2026-11-06T09:00:00") as dd.MM.yyyy HH:mm */
function formatOffsetDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  return dateTimeText(iso, pageLocale());
}

const VOUCHER_STATUS_TR: Record<Voucher['status'], string> = {
  ACTIVE: 'Geçerli',
  REDEEMED: 'Kullanıldı',
  VOID: 'İptal edildi',
  NO_SHOW: 'Gelinmedi',
};

const moneyIn = (locale: string) => (v: number, currency: string) => new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(v);

// the shared formatter: day and month always two digits ("01.01.2027 07:48")
// English pages (html lang from the server) get 01/01/2027, 07:48
const fmt = (iso: string) => formatDateTime(iso, typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en-GB' : 'tr-TR');

// ── Components ────────────────────────────────────────────────────────────────

function QrImage({ payload }: { payload: string }) {
  const { t } = useT();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    import('qrcode').then(m => m.default.toDataURL(payload, { margin: 1, width: 220, errorCorrectionLevel: 'M' })
      ).then(url => { if (alive) setSrc(url); })
      .catch(() => { if (alive) setSrc(null); });
    return () => { alive = false; };
  }, [payload]);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt={t('Karekod: {payload}', { payload })} width={220} height={220} className="rounded-lg p-2" style={{ background: 'white' }} /> : null;
}

function VoucherList({ orderId, order, testMode, onLoaded }: { orderId: string; order: { status: string; items?: ({ id: string; cancelOutcome?: string | null; fulfillmentRef?: string | null; hotelId?: string | null } & WindowItem)[] }; testMode: boolean; onLoaded?: (v: Voucher[]) => void }) {
  const { t, locale } = useT();
  const [now] = useState(() => Date.now()); // when the list was opened: before, inside or after the scan window
  const [vouchers, setVouchers] = useState<Voucher[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 12.15: an item cancelled on its own voids its voucher, so the list is read again when the cancelled items change
  const cancelledKey = (order.items ?? []).filter(i => !!i.cancelOutcome).map(i => i.id).join(',');

  useEffect(() => {
    api.get<Voucher[]>(`/api/orders/${encodeURIComponent(orderId)}/vouchers`)
      .then(r => { setVouchers(r.data); onLoaded?.(r.data); })
      // a failed voucher list still lets the card decide (as before: no known used voucher), the cancel button must not hang on it
      .catch((err: unknown) => { setError(err instanceof ApiError ? t(err.message) : t('Kuponlar yüklenemedi')); onLoaded?.([]); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId, cancelledKey]);

  if (error) return <p className="text-xs text-error">{error}</p>;
  if (!vouchers) return <p className="text-xs text-on-surface-variant">{t('Kuponlar yükleniyor...')}</p>;
  return (
    <div className="mt-3 space-y-3">
      {testMode && <p className="rounded-lg bg-warning-container p-2 text-xs font-semibold text-on-warning-container">{t('TEST ÖDEME: gerçek para çekilmedi.')}</p>}
      {vouchers.map(v => {
        const w = voucherWindow(v, order.items?.find(i => i.id === v.orderItemId), t(VOUCHER_STATUS_TR[v.status]), now, t,
          { fmt, fmtLocal: formatOffsetDateTime, fmtDay: d => dayMonthYearText(d, locale) });
        return (
        <div key={v.voucherId} className="rounded-xl bg-surface-container p-3 space-y-2">
          <p className="text-sm font-medium text-on-surface">{displayItemText(v.description, t)}</p>
          {w.start && <p className="text-sm text-on-surface" data-testid="voucher-start">{w.start}</p>}
          <p className="text-xs text-on-surface-variant">
            <span data-testid="voucher-status">{w.status}</span>
            {v.redeemedAt && ` · ${t('Kullanım: {redeemedAt}', { redeemedAt: fmt(v.redeemedAt) })}`}
          </p>
          {v.status === 'ACTIVE' && <p className="text-xs text-on-surface-variant" data-testid="voucher-window">{w.note}</p>}
          {voucherShowsCode(v, order) && (() => { const it = order.items?.find(i => i.id === v.orderItemId); return (
            <CarQrGate rentalId={it?.vertical === 'CAR' ? it.fulfillmentRef : null}>
              {v.payload && <QrImage payload={v.payload} />}
              {formatShortCode(v.shortCode) && (
                <p className="text-base text-on-surface" data-testid="short-code">
                  <span className="font-semibold">{t('Kısa kod: {code}', { code: formatShortCode(v.shortCode) ?? '' })}</span>
                  <span className="block text-sm text-on-surface-variant">{t('QR okunmazsa görevliye bu kodu söyleyin.')}</span>
                </p>
              )}
              <p className="text-sm text-on-surface-variant">{t('Görevliye bu karekodu gösterin ya da kodu okuyun.')}</p>
              {!formatShortCode(v.shortCode) && (
                <div className="flex flex-wrap items-center gap-2">
                  <code className="num break-all rounded-lg bg-surface-container-lowest px-2 py-1 text-xs text-on-surface">{v.payload}</code>
                  <button type="button" onClick={() => void navigator.clipboard?.writeText(v.payload ?? '')}
                    className="min-h-11 rounded-lg bg-secondary-container px-3 py-1 text-xs font-semibold text-on-secondary-container">
                    {t('Kodu kopyala')}
                  </button>
                </div>
              )}
            </CarQrGate>
          ); })()}
          {voucherShowsCode(v, order) && order.items?.find(i => i.id === v.orderItemId)?.vertical === 'HOTEL' && (
            <HotelDeskBlock hotelId={order.items?.find(i => i.id === v.orderItemId)?.hotelId} hasShortCode={!!formatShortCode(v.shortCode)} />
          )}
          {voucherShowsCode(v, order) && partyQrNote(busSeatCount(v.description), t) && <p className="text-sm font-semibold text-on-surface" data-testid="party-qr-note">{partyQrNote(busSeatCount(v.description), t)}</p>}
        </div>
        );
      })}
    </div>
  );
}

function PayPanel({ order, onPaid }: { order: Order; onPaid: () => void }) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const payInFlight = useRef(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false); // DECISIONS-3112 6.3, stored by LegalAcceptBox
  const [legalMsg, setLegalMsg] = useState<string | null>(null);
  const legalOk = () => legalGate(accepted, () => { setLegalMsg(t(legalAcceptTexts((order.items ?? []).map(i => i.vertical)).required)); focusLegalBox(order.id); });
  // y10: a slow or lost answer keeps the buttons locked and asks the true state again when the line is back
  const watch = usePayWatch(onPaid);
  const { waitingForLine, settled } = watch;
  const lostWith = useRef<Order | null>(null);
  useEffect(() => { if (waitingForLine && order !== lostWith.current) settled(); }, [order, waitingForLine, settled]); // the order was read again
  // IYZICO-CONTRACT 3.1: GET /api/payments/checkout-mode (no side effect) tells whether to show the TEST buttons or the hosted payment page.
  const mode = useCheckoutMode();
  const intentCreate = useCallback(
    async () => (await api.post<Intent>(`/api/payments/orders/${encodeURIComponent(order.id)}/intent`, {})).data,
    [order.id],
  );

  const pay = async (token: 'TEST_OK' | 'TEST_DECLINE') => {
    if (payInFlight.current) return;
    if (!legalOk()) return;
    payInFlight.current = true;
    setBusy(true);
    setMsg(null);
    if (!(await ensureInvoiceSaved(order.id))) { setBusy(false); payInFlight.current = false; return; } // DECISIONS-3112 7.1
    watch.start();
    try {
      const intent = (await api.post<Intent>(`/api/payments/orders/${encodeURIComponent(order.id)}/intent`, {})).data;
      const confirmed = (await api.post<Intent>(`/api/payments/intents/${encodeURIComponent(intent.id)}/confirm`, { paymentToken: token })).data;
      if (token === 'TEST_DECLINE' || confirmed.status === 'FAILED') {
        setMsg(t('TEST ÖDEME reddedildi. Tekrar deneyebilirsiniz.'));
        announce(t('TEST ÖDEME reddedildi. Tekrar deneyebilirsiniz.'), 'assertive');
      } else {
        // i5: the pay box disappears with the payment, so the focus would fall to the body; say it and focus the order
        announce(t('Ödeme tamamlandı. Siparişiniz onaylandı.'));
        setTimeout(() => focusHeading(document.getElementById(`order-status-${order.id}`)), 400);
      }
      watch.settled();
      onPaid();
    } catch (err) {
      // the payment may have gone through: reload the order first (a paid order then shows as confirmed)
      if (connectionErrorText(err)) { lostWith.current = order; watch.lost(); onPaid(); setMsg(t(RELOADED_AFTER_DROP_TEXT)); return; }
      watch.settled();
      setMsg(err instanceof ApiError ? t(splitErrorText(err)) : t('Ödeme başarısız'));
    } finally {
      setBusy(false);
      payInFlight.current = false;
    }
  };

  if (mode === null) return <p className="mt-3 text-xs text-on-surface-variant">{t('Ödeme seçenekleri hazırlanıyor…')}</p>;
  // i7: a short summary of this order in the reader's language above the box (the Turkish documents stay binding)
  const legalBox = <><OrderSummary order={{ ...order, items: (order.items ?? []).map(i => factItem(i, !order.shared)) } as SummaryOrder} /><LegalAcceptBox orderId={order.id} verticals={(order.items ?? []).map(i => i.vertical)} onChange={a => { setAccepted(a); if (a) setLegalMsg(null); }} />
    {legalMsg && !accepted && <p role="alert" className="text-xs font-semibold text-error" data-testid="legal-missing">{legalMsg}</p>}</>;
  if (mode === 'HOSTED_PAGE') return <div className="mt-3 space-y-2">{legalBox}<HostedPay guard={legalOk} invoiceOrderId={order.id} createIntent={async () => (await intentCreate()).id} /></div>;

  return (
    <div className="mt-3 space-y-2">
      {legalBox}
      <p className="rounded-lg bg-warning-container p-2 text-xs font-semibold text-on-warning-container">{t('TEST ÖDEME: gerçek kart bilgisi istenmez, para çekilmez.')}</p>
      <LiraPaymentNote />
      <div className="flex flex-wrap gap-2">
        <button disabled={busy || watch.checking} onClick={() => void pay('TEST_OK')} data-testid="pay-test-ok"
          className="min-h-11 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary disabled:opacity-50"><InvoicePayLabel orderId={order.id} suffix={` ${t('(TEST ÖDEME)')}`}>{t('Ödeme yap (TEST ÖDEME)')}</InvoicePayLabel></button>
        <button disabled={busy || watch.checking} onClick={() => void pay('TEST_DECLINE')}
          className="min-h-11 rounded-xl bg-surface-container px-4 py-2 text-sm font-semibold text-on-surface disabled:opacity-50">{t('Reddedilen test ödemesi')}</button>
      </div>
      {watch.checking && <p role="status" className="text-sm font-semibold text-on-surface" data-testid="pay-checking">{t('Ödemenizin sonucunu kontrol ediyoruz. Tekrar basmayın.')}</p>}
      {msg && <p className="text-xs text-error">{msg}</p>}
    </div>
  );
}

function CancelPanel({ order, onChanged, autoStart, onBack }: { order: Order; onChanged: () => void; autoStart?: boolean; onBack?: () => void }) {
  const { t, locale } = useT();
  const money = moneyIn(locale);
  const [preview, setPreview] = useState<CancellationPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  usePageShown(() => { setPreview(null); setMsg(null); }); // back on the page: no refund preview of the last visit
  // i5-3: focus into the block when it opens, back to "Siparişi iptal et" on Vazgeç, the result sentence is announced
  const trigger = useRef<HTMLButtonElement | null>(null);
  const block = useRef<HTMLParagraphElement | null>(null);
  const back = useRef(false);
  useEffect(() => {
    if (preview) block.current?.focus();
    else if (back.current) { back.current = false; trigger.current?.focus(); }
  }, [preview]);

  const loadPreview = async () => {
    setBusy(true);
    setMsg(null);
    try {
      setPreview((await api.get<CancellationPreview>(`/api/orders/${encodeURIComponent(order.id)}/cancellation-preview`)).data);
    } catch (err) {
      setMsg(err instanceof ApiError ? t(err.message) : t('İptal bilgisi alınamadı'));
    } finally {
      setBusy(false);
    }
  };

  // y5: opened from the "İptal et" choice: the refund sentence comes at once
  useEffect(() => { if (autoStart) void Promise.resolve().then(loadPreview); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const confirm = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api.post(`/api/orders/${encodeURIComponent(order.id)}/cancel`, {});
      const said = preview?.cancellable && order.status !== 'PENDING'
        ? payerRefundLine(preview.totalRefund, preview.payerRefunds, order.customerId, (v) => money(v, preview.currency), t)
          ?? cancelPreviewText(preview.totalRefund, preview.currency, preview.items, t)
        : '';
      setPreview(null);
      onChanged();
      announce(joinSentences(t('Sipariş iptal edildi.'), said));
      setTimeout(() => { const c = document.getElementById(`order-status-${order.id}`); if (c) { c.tabIndex = -1; c.focus(); } }, 300);
    } catch (err) {
      if (connectionErrorText(err)) { setPreview(null); onChanged(); setMsg(t(RELOADED_AFTER_DROP_TEXT)); return; }
      setMsg(err instanceof ApiError ? t(err.message) : t('İptal edilemedi'));
    } finally {
      setBusy(false);
    }
  };

  if (!preview) {
    return (
      <div className="mt-3 space-y-1">
        <button ref={trigger} type="button" disabled={busy} onClick={() => void loadPreview()} data-testid="cancel-button"
          className="min-h-11 rounded-xl bg-surface-container px-4 py-2 text-sm font-semibold text-error disabled:opacity-50">{t('Siparişi iptal et')}</button>
        {msg && <p role="alert" className="text-xs text-error">{msg}</p>}
      </div>
    );
  }
  return (
    <div className="mt-3 space-y-2 rounded-xl bg-surface-container p-3" data-testid="cancel-confirm">
      {preview.cancellable ? (
        <p ref={block} tabIndex={-1} className="text-sm font-semibold text-on-surface outline-none" data-testid="refund-preview">
          {order.status === 'PENDING' ? t(ORDER_SUMMARY_TEXTS.unpaid)
            : joinSentences(payerRefundLine(preview.totalRefund, preview.payerRefunds, order.customerId, (v) => money(v, preview.currency), t)
              ?? cancelPreviewText(preview.totalRefund, preview.currency, preview.items, t),
              order.items?.some(i => (i.serviceFeeAmount ?? 0) > 0) ? t(SERVICE_FEE_NOT_REFUNDED) : null)}
        </p>
      ) : (
        <p ref={block} tabIndex={-1} className="text-sm font-semibold text-error outline-none">{cancelBlockedText(preview.blockedReason, t)}</p>
      )}
      <div className="flex gap-2">
        {preview.cancellable && (
          <button type="button" disabled={busy} onClick={() => void confirm()} data-testid="cancel-confirm-button"
            className="min-h-11 rounded-xl bg-error px-4 py-2 text-sm font-semibold text-on-error disabled:opacity-50">{t('İptali onayla')}</button>
        )}
        <button type="button" disabled={busy} onClick={() => { if (onBack) { setPreview(null); onBack(); return; } back.current = true; setPreview(null); }}
          className="min-h-11 rounded-xl bg-surface-container-lowest px-4 py-2 text-sm font-semibold text-on-surface">{t('Vazgeç')}</button>
      </div>
      {msg && <p role="alert" className="text-xs text-error">{msg}</p>}
    </div>
  );
}

interface FlightCheckin { orderItemId: string; seatNumber: string | null; status: string }

const isDuffelItem = (item: OrderItem) => item.vertical === 'FLIGHT' && item.flight?.supplier === 'DUFFEL';
/** hog 01.01: arrival at the arrival airport's own hour, stops from the segments (same words as the offer page). */
const flightLine = (item: OrderItem, t: TFn): string | null => (item.flight
  ? orderFlightText(item.flight, isDuffelItem(item) && !item.flight.segments?.length ? '' : stopsText(item.flight.segments, t), !isDuffelItem(item), t) : null);

/** HOTEL, CAR or BUS item of a multi-item order: quote (refund line), then "İptali onayla" (ITEM-CANCEL-CONTRACT 2.1). */
function ItemCancelPanel({ order, item, onChanged, autoStart, onBack }: { order: Order; item: OrderItem; onChanged: () => void; autoStart?: boolean; onBack?: () => void }) {
  const { t, locale } = useT();
  const money = moneyIn(locale);
  const toast = useToast();
  const room = splitRoomOf(order.items, item);
  const roomTexts = room ? roomCancelTexts(room, t) : null;
  const [refund, setRefund] = useState<number | null>(null);
  const [payers, setPayers] = useState<PayerRefund[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  usePageShown(() => { setRefund(null); setPayers(null); setMsg(null); });
  // i5-3: same focus path as the order cancel: into the refund sentence, back to the button on Vazgeç
  const itemTrigger = useRef<HTMLButtonElement | null>(null);
  const itemBlock = useRef<HTMLParagraphElement | null>(null);
  const itemBack = useRef(false);
  useEffect(() => {
    if (refund !== null) itemBlock.current?.focus();
    else if (itemBack.current) { itemBack.current = false; itemTrigger.current?.focus(); }
  }, [refund]);
  const fail = (err: unknown, fallback: string) => (err instanceof ApiError ? flightErrorMessage(err.code, err.message || fallback, t) : fallback);
  const loadQuote = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const q = (await getCancelQuote(order.id, item.id)).data as CancelQuote & { payerRefunds?: PayerRefund[] | null };
      setPayers(q.payerRefunds ?? null);
      setRefund(q.refundTry ?? 0);
    } catch (err) {
      setRefund(null);
      setMsg(fail(err, t('İade tutarı alınamadı.')));
    } finally {
      setBusy(false);
    }
  };
  // y5: opened from the "İptal et" choice: the refund sentence comes at once
  useEffect(() => { if (autoStart) void Promise.resolve().then(loadQuote); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const confirm = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await cancelItemNow(order.id, item.id);
      const said = refund !== null ? (payerRefundLine(refund, payers, order.customerId, (v) => money(v, order.currency), t) ?? itemRefundLine(refund, money(refund, order.currency), t)) : '';
      setRefund(null);
      toast.success(roomTexts?.toast ?? t(itemCancelToast(item.vertical)));
      if (said) announce(said); // the toast says the cancel itself
      setTimeout(() => { const c = document.getElementById(`order-status-${order.id}`); if (c) { c.tabIndex = -1; c.focus(); } }, 300);
      onChanged();
    } catch (err) {
      if (connectionErrorText(err)) { setRefund(null); onChanged(); setMsg(t(RELOADED_AFTER_DROP_TEXT)); return; }
      setMsg(fail(err, t('İptal edilemedi.')));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-1 space-y-1" data-testid="item-cancel">
      {refund === null && (
        <button ref={itemTrigger} type="button" disabled={busy} onClick={() => void loadQuote()} data-testid="item-cancel-quote"
          className="min-h-11 rounded-xl border border-error px-4 py-2 text-sm font-semibold text-error active:bg-error-container disabled:opacity-50">
          {busy ? t('İade tutarı hesaplanıyor...') : roomTexts?.label ?? t(itemCancelLabel(item.vertical))}
        </button>
      )}
      {refund !== null && (
        <div className="space-y-1 rounded-lg bg-surface-container p-3" data-testid="item-cancel-quote-block">
          <p ref={itemBlock} tabIndex={-1} className="font-semibold text-on-surface outline-none">{payerRefundLine(refund, payers, order.customerId, (v) => money(v, order.currency), t)
            ?? itemRefundLine(refund, money(refund, order.currency), t)}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void confirm()} data-testid="item-cancel-confirm"
              className="min-h-11 rounded-xl bg-error px-4 py-2 text-sm font-semibold text-on-error active:opacity-80 disabled:opacity-50">{busy ? t('İşleniyor...') : roomTexts?.confirm ?? t(ITEM_CANCEL_CONFIRM)}</button>
            <button type="button" disabled={busy} onClick={() => { if (onBack) { setRefund(null); setMsg(null); onBack(); return; } itemBack.current = true; setRefund(null); setMsg(null); }}
              className="min-h-11 rounded-xl bg-surface-container-lowest px-4 py-2 text-sm font-semibold text-on-surface active:bg-surface-container-high">{t(ITEM_CANCEL_BACK)}</button>
          </div>
        </div>
      )}
      {msg && <p role="alert" className="text-error" data-testid="item-cancel-msg">{msg}</p>}
    </div>
  );
}

/**
 * y5 (Okan): one "İptal et" instead of "Siparişi iptal et" next to "Bu bileti iptal et" and "Bu oteli iptal et". It opens the
 * choice (whole order or one item, split rooms with their room texts); the choice starts the same refund step as before, with
 * the same focus path (into the refund sentence; Vazgeç goes back to the choice, Vazgeç there back to "İptal et").
 */
function CancelChooser({ order, items, whole, onChanged }: { order: Order; items: OrderItem[]; whole: boolean; onChanged: () => void }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const first = useRef<HTMLButtonElement | null>(null);
  const toTrigger = useRef(false);
  useEffect(() => {
    if (open && !choice) first.current?.focus();
    else if (!open && toTrigger.current) { toTrigger.current = false; trigger.current?.focus(); }
  }, [open, choice]);
  if (whole && items.length === 0) return <CancelPanel order={order} onChanged={onChanged} />;
  if (!whole && items.length === 1) return <ItemCancelPanel order={order} item={items[0]} onChanged={onChanged} />;
  const back = () => setChoice(null);
  const picked = items.find(i => i.id === choice);
  if (choice === 'ORDER') return <CancelPanel order={order} onChanged={onChanged} autoStart onBack={back} />;
  if (picked) return <ItemCancelPanel order={order} item={picked} onChanged={onChanged} autoStart onBack={back} />;
  const label = (i: OrderItem) => {
    const room = splitRoomOf(order.items, i);
    return room ? roomCancelTexts(room, t).label : `${t(itemCancelLabel(i.vertical))}: ${displayItemText(i.description, t).split(',')[0]}`;
  };
  return (
    <div className="mt-3 space-y-2" data-testid="cancel-chooser">
      {!open ? (
        <button ref={trigger} type="button" onClick={() => setOpen(true)} data-testid="cancel-button"
          className="min-h-11 rounded-xl bg-surface-container px-4 py-2 text-sm font-semibold text-error">{t('İptal et')}</button>
      ) : (
        <div role="group" aria-label={t('Neyi iptal etmek istiyorsunuz?')} className="space-y-2 rounded-xl bg-surface-container p-3">
          <p className="text-sm font-semibold text-on-surface">{t('Neyi iptal etmek istiyorsunuz?')}</p>
          <div className="flex flex-col gap-2">
            {whole && (
              <button ref={first} type="button" onClick={() => setChoice('ORDER')} data-testid="cancel-choice-order"
                className="min-h-11 rounded-xl border border-error px-4 py-2 text-left text-sm font-semibold text-error">{t('Tüm siparişi iptal et')}</button>
            )}
            {items.map((i, k) => (
              <button key={i.id} ref={!whole && k === 0 ? first : undefined} type="button" onClick={() => setChoice(i.id)} data-testid="cancel-choice-item"
                className="min-h-11 rounded-xl border border-error px-4 py-2 text-left text-sm font-semibold text-error">{label(i)}</button>
            ))}
          </div>
          <button type="button" onClick={() => { toTrigger.current = true; setOpen(false); }}
            className="min-h-11 rounded-xl bg-surface-container-lowest px-4 py-2 text-sm font-semibold text-on-surface">{t('Vazgeç')}</button>
        </div>
      )}
    </div>
  );
}

/** Ticketed DUFFEL item: PNR, e-tickets, segments, airline notices and the two step cancel (quote, then confirm that quote). No QR, no Waylo check-in. */
function DuffelItemPanel({ order, item, canCancel, onChanged }: { order: Order; item: OrderItem; canCancel: boolean; onChanged: () => void }) {
  const { t } = useT();
  const f = item.flight;
  const [quote, setQuote] = useState<CancelQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  usePageShown(() => { setQuote(null); setMsg(null); });
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!quote) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [quote]);
  if (!f) return null;
  const ticketLine = eTicketText(f, item.testMode, t);
  const left = quote ? secondsLeft(quote.expiresAt, now) : 0;
  const fail = (err: unknown, fallback: string) => (err instanceof ApiError ? flightErrorMessage(err.code, err.message || fallback, t) : fallback);
  const loadQuote = async (note?: string) => {
    setBusy(true);
    setMsg(note ?? null);
    try {
      const res = await getCancelQuote(order.id, item.id);
      setQuote(res.data);
      setNow(Date.now());
    } catch (err) {
      setQuote(null);
      setMsg(fail(err, t('İade tutarı alınamadı.')));
    } finally {
      setBusy(false);
    }
  };
  const confirm = async () => {
    if (!quote) return;
    setBusy(true);
    setMsg(null);
    try {
      await confirmItemCancel(order.id, item.id, quote.quoteId);
      setQuote(null);
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'REFUND_QUOTE_EXPIRED') {
        setBusy(false);
        await loadQuote(fail(err, ''));
        return;
      }
      if (connectionErrorText(err)) { setQuote(null); onChanged(); setMsg(t(RELOADED_AFTER_DROP_TEXT)); return; }
      setMsg(fail(err, t('Bilet iptal edilemedi.')));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-1 space-y-1" data-testid="duffel-item">
      {f.pnr && <p>PNR: {f.pnr}<TermHelp term="PNR" /></p>}
      {ticketLine && <p data-testid="eticket-numbers">{ticketLine}</p>}
      {orderPassengerLines(f.passengers, t).map(l => <p key={l} data-testid="order-passenger">{l}</p>)}
      {f.segments && f.segments.length > 0 && (
        <ul className="space-y-0.5" data-testid="duffel-segments">
          {f.segments.map(s => (
            <li key={`${s.flightNumber}-${s.departureTime}`} className="num">
              {s.carrierName ? `${s.carrierName} ` : ''}{s.flightNumber}: {s.departureAirport} {fmt(s.departureLocal || s.departureTime)} - {s.arrivalAirport} {fmt(s.arrivalLocal || s.arrivalTime)}
            </li>
          ))}
        </ul>
      )}
      {order.status === 'CONFIRMED' && <p data-testid="airline-checkin">{t(CHECKIN_AIRLINE_TEXT)}</p>}
      <p data-testid="duffel-rules-notice">
        {AIRLINE_RULES_NOTICE_BEFORE}
        {f.conditionsOfCarriageUrl
          ? <a href={f.conditionsOfCarriageUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline">{AIRLINE_RULES_NOTICE_LINK}</a>
          : AIRLINE_RULES_NOTICE_LINK}
        {AIRLINE_RULES_NOTICE_AFTER} <Link href={PRIVACY_PATH} className="text-primary underline">{KVKK_LINK_TEXT}</Link>
      </p>
      {canCancel && !quote && (
        <button type="button" disabled={busy} onClick={() => void loadQuote()} data-testid="duffel-cancel-quote"
          className="min-h-11 rounded-xl border border-error px-4 py-2 text-sm font-semibold text-error disabled:opacity-50">
          {busy ? t('İade tutarı hesaplanıyor...') : t('Bileti iptal et')}
        </button>
      )}
      {quote && (
        <div className="space-y-1 rounded-lg bg-surface-container p-3" data-testid="duffel-quote">
          <p className="font-semibold text-on-surface">{refundQuoteText(quote, t)}</p>
          <p className={left === 0 ? 'text-error' : ''}>{left === 0 ? t('İade teklifinin süresi doldu.') : t('Teklif {left} daha geçerli.', { left: formatCountdown(left) })}</p>
          <div className="flex flex-wrap gap-2">
            {left === 0
              ? <button type="button" disabled={busy} onClick={() => void loadQuote()} className="min-h-11 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary disabled:opacity-50">{t('Tutarı yeniden hesapla')}</button>
              : <button type="button" disabled={busy} onClick={() => void confirm()} data-testid="duffel-cancel-confirm" className="min-h-11 rounded-xl bg-error px-4 py-2 text-sm font-semibold text-on-error disabled:opacity-50">{busy ? t('İşleniyor...') : t('İptali onayla')}</button>}
            <button type="button" disabled={busy} onClick={() => { setQuote(null); setMsg(null); }} className="min-h-11 rounded-xl bg-surface-container-lowest px-4 py-2 text-sm font-semibold text-on-surface">{t('Vazgeç')}</button>
          </div>
        </div>
      )}
      {msg && <p className="text-error" data-testid="duffel-cancel-msg">{msg}</p>}
    </div>
  );
}

function FlightCheckinPanel({ item, checkin, unknown, onDone }: { item: OrderItem; checkin: FlightCheckin | undefined; unknown?: boolean; onDone: () => void }) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  if (!item.flight) return null;
  if (checkin) {
    return <p className="font-semibold text-success" data-testid="checkin-done">{checkinDoneText(checkin.seatNumber ?? item.flight.seatNumber, t)}</p>;
  }
  // The check-in list could not be loaded: never offer a fresh check-in as if none existed (it may already be done).
  if (unknown) {
    return (
      <div className="mt-1 space-y-1" data-testid="checkin-unknown">
        <p className="text-xs text-on-surface-variant">{t('Check-in durumu yüklenemedi.')}</p>
        <button type="button" onClick={onDone} className="text-xs font-medium text-primary underline">{t('Tekrar dene')}</button>
      </div>
    );
  }
  const win = checkinWindow(item.flight.departureAt ?? '', now, item.flight.supplier, !!item.cancelOutcome, false, t);
  const run = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api.post(`/api/checkins/order-items/${encodeURIComponent(item.id)}`, {});
      onDone();
    } catch (err) {
      setMsg(err instanceof ApiError ? t(err.message) : t('Check-in yapılamadı'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-1 space-y-1">
      <button type="button" disabled={!win.open || busy} onClick={() => void run()} data-testid="checkin-button"
        className="min-h-11 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary disabled:opacity-50">Online check-in</button>
      {!win.open && win.reason && <p className="text-xs text-on-surface-variant" data-testid="checkin-reason">{win.reason}</p>}
      {msg && <p className="text-xs text-error">{msg}</p>}
    </div>
  );
}

/** y5: "Bize yazın" under a refund opens this order's support form with the item and a subject already filled in. */
const SUPPORT_PREFILL_EVENT = 'waylo:support-prefill';

function SupportCasePanel({ order }: { order: Order }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [itemId, setItemId] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ subject: string | null; message: string | null }>({ subject: null, message: null });
  const [msg, setMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [receipt, setReceipt] = useState<string | null>(null);

  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onPrefill = (e: Event) => {
      const d = (e as CustomEvent<{ orderId: string; itemId?: string; subject?: string }>).detail;
      if (!d || d.orderId !== order.id) return;
      setOpen(true); setDone(false);
      if (d.itemId) setItemId(d.itemId);
      if (d.subject) setSubject(d.subject);
      window.setTimeout(() => { panel.current?.scrollIntoView({ block: 'center' }); panel.current?.querySelector<HTMLElement>('textarea, input')?.focus(); }, 0);
    };
    window.addEventListener(SUPPORT_PREFILL_EVENT, onPrefill);
    return () => window.removeEventListener(SUPPORT_PREFILL_EVENT, onPrefill);
  }, [order.id]);

  const submit = async () => {
    const v = validateNewCase(subject, message);
    setErrors(v);
    if (v.subject || v.message) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await supportApi.open({ orderId: order.id, ...(itemId ? { orderItemId: itemId } : {}), subject: subject.trim(), message: message.trim() });
      const created = unwrapBody<{ id?: string; createdAt?: string } | undefined>(res);
      setDone(true);
      setReceipt(created?.id ? expectedReplyText(created.createdAt ? new Date(created.createdAt) : new Date(), created.id.slice(0, 8), t) : null);
      setOpen(false);
      setSubject('');
      setMessage('');
    } catch (err) {
      setMsg(err instanceof ApiError ? t(err.message) : t('Talep oluşturulamadı'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={panel} className="mt-3 space-y-2">
      {done && <p className="text-xs font-semibold text-success" data-testid="support-case-success">{t('Destek talebiniz oluşturuldu. Yanıtları Destek sayfasından takip edebilirsiniz.')}</p>}
      {done && receipt && <p className="text-xs text-on-surface-variant" data-testid="support-case-expected">{receipt}</p>}
      {!open ? (
        <button type="button" onClick={() => { setOpen(true); setDone(false); }} data-testid="support-case-open"
          className="min-h-11 rounded-xl bg-surface-container px-4 py-2 text-sm font-semibold text-on-surface">{t('Destek talebi aç')}</button>
      ) : (
        <div className="space-y-2 rounded-xl bg-surface-container p-3" data-testid="support-case-form">
          {(order.items?.length ?? 0) > 0 && (
            <Field label={t('Kalem (isteğe bağlı)')}>
              <select className={inputClass} value={itemId} onChange={e => setItemId(e.target.value)} data-testid="support-case-item">
                <option value="">{t('Tüm sipariş')}</option>
                {order.items?.map(i => <option key={i.id} value={i.id}>{displayItemText(i.description, t)}</option>)}
              </select>
            </Field>
          )}
          <Field label={t('Konu')} error={errors.subject ? t(errors.subject) : null}>
            <input className={inputClass} maxLength={SUBJECT_MAX} value={subject} onChange={e => setSubject(e.target.value)} data-testid="support-case-subject" />
          </Field>
          <Field label={t('Mesaj')} error={errors.message ? t(errors.message) : null}>
            <textarea className={inputClass} rows={3} maxLength={BODY_MAX} value={message} onChange={e => setMessage(e.target.value)} data-testid="support-case-message" />
          </Field>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => void submit()} data-testid="support-case-submit"
              className="min-h-11 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary disabled:opacity-50">{t('Gönder')}</button>
            <button type="button" disabled={busy} onClick={() => setOpen(false)}
              className="rounded-xl bg-surface-container-lowest px-4 py-2 text-sm font-semibold text-on-surface">{t('Vazgeç')}</button>
          </div>
          {msg && <p className="text-xs text-error">{msg}</p>}
        </div>
      )}
    </div>
  );
}

function OrderCard({ order, onChanged, reviewable, onReviewed, allOrders = [], changes = [] }: { order: Order; onChanged: () => void; reviewable: ReviewableItem[]; onReviewed: () => void; allOrders?: Order[]; changes?: DateChangeView[] }) {
  const { t, locale } = useT();
  const money = moneyIn(locale);
  const [testMode, setTestMode] = useState(false);
  const busRule = usePlatformPolicies().BUS;
  const [testModeUnknown, setTestModeUnknown] = useState(false);
  const [vouchers, setVouchers] = useState<Voucher[] | null>(null);
  const [reviewedScores, setReviewedScores] = useState<Record<string, number>>({});
  const [checkins, setCheckins] = useState<FlightCheckin[] | null>([]);
  const loadCheckins = useCallback(() => {
    api.get<FlightCheckin[]>('/api/checkins/me').then(r => setCheckins(r.data)).catch(() => setCheckins(null));
  }, []);

  // undefined = loading, null = this order is not split
  const [split, setSplit] = useState<SplitView | null | undefined>(orderIsSplit(order) ? undefined : null);
  const wantsSplit = orderIsSplit(order);
  const loadSplit = useCallback(() => {
    if (!wantsSplit) return;
    splitApi.get(order.id).then(r => setSplit(r.data ?? null)).catch(() => setSplit(null));
  }, [order.id, wantsSplit]);
  useEffect(() => { loadSplit(); }, [loadSplit]);
  const refreshAll = () => { loadSplit(); onChanged(); };
  const isOwner = !order.shared;
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (order.status !== 'PENDING' || !order.holdExpiresAt) return;
    const id = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(id);
  }, [order.status, order.holdExpiresAt]);
  const payLeft = payTimeLeft(order.status, order.holdExpiresAt, nowMs, t);
  const splitExpiredReason = expiredSplitReason(order.status, order.holdExpiresAt, nowMs);
  useEffect(() => {
    if (order.status !== 'CONFIRMED' || !order.items?.some(i => i.vertical === 'FLIGHT')) return;
    loadCheckins();
  }, [order.status, order.items, loadCheckins]);

  useEffect(() => {
    // 12.15: a split order has no single payment to ask (404); every share runs on the provider of checkout-mode, so that one says TEST
    if (wantsSplit && (order.status === 'PENDING' || order.status === 'CONFIRMED')) {
      hostedPayApi.mode().then(r => { setTestMode(r.data?.testMode === true); setTestModeUnknown(false); }).catch(() => setTestModeUnknown(true));
      return;
    }
    if (order.status !== 'CONFIRMED' || wantsSplit) return;
    api.get<OrderPayment>(`/api/payments/orders/${encodeURIComponent(order.id)}`)
      .then(r => { setTestMode(!!r.data.intent?.testMode); setTestModeUnknown(false); })
      .catch(() => setTestModeUnknown(true));
  }, [order.id, order.status, wantsSplit]);

  return (
    <div className="scroll-mt-24 rounded-xl bg-surface-container-lowest p-4 shadow-sm" id={`order-${order.id}`} data-testid="order-card" data-order-id={order.id}>
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-on-surface"><span className="num" title={order.id} data-testid="order-code">#{order.id.slice(0, 8)}</span>
          <button type="button" className="ml-1 inline-flex h-11 w-11 items-center justify-center rounded-full align-middle text-on-surface-variant hover:bg-surface-container"
            aria-label={t('Sipariş numarasını kopyala')} onClick={() => { void navigator.clipboard?.writeText(order.id); }}>
            <span aria-hidden="true" className="material-symbols-outlined text-base">content_copy</span>
          </button>
          {order.shared && order.ownerDisplayName && (
            <span className="ml-2 rounded-full bg-secondary-container px-2 py-0.5 text-[10px] font-bold text-on-secondary-container" data-testid="shared-badge">{t('Paylaşılan')} · {order.ownerDisplayName}</span>
          )}
        </span>
        <span id={`order-status-${order.id}`} className="text-xs text-on-surface-variant outline-none">{t(orderStatusText(order.status))}</span>
      </div>
      <p className="mt-2 text-lg font-bold text-primary">{money(order.totalAmount, order.currency)}{order.currency === 'TRY' && <> <ApproxForeign amount={order.totalAmount} /></>}</p>
      {perPersonText(order.totalAmount, orderPeople(order.items ?? []), order.currency, t, locale) && (
        <p className="text-xs text-on-surface-variant" data-testid="order-per-person">{perPersonText(order.totalAmount, orderPeople(order.items ?? []), order.currency, t, locale)}</p>
      )}
      {orderBalance(order) && <p className="num text-xs text-on-surface-variant" data-testid="order-balance">{orderBalanceText(orderBalance(order)!, v => money(v, order.currency), t)}</p>}
      {(order.status === 'CONFIRMED' || order.status === 'CANCELLED' || order.items?.some(i => (i.loyaltyPoints ?? 0) > 0)) && order.currency === 'TRY' && (
        <OrderLoyaltyLines orderId={order.id} order={order} />
      )}
      {order.items && order.items.map(item => (
        <div key={item.id} className="mt-1 text-xs text-on-surface-variant">
          {(() => { const room = splitRoomOf(order.items, item); return room ? <p className="font-semibold" data-testid="split-room-label">{room.guest ? t('{n}. oda, {guest}', { n: room.number, guest: room.guest }) : t('{n}. oda', { n: room.number })}</p> : null; })()}
          <p>{displayItemText(item.description, t)}</p>
          {/* i1-3: from 2 travellers a small price per person next to the item's total (never in its place) */}
          {perPersonText(item.netAmount ?? item.subtotal, itemPeople(item), item.currency, t, locale) && (
            <p className="num" data-testid="item-per-person">{money(item.netAmount ?? item.subtotal, item.currency)} · {perPersonText(item.netAmount ?? item.subtotal, itemPeople(item), item.currency, t, locale)}</p>
          )}
          {item.discountAmount != null && item.discountAmount > 0 && item.grossAmount != null && item.netAmount != null && (
            <p data-testid="item-breakdown" className="num">
              {t('Fiyat')}: {money(item.grossAmount, item.currency)} · {t('İndirim')}{item.promoCode ? ` (${item.promoCode})` : ''}: -{money(item.discountAmount, item.currency)} · {t('Ödenen')}: {money(item.netAmount, item.currency)}
              {item.taxAmount != null && ` · ${t('Vergi dahil')}: ${money(item.taxAmount, item.currency)}`}
            </p>
          )}
          {/* live run 31.12: a cancelled item shows its outcome (below), not the rule that no longer applies */}
          {order.status !== 'CANCELLED' && !item.cancelOutcome && <p data-testid="item-policy">{t('İptal koşulu')}: {orderItemPolicyText(item, new Date(), t)}{item.freeCancellationUntil && new Date(item.freeCancellationUntil) > new Date() ? ownHourSuffix(item.freeCancellationUntil, t, locale) : ''}</p>}
          {/* y5: a refunded item keeps no tax line of a price nobody pays any more */}
          {taxLinesText(item.taxLines, item.currency) && (item.cancelOutcome && (item.refundAmount ?? 0) > 0
            ? <p data-testid="item-tax-lines" className="num">{t('Vergiler dahil')}: {t('iade edildi')}</p>
            : <p data-testid="item-tax-lines" className="num">{t('Vergiler dahil')}: {taxLinesText(item.taxLines, item.currency, t, locale)}</p>)}
          {item.taxLines?.some(l => l.type === 'KONAKLAMA_VERGISI') && <p className="text-xs" data-testid="accommodation-tax-explain">{t(ACCOMMODATION_TAX_EXPLAIN)}</p>}
          {item.taxNote && <p data-testid="item-tax-note">{item.taxNote}</p>}
          <OrderItemSeller item={factItem(item, isOwner)} />
          {item.cancelOutcome && (
            <p data-testid="item-cancel-outcome">
              {cancelledItemPrefix(order.status, item.cancelOutcome, t)}{itemOutcomeText(item.cancelOutcome, money(item.refundAmount ?? 0, item.currency), item.openTicketCode, t)}
            </p>
          )}
          {item.cancelOutcome === 'REFUND' && (item.refundAmount ?? 0) > 0 && (
            <p data-testid="item-refund-sent" className="text-xs">
              {refundSentText(item.cancelledAt, t)}{' '}
              <button type="button" className="font-medium text-primary underline"
                onClick={() => window.dispatchEvent(new CustomEvent(SUPPORT_PREFILL_EVENT, { detail: { orderId: order.id, itemId: item.id, subject: t('İadem kartıma yansımadı') } }))}>
                {t('Bize yazın')}
              </button>
            </p>
          )}
          {isOwner && order.status === 'CONFIRMED' && !item.cancelOutcome && REBOOK_VERTICALS.includes(item.vertical) && (
            <DateChangePanel orderId={order.id} item={item} orders={allOrders} openChange={changes.find(c => c.oldItemId === item.id) ?? null}
              money={v => money(v, order.currency)} onChanged={onChanged} />
          )}
          {item.vertical === 'BUS' && item.fulfillmentRef && canShowTicket(order.status, item) && (isOwner
            ? <><BusETicketView bookingId={item.fulfillmentRef} rule={busRule} /><BusPlateLine orderId={order.id} itemId={item.id} /></>
            // i1: the e-ticket (passenger list, PNR) belongs to the owner; a payer boards with the order's QR (SPLIT-BILL 2.6)
            // i1-3: what is true for the payer: his seats and the code on this page; only the PDF is with the owner
            : <p className="text-sm text-on-surface" data-testid="bus-eticket-owner-note">{[
                busSeatsOf(item.description) ? t('Koltuk: {seats}.', { seats: busSeatsOf(item.description) as string }) : '',
                t('Binişte bu sayfadaki karekodu ya da kısa kodu gösterin.'),
                order.ownerDisplayName ? t("E-bilet PDF'i sipariş sahibinde ({owner}).", { owner: order.ownerDisplayName }) : t("E-bilet PDF'i sipariş sahibinde."),
              ].filter(Boolean).join(' ')}</p>)}
          {item.vertical === 'CAR' && item.fulfillmentRef && <CarLicenceWaitNote rentalId={item.fulfillmentRef} />}
          {item.vertical === 'CAR' && <p className="mt-1 text-xs"><Link href={CAR_DEPOSIT_HELP_PATH} className="text-primary underline" data-testid="order-car-deposit-help">{t(CAR_DEPOSIT_HELP_LINK)}</Link></p>}
          {item.vertical === 'TOUR' && [...tourOrderLines(item, t, locale), ...tourSaleLines(t, item.tourSale, locale)].map(l => <p key={l} data-testid="item-tour-line">{l}</p>)}
          {item.vertical === 'TOUR' && item.tourDeparture && departureMinimumLines(item.tourDeparture, t, d => dayMonthYearText(d, locale)).map(l => <p key={l} data-testid="item-tour-minimum">{l}</p>)}
          {item.vertical === 'FLIGHT' && item.flight && (
            <>
              <p>{t('Yolcu')}: {item.flight.passengerFirstName} {item.flight.passengerLastName}</p>
              {carrierAgentLines(item.flight.airline || airlineFromFlightNumber(item.flight.flightNumber), t, item.flight.supplier).map(l => <p key={l} data-testid="item-carrier-agent">{l}</p>)}
              {item.serviceFeeAmount != null && item.serviceFeeAmount > 0 && (
                <p data-testid="item-service-fee" className="num">{t('Hizmet bedeli')}: {money(item.serviceFeeAmount, item.currency)} ({t(FEE_ITEM_NOTE)})</p>
              )}
              {flightLine(item, t) && <p data-testid="item-travel-time">{flightLine(item, t)}</p>}
              {item.flight.pnr && item.flight.ticketNumber && !isDuffelItem(item) && <p>PNR: {item.flight.pnr} · {t('E-bilet')}: {item.flight.ticketNumber}<TermHelp term="PNR" /></p>}
              {isDuffelItem(item) && item.testMode === true && <p data-testid="item-test-mode" className="font-semibold text-on-tertiary-container">{t(TEST_MODE_BADGE)}</p>}
              {isDuffelItem(item) && ticketingFailedText(item) && <p data-testid="item-ticketing-failed" className="font-medium text-error">{ticketingFailedText(item, t)}</p>}
              {isDuffelItem(item) && isTicketingPending(item) && <p data-testid="item-ticketing-pending" className="font-medium text-on-surface">{t(TICKETING_PENDING_TEXT)}</p>}
              {isDuffelItem(item) && (
                <DuffelItemPanel order={order} item={item} onChanged={onChanged}
                  canCancel={isOwner && split?.status !== 'OPEN' && order.status === 'CONFIRMED' && !item.cancelOutcome && !isTicketingPending(item) && item.ticketingStatus !== 'FAILED'} />
              )}
              {order.status === 'CONFIRMED' && !isDuffelItem(item) && (
                <FlightCheckinPanel item={item} checkin={checkins?.find(c => c.orderItemId === item.id)} unknown={checkins === null} onDone={loadCheckins} />
              )}
            </>
          )}
          {item.vertical === 'HOTEL' && reviewedScores[item.id] != null && (
            <p className="font-semibold text-on-surface" data-testid="review-done">{t('Değerlendirmeniz alındı')}: {reviewedScores[item.id]}/5</p>
          )}
          {item.vertical === 'HOTEL' && reviewable.filter(r => r.orderItemId === item.id).map(r => (
            <ReviewForm key={r.orderItemId} item={r} onDone={score => { setReviewedScores(m => ({ ...m, [r.orderItemId]: score })); onReviewed(); }} />
          ))}
          {item.vertical === 'CAR' && item.pickupAt && item.returnAt && (
            <p>{t('Alış')}: {formatOffsetDateTime(item.pickupAt)} - {t('Teslim')}: {formatOffsetDateTime(item.returnAt)}</p>
          )}
          {item.vertical === 'CAR' && order.status === 'CONFIRMED' && <CarReturnPanel orderId={order.id} itemId={item.id} />}
          {order.status === 'CONFIRMED' && !item.cancelOutcome && <AddToCalendar item={item} orderCode={order.id.slice(0, 8).toUpperCase()} />}
          {item.vertical === 'BUS' && orderTravelText(item.pickupAt, item.returnAt, 'bus') && (
            <p data-testid="item-travel-time">{orderTravelText(item.pickupAt, item.returnAt, 'bus', t)}</p>
          )}
        </div>
      ))}
      <CompanyCancelHelp items={order.items} orderId={isOwner ? order.id : undefined} orderStatus={order.status} cancelButton={d => canCancelSingleItem(order.status, order.items, d as OrderItem, isOwner, split?.status === 'OPEN') ? <ItemCancelPanel order={order} item={d as OrderItem} onChanged={onChanged} /> : null} />
      {order.status === 'PENDING' && order.holdExpiresAt && (
        <p className="text-xs font-medium text-error" data-testid="order-pay-left">
          {payLeft ?? t('Ödeme süresi doldu')} {payUntilText(`${fmt(order.holdExpiresAt)}${ownHourSuffix(order.holdExpiresAt, t, locale)}`, t)}
        </p>
      )}
      <LocalTimeNote />
      {order.status === 'PENDING' && isOwner && split === null && splitExpiredReason && (
        <p className="text-xs text-on-surface-variant" data-testid="split-expired-reason">{t(splitExpiredReason)}</p>
      )}
      {order.status === 'EXPIRED' && (
        <p className="text-xs text-on-surface-variant" data-testid="order-expired-note">
          {t('Ödeme süresi içinde tamamlanmadığı için rezervasyon tutmaları sona erdi. Ödeme yapılamaz, lütfen yeniden arama yapın.')}
        </p>
      )}
      <OrderPackageChip packageId={order.curatedPackageId} />
      <p className="num text-xs text-on-surface-variant">{new Date(order.createdAt).toLocaleDateString(locale, { timeZone: 'Europe/Istanbul' })}</p>
      {split?.status === 'OPEN' && testMode && <p className="rounded-lg bg-warning-container p-2 text-xs font-semibold text-on-warning-container" data-testid="split-test-banner">{t('TEST ÖDEME: gerçek kart bilgisi istenmez, para çekilmez.')}</p>}
      {split && <SplitPanel orderId={order.id} verticals={(order.items ?? []).map(i => i.vertical)} split={split} isOwner={isOwner} onChanged={refreshAll} />}
      {order.status === 'PENDING' && isOwner && split === null && !splitExpiredReason && (
        <SplitCreate orderId={order.id} total={order.totalAmount} currency={order.currency} items={order.items} onCreated={refreshAll} />
      )}
      {isOwner && <OrderSpecialRequests order={order} onChanged={refreshAll} />}
      {(order.items ?? []).filter(i => i.vertical === 'HOTEL' && i.hotelId).map(i => <div key={`pet-${i.id}`} className="mt-3"><HotelPetRuleBlock compact hotelId={i.hotelId} /></div>)}
      {(order.status === 'PENDING' || order.status === 'CONFIRMED') && <OrderInvoiceBlock orderId={order.id} owner={isOwner} status={order.status} />}
      {(order.status === 'PENDING' || order.status === 'CONFIRMED') && <CostCodeField orderId={order.id} owner={isOwner} />}
      {order.status === 'CONFIRMED' && <InvoiceIssuerLine items={(order.items ?? []).map(i => factItem(i, !order.shared))} />}
      {order.status === 'CONFIRMED' && <PaidOrderActions orderId={order.id} owner={isOwner} items={order.items ?? []} />}
      {order.status === 'PENDING' && isOwner && split === null && <PayPanel order={order} onPaid={onChanged} />}
      {isOwner && split?.status !== 'OPEN' && order.status === 'CONFIRMED' && hasCheckedInFlight(order.items ?? [], checkins) && (
        <p className="mt-3 text-sm text-on-surface-variant" data-testid="checked-in-no-cancel">{t(CHECKED_IN_NO_CANCEL_TEXT)}</p>
      )}
      {(() => {
        // y5: one "İptal et" for the whole order and the items that can go on their own (CancelChooser)
        // a paid order shows it only once its vouchers are known: before, a used (scanned, checked-out) order showed the button
        // for ~0.4 s and then dropped it, a keyboard user could press a vanishing button (35-a11y-round2)
        if (order.status !== 'PENDING' && vouchers === null) return null;
        const whole = isOwner && split?.status !== 'OPEN' && (order.status === 'PENDING' || order.status === 'CONFIRMED') && canOfferCancel(order, vouchers) && !(order.status === 'CONFIRMED' && hasCheckedInFlight(order.items ?? [], checkins)) && !(order.status === 'CONFIRMED' && order.items?.some(isDuffelItem)) && !(order.status === 'CONFIRMED' && order.items?.some(i => !!i.cancelOutcome));
        const singles = (order.items ?? []).filter(i => canCancelSingleItem(order.status, order.items, i, isOwner, split?.status === 'OPEN'));
        return whole || singles.length > 0 ? <CancelChooser order={order} items={singles} whole={!!whole} onChanged={onChanged} /> : null;
      })()}
      <SupportCasePanel order={order} />
      {canShowBookingDocument(order) && (
        <Link href={`/orders/${encodeURIComponent(order.id)}/belge`} data-testid="booking-doc-link"
          className="mt-3 inline-flex min-h-11 items-center rounded-xl border border-outline px-4 py-2 text-sm font-semibold text-on-surface hover:bg-surface-container active:bg-surface-container-high focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
          {t('Rezervasyon belgesi')}
        </Link>
      )}
      {canShowBookingDocument(order) && isOwner && (
        // y10: the document with the print dialog: "PDF olarak kaydet" keeps the ticket on the phone without internet
        <Link href={`/orders/${encodeURIComponent(order.id)}/belge?print=1`} data-testid="save-ticket-link"
          className="mt-3 ml-2 inline-flex min-h-11 items-center rounded-xl border border-outline px-4 py-2 text-sm font-semibold text-on-surface hover:bg-surface-container active:bg-surface-container-high focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
          {t('Bileti telefona kaydet')}
        </Link>
      )}
      {canShowBookingDocument(order) && isOwner && (order.items ?? []).filter(i => i.vertical === 'HOTEL' && !i.cancelOutcome).map(i => (
        // D142: the guest version without price and payer, the buyer prints or shares it himself
        <Link key={`guest-${i.id}`} href={`/orders/${encodeURIComponent(order.id)}/misafir?item=${encodeURIComponent(i.id)}`} data-testid="guest-doc-link"
          className="mt-3 ml-2 inline-flex min-h-11 items-center rounded-xl border border-outline px-4 py-2 text-sm font-semibold text-on-surface hover:bg-surface-container active:bg-surface-container-high focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
          {t(GUEST_SEND_LABEL)}
        </Link>
      ))}
      {testModeUnknown && <p className="text-xs text-on-surface-variant" data-testid="side-data-note">{t('Ödeme modu doğrulanamadı.')}</p>}
      {order.status === 'CONFIRMED' && <VoucherList orderId={order.id} order={order} testMode={testMode} onLoaded={setVouchers} />}
    </div>
  );
}

function OrdersContent() {
  const { t, locale } = useT();
  const searchParams = useSearchParams();
  const createdId = searchParams.get('created');
  const [orders, setOrders] = useState<Order[]>([]);
  const [changes, setChanges] = useState<DateChangeView[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewable, setReviewable] = useState<ReviewableItem[]>([]);
  const [reviewableFailed, setReviewableFailed] = useState(false);
  const loadReviewable = useCallback(() => {
    reviewApi.reviewable().then(r => { setReviewable(r.data); setReviewableFailed(false); }).catch(() => setReviewableFailed(true));
  }, []);
  useEffect(() => { loadReviewable(); }, [loadReviewable]);

  const load = useCallback(() => {
    api.get<DateChangeView[]>('/api/orders/date-changes').then(r => setChanges(r.data ?? [])).catch(() => setChanges([]));
    api.get<Order[]>('/api/orders').then(response => { setError(null); setOrders(sortOrdersForDisplay(response.data ?? [])); }).catch((err: unknown) => {
      setError(err instanceof ApiError ? t(err.message) : t('Siparişler yüklenemedi'));
    }).finally(() => setLoaded(true));
  }, [t]);

  useEffect(() => { load(); }, [load]);

  // D117: the home card links to /orders#order-{id}; the card exists only after the list has loaded
  useEffect(() => {
    if (!loaded || typeof window === 'undefined' || !window.location.hash.startsWith('#order-')) return;
    document.getElementById(decodeURIComponent(window.location.hash.slice(1)))?.scrollIntoView({ block: 'start' });
  }, [loaded]);

  return (
    <div className="space-y-space-md">
      <h1 className="text-xl font-semibold text-on-surface tracking-tight">{t('Seyahatlerim')}</h1>
      <OrdersCompanyLinks />
      <TripPlanCard />
      {showCreatedBanner(createdId, orders) && <p role="status" className="rounded-xl bg-warning-container p-3 text-sm text-on-warning-container">{t('Siparişiniz oluşturuldu. 15 dakika içinde ödeme yapın.')}</p>}
      <DateChangeSteps created={orders.find(o => o.id === createdId) ?? null} changes={changes} money={moneyIn(locale)} onChanged={load} />
      {error && <p className="rounded-xl bg-error-container p-3 text-sm text-on-error-container">{error}</p>}
      {reviewableFailed && <p className="text-xs text-on-surface-variant" data-testid="side-data-note">{t('Değerlendirme seçenekleri şu an yüklenemedi.')}</p>}
      {orders.some(o => o.status === 'CONFIRMED' && (o.items ?? []).some(i => i.vertical === 'HOTEL')) && (
        <p className="text-xs text-on-surface-variant" data-testid="review-when-hint">{t(REVIEW_WHEN_HINT)}</p>
      )}
      {!loaded ? (
        <p role="status" className="text-sm text-on-surface-variant">{t('Siparişler yükleniyor...')}</p>
      ) : orders.length === 0 && !error ? (
        <div data-testid="orders-empty" className="rounded-xl bg-surface-container p-6 text-center space-y-3">
          <span className="material-symbols-outlined text-outline text-5xl block" aria-hidden="true">receipt_long</span>
          <p className="text-base font-semibold text-on-surface">{t('Henüz siparişiniz yok.')}</p>
          <p className="text-sm text-on-surface-variant">{t('Otel, uçuş, araç ya da otobüs seçtiğinizde siparişleriniz burada görünür.')}</p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <Link href="/" className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary">{t('Tatil planla')}</Link>
            <Link href="/hotels" className="inline-flex min-h-11 items-center rounded-lg bg-surface-container-high px-4 py-2 text-sm font-semibold text-on-surface">{t('Otel ara')}</Link>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map(order => <OrderCard key={order.id} order={order} onChanged={load} reviewable={reviewable} onReviewed={loadReviewable} allOrders={orders} changes={changes} />)}
        </div>
      )}
    </div>
  );
}

/** i1-3: "koltuk 9, 10" from a bus item line ("..., koltuk 9, 10"), null when it has none. */
function busSeatsOf(description: string | null | undefined): string | null {
  const m = /koltuk ([0-9A-Za-z]+(?:, [0-9A-Za-z]+)*)$/u.exec(description ?? '');
  return m ? m[1] : null;
}

/**
 * i1-3: a payer of a shared order may not read the owner's bus booking (bus-service answers 404), so the seller lookups
 * get no bus booking id for him instead of asking and failing in the console.
 */
function factItem<T extends { vertical: string; fulfillmentRef?: string | null }>(item: T, owner: boolean): T {
  return owner || item.vertical !== 'BUS' ? item : { ...item, fulfillmentRef: null };
}

export default function OrdersPage() {
  return <Suspense fallback={<p className="text-sm text-on-surface-variant" aria-busy="true" />}><OrdersContent /></Suspense>;
}
