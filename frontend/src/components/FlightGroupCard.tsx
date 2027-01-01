'use client';

import { useState } from 'react';
import Link from 'next/link';
import { flightNumbersText } from '@/lib/flight-numbers';
import { CABIN_LABEL, groupTotalText, priceNoteText, withServiceFee } from '@/lib/flight';
import type { FlightOffer } from '@/lib/flight';
import type { FlightGroup } from '@/lib/offer-groups';
import { baggageText, isDuffelOffer, refundText } from '@/lib/flight-duffel';
import { arrivalDayOffset } from '@/lib/travel-time';
import { DuffelCardHead, DuffelCardRules, offerMiddleText } from '@/components/DuffelOfferParts';
import { platformPolicyText } from '@/lib/cancellation';
import { usePlatformPolicies } from '@/lib/use-platform-policies';
import { partyText } from '@/lib/flight-party';
import { selectFlightName } from '@/lib/a11y-names';
import { useT } from '@/lib/i18n-context';
import { trT, type TFn } from '@/lib/i18n';
import { ApproxForeign } from '@/components/i18n/ForeignPrice';
import { PRIMARY_BUTTON } from '@/components/AddToCartButton';
import { flightClock } from '@/lib/flight-time';

// the local time of the airport as the offer writes it, never through the device zone
const time = (iso: string, locale?: string) => { void locale; return flightClock(iso); };
const money = (v: number, currency: string, locale = 'tr-TR') => new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(v);

/** FLIGHT-CHILDREN-CONTRACT 5: a mixed party sees the group total with "2 yetişkin, 1 çocuk, 1 bebek için"; null for one-type parties. */
const partyLineOf = (o: FlightOffer, t: TFn = trT): string | null =>
  (o.children ?? 0) + (o.infants ?? 0) > 0 ? t('{party} için', { party: partyText({ adults: o.adults, children: o.children ?? 0, infants: o.infants ?? 0 }, t) }) : null;

/** Only the offers' fare brand, when the API sends one. */
const brandOf = (o: FlightOffer): string | null => {
  const b = (o as FlightOffer & { fareBrand?: string | null; fareBrandName?: string | null }).fareBrandName
    ?? (o as FlightOffer & { fareBrand?: string | null }).fareBrand;
  return b ? b : null;
};

/** PERSONA-FIXES-CONTRACT 7.7: the price shown carries the service fee of every seated passenger (adults and children). */
const seatedOf = (o: FlightOffer): number => o.adults + (o.children ?? 0);
const shownPrice = (o: FlightOffer, fee: number): number => (partyLineOf(o)
  ? withServiceFee(o.groupTotal, fee, seatedOf(o), o.currency) : withServiceFee(o.totalAmount, fee, 1, o.currency));

