'use client';

/**
 * "Bekleyen işler" (PERSONA-FIXES-CONTRACT 5.1): one count and the age of the oldest item per review queue, from the
 * list endpoints that exist. Refreshed every 60 seconds while the page is visible, on return to the tab and right after
 * every admin decision (ADMIN_CHANGED_EVENT of lib/api.ts). A failed
 * source has count null and shows "yüklenemedi", never 0. One provider in the admin layout feeds the menu badges and
 * the admin home, so the queues are asked once per minute.
 */
import { disputeApi } from '@/lib/support-dispute';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ADMIN_CHANGED_EVENT, api } from '@/lib/api';
import { reviewPayoutProfiles } from '@/lib/payout-profile';
import { adminApi, type AdminBankAccount } from '@/lib/admin';
import { adminHotelDocumentsApi } from '@/lib/hotel-documents';
import { getAdminCarDocuments } from '@/lib/car';
import { driverLicenceApi } from '@/lib/licence';
import { adminTourApi } from '@/lib/tours';
import { minDecisionApi } from '@/lib/tour-min-decisions-api';
import { supportApi } from '@/lib/support';
import { curatedPackagePaths, type ManagedCuratedPackagePage } from '@/lib/curated-packages';
import { loadWaiting, summarize, type WaitingCount, type WaitingSource } from '@/lib/admin-review';

type Loaded = { count: number; oldestAt: string | null };
const REFRESH_MS = 60_000;

/** Paged sources: the total from the server, the oldest of the rows on the first page (at most 100). */
function paged(total: number | undefined, dates: (string | null | undefined)[]): Loaded {
  return { count: typeof total === 'number' ? total : dates.length, oldestAt: summarize(dates).oldestAt };
}

