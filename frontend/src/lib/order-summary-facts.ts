import { api } from './api';
import { customerBusApi } from './bus';
import { rentalLicenceText, type RentalLicenceLike } from './licence-wait';
import type { SummaryLineFacts } from './order-summary';
import type { TFn } from './i18n';

/** The order item fields the loader needs. */
export interface FactsItem { id: string; vertical: string; fulfillmentRef?: string | null; pickupBranchId?: string | null; returnBranchId?: string | null }

interface Rental extends RentalLicenceLike { depositAmount?: number | string | null; kmLimitPerDay?: number | null; currency?: string | null }

/**
 * Order summary (01.01 feedback): the facts an item line needs from other services, best effort per item. A failed read
 * leaves the fact out; nothing is guessed.
 */
export async function orderSummaryFacts(items: FactsItem[], t: TFn, money: (amount: number, currency: string) => string): Promise<Record<string, SummaryLineFacts>> {
  const branchNames = new Map<string, Promise<string | null>>();
  const branch = (id: string | null | undefined) => {
    if (!id) return Promise.resolve(null);
    if (!branchNames.has(id)) {
      branchNames.set(id, api.get<{ name?: string | null }>(`/api/car-branches/${encodeURIComponent(id)}`)
        .then(r => r.data?.name?.trim() || null).catch(() => null));
    }
    return branchNames.get(id)!;
  };
  const out: Record<string, SummaryLineFacts> = {};
  await Promise.all(items.map(async i => {
    const f: SummaryLineFacts = {};
    try {
      if (i.vertical === 'CAR') {
        [f.pickupBranch, f.returnBranch] = await Promise.all([branch(i.pickupBranchId), branch(i.returnBranchId ?? i.pickupBranchId)]);
        if (i.fulfillmentRef) {
          const r = (await api.get<Rental>(`/api/rentals/${encodeURIComponent(i.fulfillmentRef)}`)).data;
          const dep = r?.depositAmount == null || r.depositAmount === '' ? null : Number(r.depositAmount);
          f.deposit = dep != null && Number.isFinite(dep) && dep > 0 ? money(dep, r.currency || 'TRY') : null;
          f.kmLimitPerDay = r?.kmLimitPerDay ?? null;
          f.kmUnlimited = r != null && !r.kmLimitPerDay;
          f.licence = rentalLicenceText(r, t);
        }
      } else if (i.vertical === 'BUS' && i.fulfillmentRef) {
        const e = (await customerBusApi.eTicket(i.fulfillmentRef)).data;
        f.bus = {
          from: e?.boardingStop ?? null, to: e?.alightingStop ?? null, at: e?.boardingAt ?? e?.booking?.boardingAt ?? null,
          passengers: (e?.booking?.tickets ?? []).map(x => x.passengerName),
        };
      }
    } catch { /* the fact stays out */ }
    out[i.id] = f;
  }));
  return out;
}

/** The title of a company invoice of the order, else null (personal invoice or none yet). */
export async function orderInvoiceTitle(orderId: string): Promise<string | null> {
  try {
    const r = (await api.get<{ kind?: string; title?: string | null }>(`/api/orders/${encodeURIComponent(orderId)}/invoice`)).data;
    return r?.kind === 'COMPANY' && r.title?.trim() ? r.title.trim() : null;
  } catch {
    return null;
  }
}
