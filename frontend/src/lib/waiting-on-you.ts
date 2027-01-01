/**
 * "Sizden bekleniyor" (feedback 2027-01-01, s4): what Waylo waits for from the partner, from the lists the panel already
 * loads. A document counts when the newest upload of its kind (and vehicle, bus or hotel) is rejected, so a new upload
 * clears it at once. Pure helpers, the loading is in components/partner/WaitingOnYou.tsx.
 */

export interface WaitingItem {
  key: string;
  text: string;
  reason: string | null;
  href: string;
  action: string;
}

interface DocLike {
  id: string;
  type: string;
  status: string;
  rejectReason: string | null;
  createdAt?: string | null;
  vehicleId?: string | null;
  busId?: string | null;
  hotelId?: string | null;
}

/** Newest first (all four services list ORDER BY created_at DESC); keeps the first row per kind and object. */
export function rejectedDocuments(docs: DocLike[], label: (type: string) => string, href: string): WaitingItem[] {
  const seen = new Set<string>();
  const out: WaitingItem[] = [];
  const sorted = docs.every(d => d.createdAt)
    ? [...docs].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
    : docs;
  for (const d of sorted) {
    const k = `${d.type}|${d.vehicleId ?? d.busId ?? d.hotelId ?? ''}`;
    if (seen.has(k)) continue;
    seen.add(k);
    if (d.status === 'REJECTED') {
      out.push({ key: `doc:${d.id}`, text: `${label(d.type)} reddedildi. Düzeltip yeniden yükleyin.`, reason: d.rejectReason, href, action: 'Yeniden yükleyin' });
    }
  }
  return out;
}

export function rejectedTours(tours: { id: string; title: string; status: string; rejectionReason: string | null }[]): WaitingItem[] {
  return tours.filter(t => t.status === 'REJECTED').map(t => ({
    key: `tour:${t.id}`, text: `"${t.title}" turu geri gönderildi. Düzeltip yeniden incelemeye gönderin.`,
    reason: t.rejectionReason, href: `/partner/tour/${t.id}`, action: 'Turu düzeltin',
  }));
}

/** The newest publication request of a hotel, when it was refused. */
export function rejectedPublication(hotel: { id: string; name: string },
  requests: { id: string; status: string; submittedAt: string; decision: { reason: string | null } | null }[]): WaitingItem | null {
  const newest = [...requests].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0];
  if (!newest || newest.status !== 'REJECTED') return null;
  return {
    key: `pub:${newest.id}`, text: `${hotel.name} için siteye koyma isteği reddedildi. Düzeltip yeniden gönderin.`,
    reason: newest.decision?.reason ?? null, href: '/partner', action: 'Oteli düzeltin',
  };
}

export function rejectedBankAccount(account: { status: string; rejectReason: string | null } | null | undefined): WaitingItem | null {
  if (account?.status !== 'REJECTED') return null;
  return { key: 'bank', text: 'Banka hesabınız onaylanmadı. Bilgileri düzeltip yeniden gönderin.', reason: account.rejectReason, href: '/partner/earnings', action: 'Hesabı düzeltin' };
}

/** Status pill of the organization: "Sizden bekleniyor" instead of "Onay bekliyor" while an item waits for the partner. */
export function organizationStatusText(status: string, base: string, waiting: number): string {
  return status === 'PENDING' && waiting > 0 ? 'Sizden bekleniyor' : base;
}

/**
 * Feedback s2, item 32: a bank account or payout details waiting for Waylo. What happens next, without a promised time
 * (payment-service sends the owners an e-mail for approval and for rejection, PartnerDecisionListener).
 */
export const BANK_REVIEW_NOTE =
  'Waylo hesap bilgilerinizi kontrol ediyor. Sonucu e-postayla bildiririz. Bu sırada kazancınız sizin kalır, onaydan sonra ödeme talep edebilirsiniz.';

export function bankReviewNote(account: { status: string } | null | undefined, profile?: { status: string } | null): string | null {
  return account?.status === 'PENDING_VERIFICATION' || profile?.status === 'SUBMITTED' ? BANK_REVIEW_NOTE : null;
}
