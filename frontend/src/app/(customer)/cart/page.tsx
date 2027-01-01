'use client';

import { cartGap } from '@/lib/form-gates';
import { cartItemPeople, perPersonText } from '@/lib/per-person';
import { promoStateText, usePromoCheck } from '@/lib/promo-check';
import { checkoutErrorSentence } from '@/lib/checkout-errors';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, ApiError, ADMIN_CANNOT_PURCHASE_MESSAGE } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cartItemDisplay } from '@/lib/cart-display';
import { isLicenceCode, licenceErrorMessage } from '@/lib/licence';
import { DROP_CAR_CONFIRM, DROP_CAR_TEXT, LICENCE_FROM_CART_PATH, UPLOAD_LICENCE_TEXT } from '@/lib/licence-way-out';
import { CarLicenceOrderNote } from '@/components/CarLicenceOrderNote';
import {
  hasMixedCurrency, itemIndexMessage, loadCart, removeItem, saveCart, toPackageRequest, totalsByCurrency, withIdentities, cartPassengerRows, type CartItem,
  duffelPassportNumbers, duffelPassportsOk, identityNeed, withPassportNumbers,
} from '@/lib/cart';
import { flightErrorMessage } from '@/lib/flight';
import { BudgetLine } from '@/components/trip/BudgetLine';
import { busReturnParams, missingBusReturns, missingBusReturnText, SEARCH_RETURN_BUS_TEXT } from '@/lib/bus-round';
import { KEEP_ONE_WAY_TEXT, missingReturns, PICK_RETURN_LINK_TEXT, RETURN_MISSING_TEXT } from '@/lib/flight-round';
import {
  NATIONALITIES, filterNationalities, duplicateIdentityIndex, identityError, type IdentityInput, type IdentityType,
} from '@/lib/identity';
import { normalizePromoCode, pricingApi, promoErrorMessage, serviceFeeApi, type PricingVertical } from '@/lib/pricing';
import { eligibleTotal, findOpenTicket, pointsFromQuote, promoExcluded, pricingVertical, type OpenTicketCoupon, type PointsQuote } from '@/lib/cart-points';
import { applyPoints, balanceText, loyaltyErrorMessage } from '@/lib/loyalty';
import { MIN_SPEND_POINTS, earnLine, earnPoints, spendHiddenLine } from '@/lib/points-earn';
import { cartFlightLegs, cartItemShownAmount, effectiveFee, FEE_IN_LINES_TEXT, joinSentences, SERVICE_FEE_NOT_REFUNDED, SERVICE_FEE_TOTAL_LABEL, serviceFeeLabel, serviceFeeTotal, feeLegsText } from '@/lib/service-fee';
import { cartItemPolicyText, offerPolicyText } from '@/lib/cancellation';
import { usePlatformPolicies } from '@/lib/use-platform-policies';
import { TEST_MODE_BADGE } from '@/lib/flight-duffel';
import { seatsLineText } from '@/lib/seat-map';
import { bagsLineText, passengerNamesText, seatNumbersText } from '@/lib/flight-extras';
import { TripPlanLink } from '@/components/trip/TripPlanEntry';
import { CartPlanLegNotes } from '@/components/trip/PlanLegNotes';
import { useToast } from '@/components/Toast';
import { SAVE_FAILED_TEXT, takePending } from '@/lib/travellers';
import { runAfterOrder } from '@/lib/travellers-api';
import { checkoutPackageField, PACKAGE_TAG_REMOVE_TEXT, PACKAGE_UNAVAILABLE_TEXT, tagFrom, tagText, type PackageTag } from '@/lib/curated-packages';
import { activeTag, isPackageUnavailable, loadTag, loadTagHotel, saveTag, tagFollowsHotel } from '@/lib/package-plan';
import { loadPlan, savePlan } from '@/lib/plan';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import { OPEN_ORDERS_LINK_TEXT, openOrdersText } from '@/lib/open-orders';
import { SellerBox } from '@/components/legal/SellerBox';
import { TourCartLines } from '@/components/tours/TourCartLines';
import { TOUR_ERROR_TEXT, tourErrorText } from '@/lib/tours';
import { useT } from '@/lib/i18n-context';
import { DateChangeMismatch, useActiveDateChange } from '@/components/DateChangeFlow';
import { dateChangeMismatch } from '@/lib/date-change-flow';
import { expandSplitRooms, splitNameProblem } from '@/lib/room-split';
import { hotelStayApi } from '@/lib/hotel-stay';
import { ApproxForeign } from '@/components/i18n/ForeignPrice';
import { CarPriceLines } from '@/components/CarPriceLines';
import { SpecialRequestField } from '@/components/SpecialRequestField';
import { busAssistanceLine, draftProblem, sendSpecialRequests, SPECIAL_SAVE_FAILED, specialTargets } from '@/lib/special-requests';

type TFn = ReturnType<typeof useT>['t'];

const VERTICAL_LABEL: Record<string, string> = { HOTEL: 'Otel', CAR: 'Araç', FLIGHT: 'Uçuş', BUS: 'Otobüs', TOUR: 'Tur' };

