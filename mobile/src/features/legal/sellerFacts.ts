import { sellerWithOperator } from './sellerName';
import { api } from '@/api';
import { busApi } from '@/features/bus/api';

/** Mirror of frontend/src/lib/seller-facts.ts. */

/** DECISIONS-3112 6.5: who provides an order item, as far as the APIs know it. Unknown stays null ("eklenecek" in the box). */
export interface SellerFacts {
  provider: string | null; licence: string | null;
  /** car items: deposit, km limit per day and the current fee per extra km, as shown texts (null when unknown) */
  carTerms?: string[] | null;
  /** D125: car items: the rental's display daily rate and price lines (shown only with more than one price) */
  carPrice?: { dailyRate: number; priceLines: { days: number; dailyRate: number }[]; currency: string } | null;
}

export interface SellerItem {
  id: string; vertical: string; hotelId?: string | null; fulfillmentRef?: string | null;
  /** TOUR: agency name and TÜRSAB number when the order item carries them (lane tur) */
  agencyName?: string | null; tursabNumber?: string | null;
  flight?: { airline?: string | null; supplier?: string | null; offerId?: string | null } | null;
}

export interface SellerFetchers {
  hotel: (id: string) => Promise<{ name?: string | null; operatorName?: string | null }>;
  rental: (rentalId: string) => Promise<CarRentalTerms>;
  busTicket: (bookingId: string) => Promise<{ sale?: { carrierName?: string | null; carrierAuthorizationType?: string | null; carrierAuthorizationNumber?: string | null } | null }>;
}

export const defaultSellerFetchers: SellerFetchers = {
  // o3: the hotel and the company that runs it
  hotel: (id) => api.get<{ hotelName: string; operatorName: string | null }>(`/api/hotels/${encodeURIComponent(id)}/operator`).then((r) => ({ name: r.hotelName, operatorName: r.operatorName }))
    .catch(() => api.get<{ name: string }>(`/api/hotels/${encodeURIComponent(id)}`)),
  rental: (id) => api.get<CarRentalTerms>(`/api/rentals/${encodeURIComponent(id)}`),
  busTicket: (bookingId) => busApi.eTicket(bookingId) as Promise<{ sale?: { carrierName?: string | null; carrierAuthorizationType?: string | null; carrierAuthorizationNumber?: string | null } | null }>,
};

export interface CarRentalTerms {
  depositAmount?: number | string | null; kmLimitPerDay?: number | null; currency?: string | null;
  dailyRate?: number | null; priceLines?: { days: number; dailyRate: number }[] | null;
  provider?: { companyName?: string | null; authorizationNumber?: string | null; currentExtraKmFee?: number | string | null } | null;
}

const money = (v: number | string | null | undefined, cur: string | null | undefined) =>
  v === null || v === undefined || v === '' ? null : `${Number(v).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur || 'TRY'}`;

/** Deposit, km limit and extra km fee lines of a car item (contract 1.5). Missing facts say so instead of a number. */
export function carTermLines(r: CarRentalTerms): string[] {
  const dep = money(r.depositAmount, r.currency);
  const fee = money(r.provider?.currentExtraKmFee, r.currency);
  return [
    `Depozito (teslimde firma alır): ${dep ?? 'firma teslimde bildirir'}`,
    `Kilometre sınırı: ${r.kmLimitPerDay ? `günde ${r.kmLimitPerDay} km` : 'sınırsız'}`,
    `Ek kilometre ücreti: ${fee ? `km başına ${fee} (bugünkü tarife)` : 'firma tarifesine göre'}`,
  ];
}

const clean = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

/** Best effort per item; a failed fetch leaves that item unknown. Car items read the rental (fulfillmentRef). */
export async function sellerFacts(items: SellerItem[], f: SellerFetchers = defaultSellerFetchers,
  t?: (text: string, values?: Readonly<Record<string, string | number>>) => string): Promise<Record<string, SellerFacts>> {
  const out: Record<string, SellerFacts> = {};
  await Promise.all(items.map(async (i) => {
    let facts: SellerFacts = { provider: null, licence: null };
    try {
      if (i.vertical === 'TOUR') facts = { provider: clean(i.agencyName), licence: clean(i.tursabNumber) };
      else if (i.vertical === 'FLIGHT') facts = { provider: clean(i.flight?.airline), licence: null };
      else if (i.vertical === 'HOTEL' && i.hotelId) { const h = await f.hotel(i.hotelId); facts = { provider: sellerWithOperator(h.name, h.operatorName, t), licence: null }; }
      else if (i.vertical === 'BUS' && i.fulfillmentRef) {
        const s = (await f.busTicket(i.fulfillmentRef)).sale;
        const no = clean(s?.carrierAuthorizationNumber);
        facts = { provider: clean(s?.carrierName), licence: no ? [clean(s?.carrierAuthorizationType), no].filter(Boolean).join(' ') : null };
      } else if (i.vertical === 'CAR' && i.fulfillmentRef) {
        const r = await f.rental(i.fulfillmentRef);
        facts = { provider: clean(r.provider?.companyName), licence: clean(r.provider?.authorizationNumber), carTerms: carTermLines(r),
          carPrice: r.dailyRate != null && r.priceLines ? { dailyRate: Number(r.dailyRate), priceLines: r.priceLines, currency: r.currency || 'TRY' } : null };
      }
    } catch { /* unknown stays null */ }
    out[i.id] = facts;
  }));
  return out;
}
