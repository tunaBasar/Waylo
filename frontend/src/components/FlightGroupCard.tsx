'use client';

import { useState } from 'react';
import Link from 'next/link';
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

const time = (iso: string) => new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
const money = (v: number, currency: string) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(v);

/** FLIGHT-CHILDREN-CONTRACT 5: a mixed party sees the group total with "2 yetişkin, 1 çocuk, 1 bebek için"; null for one-type parties. */
const partyLineOf = (o: FlightOffer): string | null =>
  (o.children ?? 0) + (o.infants ?? 0) > 0 ? `${partyText({ adults: o.adults, children: o.children ?? 0, infants: o.infants ?? 0 })} için` : null;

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
export function FlightGroupCard({ group, inCart, selectHref, feePerPax = 0 }: {
  group: FlightGroup; inCart: (o: FlightOffer) => boolean; selectHref: (o: FlightOffer) => string;
  /** Service fee per passenger (FLIGHT-AGENT-CONTRACT 1), 0 when off or unknown. */
  feePerPax?: number;
}) {
  const rules = usePlatformPolicies();
  const [open, setOpen] = useState(false);
  const o = group.offers[0];
  const multi = group.offers.length > 1;
  const seats = o.availableSeats != null && !isDuffelOffer(o) && o.availableSeats >= 1 && o.availableSeats <= 9 ? o.availableSeats : null;
  const offset = arrivalDayOffset(o.departureTime, o.arrivalTime);
  const partyLine = partyLineOf(o);
  return (
    <div className="min-w-0 rounded-xl bg-surface-container-lowest p-4 shadow-sm" data-testid="flight-group">
      {/* PERSONA-FIXES-CONTRACT 7.8: every part wraps inside the card on a 360 px screen */}
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <span className="text-lg font-bold text-on-surface">{o.flightNumber}</span>
          <span className="ml-1.5 text-xs text-on-surface-variant">{o.airline}{multi ? '' : ` · ${CABIN_LABEL[o.cabin] ?? o.cabin}`}</span>
        </div>
        <div className="ml-auto text-right">
          <p className="num-strong text-lg text-primary">{money(shownPrice(o, feePerPax), o.currency)}{multi ? "'den" : ''}</p>
          <p className="text-xs text-on-surface-variant" data-testid={partyLine ? 'flight-party-line' : undefined}>{priceNoteText(partyLine ?? 'kişi başı', feePerPax, o.currency)}</p>
          {!partyLine && !multi && o.adults > 1 && <p className="num text-xs text-on-surface">{groupTotalText(o.adults, o.groupTotal, o.currency, feePerPax)}</p>}
        </div>
      </div>
      <DuffelCardHead o={o} />
      <div className="mt-3 flex items-center justify-between">
        <div><p className="num-strong text-xl text-on-surface">{time(o.departureTime)}</p><p className="text-sm font-bold text-on-surface">{o.departureAirport}</p></div>
        <div className="mx-2 min-w-0 flex-1 text-center sm:mx-4">
          <div className="h-px bg-primary-fixed" />
          <p className="num mt-1 text-xs text-on-surface-variant">{offerMiddleText(o)}</p>
        </div>
        <div className="text-right"><p className="num-strong text-xl text-on-surface">{time(o.arrivalTime)}{offset > 0 && <sup title="ertesi gün" aria-label="ertesi gün" className="ml-0.5 text-xs font-semibold text-error">+{offset}</sup>}</p><p className="text-sm font-bold text-on-surface">{o.arrivalAirport}</p></div>
      </div>
      {isDuffelOffer(o) ? <DuffelCardRules o={o} rule={platformPolicyText('FLIGHT', rules.FLIGHT_DUFFEL, o.departureTime)} /> : <p className="mt-3 text-xs text-on-surface-variant" data-testid="flight-cancel-rule">{platformPolicyText('FLIGHT', rules.FLIGHT, o.departureTime)}</p>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        {seats != null ? <p className="text-xs text-on-surface-variant">Son {seats} koltuk</p> : <span />}
        {multi
          ? <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)} className="min-h-11 rounded-lg bg-tertiary px-4 text-sm font-medium text-on-tertiary transition hover:brightness-110 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary">{open ? 'Kapat' : `${group.offers.length} seçenek`}</button>
          : inCart(o)
            ? <span className="rounded-full bg-primary-container px-3 py-1 text-xs font-semibold text-on-primary-container">Sepette</span>
            : <Link href={selectHref(o)} aria-label={selectFlightName(o.flightNumber, o.departureTime, o.arrivalTime, partyLine ? o.groupTotal : o.totalAmount, o.currency)} className="flex min-h-11 items-center rounded-lg bg-tertiary px-4 text-sm font-medium text-on-tertiary transition hover:brightness-110 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary">Seç</Link>}
      </div>
      {multi && open && (
        <div className="mt-3 space-y-2" data-testid="flight-options">
          {group.offers.map(x => {
            const label = [CABIN_LABEL[x.cabin] ?? x.cabin, brandOf(x)].filter(Boolean).join(' · ');
            const diff = [baggageText(x.baggage), refundText(x.refund)].filter(Boolean).join(' · ');
            return (
              <div key={x.offerId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-container p-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-on-surface">{label}</p>
                  {diff && <p className="text-xs text-on-surface-variant">{diff}</p>}
                </div>
                <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
                  <div className="text-right">
                    <p className="num-strong text-base text-primary">{money(shownPrice(x, feePerPax), x.currency)}</p>
                    {partyLineOf(x)
                      ? <p className="text-xs text-on-surface-variant">{priceNoteText(partyLineOf(x) ?? '', feePerPax, x.currency)}</p>
                      : x.adults > 1 && <p className="num text-xs text-on-surface-variant">{groupTotalText(x.adults, x.groupTotal, x.currency, feePerPax)}</p>}
                  </div>
                  {inCart(x)
                    ? <span className="rounded-full bg-primary-container px-3 py-1 text-xs font-semibold text-on-primary-container">Sepette</span>
                    : <Link href={selectHref(x)} aria-label={`${selectFlightName(x.flightNumber, x.departureTime, x.arrivalTime, partyLineOf(x) ? x.groupTotal : x.totalAmount, x.currency)}, ${label}`} className="flex min-h-11 items-center rounded-lg bg-tertiary px-4 text-sm font-medium text-on-tertiary transition hover:brightness-110 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary">Seç</Link>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