const IDENTITY_NOTE = 'Güvenliğiniz için kimlik numaraları cihazda saklanmaz. Lütfen yeniden girin.';

function identityInputs(item: CartItem): (IdentityInput & { nationality: string })[] {
  return cartPassengerRows(item).map(p => ({
    identityType: (p.identityType === 'PASSPORT' ? 'PASSPORT' : 'TCKN') as IdentityType,
    identityNumber: typeof p.identityNumber === 'string' ? p.identityNumber : '',
    nationality: typeof p.nationality === 'string' ? p.nationality : '',
  }));
}

function itemIdentitiesOk(item: CartItem): boolean {
  // PERSONA-FIXES-CONTRACT 7.2: the same rule as the fields (lib/cart identityNeed)
  const need = identityNeed(item);
  if (need === 'NONE') return true;
  if (need === 'PASSPORT') return duffelPassportsOk(item);
  const inputs = identityInputs(item);
  return inputs.length > 0 && inputs.every(i => identityError(i) === null) && duplicateIdentityIndex(inputs) < 0;
}

/** Why "Sepeti satın al" is disabled for identities: the first item that misses one, and what to enter below it. */
/** i7-3: items with the label in the reader's language, for messages that name an item ("Fiat Egea or similar"). */
function shownLabels(items: CartItem[], t: TFn): CartItem[] {
  return items.map(i => ({ ...i, label: cartItemDisplay(i, t).title || i.label }));
}

function identityReason(items: CartItem[], t: TFn): string | null {
  const k = items.findIndex(i => !itemIdentitiesOk(i));
  if (k < 0) return null;
  const text = identityNeed(items[k]) === 'PASSPORT'
    ? '{item}: yolcuların pasaport numarasını ürünün altındaki alanlara girin. {note}'
    : '{item}: yolcuların kimlik bilgilerini ürünün altındaki alanlara girin. {note}';
  return t(text, { item: itemIndexMessage(k, shownLabels(items, t), t) ?? '', note: t(IDENTITY_NOTE) });
}

/** Passport number per passenger of a DUFFEL item whose offer asked for the passport (the number is never stored). */
function CartPassport({ item, onChange }: { item: CartItem; onChange: (numbers: string[]) => void }) {
  const { t } = useT();
  const numbers = duffelPassportNumbers(item);
  const rows = cartPassengerRows(item);
  return (
    <div className="mt-3 w-full space-y-2">
      <p className="text-xs text-on-surface-variant">{t(IDENTITY_NOTE)}</p>
      {numbers.map((n, idx) => {
        const name = `${String(rows[idx]?.firstName ?? '')} ${String(rows[idx]?.lastName ?? '')}`.trim();
        const label = name || t('{number}. yolcu', { number: idx + 1 });
        const bad = n.trim() !== '' && !/^[A-Za-z0-9]{5,20}$/.test(n.trim());
        return (
          <div key={idx} className="flex flex-wrap items-center gap-2">
            <span className="w-full text-xs text-on-surface">{label}</span>
            <input value={n} autoComplete="off" maxLength={20} placeholder={t('Pasaport No')} aria-label={`${label} ${t('Pasaport No')}`}
              onChange={e => onChange(numbers.map((x, j) => (j === idx ? e.target.value : x)))}
              className="min-w-[160px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
            {bad && <p className="w-full text-xs text-error">{t('Geçerli bir pasaport numarası girin (5-20 harf veya rakam).')}</p>}
          </div>
        );
      })}
    </div>
  );
}

