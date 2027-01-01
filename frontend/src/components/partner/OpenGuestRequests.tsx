'use client';

/**
 * y6: open guest requests of the hotel organisation. One fetch per organisation and minute, shared by the menu badge,
 * the start page and "Gelenler"; reloaded after any answer (SPECIAL_ANSWERED_EVENT).
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { StatusChip } from '@/components/partner/ui';
import { specialRequestsApi, type SpecialRequestView } from '@/lib/special-requests';
import { SPECIAL_ANSWERED_EVENT, openHotelRequests, openRequestsText } from '@/lib/open-guest-requests';

export { withArrivalsBadge } from '@/lib/open-guest-requests';

export const OPEN_REQUESTS_ANCHOR = 'yanit-bekleyenler';

const cache = new Map<string, { at: number; p: Promise<SpecialRequestView[]> }>();
function load(orgId: string, fresh: boolean): Promise<SpecialRequestView[]> {
  const hit = cache.get(orgId);
  if (!fresh && hit && Date.now() - hit.at < 60_000) return hit.p;
  const p = specialRequestsApi.forPartner(orgId, true).then(r => openHotelRequests(r.data ?? []), () => []);
  cache.set(orgId, { at: Date.now(), p });
  return p;
}

export function announceSpecialAnswered() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SPECIAL_ANSWERED_EVENT));
}

/** Open HOTEL requests of the organisation, [] while loading or when the caller may not read reservations. */
export function useOpenHotelRequests(organizationId: string | null | undefined, enabled = true): SpecialRequestView[] {
  const [state, setState] = useState<{ org: string; rows: SpecialRequestView[] } | null>(null);
  useEffect(() => {
    if (!organizationId || !enabled) return;
    let alive = true;
    const run = (fresh: boolean) => void load(organizationId, fresh).then(rows => { if (alive) setState({ org: organizationId, rows }); });
    run(false);
    const onAnswered = () => run(true);
    window.addEventListener(SPECIAL_ANSWERED_EVENT, onAnswered);
    return () => { alive = false; window.removeEventListener(SPECIAL_ANSWERED_EVENT, onAnswered); };
  }, [organizationId, enabled]);
  return state && state.org === organizationId && enabled ? state.rows : [];
}

/** Start page line "1 misafir isteği yanıt bekliyor", a link to the list; nothing when none waits. */
export function OpenRequestsLine({ organizationId }: { organizationId: string | null | undefined }) {
  const open = useOpenHotelRequests(organizationId);
  const text = openRequestsText(open.length);
  if (!text) return null;
  return (
    <Link href={`/partner/arrivals#${OPEN_REQUESTS_ANCHOR}`} className="inline-flex min-h-11 items-center" data-testid="open-requests-line">
      <StatusChip tone="warning" icon="pending">{text}</StatusChip>
    </Link>
  );
}