const SOURCES: (WaitingSource & { load: () => Promise<Loaded> })[] = [
  {
    // D134: car return disputes open for more than three days come first (own endpoint, not the paged support list)
    key: 'car-disputes', label: 'Araç iadesi itirazları (3 günü geçen)', href: '/admin/support',
    load: async () => { const w = (await disputeApi.waiting()).data; return { count: w.count, oldestAt: w.oldestCreatedAt }; },
  },
  {
    key: 'applications', label: 'İşletme başvuruları', href: '/admin/organizations',
    load: async () => {
      const r = await adminApi.organizations('PENDING');
      return paged((r as { total?: number }).total, (r.data ?? []).map(o => o.submittedAt ?? o.createdAt));
    },
  },
  {
    key: 'hotel-documents', label: 'Otel belgeleri', href: '/admin/hotel-documents',
    load: async () => summarize(((await adminHotelDocumentsApi.list('PENDING')).data ?? []).map(d => d.createdAt)),
  },
  {
    key: 'car-documents', label: 'Araç belgeleri', href: '/admin/car-documents',
    load: async () => summarize(((await getAdminCarDocuments('PENDING')).data ?? []).map(d => (d as { createdAt?: string | null }).createdAt)),
  },
  {
    key: 'bus-documents', label: 'Otobüs belgeleri', href: '/admin/bus-documents',
    load: async () => summarize(((await api.get<{ document: { createdAt?: string | null } }[]>('/api/admin/bus-documents?status=PENDING')).data ?? [])
      .map(i => i.document.createdAt)),
  },
  {
    // DECISIONS-3112 8.1: TÜRSAB belgesi and vergi levhası of travel agencies
    key: 'agency-documents', label: 'Acente belgeleri', href: '/admin/tours',
    load: async () => summarize(((await adminTourApi.documents('PENDING')).data ?? []).map(d => d.createdAt)),
  },
  {
    key: 'tours', label: 'İncelemedeki turlar', href: '/admin/tours',
    load: async () => {
      const r = await adminTourApi.list('PENDING_REVIEW');
      return paged(r.data?.total, (r.data?.items ?? []).map(t => t.submittedAt ?? t.updatedAt));
    },
  },
  {
    // DECISIONS-3112 8.4: departures whose minimum decision is due or overdue, oldest decision day first
    key: 'tour-min-decisions', label: 'Tur kalkış kararları', href: '/admin/tours',
    load: async () => summarize(((await minDecisionApi.list()).data ?? []).map(d => `${d.decisionDate}T00:00:00+03:00`)),
  },
  {
    key: 'hotel-publications', label: 'Otel yayınları', href: '/admin/hotel-publications',
    load: async () => {
      const r = await adminApi.hotelPublications('SUBMITTED', 0, 100);
      return paged(r.data?.total, (r.data?.items ?? []).map(i => i.submittedAt));
    },
  },
  {
    key: 'driver-licences', label: 'Ehliyetler', href: '/admin/driver-licences',
    load: async () => summarize(((await driverLicenceApi.adminList('PENDING')).data ?? []).map(l => l.createdAt)),
  },
  {
    // DECISIONS-3112 1.6: waiting since the planned return (plus 3 hours)
    key: 'car-returns', label: 'Dönüşü onaylanmayan kiralamalar', href: '/admin/car-returns',
    load: async () => summarize(((await api.get<{ returnAt: string }[]>('/api/admin/car-rentals/return-overdue')).data ?? []).map(r => r.returnAt)),
  },
  {
    key: 'packages', label: 'Hazır paketler', href: '/admin/packages',
    load: async () => {
      const r = await api.get<ManagedCuratedPackagePage>(curatedPackagePaths.adminList({ status: 'PENDING_REVIEW', size: 100 }));
      return paged(r.data?.total, (r.data?.items ?? []).map(p => p.submittedAt ?? p.createdAt));
    },
  },
  {
    key: 'payouts', label: 'Ödeme talepleri', href: '/admin/payouts',
    load: async () => {
      const r = await adminApi.payouts({ status: 'REQUESTED', size: 100 });
      return paged(r.data?.total, (r.data?.items ?? []).map(p => p.requestedAt));
    },
  },
  {
    key: 'bank-accounts', label: 'Banka hesapları', href: '/admin/payouts',
    load: async () => {
      const d = (await adminApi.bankAccounts('PENDING_VERIFICATION')).data;
      const rows: AdminBankAccount[] = Array.isArray(d) ? d : d?.items ?? [];
      return summarize(rows.map(b => b.updatedAt));
    },
  },
  {
    // the first queue of the "Ödeme alma bilgileri" tab (same rule as PayoutProfilesReview), shown above the bank accounts
    key: 'payout-profiles', label: 'Ödeme alma bilgileri', href: '/admin/payouts',
    load: async () => summarize((await reviewPayoutProfiles()).map(p => p.updatedAt)),
  },
  {
    key: 'support', label: 'Destek talepleri', href: '/admin/support',
    load: async () => summarize(((await supportApi.adminList('OPEN')).data ?? []).map(c => c.createdAt)),
  },
  {
    // DECISIONS-3112-CONTRACT 7.3: NEW and IN_REVIEW group requests
    key: 'group-requests', label: 'Grup talepleri', href: '/admin/group-requests',
    load: async () => (await api.get<{ count: number; oldestAt: string | null }>('/api/admin/group-requests/waiting')).data,
  },
];

interface WaitingState { items: WaitingCount[] | null; byHref: Record<string, WaitingCount[]>; reload: () => void }

const WaitingContext = createContext<WaitingState>({ items: null, byHref: {}, reload: () => {} });

export function WaitingWorkProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<WaitingCount[] | null>(null);

  const seq = useRef(0);
  const reload = useCallback(() => {
    const n = ++seq.current; // an older, slower answer never overwrites the one after a decision
    void loadWaiting(SOURCES).then(r => { if (n === seq.current) setItems(r); });
  }, []);

  useEffect(() => {
    reload();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') reload(); }, REFRESH_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') reload(); };
    document.addEventListener('visibilitychange', onVisible);
    // right after a decision, not at the next minute (w1-operasyon 01.01.2027: the row still counted it a minute later)
    window.addEventListener(ADMIN_CHANGED_EVENT, reload);
    return () => {
      clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener(ADMIN_CHANGED_EVENT, reload);
    };
  }, [reload]);

  const byHref: Record<string, WaitingCount[]> = {};
  for (const i of items ?? []) (byHref[i.href] ??= []).push(i);

  return <WaitingContext.Provider value={{ items, byHref, reload }}>{children}</WaitingContext.Provider>;
}

export function useWaitingWork(): WaitingState {
  return useContext(WaitingContext);
}