/** Per-passenger identity inputs of a restored bus item. Values stay in memory (see lib/cart.ts). */
function CartIdentity({ item, onChange }: { item: CartItem; onChange: (inputs: IdentityInput[]) => void }) {
  const { t } = useT();
  const inputs = identityInputs(item);
  const flight = item.vertical === 'FLIGHT' || item.vertical === 'TOUR'; // tour travellers are named like flight passengers
  const raw = cartPassengerRows(item);
  const dup = duplicateIdentityIndex(inputs);
  const patch = (idx: number, p: Partial<IdentityInput>) => onChange(inputs.map((x, j) => (j === idx ? { ...x, ...p } : x)));
  return (
    <div className="mt-3 w-full space-y-2">
      <p className="text-sm text-on-surface-variant">{t(IDENTITY_NOTE)}</p>
      {inputs.map((p, idx) => {
        const err = p.identityNumber.trim() ? identityError(p, t) : null;
        const flightName = (r: Record<string, unknown> | undefined) => `${String(r?.firstName ?? r?.passengerFirstName ?? '')} ${String(r?.lastName ?? r?.passengerLastName ?? '')}`.trim();
        const label = flight ? flightName(raw[idx]) || t('{number}. yolcu', { number: idx + 1 })
          : t('{name} (koltuk {seat})', { name: typeof raw[idx]?.name === 'string' ? raw[idx].name as string : t('Yolcu'), seat: String(raw[idx]?.seatNo ?? idx + 1) });
        return (
          <div key={idx} className="flex flex-wrap items-center gap-2">
            <span className="w-full text-xs text-on-surface">{label}</span>
            {p.identityType === 'TCKN' ? (
              <input value={p.identityNumber} inputMode="numeric" autoComplete="off" maxLength={11} placeholder={t('T.C. Kimlik No')}
                aria-label={`${label} ${t('T.C. Kimlik No')}`} {...fieldErrorProps(`cart-id-err-${item.id}-${idx}`, err ?? (dup === idx ? 'dup' : null))}
                onChange={e => patch(idx, { identityNumber: e.target.value.replace(/\D/g, '') })}
                className="min-w-[160px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
            ) : (
              <>
                <input value={p.identityNumber} autoComplete="off" maxLength={20} placeholder={t('Pasaport No')}
                  aria-label={`${label} ${t('Pasaport No')}`} {...fieldErrorProps(`cart-id-err-${item.id}-${idx}`, err ?? (dup === idx ? 'dup' : null))}
                  onChange={e => patch(idx, { identityNumber: e.target.value })}
                  className="min-w-[140px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
                <NationalityField key={p.identityType} code={p.nationality ?? ''} label={`${label} ${t('Uyruk')}`} listId={`nat-${item.id}-${idx}`}
                  onCode={code => patch(idx, { nationality: code })} />
              </>
            )}
            <label className="flex items-center gap-1 text-xs text-on-surface-variant">
              <input type="checkbox" checked={p.identityType === 'PASSPORT'}
                onChange={e => patch(idx, { identityType: e.target.checked ? 'PASSPORT' : 'TCKN', identityNumber: '', nationality: '' })} />
              {t('T.C. vatandaşı değilim')}
            </label>
            {err && <p id={`cart-id-err-${item.id}-${idx}`} role="alert" className="w-full text-xs text-error">{err}</p>}
            {dup === idx && <p id={err ? undefined : `cart-id-err-${item.id}-${idx}`} role="alert" className="w-full text-xs text-error">{t('Aynı kimlik bilgisi başka bir yolcuda var.')}</p>}
          </div>
        );
      })}
    </div>
  );
}

const moneyIn = (locale: string) => (amount: number, currency: string) => new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(amount);

/**
 * PERSONA-FIXES 9.5 (lane web-musteri): while the licence is under review the cart offers to buy the rest without
 * the car. The car items leave the cart first, the purchase runs once the cart no longer holds a car.
 */
function BuyWithoutCar({ items, licencePending, busy, onBuy }: { items: CartItem[]; licencePending: boolean; busy: boolean; onBuy: () => void }) {
  const { t } = useT();
  const [pending, setPending] = useState(false);
  const hasCar = items.some(i => i.vertical === 'CAR');
  useEffect(() => {
    if (!pending || hasCar) return;
    setPending(false); // eslint-disable-line react-hooks/set-state-in-effect
    onBuy();
  }, [pending, hasCar, onBuy]);
  if (!licencePending || !hasCar || !items.some(i => i.vertical !== 'CAR')) return null;
  return (
    <button type="button" disabled={busy || pending} onClick={() => { if (!window.confirm(t(DROP_CAR_CONFIRM))) return; setPending(true); saveCart(items.filter(i => i.vertical !== 'CAR')); }} data-testid="cart-drop-car"
      className="w-full min-h-11 rounded-lg border border-outline px-4 py-2 text-sm font-medium text-on-surface disabled:opacity-50">
      {t(DROP_CAR_TEXT)}
    </button>
  );
}

