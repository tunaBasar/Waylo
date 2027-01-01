'use client';

/**
 * Top of the partner start page: what Waylo waits for from the partner (rejected document with its reason, a tour or
 * hotel listing sent back, a refused bank account), each with a link to fix it. Every source is optional: a list the
 * role may not read (403) or a service that fails is skipped, it never invents an item.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Membership } from '@/lib/partner';
import { partnerApi } from '@/lib/partner';
import { documentTypeLabel, partnerCarApi, type DocumentType } from '@/lib/partner-car';
import { BUS_DOC_LABEL, partnerBusApi, type BusDocType } from '@/lib/bus';
import { AGENCY_DOC_LABEL, partnerTourApi, type AgencyDocType } from '@/lib/tours';
import { HOTEL_DOC_LABEL, hotelDocumentsApi, type HotelDocumentType } from '@/lib/hotel-documents';
import { onDocumentsChanged } from '@/lib/documents-changed';
import { usePartner } from '@/lib/partner-context';
import { canManageHotel, canViewCompanyMoney } from '@/lib/partner-permissions';
import { ApplicationNotice } from './ApplicationNotice';
import { profileApi } from '@/lib/payout-profile';
import { bankReviewNote, rejectedBankAccount, rejectedDocuments, rejectedPublication, rejectedTours, type WaitingItem } from '@/lib/waiting-on-you';

const quiet = <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null);

async function loadWaiting(m: Membership, hotels: { id: string; name: string }[], finance: boolean): Promise<WaitingItem[]> {
  const org = m.organizationId;
  const items: WaitingItem[] = [];
  const type = m.organizationBusinessType;
  if (type === 'CAR_RENTAL') {
    const d = await quiet(partnerCarApi.documents(org));
    items.push(...rejectedDocuments(d?.data ?? [], t => documentTypeLabel(t as DocumentType), '/partner/car/documents'));
  } else if (type === 'BUS') {
    const d = await quiet(partnerBusApi.documents(org));
    items.push(...rejectedDocuments(d?.data ?? [], t => BUS_DOC_LABEL[t as BusDocType] ?? 'Belge', '/partner/bus/documents'));
  } else if (type === 'TRAVEL_AGENCY') {
    const [d, t] = await Promise.all([quiet(partnerTourApi.documents(org)), quiet(partnerTourApi.list(org))]);
    items.push(...rejectedDocuments(d?.data ?? [], x => AGENCY_DOC_LABEL[x as AgencyDocType] ?? 'Belge', '/partner/tour/documents'));
    items.push(...rejectedTours(t?.data ?? []));
  } else {
    // y6: ask only what the role may read (documents: organisation owner; publication requests: HOTEL_MANAGE of that hotel)
    if (m.roles.some(r => r.role === 'ORGANIZATION_OWNER')) {
      const d = await quiet(hotelDocumentsApi.list(org));
      items.push(...rejectedDocuments(d?.data ?? [], x => HOTEL_DOC_LABEL[x as HotelDocumentType] ?? 'Belge', '/partner/documents'));
    }
    for (const h of hotels.filter(x => canManageHotel(m, x.id))) {
      const r = await quiet(partnerApi.publicationRequests(h.id));
      const item = rejectedPublication(h, r?.data ?? []);
      if (item) items.push(item);
    }
  }
  if (finance) {
    const b = await quiet(partnerApi.bankAccount(org));
    const item = rejectedBankAccount(b?.data);
    if (item) items.push(item);
  }
  return items;
}

/** Loads the items of the selected organization; null while loading. */
export function useWaitingOnYou(membership: Membership | null, hotels: { id: string; name: string }[], finance: boolean): WaitingItem[] | null {
  const key = membership ? `${membership.organizationId}|${hotels.map(h => h.id).join(',')}|${finance}` : '';
  const [state, setState] = useState<{ key: string; items: WaitingItem[] } | null>(null);
  // a new upload clears its item at once (documents pages announce it)
  const [version, setVersion] = useState(0);
  useEffect(() => onDocumentsChanged(() => setVersion(v => v + 1)), []);
  useEffect(() => {
    if (!membership) return;
    let alive = true;
    void loadWaiting(membership, hotels, finance).then(items => { if (alive) setState({ key, items }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key covers organization, hotels and role
  }, [key, version]);
  return state?.key === key ? state.items : null;
}

export function WaitingOnYou({ items }: { items: WaitingItem[] | null }) {
  if (!items || items.length === 0) return null;
  return (
    <section className="space-y-2 rounded-xl bg-error-container px-4 py-3 text-sm text-on-error-container" data-testid="waiting-on-you"
      aria-labelledby="waiting-on-you-title">
      <h2 id="waiting-on-you-title" className="flex items-center gap-2 font-semibold">
        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">assignment_late</span>
        Sizden bekleniyor
      </h2>
      <ul className="space-y-2">
        {items.map(i => (
          <li key={i.key} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="flex-1 min-w-[200px]">
              {i.text}
              {i.reason && <span className="block text-xs">Gerekçe: {i.reason}</span>}
            </span>
            <Link href={i.href} className="inline-flex min-h-11 items-center font-semibold underline">{i.action}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The application band of every partner page: "sizden bekleniyor" while a rejected item waits, else the usual text. */
export function PendingApplicationNotice() {
  const { membership, hotels } = usePartner();
  const waiting = useWaitingOnYou(membership ?? null, hotels, canViewCompanyMoney(membership));
  if (!membership) return null;
  return <ApplicationNotice membership={membership} waiting={waiting?.length ?? 0} />;
}

/** Start page: the bank account or payout details in Waylo's review, what happens next. Owners and finance roles only. */
export function BankReviewNote() {
  const { membership } = usePartner();
  const org = membership?.organizationId ?? null;
  const finance = canViewCompanyMoney(membership);
  const [state, setState] = useState<{ org: string; text: string | null } | null>(null);
  useEffect(() => {
    if (!org || !finance) return;
    let alive = true;
    void Promise.all([quiet(partnerApi.bankAccount(org)), quiet(profileApi.get(org))])
      .then(([b, p]) => { if (alive) setState({ org, text: bankReviewNote(b?.data, p?.data) }); });
    return () => { alive = false; };
  }, [org, finance]);
  const text = state?.org === org ? state.text : null;
  if (!text) return null;
  return (
    <p className="flex items-start gap-2 rounded-xl bg-surface-container px-4 py-3 text-sm text-on-surface" data-testid="bank-review-note">
      <span aria-hidden="true" className="material-symbols-outlined text-[20px]">account_balance</span>
      <span>{text} <Link href="/partner/earnings" className="font-semibold underline">Kazançlar</Link></span>
    </p>
  );
}
