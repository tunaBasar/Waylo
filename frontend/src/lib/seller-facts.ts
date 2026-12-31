import { api } from './api';
import { customerBusApi } from './bus';

/** DECISIONS-3112 6.5: who provides an order item, as far as the APIs know it. Unknown stays null ("eklenecek" in the box). */
export interface SellerFacts { provider: string | null; licence: string | null }

export interface SellerItem {
  id: string; vertical: string; hotelId?: string | null; fulfillmentRef?: string | null;
  flight?: { airline?: string | null } | null;
}

export interface SellerFetchers {
  hotel: (id: string) => Promise<{ name?: string | null }>;
  busTicket: (bookingId: string) => Promise<{ sale?: { carrierName?: string | null; carrierAuthorizationType?: string | null; carrierAuthorizationNumber?: string | null } | null }>;
}

export const defaultSellerFetchers: SellerFetchers = {
  hotel: (id) => api.get<{ name: string }>(`/api/hotels/${encodeURIComponent(id)}`).then((r) => r.data),
  busTicket: (bookingId) => customerBusApi.eTicket(bookingId).then((r) => r.data),
};

const clean = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

/** Best effort per item; a failed fetch leaves that item unknown. Car items have no provider name in the order API yet. */
export async function sellerFacts(items: SellerItem[], f: SellerFetchers = defaultSellerFetchers): Promise<Record<string, SellerFacts>> {
  const out: Record<string, SellerFacts> = {};
  await Promise.all(items.map(async (i) => {
    let facts: SellerFacts = { provider: null, licence: null };
    try {
      if (i.vertical === 'FLIGHT') facts = { provider: clean(i.flight?.airline), licence: null };
      else if (i.vertical === 'HOTEL' && i.hotelId) facts = { provider: clean((await f.hotel(i.hotelId)).name), licence: null };
      else if (i.vertical === 'BUS' && i.fulfillmentRef) {
        const s = (await f.busTicket(i.fulfillmentRef)).sale;
        const no = clean(s?.carrierAuthorizationNumber);
        facts = { provider: clean(s?.carrierName), licence: no ? [clean(s?.carrierAuthorizationType), no].filter(Boolean).join(' ') : null };
      }
    } catch { /* unknown stays null */ }
    out[i.id] = facts;
  }));
  return out;
}