export default function CartPage() {
  const { t, locale } = useT();
  const money = moneyIn(locale);
  const rules = usePlatformPolicies();
  const router = useRouter();
  const toast = useToast();
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState<CartItem[]>([]);
  // y3-isitme-engelli-2: inside a date change every line must carry the chosen days before the order is paid
  const activeChange = useActiveDateChange();
  const dateMismatch = items.map(i => dateChangeMismatch(activeChange, i.vertical,
    i.stay?.checkIn ?? (typeof i.request?.pickupAt === 'string' ? i.request.pickupAt : null),
    i.stay?.checkOut ?? (typeof i.request?.returnAt === 'string' ? i.request.returnAt : null), locale, t)).find(Boolean) ?? null;
  const [ready, setReady] = useState(false);
  const [promo, setPromo] = useState('');
  const [busy, setBusy] = useState(false);
  const buyInFlight = useRef(false);
  const [gateMsg, setGateMsg] = useState<string | null>(null);
  const { error, attempt, setError } = useFormError();
  const [openOrdersErr, setOpenOrdersErr] = useState(false);
  const [licenceErr, setLicenceErr] = useState(false);
  // "Aracı çıkarıp kalanını satın al" follows the error code, never the (translated) error sentence
  const [licencePending, setLicencePending] = useState(false);
  const [feePerPax, setFeePerPax] = useState(0);
  // LOYALTY-CONTRACT.md 3.2: "Puanlarımı kullan", off by default
  const [usePoints, setUsePoints] = useState(false);
  const [tag, setTag] = useState<PackageTag | null>(null);
  const [packageNote, setPackageNote] = useState('');
  /** "Paketten ayır" and every end of the package: only the tag and the planner preset go, the items stay. */
  const dropPackage = useCallback(() => {
    // Preset first: saveTag fires "waylo-cart" and refresh must not rebuild the tag from the preset.
    const plan = loadPlan();
    if (plan?.curatedPackage) { const { curatedPackage: _drop, ...rest } = plan; void _drop; savePlan(rest); }
    saveTag(null);
    setTag(null);
  }, []);
  const [pointsBalance, setPointsBalance] = useState(0);
  // TOUR-TRUST-CONTRACT 7: what this order earns and why the points box may be hidden (y9)
  const [earning, setEarning] = useState(false);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    api.get<{ points: number; earningEnabled?: boolean }>('/api/customers/me/loyalty?size=1')
      .then(r => { if (alive && r.data) { setPointsBalance(r.data.points); setEarning(r.data.earningEnabled === true); } })
      .catch(() => { /* no points shown */ });
    return () => { alive = false; };
  }, [user]);
  const tryFare = totalsByCurrency(items).TRY ?? 0;
  const pointsCurrency = hasMixedCurrency(items) || tryFare === 0 ? 'X' : 'TRY';
  // The server caps points against the total AFTER the promo discount: ask pricing for the discount and crm for the cap.
  const promoCode = promo.trim() ? normalizePromoCode(promo) : '';
  const capKey = `${promoCode}|${tryFare}`;
  const [cap, setCap] = useState<{ key: string; eligible: number; quote: PointsQuote | null } | null>(null);
  useEffect(() => {
    if (!user || !usePoints || pointsCurrency !== 'TRY') return;
    let alive = true;
    void (async () => {
      let discount = 0;
      if (promoCode) {
        // The server applies a promo once, on the first item that accepts it; an open-ticket coupon (own list) lands on the first bus item.
        const tickets = await api.get<OpenTicketCoupon[]>('/api/open-tickets/me').then(r => (Array.isArray(r.data) ? r.data : [])).catch(() => []);
        const coupon = findOpenTicket(tickets, promoCode, Date.now());
        const entries = await Promise.all(items
          .filter(i => i.currency === 'TRY' && i.amount != null && pricingVertical(i.vertical))
          .map(async i => ({
            vertical: i.vertical, gross: i.amount as number,
            lines: coupon ? null : await pricingApi.preview({ vertical: pricingVertical(i.vertical) as PricingVertical, grossAmount: i.amount as number, currency: 'TRY', promoCode })
              .then(r => r.data?.discountLines ?? null).catch(() => null),
          })));
        discount = promoExcluded(entries, coupon);
      }
      const eligible = eligibleTotal(tryFare, discount);
      const quote = await api.get<PointsQuote>(`/api/customers/me/loyalty/quote?total=${eligible}&currency=TRY`)
        .then(r => r.data ?? null).catch(() => null);
      if (alive) setCap({ key: capKey, eligible, quote });
    })();
    return () => { alive = false; };
  }, [user, usePoints, pointsCurrency, promoCode, tryFare, capKey, items]);
  const capNow = cap && cap.key === capKey ? cap : null;
  const pointsUse = !usePoints ? applyPoints(pointsBalance, tryFare, pointsCurrency, false)
    : capNow?.quote ? pointsFromQuote(capNow.quote, capNow.eligible, true)
    : promoCode ? { points: 0, discount: 0, newTotal: tryFare } // promo discount not known yet: never send points the server may reject
    : applyPoints(pointsBalance, tryFare, pointsCurrency, true);

  // FLIGHT-AGENT 1.2: show the flight service fee before payment
  useEffect(() => {
    let alive = true;
    serviceFeeApi.publicFlight().then(f => { if (alive) setFeePerPax(effectiveFee(f)); }).catch(() => { /* line hidden */ });
    return () => { alive = false; };
  }, []);

  const refresh = useCallback(() => {
    const next = loadCart();
    setItems(next);
    // D118: the cart-level package tag; set from an active planner preset, gone with an empty cart.
    let t = loadTag();
    const planNow = loadPlan();
    const preset = planNow?.curatedPackage;
    const presetHotel = preset ? planNow?.hotel?.name ?? null : null;
    if (!t && preset && next.length > 0) { t = tagFrom(preset); saveTag(t, presetHotel); }
    // The tag follows the package hotel: another hotel in the cart drops tag and preset quietly.
    const tagHotel = t ? loadTagHotel() ?? (preset?.id === t.id ? presetHotel : null) : null;
    if (t && !tagFollowsHotel(next, tagHotel)) {
      if (preset) { const { curatedPackage: _drop, ...rest } = planNow!; void _drop; savePlan(rest); }
      saveTag(null);
      t = null;
    }
    setTag(activeTag(t, next.length));
  }, []);
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    refresh();
    setReady(true);
    window.addEventListener('waylo-cart', refresh);
    return () => window.removeEventListener('waylo-cart', refresh);
  }, [refresh]);
  /* eslint-enable react-hooks/set-state-in-effect */

  async function buy() {
    if (authLoading) return; // F78: session not read yet, never bounce a member through /login
    if (!user) { router.push('/login'); return; }
    if (buyInFlight.current) return;
    // dead buttons: pressable; names the first missing thing and moves the focus to its first field
    const gateRaw = cartGap({ mixed, identitiesOk: items.every(itemIdentitiesOk), identityReason: identityReason(items, t) });
    const gate = gateRaw && gateRaw !== identityReason(items, t) ? t(gateRaw) : gateRaw;
    if (gate) {
      setGateMsg(gate);
      const k = items.findIndex(i => !itemIdentitiesOk(i));
      const field = k >= 0 ? document.querySelector<HTMLElement>(`[data-cart-identity="${items[k].id}"] input`) : null;
      (field ?? document.getElementById('cart-gate'))?.focus();
      return;
    }
    setGateMsg(null);
    const specialErr = items.map(i => draftProblem(i.special, t)).find(Boolean);
    if (specialErr) { setError(specialErr); return; }
    // #e15fcad9: a split hotel line gives room 2+ its own lead guest, whose name needs a surname
    const nameErr = items.map(i => (i.vertical === 'HOTEL' && i.splitRooms ? splitNameProblem(i.special, i.special?.guestNames?.length ?? 0, t) : null)).find(Boolean);
    if (nameErr) { setError(nameErr); return; }
    if (dateMismatch) { setError(dateMismatch); return; }
    buyInFlight.current = true;
    setBusy(true);
    setError('');
    setLicenceErr(false);
    setLicencePending(false);
    let sent: CartItem[] = items;
    try {
      // D146: a ticked hotel line of 2+ rooms goes as one item per room when the room prices add up, else as one item
      const split = await expandSplitRooms(items, id => hotelStayApi.getQuote(id).then(r => r.data),
        body => hotelStayApi.createQuote(body).then(r => r.data), money, t);
      const lines = split.lines;
      sent = lines;
      const res = await api.post<{ id: string; items?: { id: string; vertical: string }[] }>('/api/orders/package', {
        ...toPackageRequest(lines, promo.trim() ? normalizePromoCode(promo) : undefined, { firstName: user.firstName, lastName: user.lastName }),
        ...(pointsUse.points > 0 ? { loyaltyPoints: pointsUse.points } : {}),
        ...checkoutPackageField(tag),
      });
      // D129: special requests follow the order (contract 2); a failure leaves the order intact, the order page asks again
      if (!(await sendSpecialRequests(res.data.id, specialTargets(lines, res.data.items)))) toast.error(t(SPECIAL_SAVE_FAILED));
      for (const r of split.reasons) toast.info(r);
      dropPackage();
      saveCart([]);
      // D114: save / update / mark the saved travellers of the bought passengers; never blocks the order.
      const after = takePending(items);
      if (after.length > 0) void runAfterOrder(after).then(ok => { if (!ok) toast.info(SAVE_FAILED_TEXT); });
      router.push(`/orders?created=${encodeURIComponent(res.data.id)}`);
    } catch (err) {
      if (err instanceof ApiError) {
        let which: string | null = null;
        const m = /^Item (\d+):/.exec(err.message);
        if (m) which = itemIndexMessage(Number(m[1]), shownLabels(sent, t), t);
        setLicenceErr(isLicenceCode(err.code));
        setLicencePending(err.code === 'DRIVER_LICENCE_PENDING');
        const openText = openOrdersText(err.code, (err.body as { details?: unknown } | null)?.details, t);
        setOpenOrdersErr(openText !== null);
        if (openText) { setError(openText); return; }
        const promoText = promoErrorMessage(err.code);
        const base = err.code?.startsWith('LOYALTY_') ? loyaltyErrorMessage(err.code, err.message, t) : licenceErrorMessage(err.code, err.message, t) ?? (err.code === 'ADMIN_CANNOT_PURCHASE' ? t(ADMIN_CANNOT_PURCHASE_MESSAGE)
          : (promoText ? t(promoText) : null) ?? (err.code && TOUR_ERROR_TEXT[err.code] ? t(tourErrorText(err, '')) : null) ?? (err.code ? flightErrorMessage(err.code, '', t) || null : null) ?? t(checkoutErrorSentence(err.code, err.status)));
        if (isPackageUnavailable(err.status, err.code)) {
          // D118: the package is no longer sold; drop the tag, the next try goes through without it.
          dropPackage();
          setPackageNote(t(PACKAGE_UNAVAILABLE_TEXT));
        } else setError(which ? t('{which}: {base}. Hiçbir ayırma yapılmadı.', { which, base }) : base);
      } else {
        setError(t('Sepet satın alınamadı'));
      }
    } finally {
      setBusy(false);
      buyInFlight.current = false;
    }
  }

  // i1: the code is checked when it is entered, not only when the order is created. Above the early return: a hook behind
  // "if (!ready) return" ran only on the second render and React stopped the page (05:02 to 05:15 on the stack, 01.01.2027).
  const promoState = usePromoCheck(promoCode, [...new Set(items.map(i => pricingVertical(i.vertical)).filter((v): v is string => !!v))], tryFare, !!user);
  const promoLine = promoStateText(promoState);
  if (!ready) return <p className="text-sm text-on-surface-variant">{t('Yükleniyor...')}</p>;
  const totals = Object.entries(totalsByCurrency(items));
  const mixed = hasMixedCurrency(items);
  const identitiesOk = items.every(itemIdentitiesOk);
  const feeLegs = cartFlightLegs(items);
  const fee = serviceFeeTotal(feePerPax, feeLegs);

  return (
    <div className="space-y-space-md">
      <h2 className="text-xl font-semibold text-on-surface tracking-tight">{t('Sepet')}</h2>
      <TripPlanLink />
      {missingReturns(items).map(r => (
        <p key={r.returnDate} role="status" className="rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container" data-testid="cart-return-missing">
          {t(RETURN_MISSING_TEXT)}. <Link href={r.returnList} className="font-medium underline">{t(PICK_RETURN_LINK_TEXT)}</Link>{' '}
          <button type="button" className="font-medium underline" data-testid="cart-keep-one-way"
            onClick={() => saveCart(items.map(x => (x.round?.returnDate === r.returnDate ? { ...x, round: undefined } : x)))}>{t(KEEP_ONE_WAY_TEXT)}</button>
        </p>
      ))}
      {missingBusReturns(items).map(r => (
        <p key={`${r.from}-${r.to}-${r.returnDate}`} role="status" className="rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container" data-testid="cart-bus-return-missing">
          {missingBusReturnText(r, t)} <Link href={`/bus?${new URLSearchParams(busReturnParams(r))}`} className="font-medium underline">{t(SEARCH_RETURN_BUS_TEXT)}</Link>{' '}
          <button type="button" className="font-medium underline" data-testid="cart-bus-keep-one-way"
            onClick={() => saveCart(items.map(x => (x.busRound && x.busRound.returnDate === r.returnDate && x.busRound.from === r.from && x.busRound.to === r.to ? (({ busRound: _b, ...rest }) => { void _b; return rest; })(x) : x)))}>{t(KEEP_ONE_WAY_TEXT)}</button>
        </p>
      ))}
      {packageNote && <p role="status" className="rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container" data-testid="cart-package-unavailable">{packageNote}</p>}
      {tag && items.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-2" data-testid="cart-package-tag">
          <p className="flex items-center gap-2 text-sm font-medium text-on-surface">
            <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-primary">luggage</span>
            {tagText(tag.title, t)}
          </p>
          <button type="button" onClick={dropPackage} className="min-h-11 px-2 text-sm font-medium text-primary underline underline-offset-4">{t(PACKAGE_TAG_REMOVE_TEXT)}</button>
        </div>
      )}
      {items.length === 0 ? (
        <p className="py-12 text-center text-sm text-on-surface-variant">
          {t('Sepetiniz boş.')}{' '}
          <Link href="/hotels" className="text-primary underline">{t('Otel ara')}</Link> · <Link href="/vehicles" className="text-primary underline">{t('Araç ara')}</Link>
          {' · '}<Link href="/flights" className="text-primary underline">{t('Uçuş ara')}</Link> · <Link href="/bus" className="text-primary underline">{t('Otobüs ara')}</Link>
        </p>
      ) : (
        <>
          <ul className="space-y-2">
            {items.map(i => (
              <li key={i.id} className="flex flex-wrap items-center justify-between rounded-xl bg-surface-container-lowest p-4 shadow-sm">
                <div>
                  <p className="text-xs font-semibold uppercase text-on-surface-variant">{VERTICAL_LABEL[i.vertical] ? t(VERTICAL_LABEL[i.vertical]) : i.vertical}</p>
                  <p className="text-sm font-semibold text-on-surface">{cartItemDisplay(i, t).title}</p>
                  {cartItemDisplay(i, t).subtitle && <p className="num text-xs text-on-surface-variant" data-testid="cart-item-subtitle">{cartItemDisplay(i, t).subtitle}</p>}
                  {i.vertical === 'CAR' && i.carPrice && <CarPriceLines lines={i.carPrice.priceLines} dailyRate={i.carPrice.dailyRate} currency={i.currency ?? 'TRY'} />}
                  {i.vertical === 'FLIGHT' && i.testMode && <p className="text-xs font-semibold text-on-tertiary-container" data-testid="cart-test-mode">{t(TEST_MODE_BADGE)}</p>}
                  {i.vertical === 'FLIGHT' && passengerNamesText(i.request, t) && <p className="text-xs text-on-surface-variant" data-testid="cart-passengers">{passengerNamesText(i.request, t)}</p>}
                  {i.vertical === 'FLIGHT' && i.seats && i.seats.length > 0 && <p className="text-xs text-on-surface-variant" data-testid="cart-seats">{seatNumbersText(i.seats, t)} · {seatsLineText(i.seats, v => money(v, i.currency ?? 'TRY'), t)}</p>}
                  {i.vertical === 'FLIGHT' && i.bags && bagsLineText(i.bags, v => money(v, i.currency ?? 'TRY'), t) && <p className="text-xs text-on-surface-variant" data-testid="cart-bags">{bagsLineText(i.bags, v => money(v, i.currency ?? 'TRY'), t)}</p>}
                  {i.amount != null && i.currency && <p className="num-strong text-sm text-primary">{money(cartItemShownAmount(i, feePerPax) ?? i.amount, i.currency)}{i.vertical === 'FLIGHT' && i.currency === 'TRY' && feePerPax > 0 ? <>{' '}<span className="text-xs font-normal text-on-surface-variant">{t('(hizmet bedeli dahil)')}</span></> : null}</p>}
                  {i.amount != null && perPersonText(cartItemShownAmount(i, feePerPax) ?? i.amount, cartItemPeople(i), i.currency, t, locale) && (
                    <p className="text-xs text-on-surface-variant" data-testid="cart-per-person">{perPersonText(cartItemShownAmount(i, feePerPax) ?? i.amount, cartItemPeople(i), i.currency, t, locale)}</p>
                  )}
                  {(i.vertical === 'FLIGHT' || i.vertical === 'CAR' || i.vertical === 'BUS') && (
                    <p className="text-xs text-on-surface-variant" data-testid="cart-cancel-rule">{joinSentences(cartItemPolicyText(i.vertical, i.request, rules, i.vertical === 'CAR' && typeof i.request.pickupAt === 'string' ? `${i.request.pickupAt}+03:00` : i.vertical === 'BUS' && i.when?.departAt ? `${i.when.departAt.slice(0, 19)}+03:00` : null, new Date(), t), i.vertical === 'FLIGHT' && feePerPax > 0 ? t(SERVICE_FEE_NOT_REFUNDED) : null)}</p>
                  )}
                  {i.vertical === 'HOTEL' && i.hotelPolicy && i.stay && <p className="text-xs text-on-surface-variant" data-testid="cart-cancel-rule">{offerPolicyText(i.hotelPolicy.policy, i.hotelPolicy.daysBefore, i.stay.checkIn, new Date(), t)}</p>}
                  {(i.vertical === 'FLIGHT' || i.vertical === 'BUS') && <CartPlanLegNotes item={i} />}
                  {i.vertical === 'TOUR' ? <TourCartLines item={i} /> : <SellerBox vertical={i.vertical} provider={i.vertical === 'BUS' ? i.place : null} />}
                </div>
                <button onClick={() => { const rest = removeItem(items, i.id); if (rest.length === 0) dropPackage(); saveCart(rest); }} className="text-sm text-error underline">{t('Kaldır')}</button>
                <div data-cart-identity={i.id}>
                {(i.identityPending || !itemIdentitiesOk(i)) && identityNeed(i) === 'PASSPORT' && (
                  <CartPassport item={i} onChange={numbers => saveCart(items.map(x => (x.id === i.id ? withPassportNumbers(x, numbers) : x)))} />
                )}
                {(i.identityPending || !itemIdentitiesOk(i)) && identityNeed(i) === 'IDENTITY' && (
                  <CartIdentity item={i} onChange={inputs => saveCart(items.map(x => (x.id === i.id ? withIdentities(x, inputs) : x)))} />
                )}
                </div>
                {(i.vertical === 'HOTEL' || i.vertical === 'CAR' || i.vertical === 'BUS' || i.vertical === 'TOUR') && (
                  <div className="mt-2 w-full">
                    {i.vertical === 'BUS' && busAssistanceLine(i.request.passengers as { seatNo?: number; disabled?: boolean }[] | undefined, t) && (
                      <p className="mb-1 text-xs text-on-surface-variant" data-testid="cart-bus-assistance">{busAssistanceLine(i.request.passengers as { seatNo?: number; disabled?: boolean }[] | undefined, t)}</p>
                    )}
                    <SpecialRequestField vertical={i.vertical} value={i.special ?? { text: '' }} roomSlots={Array.isArray(i.special?.slots) ? i.special!.slots! : []} compact
                      onChange={d => saveCart(items.map(x => (x.id === i.id ? { ...x, special: { ...d, slots: i.special?.slots } } : x)))} />
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div className="rounded-xl bg-surface-container-lowest p-4 shadow-sm space-y-3">
            <div>
              <label className="text-xs text-on-surface-variant" htmlFor="cart-promo">{t('Promosyon kodu')}</label>
              <input id="cart-promo" value={promo} onChange={e => setPromo(e.target.value)} maxLength={50}
                aria-invalid={promoState.status === 'error' ? true : undefined} aria-describedby="cart-promo-state"
                className="mt-1 w-full rounded-lg bg-surface-container px-3 py-2 text-sm" placeholder={t('Kod (isteğe bağlı)')} />
              <p id="cart-promo-state" role="status" className={`mt-1 text-xs ${promoState.status === 'error' ? 'text-error' : 'text-on-surface-variant'}`}>
                {promoLine ? t(promoLine) : promoCode ? t('Kod sepette bir kalemde uygulanır.') : ''}
              </p>
            </div>
            {mixed && <p className="text-sm text-error">{t('Sepetteki kalemler farklı para birimlerinde, birlikte satın alınamaz.')}</p>}
            {fee > 0 && (
              <p className="text-sm text-on-surface-variant" data-testid="cart-service-fee">{t(FEE_IN_LINES_TEXT)}: {serviceFeeLabel(feePerPax, t, locale)} × {feeLegs} ({feeLegsText(items, t)}): <span className="num-strong">{money(fee, 'TRY')}</span></p>
            )}
            {pointsBalance >= 100 && tryFare > 0 && !mixed && (
              <div className="rounded-lg bg-surface-container px-3 py-2 text-sm" data-testid="cart-loyalty">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={usePoints} onChange={e => setUsePoints(e.target.checked)} data-testid="cart-use-points" />
                  <span>{t('Puanlarımı kullan')} <span className="text-on-surface-variant">({balanceText(pointsBalance, t, locale)})</span></span>
                </label>
                {usePoints && pointsUse.points > 0 && (
                  <p className="mt-1 text-on-surface-variant" data-testid="cart-points-summary">
                    {t('Kullanılacak: {count} puan (-{amount})', { count: pointsUse.points.toLocaleString(locale), amount: money(pointsUse.discount, 'TRY') })} · {t('Yeni toplam')}: <span className="num-strong">{money(pointsUse.newTotal + fee, 'TRY')}</span> <ApproxForeign amount={pointsUse.newTotal + fee} />
                  </p>
                )}
                <p className="mt-1 text-xs text-on-surface-variant">{t('Puanla siparişinizin en fazla yarısı ödenir; 100 puan = 1 TL.')}{promoCode ? ` ${t('Üst sınır promosyon indirimi düşüldükten sonraki tutara göre hesaplanır.')}` : ''}</p>
              </div>
            )}
            {user && earning && tryFare > 0 && !mixed && (
              <p className="text-sm text-on-surface-variant" data-testid="cart-points-earn">
                {earnLine(t, items.filter(i => i.currency === 'TRY').reduce((n, i) => n + earnPoints(i.amount ?? 0), 0), locale)}
                {pointsBalance < MIN_SPEND_POINTS ? ` ${spendHiddenLine(t, pointsBalance, locale)}` : ''}
              </p>
            )}
            {totals.map(([cur, amt]) => (
              <p key={cur} className="text-sm text-on-surface">{fee > 0 && cur === 'TRY' ? `${t(SERVICE_FEE_TOTAL_LABEL)} ${t('(indirim öncesi)')}` : t('Toplam (indirim öncesi)')}: <span className="num-strong">{money(cur === 'TRY' ? amt + fee : amt, cur)}</span>{cur === 'TRY' && <> <ApproxForeign amount={amt + fee} /></>}</p>
            ))}
            <BudgetLine total={totals.length === 1 && totals[0][0] === 'TRY' ? { amount: totals[0][1] + fee, currency: 'TRY' } : null} />
            <p className="text-sm text-on-surface-variant">{t('Kesin fiyat satın alırken tedarikçilerden alınır. Tek ödeme yapılır, her kalemin ayrı QR kodu olur.')}</p>
            <CarLicenceOrderNote pickups={items.filter(i => i.vertical === 'CAR').map(i => String(i.request.pickupAt ?? ''))} />
            <DateChangeMismatch text={dateMismatch} />
            <FormError message={error} attempt={attempt} className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{licenceErr && <> <Link href={LICENCE_FROM_CART_PATH} className="font-medium underline" data-testid="cart-upload-licence">{t(UPLOAD_LICENCE_TEXT)}</Link></>}{openOrdersErr && <> <Link href="/orders" className="font-medium underline" data-testid="open-orders-link">{t(OPEN_ORDERS_LINK_TEXT)}</Link></>}</FormError>
            <BuyWithoutCar items={items} licencePending={licencePending || licenceErr} busy={busy} onBuy={() => void buy()} />
            {!identitiesOk && <p role="status" className="text-sm text-error" data-testid="cart-identity-reason">{identityReason(items, t)}</p>}
            {gateMsg && <p id="cart-gate" tabIndex={-1} role="alert" className="text-sm font-medium text-error" data-testid="cart-gate">{gateMsg}</p>}
            <button onClick={buy} disabled={busy} aria-describedby={gateMsg ? 'cart-gate' : undefined}
              className="w-full min-h-11 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary disabled:opacity-50">
              {busy ? t('İşleniyor...') : t('Sepeti satın al')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * i7: one field for the nationality with the country names in the page language; typing finds Turkish and English names
 * and the code. The stored value stays the two letter code.
 */
function NationalityField({ code, label, listId, onCode }: { code: string; label: string; listId: string; onCode: (code: string) => void }) {
  const { t } = useT();
  const known = NATIONALITIES.find(n => n.code === code);
  const [text, setText] = useState(known ? t(known.name) : code);
  const match = (v: string) => {
    const q = v.trim().toLocaleLowerCase('tr');
    return NATIONALITIES.find(n => n.name.toLocaleLowerCase('tr') === q || t(n.name).toLocaleLowerCase('tr') === q || n.code.toLowerCase() === q);
  };
  return (
    <>
      <input value={text} list={listId} aria-label={label} placeholder={t('Uyruk seçin')} autoComplete="off"
        onChange={e => { setText(e.target.value); const m = match(e.target.value); onCode(m ? m.code : ''); }}
        onBlur={() => { const m = match(text); if (m) setText(t(m.name)); }}
        className="min-w-[160px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
      <datalist id={listId}>
        {filterNationalities(text, t).map(n => <option key={n.code} value={t(n.name)} />)}
      </datalist>
    </>
  );
}