/** One card per flight (APP-HOME-CONTRACT 2.1). With several offers the card opens the option rows. */
export function FlightGroupCard({ group, inCart, selectHref, feePerPax = 0, sameNumber = false }: {
  group: FlightGroup; inCart: (o: FlightOffer) => boolean; selectHref: (o: FlightOffer) => string;
  /** i2: this flight number is in the list again with another time */
  sameNumber?: boolean;
  /** Service fee per passenger (FLIGHT-AGENT-CONTRACT 1), 0 when off or unknown. */
  feePerPax?: number;
}) {
  const rules = usePlatformPolicies();
  const { t, locale } = useT();
  const [open, setOpen] = useState(false);
  const o = group.offers[0];
  const multi = group.offers.length > 1;
  const seats = o.availableSeats != null && !isDuffelOffer(o) && o.availableSeats >= 1 && o.availableSeats <= 9 ? o.availableSeats : null;
  const offset = arrivalDayOffset(o.departureTime, o.arrivalTime);
  const partyLine = partyLineOf(o, t);
  return (
    <div className="min-w-0 rounded-xl bg-surface-container-lowest p-4 shadow-sm" data-testid="flight-group">
      {/* PERSONA-FIXES-CONTRACT 7.8: every part wraps inside the card on a 360 px screen */}
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <span className="text-lg font-bold text-on-surface" data-testid="flight-numbers">{flightNumbersText(o, t)}</span>
          <span className="ml-1.5 text-xs text-on-surface-variant">{o.airline}{multi ? '' : ` · ${t(CABIN_LABEL[o.cabin] ?? o.cabin)}`}</span>
        </div>
        <div className="ml-auto text-right">
          <p className="num-strong text-lg text-primary">{multi ? t('{price}\'den', { price: money(shownPrice(o, feePerPax), o.currency, locale) }) : money(shownPrice(o, feePerPax), o.currency, locale)}</p>
          {o.currency === 'TRY' && <ApproxForeign amount={shownPrice(o, feePerPax)} className="block" />}
          <p className="text-xs text-on-surface-variant" data-testid={partyLine ? 'flight-party-line' : undefined}>{priceNoteText(partyLine ?? t('kişi başı'), feePerPax, o.currency, t)}</p>
          {!partyLine && !multi && o.adults > 1 && <p className="num text-xs text-on-surface">{groupTotalText(o.adults, o.groupTotal, o.currency, feePerPax, t)}</p>}
          {/* i2-4 point 2: a family price says it is everyone's total and what it is per person */}
          {partyLine && <p className="num text-xs text-on-surface" data-testid="flight-per-person">{t('Toplam fiyat. Kişi başı yaklaşık {amount}', { amount: money(Math.round(shownPrice(o, feePerPax) / Math.max(1, o.adults + (o.children ?? 0) + (o.infants ?? 0))), o.currency, locale) })}</p>}
        </div>
      </div>
      <DuffelCardHead o={o} />
      {sameNumber && <p className="mt-1 text-xs text-on-surface-variant" data-testid="same-number-note">{t('Bu uçuş numarası listede başka bir saatle de var: aktarma, ara iniş ve süreyi karşılaştırın.')}</p>}
      <div className="mt-3 flex items-center justify-between">
        <div><p className="num-strong text-xl text-on-surface">{time(o.departureTime, locale)}</p><p className="text-sm font-bold text-on-surface">{o.departureAirport}</p></div>
        <div className="mx-2 min-w-0 flex-1 text-center sm:mx-4">
          <div className="h-px bg-primary-fixed" />
          <p className="num mt-1 text-xs text-on-surface-variant">{offerMiddleText(o, t)}</p>
        </div>
        <div className="text-right"><p className="num-strong text-xl text-on-surface">{time(o.arrivalTime, locale)}{offset > 0 && <sup title={t('ertesi gün')} aria-label={t('ertesi gün')} className="ml-0.5 text-xs font-semibold text-on-surface-variant">+{offset}</sup>}</p><p className="text-sm font-bold text-on-surface">{o.arrivalAirport}</p></div>
      </div>
      {isDuffelOffer(o) ? <DuffelCardRules o={o} rule={platformPolicyText('FLIGHT', rules.FLIGHT_DUFFEL, o.departureTime, undefined, t)} /> : <p className="mt-3 text-xs text-on-surface-variant" data-testid="flight-cancel-rule">{platformPolicyText('FLIGHT', rules.FLIGHT, o.departureTime, undefined, t)}</p>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        {seats != null ? <p className="text-xs text-on-surface-variant">{t('Son {count} koltuk', { count: seats })}</p> : <span />}
        {multi
          ? <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)} className="min-h-11 rounded-lg bg-tertiary px-4 text-sm font-medium text-on-tertiary transition hover:brightness-110 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary">{open ? t('Kapat') : t('{count} seçenek', { count: group.offers.length })}</button>
          : inCart(o)
            ? <span className="rounded-full bg-primary-container px-3 py-1 text-xs font-semibold text-on-primary-container">{t('Sepette')}</span>
            : <Link href={selectHref(o)} aria-label={selectFlightName(o.flightNumber, o.departureTime, o.arrivalTime, shownPrice(o, feePerPax), o.currency, t, locale)} className={PRIMARY_BUTTON}>{t('Seç')}</Link>}
      </div>
      {multi && open && (
        <div className="mt-3 space-y-2" data-testid="flight-options">
          {group.offers.map(x => {
            const label = [t(CABIN_LABEL[x.cabin] ?? x.cabin), brandOf(x)].filter(Boolean).join(' · ');
            const diff = [baggageText(x.baggage, t), refundText(x.refund, t)].filter(Boolean).join(' · ');
            return (
              <div key={x.offerId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-container p-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-on-surface">{label}</p>
                  {diff && <p className="text-xs text-on-surface-variant">{diff}</p>}
                </div>
                <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
                  <div className="text-right">
                    <p className="num-strong text-base text-primary">{money(shownPrice(x, feePerPax), x.currency, locale)}</p>
                    {x.currency === 'TRY' && <ApproxForeign amount={shownPrice(x, feePerPax)} className="block" />}
                    {partyLineOf(x, t)
                      ? <p className="text-xs text-on-surface-variant">{priceNoteText(partyLineOf(x, t) ?? '', feePerPax, x.currency, t)}</p>
                      : x.adults > 1 && <p className="num text-xs text-on-surface-variant">{groupTotalText(x.adults, x.groupTotal, x.currency, feePerPax, t)}</p>}
                  </div>
                  {inCart(x)
                    ? <span className="rounded-full bg-primary-container px-3 py-1 text-xs font-semibold text-on-primary-container">{t('Sepette')}</span>
                    : <Link href={selectHref(x)} aria-label={`${selectFlightName(x.flightNumber, x.departureTime, x.arrivalTime, shownPrice(x, feePerPax), x.currency, t, locale)}, ${label}`} className={PRIMARY_BUTTON}>{t('Seç')}</Link>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
