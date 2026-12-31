/** FLIGHT-AGENT-CONTRACT.md: flight service fee per passenger per leg and carrier/agent lines. Same texts as web lib/service-fee.ts.
 *  Pure (unit tested); the fetch is flightsApi.serviceFee. */

import { trT, type TFn } from '@/i18n/i18n';

const t: TFn = trT;
export interface ServiceFee { vertical: string; amount: number; currency: string; enabled: boolean }

export const SERVICE_FEE_NOT_REFUNDED = t('Hizmet bedeli iade edilmez.');
export const SERVICE_FEE_TOTAL_LABEL = t('Hizmet bedeli dahil toplam');
export const FEE_ITEM_NOTE = t('müşteri iptalinde iade edilmez, havayolu veya Waylo iptalinde iade edilir');
export const FLIGHT_AGENT_NAME = 'Waylo Uçuş Satış';

const tl = (v: number, locale = 'tr-TR') => v.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function effectiveFee(fee: ServiceFee | null | undefined): number {
  return fee && fee.enabled && Number(fee.amount) > 0 ? Number(fee.amount) : 0;
}

export function serviceFeeLabel(perPassenger: number, t: TFn = trT, locale = 'tr-TR'): string | null {
  return perPassenger > 0 ? t('Hizmet bedeli (yolcu başına {amount} TL)', { amount: tl(perPassenger, locale) }) : null;
}

export function serviceFeeTotal(perPassenger: number, passengers: number, legs = 1): number {
  return Math.round(perPassenger * passengers * legs * 100) / 100;
}

export function carrierAgentLines(airline: string | null | undefined, t: TFn = trT): string[] {
  return [t('Taşıyıcı: {name}', { name: airline && airline.trim() ? airline.trim() : t('Havayolu') }), t('Satıcı acente: {name}', { name: FLIGHT_AGENT_NAME })];
}

const AIRLINES: Record<string, string> = {
  TK: t('Türk Hava Yolları'), PC: 'Pegasus', XQ: 'SunExpress', VF: 'AJet', '2B': 'AJet', LH: 'Lufthansa', KK: 'AtlasGlobal',
};

export function airlineFromFlightNumber(flightNumber: string | null | undefined): string | null {
  const code = (flightNumber ?? '').trim().toUpperCase().slice(0, 2);
  if (!/^[A-Z0-9]{2}$/.test(code)) return null;
  return AIRLINES[code] ?? code;
}

export function cartFlightLegs(items: { vertical: string; request: Record<string, unknown> }[]): number {
  return items.filter((i) => i.vertical === 'FLIGHT')
    // FLIGHT-CHILDREN-CONTRACT 2: the fee is per seated passenger; lap infants (type INFANT) pay none.
    .reduce((n, i) => n + (Array.isArray(i.request.flightPassengers)
      ? i.request.flightPassengers.filter((p) => (p as { type?: unknown } | null)?.type !== 'INFANT').length : 1), 0);
}

/**
 * PERSONA-FIXES-CONTRACT 7.7: the price an item line of the cart shows. A TRY flight item carries the fee of its seated
 * passengers (cartFlightLegs of that one item); other items and currencies stay as they are. The cart total stays
 * totals + serviceFeeTotal(fee, cartFlightLegs(items)), the item lines add up to it, the fee is never counted twice.
 */
export function cartItemShownAmount(item: { vertical: string; amount: number | null; currency: string | null; request: Record<string, unknown> }, perPassenger: number): number | null {
  if (item.amount == null) return null;
  if (item.vertical !== 'FLIGHT' || item.currency !== 'TRY' || perPassenger <= 0) return item.amount;
  return Math.round((item.amount + serviceFeeTotal(perPassenger, cartFlightLegs([item]))) * 100) / 100;
}
